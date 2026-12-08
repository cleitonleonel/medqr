from unittest.mock import patch

from app.core.config import get_settings


def test_google_login_pending_approval_then_approved(client, auth, monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "test-client-id.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_AUTO_APPROVE", "false")
    get_settings.cache_clear()
    try:
        # 1. Frontend descobre que Google Login está ativo
        cfg = client.get("/api/public/auth-config")
        assert cfg.status_code == 200
        assert cfg.json() == {"google_enabled": True, "google_client_id": "test-client-id.apps.googleusercontent.com"}

        fake_claims = {
            "sub": "google-sub-123",
            "email": "paciente.google@gmail.com",
            "email_verified": True,
            "name": "Paciente Google",
        }
        # 2. Primeiro acesso com Google cria conta pendente (aguardando aprovação)
        with patch("app.routers.auth.verify_google_id_token", return_value=fake_claims):
            r1 = client.post("/api/auth/google", json={"credential": "x" * 40})
        assert r1.status_code == 200
        assert r1.json()["status"] == "pending"
        assert r1.json()["access_token"] is None

        # 3. Admin encontra na lista e aprova
        users = client.get("/api/users", headers=auth).json()
        u = next(x for x in users if x["email"] == "paciente.google@gmail.com")
        assert u["approval_status"] == "pending"
        assert u["is_active"] is False

        ap = client.post(f"/api/users/{u['id']}/approve", headers=auth)
        assert ap.status_code == 200
        assert ap.json()["user"]["is_active"] is True

        # 4. Novo clique em "Entrar com Google" libera JWT imediatamente
        with patch("app.routers.auth.verify_google_id_token", return_value=fake_claims):
            r2 = client.post("/api/auth/google", json={"credential": "x" * 40})
        assert r2.status_code == 200
        assert r2.json()["status"] == "ok"
        tok = r2.json()["access_token"]
        assert tok
        me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok}"})
        assert me.status_code == 200
        assert me.json()["email"] == "paciente.google@gmail.com"
    finally:
        get_settings.cache_clear()
