from app.services.signature_service import (
    generate_ed25519_keypair,
    sign_payload,
    verify_payload_signature,
)


def test_ed25519_sign_verify_and_tamper_detection():
    priv, pub = generate_ed25519_keypair()
    payload = {
        "version": 1,
        "type": "medical_id",
        "person": {"name": "Maria Clara", "blood_type": "O-"},
        "medical": {"drug_allergies": ["Dipirona"]},
    }
    assert verify_payload_signature(payload, pub) == "unsigned"

    signed = sign_payload(payload, priv_b64u=priv, kid="v1")
    assert "_sig" in signed
    assert verify_payload_signature(signed, pub) == "verified"

    # Adulteração de 1 campo deve invalidar a assinatura imediatamente
    tampered = dict(signed)
    tampered["person"] = {"name": "Maria Clara", "blood_type": "AB+"}
    assert verify_payload_signature(tampered, pub) == "invalid"


def test_jwt_session_revocation_and_health_check(client, auth):
    # Health check valida banco real
    h = client.get("/api/health")
    assert h.status_code == 200
    assert h.json() == {"status": "ok", "database": "ok"}

    # Endpoint público da chave de assinatura responde sem autenticação
    sk = client.get("/api/public/signing-key")
    assert sk.status_code == 200
    assert sk.json()["alg"] == "Ed25519"

    # Cria operador e faz login
    client.post(
        "/api/users",
        json={"username": "op.revoke", "password": "SenhaInicial123!", "role": "operator"},
        headers=auth,
    )
    tok = client.post("/api/auth/login", json={"username": "op.revoke", "password": "SenhaInicial123!"}).json()["access_token"]
    op_h = {"Authorization": f"Bearer {tok}"}
    assert client.get("/api/auth/me", headers=op_h).status_code == 200

    # Logout global revoga o token imediatamente (token_version++)
    assert client.post("/api/auth/logout-all", headers=op_h).status_code == 204
    assert client.get("/api/auth/me", headers=op_h).status_code == 401
