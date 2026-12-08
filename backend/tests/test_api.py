import io

from PIL import Image
from pypdf import PdfReader

from app.services import qr_service as q


def create(client, auth, sample):
    r = client.post("/api/persons", json=sample, headers=auth)
    assert r.status_code == 201, r.text
    return r.json()


def test_auth_required_and_login_throttle(client):
    assert client.get("/api/persons").status_code == 401
    assert client.get("/api/health").json()["status"] == "ok"
    for _ in range(3):
        assert client.post("/api/auth/login", json={"username": "admin", "password": "x"}).status_code == 401
    assert client.post("/api/auth/login", json={"username": "admin", "password": "senha-admin-123"}).status_code == 429


def test_crud_flow(client, auth, sample):
    p = create(client, auth, sample)
    assert p["status"] == "completo" and p["blood_type"] == "O+"
    assert p["data"]["medical"]["drug_allergies"] == ["Dipirona", "Penicilina"]  # item em branco removido
    assert p["data"]["personal"]["state"] == "ES"
    pid = p["id"]
    assert client.get(f"/api/persons/{pid}", headers=auth).json()["full_name"] == sample["personal"]["full_name"]
    sample["medical"]["rh_factor"] = "-"
    sample["emergency_contacts"] = []
    u = client.put(f"/api/persons/{pid}", json=sample, headers=auth).json()
    assert u["blood_type"] == "O-" and u["status"] == "incompleto"
    assert client.get("/api/persons?q=josé", headers=auth).json()["total"] == 1
    assert client.get("/api/persons?q=zzz", headers=auth).json()["total"] == 0
    assert client.get("/api/persons?status=completo", headers=auth).json()["total"] == 0
    assert client.get("/api/persons?blood_type=O-", headers=auth).json()["total"] == 1
    assert client.get("/api/persons?q=%27%3B%20DROP%20TABLE%20persons%3B--", headers=auth).status_code == 200
    assert client.delete(f"/api/persons/{pid}", headers=auth).status_code == 204
    assert client.get(f"/api/persons/{pid}", headers=auth).status_code == 404


def test_validation(client, auth, sample):
    for mutate in (
        lambda d: d["personal"].update(full_name="A"),
        lambda d: d["personal"].update(birth_date="2999-01-01"),
        lambda d: d["personal"].update(cpf="111.111.111-11"),
        lambda d: d["medical"].update(blood_type="Z"),
        lambda d: d["medications"].append({"name": ""}),
        lambda d: d.update(campo_inexistente=1),
    ):
        import copy
        d = copy.deepcopy(sample)
        mutate(d)
        assert client.post("/api/persons", json=d, headers=auth).status_code == 422
    ok = {**sample, "personal": {**sample["personal"], "cpf": "529.982.247-25"}}
    assert client.post("/api/persons", json=ok, headers=auth).status_code == 201
    minimal = {"personal": {"full_name": "Fulana de Tal"}}
    assert client.post("/api/persons", json=minimal, headers=auth).json()["status"] == "incompleto"


def test_access_control(client, auth, sample):
    pid = create(client, auth, sample)["id"]
    assert client.post("/api/users", json={"username": "op1", "password": "senha-operador-1"}, headers=auth).status_code == 201
    tok = client.post("/api/auth/login", json={"username": "op1", "password": "senha-operador-1"}).json()["access_token"]
    op = {"Authorization": f"Bearer {tok}"}
    assert client.get(f"/api/persons/{pid}", headers=op).status_code == 404
    assert client.get("/api/persons", headers=op).json()["total"] == 0
    assert client.get("/api/users", headers=op).status_code == 403


def test_generate_qr_decodes_back(client, auth, sample):
    pid = create(client, auth, sample)["id"]
    r = client.post(f"/api/persons/{pid}/generate-qr", json={}, headers=auth).json()
    assert len(r["fragments"]) == 1 and not r["encrypted"] and r["gzip_bytes"] < r["raw_json_bytes"]
    import base64
    png = base64.b64decode(r["fragments"][0]["png_data_url"].split(",")[1])
    payload, _ = q.reassemble(q.decode_qr_image(png))
    assert payload["person"]["name"] == sample["personal"]["full_name"]
    # endpoint complementar
    d = client.post("/api/qr/decode", json={"texts": q.decode_qr_image(png)}, headers=auth).json()
    assert d["payload"] == payload
    assert client.post(f"/api/persons/{pid}/generate-qr", json={"encrypt": True}, headers=auth).status_code == 422


def test_large_payload_flow(client, auth, sample):
    import random
    rnd = random.Random(3)
    sample["medical"]["surgeries"] = ["".join(rnd.choice("abcdefghij klmnop") for _ in range(120)) for _ in range(40)]
    pid = create(client, auth, sample)["id"]
    r = client.post(f"/api/persons/{pid}/generate-qr", json={}, headers=auth)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "payload_too_large"
    ok = client.post(f"/api/persons/{pid}/generate-qr", json={"allow_fragments": True}, headers=auth).json()
    assert len(ok["fragments"]) == r.json()["detail"]["fragments_needed"]


def test_pdf_png_json_exports_and_counters(client, auth, sample):
    pid = create(client, auth, sample)["id"]
    body = {"encrypt": True, "passphrase": "senha-forte-1"}
    pdf = client.post(f"/api/persons/{pid}/generate-pdf", json=body, headers=auth)
    assert pdf.status_code == 200 and pdf.content[:5] == b"%PDF-"
    reader = PdfReader(io.BytesIO(pdf.content))
    text = "\n".join(pg.extract_text() for pg in reader.pages)
    assert len(reader.pages) >= 2 and "José da Conceição Ñandú" in text and "CRIPTOGRAFADO" in text
    png = client.post(f"/api/persons/{pid}/generate-png", json={}, headers=auth)
    assert png.headers["content-type"] == "image/png" and Image.open(io.BytesIO(png.content)).width > 900
    full = client.get(f"/api/persons/{pid}/export-json", headers=auth).json()
    assert full["personal"]["full_name"] == sample["personal"]["full_name"]
    pay = client.get(f"/api/persons/{pid}/export-json?kind=payload", headers=auth).json()
    assert pay["type"] == "medical_id"
    st = client.get("/api/stats/dashboard", headers=auth).json()
    assert st["persons"] == 1 and st["cards"] == 2 and st["qr_codes"] == 2 and len(st["recent"]) == 1


def test_photo_upload_and_delete(client, auth, sample):
    pid = create(client, auth, sample)["id"]
    buf = io.BytesIO()
    Image.new("RGB", (900, 1200), "gray").save(buf, "PNG")
    r = client.post(f"/api/persons/{pid}/photo", files={"file": ("f.png", buf.getvalue(), "image/png")}, headers=auth)
    assert r.status_code == 204
    got = client.get(f"/api/persons/{pid}/photo", headers=auth)
    assert got.status_code == 200 and max(Image.open(io.BytesIO(got.content)).size) <= 600
    assert client.get(f"/api/persons/{pid}", headers=auth).json()["has_photo"] is True
    assert client.post(f"/api/persons/{pid}/photo", files={"file": ("x.png", b"lixo", "image/png")}, headers=auth).status_code == 422
    assert client.post(f"/api/persons/{pid}/generate-pdf", json={}, headers=auth).status_code == 200
    assert client.delete(f"/api/persons/{pid}/photo", headers=auth).status_code == 204
    assert client.get(f"/api/persons/{pid}/photo", headers=auth).status_code == 404


def test_health_plan_sus_and_anamnesis_pdf(client, auth, sample):
    # Cartão SUS com menos de 15 dígitos deve retornar 422
    bad = {**sample, "personal": {**sample["personal"], "sus_card": "12345"}}
    assert client.post("/api/persons", json=bad, headers=auth).status_code == 422

    enriched = {
        **sample,
        "personal": {
            **sample["personal"],
            "health_plan": "Unimed Nacional",
            "health_plan_card": "0012.3456.7890-1",
            "sus_card": "7000 0123 4567 890",
        },
        "medical": {
            **sample["medical"],
            "ongoing_treatments": ["Quimioterapia", "Fisioterapia"],
            "implants": ["Marca-passo cardíaco", "Stent coronariano"],
        },
    }
    pid = create(client, auth, enriched)["id"]

    # Payload padrão inclui plano de saúde, SUS, tratamentos em curso e implantes
    pay = client.get(f"/api/persons/{pid}/export-json?kind=payload", headers=auth).json()
    assert pay["person"]["health_plan"] == "Unimed Nacional"
    assert pay["person"]["health_plan_card"] == "0012.3456.7890-1"
    assert pay["person"]["sus_card"] == "7000 0123 4567 890"
    assert "Marca-passo cardíaco" in pay["medical"]["implants"]
    assert "Quimioterapia" in pay["medical"]["ongoing_treatments"]

    # Privacidade granular: include_health_plan=False omite plano/carteirinha/SUS do QR
    qr_hidden = client.post(
        f"/api/persons/{pid}/generate-qr",
        json={"include_health_plan": False},
        headers=auth,
    )
    assert qr_hidden.status_code == 200
    import base64

    from app.services import qr_service

    png_b64 = qr_hidden.json()["fragments"][0]["png_data_url"].split(",", 1)[1]
    texts = qr_service.decode_qr_image(base64.b64decode(png_b64))
    decoded, _ = qr_service.reassemble(texts)
    assert "health_plan" not in decoded["person"]
    assert "health_plan_card" not in decoded["person"]
    assert "sus_card" not in decoded["person"]
    assert "Marca-passo cardíaco" in decoded["medical"]["implants"]

    # Ficha de anamnese pré-preenchida em PDF A4
    anam = client.post(f"/api/persons/{pid}/generate-anamnesis-pdf", json={}, headers=auth)
    assert anam.status_code == 200
    assert anam.headers["content-type"] == "application/pdf"
    assert "no-store" in anam.headers.get("cache-control", "")
    assert anam.content[:5] == b"%PDF-"
    reader = PdfReader(io.BytesIO(anam.content))
    txt = "\n".join(pg.extract_text() for pg in reader.pages)
    assert "ANAMNESE" in txt.upper()
    assert "Unimed Nacional" in txt
    assert "7000 0123 4567 890" in txt
    assert "Marca-passo" in txt
    assert "Quimioterapia" in txt

    # Sem autenticação => 401
    assert client.post(f"/api/persons/{pid}/generate-anamnesis-pdf", json={}).status_code == 401

    # Anti-IDOR: outro operador não pode emitir anamnese de cadastro de terceiros => 404
    client.post("/api/users", json={"username": "op_anam", "password": "senha-operador-99"}, headers=auth)
    op_tok = client.post(
        "/api/auth/login", json={"username": "op_anam", "password": "senha-operador-99"}
    ).json()["access_token"]
    assert (
        client.post(
            f"/api/persons/{pid}/generate-anamnesis-pdf",
            json={},
            headers={"Authorization": f"Bearer {op_tok}"},
        ).status_code
        == 404
    )

    # Trilha de auditoria LGPD: evento registrado sem nenhum dado clínico ou documento no detail
    audits = client.get("/api/audit", params={"action": "person.generate_anamnesis_pdf"}, headers=auth).json()
    assert audits["total"] == 1
    detail = audits["items"][0]["detail"] or ""
    for forbidden in ("Unimed", "7000", "Marca-passo", "Quimioterapia", sample["personal"]["full_name"]):
        assert forbidden not in detail
