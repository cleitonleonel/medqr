"""Endpoint público somente leitura para o modo híbrido opcional (token revogável)."""
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Person
from app.services import qr_service

router = APIRouter(prefix="/api/public", tags=["public"])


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
