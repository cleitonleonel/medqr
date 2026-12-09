import re
import secrets
import time
from collections import defaultdict
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import create_access_token, hash_password, verify_password
from app.database import get_db
from app.models import AuditLog, Person, User
from app.schemas.auth import (
    AuditLogList,
    AuditLogOut,
    ChangePasswordRequest,
    GoogleLoginOut,
    GoogleLoginRequest,
    LoginRequest,
    RegisterOut,
    RegisterRequest,
    TokenOut,
    UserApprovalOut,
    UserCreate,
    UserOut,
    UserUpdate,
)
from app.services.audit_service import record_audit
from app.services.email_service import send_welcome_email
from app.services.google_auth import GoogleAuthError, verify_google_id_token
from app.utils.deps import get_current_user, require_admin
from app.utils.net import get_client_ip

router = APIRouter(prefix="/api", tags=["auth"])
_failures: dict[str, list[float]] = defaultdict(list)
_ip_failures: dict[str, list[float]] = defaultdict(list)
_register_attempts: dict[str, list[float]] = defaultdict(list)
_last_prune: float = 0.0
_DUMMY_HASH = hash_password("dummy-password-for-timing")


def _client_ip(request: Request) -> str:
    return get_client_ip(request)


def _throttle_key(request: Request, username: str) -> str:
    return f"{_client_ip(request)}|{username.lower()}"


def _prune_store(store: dict[str, list[float]], now: float, window: int) -> None:
    expired = [k for k, vals in store.items() if not [t for t in vals if now - t < window]]
    for k in expired:
        store.pop(k, None)


def _maybe_prune(now: float, window: int) -> None:
    global _last_prune
    if now - _last_prune < 60:
        return
    _last_prune = now
    _prune_store(_failures, now, window)
    _prune_store(_ip_failures, now, window)


@router.post("/auth/login", response_model=TokenOut)
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)):
    s = get_settings()
    ip = _client_ip(request)
    key = _throttle_key(request, body.username)
    now = time.time()
    _maybe_prune(now, s.login_window_seconds)

    _failures[key] = [t for t in _failures[key] if now - t < s.login_window_seconds]
    _ip_failures[ip] = [t for t in _ip_failures[ip] if now - t < s.login_window_seconds]
    if len(_failures[key]) >= s.login_max_failures or len(_ip_failures[ip]) >= s.login_max_failures * 4:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Muitas tentativas. Aguarde alguns minutos.")

    user = db.query(User).filter(User.username == body.username).first()
    ok = verify_password(body.password, user.password_hash if user else _DUMMY_HASH)
    if user and ok and not user.is_active:
        if user.approval_status == "pending":
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Seu cadastro está aguardando aprovação do administrador. Você receberá um e-mail quando for liberado.",
            )
        if user.approval_status == "rejected":
            raise HTTPException(
                status.HTTP_403_FORBIDDEN,
                "Sua solicitação de acesso não foi aprovada.",
            )
    if not (user and ok and user.is_active):
        _failures[key].append(now)
        _ip_failures[ip].append(now)
        record_audit(db, "auth.login_failed", "auth", username=body.username, request=request)
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Usuário ou senha inválidos.")

    _failures.pop(key, None)
    record_audit(db, "auth.login", "auth", user=user, request=request)
    db.commit()
    return TokenOut(access_token=create_access_token(user.username, user.role, user.token_version))


@router.post("/auth/register", response_model=RegisterOut, status_code=201)
def register(body: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    s = get_settings()
    ip = _client_ip(request)
    now = time.time()
    _register_attempts[ip] = [t for t in _register_attempts[ip] if now - t < s.login_window_seconds]
    if len(_register_attempts[ip]) >= s.login_max_failures:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Muitas solicitações. Aguarde alguns minutos.")
    _register_attempts[ip].append(now)

    uname = body.username.strip()
    if db.query(User).filter(User.username == uname).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "Este nome de usuário já está em uso.")
    if db.query(User).filter(User.email == body.email).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "Este e-mail já possui uma solicitação ou conta cadastrada.")

    u = User(
        username=uname,
        full_name=body.full_name,
        email=body.email,
        password_hash=hash_password(body.password),
        role="operator",
        is_active=False,
        approval_status="pending",
    )
    db.add(u)
    db.flush()
    record_audit(
        db,
        "user.register",
        "user",
        username=uname,
        target_id=u.id,
        request=request,
        detail="approval_status=pending",
    )
    db.commit()
    return RegisterOut(
        message="Solicitação enviada! Assim que um administrador aprovar, você receberá um e-mail de boas-vindas.",
        username=u.username,
        approval_status=u.approval_status,
    )


def _unique_username_from_email(db: Session, email: str) -> str:
    local = re.sub(r"[^A-Za-z0-9_.-]+", ".", email.split("@", 1)[0]).strip(".-") or "usuario"
    base = local[:48]
    if len(base) < 3:
        base = f"user.{base}"
    candidate = base
    n = 2
    while db.query(User).filter(User.username == candidate).first():
        candidate = f"{base[:56]}.{n}"
        n += 1
    return candidate


@router.post("/auth/google", response_model=GoogleLoginOut)
def login_with_google(body: GoogleLoginRequest, request: Request, db: Session = Depends(get_db)):
    s = get_settings()
    if not s.google_client_id or not s.google_client_id.strip():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Login com Google não está configurado.")
    try:
        claims = verify_google_id_token(body.credential, s.google_client_id.strip())
    except GoogleAuthError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, str(exc)) from exc

    email = str(claims["email"]).strip().lower()
    full_name = str(claims.get("name") or "").strip()[:120] or None

    user = db.query(User).filter(User.email == email).first()
    if user:
        if user.is_active and user.approval_status == "approved":
            record_audit(db, "auth.login_google", "auth", user=user, request=request)
            db.commit()
            return GoogleLoginOut(
                status="ok",
                access_token=create_access_token(user.username, user.role, user.token_version),
            )
        if user.approval_status == "pending":
            return GoogleLoginOut(
                status="pending",
                message="Seu cadastro com Google está aguardando aprovação do administrador. Você receberá um e-mail assim que for liberado.",
            )
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Sua conta não está ativa ou não foi aprovada.")

    uname = _unique_username_from_email(db, email)
    auto = bool(s.google_auto_approve)
    user = User(
        username=uname,
        full_name=full_name,
        email=email,
        password_hash=hash_password(secrets.token_urlsafe(32)),
        role="operator",
        is_active=auto,
        approval_status="approved" if auto else "pending",
    )
    db.add(user)
    db.flush()
    record_audit(
        db,
        "user.register_google",
        "user",
        username=uname,
        target_id=user.id,
        request=request,
        detail=f"approval_status={user.approval_status}",
    )
    db.commit()
    db.refresh(user)

    if auto:
        send_welcome_email(to_email=email, full_name=full_name, username=uname)
        return GoogleLoginOut(
            status="ok",
            access_token=create_access_token(user.username, user.role, user.token_version),
        )
    return GoogleLoginOut(
        status="pending",
        message="Solicitação recebida via Google! Assim que um administrador aprovar, você receberá um e-mail de boas-vindas.",
    )


@router.get("/auth/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.post("/auth/change-password", status_code=204)
def change_password(
    body: ChangePasswordRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Senha atual incorreta.")
    user.password_hash = hash_password(body.new_password)
    user.token_version += 1
    record_audit(db, "auth.change_password", "user", user=user, target_id=user.id, request=request)
    db.commit()


@router.post("/auth/logout-all", status_code=204)
def logout_all_sessions(
    request: Request,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revoga todas as sessões JWT ativas do usuário autenticado."""
    user.token_version += 1
    record_audit(db, "auth.logout_all", "user", user=user, target_id=user.id, request=request)
    db.commit()


@router.get("/users", response_model=list[UserOut])
def list_users(_: User = Depends(require_admin), db: Session = Depends(get_db)):
    return db.query(User).order_by(User.id).all()


@router.post("/users", response_model=UserOut, status_code=201)
def create_user(
    body: UserCreate,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    if db.query(User).filter(User.username == body.username).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "Nome de usuário já existe.")
    u = User(username=body.username, password_hash=hash_password(body.password), role=body.role)
    db.add(u)
    db.flush()
    record_audit(
        db,
        "user.create",
        "user",
        user=admin,
        target_id=u.id,
        request=request,
        detail=f"username={u.username} role={u.role}",
    )
    db.commit()
    return u


@router.patch("/users/{uid}", response_model=UserOut)
def update_user(
    uid: int,
    body: UserUpdate,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuário não encontrado.")
    if u.id == admin.id:
        if body.is_active is False:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Não é possível desativar o próprio usuário.")
        if body.role is not None and body.role != "admin":
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Não é possível remover o próprio perfil de administrador.")

    changes: list[str] = []
    if body.role is not None and body.role != u.role:
        u.role = body.role
        changes.append(f"role={body.role}")
    if body.is_active is not None and body.is_active != u.is_active:
        u.is_active = body.is_active
        changes.append(f"is_active={body.is_active}")
    if body.password is not None:
        u.password_hash = hash_password(body.password)
        changes.append("password_reset")

    if changes:
        u.token_version += 1
        record_audit(
            db,
            "user.update",
            "user",
            user=admin,
            target_id=u.id,
            request=request,
            detail=" ".join(changes),
        )
        db.commit()
    return u


@router.post("/users/{uid}/approve", response_model=UserApprovalOut)
def approve_user(
    uid: int,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuário não encontrado.")
    u.approval_status = "approved"
    u.is_active = True
    email_sent = send_welcome_email(to_email=u.email or "", full_name=u.full_name, username=u.username)
    record_audit(
        db,
        "user.approve",
        "user",
        user=admin,
        target_id=u.id,
        request=request,
        detail=f"username={u.username} email_sent={email_sent}",
    )
    db.commit()
    db.refresh(u)
    return UserApprovalOut(user=UserOut.model_validate(u), email_sent=email_sent)


@router.post("/users/{uid}/reject", response_model=UserOut)
def reject_user(
    uid: int,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuário não encontrado.")
    if u.id == admin.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Não é possível recusar o próprio usuário.")
    u.approval_status = "rejected"
    u.is_active = False
    record_audit(
        db,
        "user.reject",
        "user",
        user=admin,
        target_id=u.id,
        request=request,
        detail=f"username={u.username}",
    )
    db.commit()
    db.refresh(u)
    return u


@router.delete("/users/{uid}", status_code=204)
def delete_user(
    uid: int,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    u = db.get(User, uid)
    if not u:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Usuário não encontrado.")
    if u.id == admin.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Não é possível excluir o próprio usuário.")

    # Remove fotos de pessoas pertencentes a este usuário (anti-path-traversal confinado a UPLOAD_DIR)
    upload_root = Path(get_settings().upload_dir).resolve()
    owned = db.query(Person).filter(Person.owner_id == u.id).all()
    for person in owned:
        if person.photo_path:
            candidate = (upload_root / Path(person.photo_path).name).resolve()
            if candidate.parent == upload_root and candidate.is_file():
                candidate.unlink(missing_ok=True)

    uname = u.username
    removed_persons = len(owned)
    db.delete(u)
    record_audit(
        db,
        "user.delete",
        "user",
        user=admin,
        target_id=uid,
        request=request,
        detail=f"username={uname} persons_removed={removed_persons}",
    )
    db.commit()


@router.get("/audit", response_model=AuditLogList)
def list_audit_logs(
    action: str | None = Query(None, max_length=48),
    username: str | None = Query(None, max_length=64),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    qs = db.query(AuditLog)
    if action:
        qs = qs.filter(AuditLog.action == action)
    if username:
        qs = qs.filter(AuditLog.username == username)
    total = qs.count()
    rows = qs.order_by(AuditLog.id.desc()).offset(skip).limit(limit).all()
    return AuditLogList(items=[AuditLogOut.model_validate(r) for r in rows], total=total)
