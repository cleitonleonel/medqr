"""Validação criptográfica de ID Tokens do Google Identity Services (JWKS RS256)."""
from __future__ import annotations

import jwt

GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs"
_jwks_client = jwt.PyJWKClient(GOOGLE_JWKS_URL, cache_keys=True, lifespan=3600)


class GoogleAuthError(ValueError):
    """Token do Google inválido, expirado ou com e-mail não verificado."""


def verify_google_id_token(id_token: str, client_id: str) -> dict:
    """Valida assinatura RS256, audiência (client_id), emissor e e-mail verificado."""
    try:
        signing_key = _jwks_client.get_signing_key_from_jwt(id_token)
        claims = jwt.decode(
            id_token,
            signing_key.key,
            algorithms=["RS256"],
            audience=client_id,
            options={"require": ["exp", "iss", "sub", "email"]},
        )
    except Exception as exc:
        raise GoogleAuthError("Token do Google inválido ou expirado.") from exc

    if claims.get("iss") not in ("https://accounts.google.com", "accounts.google.com"):
        raise GoogleAuthError("Emissor do token inválido.")
    if not claims.get("email_verified"):
        raise GoogleAuthError("A conta Google precisa ter o e-mail verificado.")
    return claims
