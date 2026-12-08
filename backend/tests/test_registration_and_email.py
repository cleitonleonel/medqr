from unittest.mock import MagicMock, patch

from app.routers import auth as auth_router
from app.services.email_service import build_welcome_email


def test_welcome_email_includes_ptbr_copy_and_inline_tutorial_gif():
    msg = build_welcome_email(
        to_email="dra.clara@exemplo.com",
        full_name="Dra. Clara <Cardio>",
        username="dra.clara",
        app_url="https://medqr.isolutionstech.com.br",
    )
    assert msg["To"] == "dra.clara@exemplo.com"
    assert "Bem-vindo" in msg["Subject"]
    raw = msg.as_string()
    assert "Dra. Clara &lt;Cardio&gt;" in raw
    assert "https://medqr.isolutionstech.com.br/login" in raw
    assert "tutorial-medqr.gif" in raw
    assert "image/gif" in raw


def test_public_registration_approval_and_rejection_flow(client, auth):
    auth_router._register_attempts.clear()

    # 1. Solicitação pública de cadastro
    r = client.post(
        "/api/auth/register",
        json={
            "full_name": "Dra. Ana Paula",
            "email": "ana.paula@clinica.com",
            "username": "dra.ana",
            "password": "SenhaForte12345!",
        },
    )
    assert r.status_code == 201
    assert r.json()["approval_status"] == "pending"

    # Duplicado retorna 409
    dup = client.post(
        "/api/auth/register",
        json={
            "full_name": "Outra Ana",
            "email": "ana.paula@clinica.com",
            "username": "outra.ana",
            "password": "SenhaForte12345!",
        },
    )
    assert dup.status_code == 409

    # 2. Login bloqueado enquanto pendente (403)
    pending_login = client.post("/api/auth/login", json={"username": "dra.ana", "password": "SenhaForte12345!"})
    assert pending_login.status_code == 403
    assert "aguardando aprovação" in pending_login.json()["detail"].lower()

    # 3. Admin lista usuários e encontra a solicitação pendente
    users = client.get("/api/users", headers=auth).json()
    pending_u = next(u for u in users if u["username"] == "dra.ana")
    assert pending_u["approval_status"] == "pending"
    assert pending_u["is_active"] is False
    assert pending_u["email"] == "ana.paula@clinica.com"

    # 4. Admin aprova com SMTP mockado -> envia boas-vindas e libera login
    mock_smtp = MagicMock()
    with (
        patch("app.services.email_service.smtp_configured", return_value=True),
        patch("app.services.email_service.smtplib.SMTP", return_value=mock_smtp),
    ):
        mock_smtp.__enter__.return_value = mock_smtp
        approved = client.post(f"/api/users/{pending_u['id']}/approve", headers=auth)
    assert approved.status_code == 200
    assert approved.json()["user"]["approval_status"] == "approved"
    assert approved.json()["user"]["is_active"] is True
    assert approved.json()["email_sent"] is True
    assert mock_smtp.send_message.called

    # Agora o usuário consegue logar normalmente
    ok_login = client.post("/api/auth/login", json={"username": "dra.ana", "password": "SenhaForte12345!"})
    assert ok_login.status_code == 200
    op_headers = {"Authorization": f"Bearer {ok_login.json()['access_token']}"}

    # 5. Segunda solicitação para testar recusa + RBAC
    r2 = client.post(
        "/api/auth/register",
        json={
            "full_name": "Carlos Teste",
            "email": "carlos@exemplo.com",
            "username": "carlos.teste",
            "password": "SenhaForte12345!",
        },
    )
    assert r2.status_code == 201
    users2 = client.get("/api/users", headers=auth).json()
    u2 = next(u for u in users2 if u["username"] == "carlos.teste")

    # Operador não pode aprovar nem recusar (403)
    assert client.post(f"/api/users/{u2['id']}/approve", headers=op_headers).status_code == 403
    assert client.post(f"/api/users/{u2['id']}/reject", headers=op_headers).status_code == 403

    # Admin recusa
    rej = client.post(f"/api/users/{u2['id']}/reject", headers=auth)
    assert rej.status_code == 200
    assert rej.json()["approval_status"] == "rejected"
    assert rej.json()["is_active"] is False

    # Login recusado permanece bloqueado
    rej_login = client.post("/api/auth/login", json={"username": "carlos.teste", "password": "SenhaForte12345!"})
    assert rej_login.status_code == 403

    # 6. Exclusão permanente de usuário: operador não pode (403), admin não pode se auto-excluir (400), admin exclui outro (204)
    assert client.delete(f"/api/users/{u2['id']}", headers=op_headers).status_code == 403
    me_admin = client.get("/api/auth/me", headers=auth).json()
    assert client.delete(f"/api/users/{me_admin['id']}", headers=auth).status_code == 400
    assert client.delete(f"/api/users/{u2['id']}", headers=auth).status_code == 204
    remaining = [u["username"] for u in client.get("/api/users", headers=auth).json()]
    assert "carlos.teste" not in remaining
