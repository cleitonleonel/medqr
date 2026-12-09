"""Registro de trilha de auditoria LGPD (sempre sem dados médicos sensíveis)."""
from fastapi import Request
from sqlalchemy.orm import Session

from app.models import AuditLog, User
from app.utils.net import get_client_ip


def record_audit(
    db: Session,
    action: str,
    target_type: str,
    *,
    user: User | None = None,
    username: str | None = None,
    target_id: int | str | None = None,
    request: Request | None = None,
    detail: str | None = None,
) -> AuditLog:
    entry = AuditLog(
        user_id=user.id if user else None,
        username=(user.username if user else (username or "anonymous"))[:64],
        action=action[:48],
        target_type=target_type[:32],
        target_id=str(target_id)[:64] if target_id is not None else None,
        ip=(get_client_ip(request) if request else None),
        detail=detail[:200] if detail else None,
    )
    db.add(entry)
    return entry
