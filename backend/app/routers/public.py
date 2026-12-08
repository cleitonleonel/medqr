"""Endpoint público somente leitura para o modo híbrido opcional (token revogável) e chave pública Ed25519."""
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database import get_db
from app.models import Person
from app.services import qr_service
from app.services.signature_service import public_key_from_private

router = APIRouter(prefix="/api/public", tags=["public"])


@router.get("/auth-config")
def get_auth_config():
    """Informa ao frontend quais provedores públicos de autenticação estão ativos."""
    s = get_settings()
    cid = (s.google_client_id or "").strip() or None
    return {"google_enabled": bool(cid), "google_client_id": cid}


@router.get("/signing-key")
def get_signing_key():
    """Retorna a chave pública Ed25519 do emissor para verificação offline de autenticidade."""
    s = get_settings()
    if not s.signing_private_key or not s.signing_private_key.strip():
        return {"enabled": False, "alg": "Ed25519", "kid": s.signing_key_id, "public_key": None}
    return {
        "enabled": True,
        "alg": "Ed25519",
        "kid": s.signing_key_id,
        "public_key": public_key_from_private(s.signing_private_key),
    }


@router.get("/p/{token}")
def get_public_profile(token: str, response: Response, db: Session = Depends(get_db)):
    if not token or len(token) < 16 or len(token) > 64:
        raise HTTPException(404, "Perfil não encontrado.")
    p = (
        db.query(Person)
        .filter(Person.public_enabled.is_(True), Person.public_token == token)
        .first()
    )
    if not p:
        raise HTTPException(404, "Perfil não encontrado ou desativado.")
    # Mesma minimização LGPD do QR offline: CPF, endereço e foto NUNCA são expostos.
    response.headers["Cache-Control"] = "no-store"
    return {
        "payload": qr_service.build_payload(p.data),
        "updated_at": p.updated_at.isoformat(),
    }
