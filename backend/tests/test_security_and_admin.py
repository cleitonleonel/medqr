"""Testes de hardening AppSec, paridade DB (FK CASCADE), gestão de usuários e trilha LGPD."""
import base64

from sqlalchemy import text

from app.database import SessionLocal, engine
from app.models import Person, User


def test_sqlite_foreign_keys_pragma_and_cascade(client, auth, sample):
    if engine.dialect.name == "sqlite":
        with engine.connect() as conn:
            assert conn.execute(text("PRAGMA foreign_keys")).scalar() == 1

    # Cria operador, cria cadastro dele e deleta o usuário => Person deve cair em CASCADE
    u = client.post(
        "/api/users", json={"username": "op_fk", "password": "senha-operador-123"}, headers=auth
    ).json()
    tok = client.post(
        "/api/auth/login", json={"username": "op_fk", "password": "senha-operador-123"}
    ).json()["access_token"]
    r = client.post("/api/persons", json=sample, headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 201
    pid = r.json()["id"]

    with SessionLocal() as db:
        db.delete(db.get(User, u["id"]))
        db.commit()
        assert db.get(Person, pid) is None


def test_decode_image_validation_and_size_limit(client, auth):
    # Payload vazio ou sem campo obrigatório => 422
    assert client.post("/api/qr/decode-image", json={}, headers=auth).status_code == 422
    assert client.post("/api/qr/decode-image", json={"image_base64": ""}, headers=auth).status_code == 422
    assert client.post("/api/qr/decode-image", json={"image_base64": "!!!not-base64!!!"}, headers=auth).status_code == 422
    # Imagem acima do limite configurado (5MB) => 413
    big = base64.b64encode(b"x" * (5 * 1024 * 1024 + 10)).decode("ascii")
    assert client.post("/api/qr/decode-image", json={"image_base64": big}, headers=auth).status_code == 413


def test_like_wildcards_are_escaped(client, auth, sample):
    sample["personal"]["full_name"] = "Maria 100% Saudável"
    assert client.post("/api/persons", json=sample, headers=auth).status_code == 201
    sample2 = {**sample, "personal": {**sample["personal"], "full_name": "Carlos Alberto"}}
    assert client.post("/api/persons", json=sample2, headers=auth).status_code == 201

    # '%' literal deve encontrar apenas "Maria 100% Saudável", não todos os registros
    res = client.get("/api/persons", params={"q": "100%"}, headers=auth).json()
    assert res["total"] == 1
    assert res["items"][0]["full_name"] == "Maria 100% Saudável"


def test_user_lifecycle_and_self_protection(client, auth):
    me = client.get("/api/auth/me", headers=auth).json()
    # Admin não pode se auto-desativar nem se auto-rebaixar
    assert client.patch(f"/api/users/{me['id']}", json={"is_active": False}, headers=auth).status_code == 400
    assert client.patch(f"/api/users/{me['id']}", json={"role": "operator"}, headers=auth).status_code == 400

    # Cria operador e testa atualização (role, desativação, reativação, reset senha)
    op = client.post(
        "/api/users", json={"username": "enfermeira1", "password": "senha-inicial-123"}, headers=auth
    ).json()
    assert op["is_active"] is True and op["role"] == "operator"

    upd = client.patch(f"/api/users/{op['id']}", json={"is_active": False}, headers=auth)
    assert upd.status_code == 200 and upd.json()["is_active"] is False
    # Usuário desativado não consegue logar
    assert client.post("/api/auth/login", json={"username": "enfermeira1", "password": "senha-inicial-123"}).status_code == 401

    # Reativa e redefine senha
    upd2 = client.patch(
        f"/api/users/{op['id']}", json={"is_active": True, "password": "nova-senha-admin-1"}, headers=auth
    )
    assert upd2.status_code == 200 and upd2.json()["is_active"] is True
    tok = client.post(
        "/api/auth/login", json={"username": "enfermeira1", "password": "nova-senha-admin-1"}
    ).json()["access_token"]
    op_hdr = {"Authorization": f"Bearer {tok}"}

    # Operador não acessa PATCH /api/users nem /api/audit
    assert client.patch(f"/api/users/{op['id']}", json={"role": "admin"}, headers=op_hdr).status_code == 403
    assert client.get("/api/audit", headers=op_hdr).status_code == 403

    # Troca da própria senha
    assert client.post(
        "/api/auth/change-password",
        json={"current_password": "errada", "new_password": "minha-nova-senha-99"},
        headers=op_hdr,
    ).status_code == 400
    assert client.post(
        "/api/auth/change-password",
        json={"current_password": "nova-senha-admin-1", "new_password": "minha-nova-senha-99"},
        headers=op_hdr,
    ).status_code == 204
    assert client.post(
        "/api/auth/login", json={"username": "enfermeira1", "password": "minha-nova-senha-99"}
    ).status_code == 200


def test_audit_trail_records_actions_without_medical_data(client, auth, sample):
    created = client.post("/api/persons", json=sample, headers=auth).json()
    pid = created["id"]
    assert client.post(f"/api/persons/{pid}/generate-qr", json={}, headers=auth).status_code == 200
    assert client.get(f"/api/persons/{pid}/export-json?kind=payload", headers=auth).status_code == 200
    assert client.delete(f"/api/persons/{pid}", headers=auth).status_code == 204

    audit = client.get("/api/audit", headers=auth)
    assert audit.status_code == 200
    items = audit.json()["items"]
    actions = {i["action"] for i in items}
    assert {"auth.login", "person.create", "person.generate_qr", "person.export_json", "person.delete"} <= actions

    # Garante LGPD: nenhum dado médico sensível ou nome completo aparece na trilha de auditoria
    serialized = str(items)
    for forbidden in ("Dipirona", "Diabetes", "Losartana", "José da Conceição"):
        assert forbidden not in serialized


def test_qr_url_fragment_roundtrip_and_validation(client, auth, sample):
    from app.services import qr_service as q

    pid = client.post("/api/persons", json=sample, headers=auth).json()["id"]
    # URL inválida é rejeitada com 422
    assert client.post(
        f"/api/persons/{pid}/generate-qr", json={"reader_url": "javascript:alert(1)"}, headers=auth
    ).status_code == 422

    r = client.post(
        f"/api/persons/{pid}/generate-qr", json={"reader_url": "https://medqr.exemplo.com/ler"}, headers=auth
    )
    assert r.status_code == 200
    png = base64.b64decode(r.json()["fragments"][0]["png_data_url"].split(",")[1])
    texts = q.decode_qr_image(png)
    assert texts[0].startswith("https://medqr.exemplo.com/ler#MQ1.G.")
    payload, _ = q.reassemble(texts)
    assert payload["person"]["name"] == sample["personal"]["full_name"]


def test_clinical_extras_and_granular_privacy(client, auth, sample):
    from app.services import qr_service as q

    sample["medical"]["vaccines"] = ["Febre Amarela", "Tétano 2025"]
    sample["medical"]["organ_donor"] = "sim"
    sample["medical"]["advance_directives"] = "Testamento vital registrado em cartório."
    pid = client.post("/api/persons", json=sample, headers=auth).json()["id"]

    # Gera QR omitindo medicamentos, profissionais, vacinas e observações adicionais
    r = client.post(
        f"/api/persons/{pid}/generate-qr",
        json={
            "include_medications": False,
            "include_professionals": False,
            "include_vaccines": False,
            "include_additional_info": False,
        },
        headers=auth,
    )
    assert r.status_code == 200
    png = base64.b64decode(r.json()["fragments"][0]["png_data_url"].split(",")[1])
    payload, _ = q.reassemble(q.decode_qr_image(png))

    assert "medications" not in payload
    assert "professionals" not in payload
    assert "additional_info" not in payload
    assert "vaccines" not in payload.get("medical", {})
    assert payload["medical"]["organ_donor"] == "sim"
    assert payload["medical"]["advance_directives"] == "Testamento vital registrado em cartório."
    assert payload["emergency_contacts"]


def test_lockscreen_and_sticker_exports(client, auth, sample):
    import io

    from PIL import Image

    pid = client.post("/api/persons", json=sample, headers=auth).json()["id"]
    lock = client.post(f"/api/persons/{pid}/generate-lockscreen", json={}, headers=auth)
    assert lock.status_code == 200 and lock.headers["content-type"] == "image/png"
    assert Image.open(io.BytesIO(lock.content)).size == (1080, 1920)

    sticker = client.post(f"/api/persons/{pid}/generate-sticker", json={}, headers=auth)
    assert sticker.status_code == 200 and sticker.headers["content-type"] == "image/png"
    assert Image.open(io.BytesIO(sticker.content)).size == (600, 600)


def test_hybrid_public_link_lifecycle_and_lgpd(client, auth, sample):
    from app.services import qr_service as q

    sample["personal"]["cpf"] = "529.982.247-25"
    sample["personal"]["address"] = "Rua Secreta, 999"
    sample["medical"]["organ_donor"] = "sim"
    pid = client.post("/api/persons", json=sample, headers=auth).json()["id"]

    # Sem ativar, QR dinâmico retorna 409
    assert client.post(
        f"/api/persons/{pid}/generate-dynamic-qr?base_url=https://medqr.exemplo.com", headers=auth
    ).status_code == 409

    # Ativa link público
    en = client.post(f"/api/persons/{pid}/public-link", headers=auth)
    assert en.status_code == 200
    tok1 = en.json()["public_token"]
    assert en.json()["public_enabled"] is True and len(tok1) >= 32

    # Leitura pública SEM autenticação e com minimização LGPD (sem CPF nem endereço)
    pub = client.get(f"/api/public/p/{tok1}")
    assert pub.status_code == 200
    body = pub.json()
    assert body["payload"]["person"]["name"] == sample["personal"]["full_name"]
    assert body["payload"]["medical"]["organ_donor"] == "sim"
    assert "529.982.247-25" not in str(body)
    assert "Rua Secreta" not in str(body)

    # QR dinâmico aponta para /p/{token}
    dyn = client.post(
        f"/api/persons/{pid}/generate-dynamic-qr?base_url=https://medqr.exemplo.com", headers=auth
    )
    assert dyn.status_code == 200 and dyn.headers["content-type"] == "image/png"
    assert q.decode_qr_image(dyn.content) == [f"https://medqr.exemplo.com/p/{tok1}"]

    # Rotaciona token -> antigo deixa de funcionar imediatamente
    rot = client.post(f"/api/persons/{pid}/public-link?rotate=true", headers=auth)
    tok2 = rot.json()["public_token"]
    assert tok2 != tok1
    assert client.get(f"/api/public/p/{tok1}").status_code == 404
    assert client.get(f"/api/public/p/{tok2}").status_code == 200

    # Revoga -> retorna 404
    rev = client.delete(f"/api/persons/{pid}/public-link", headers=auth)
    assert rev.status_code == 200 and rev.json()["public_enabled"] is False
    assert client.get(f"/api/public/p/{tok2}").status_code == 404


def test_real_client_ip_and_rate_limit_isolation(client, auth):
    from types import SimpleNamespace

    from app.utils.net import get_client_ip

    # Anti-spoofing: peer público direto não pode forjar CF-Connecting-IP ou X-Forwarded-For
    fake_public_req = SimpleNamespace(
        client=SimpleNamespace(host="198.51.100.99"),
        headers={"cf-connecting-ip": "203.0.113.1", "x-forwarded-for": "203.0.113.2"},
    )
    assert get_client_ip(fake_public_req) == "198.51.100.99"

    # Peer privado (container Nginx) confia em CF-Connecting-IP válido e ignora valor malformado
    nginx_req = SimpleNamespace(
        client=SimpleNamespace(host="172.18.0.5"),
        headers={"cf-connecting-ip": "203.0.113.77", "x-forwarded-for": "203.0.113.77, 172.18.0.5"},
    )
    assert get_client_ip(nginx_req) == "203.0.113.77"

    bad_hdr_req = SimpleNamespace(
        client=SimpleNamespace(host="172.18.0.5"),
        headers={"cf-connecting-ip": "not-an-ip", "x-forwarded-for": "also-bad"},
    )
    assert get_client_ip(bad_hdr_req) == "172.18.0.5"

    # Isolamento de força bruta por IP atrás do Cloudflare: atacante leva 429, outro IP segue livre
    from app.core.config import get_settings

    for _ in range(get_settings().login_max_failures):
        r = client.post(
            "/api/auth/login",
            json={"username": "admin", "password": "wrong-password-1"},
            headers={"CF-Connecting-IP": "203.0.113.10"},
        )
        assert r.status_code == 401
    blocked = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": "wrong-password-1"},
        headers={"CF-Connecting-IP": "203.0.113.10"},
    )
    assert blocked.status_code == 429

    # Usuário legítimo em outro IP consegue logar normalmente e registra seu IP real na auditoria
    ok = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": get_settings().admin_password},
        headers={"CF-Connecting-IP": "198.51.100.20"},
    )
    assert ok.status_code == 200
    audits = client.get("/api/audit", params={"action": "auth.login"}, headers=auth).json()["items"]
    assert any(a["ip"] == "198.51.100.20" for a in audits)
