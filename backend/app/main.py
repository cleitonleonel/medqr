import logging
import secrets
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.security import hash_password
from app.database import SessionLocal
from app.models import User
from app.routers import auth, persons, public, qr, stats
from app.services.qr_service import PayloadTooLarge

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("medqr")
metrics_log = logging.getLogger("medqr.metrics")


def ensure_admin() -> None:
    s = get_settings()
    with SessionLocal() as db:
        if db.query(User).count():
            return
        pwd = s.admin_password
        if not pwd:
            if s.environment == "production":
                log.warning("Nenhum usuário e ADMIN_PASSWORD ausente: defina-a para criar o administrador.")
                return
            pwd = secrets.token_urlsafe(12)
            log.warning("Administrador de desenvolvimento criado: %s / %s", s.admin_username, pwd)
        db.add(User(username=s.admin_username, password_hash=hash_password(pwd), role="admin"))
        db.commit()


@asynccontextmanager
async def lifespan(_: FastAPI):
    Path(get_settings().upload_dir).mkdir(parents=True, exist_ok=True)
    try:
        ensure_admin()
    except Exception:  # tabelas ainda não migradas
        log.exception("Não foi possível garantir o administrador. Rode `alembic upgrade head`.")
    yield


settings = get_settings()
_is_prod = settings.environment == "production"
app = FastAPI(
    title="MedQR API",
    version="1.0.0",
    lifespan=lifespan,
    docs_url=None if _is_prod else "/docs",
    redoc_url=None if _is_prod else "/redoc",
    openapi_url=None if _is_prod else "/openapi.json",
    description="Cadastro e identificação médica com QR Code autossuficiente (offline).",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["Content-Disposition"],
)
for r in (auth.router, persons.router, public.router, qr.router, stats.router):
    app.include_router(r)


@app.middleware("http")
async def request_timing_middleware(request: Request, call_next):
    """Observabilidade estruturada (latência e status) sem registrar conteúdo médico ou query params."""
    t0 = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
    path = request.url.path
    if path.startswith("/api/") and (elapsed_ms >= 250 or response.status_code >= 400 or "generate-" in path):
        metrics_log.info("method=%s path=%s status=%d duration_ms=%.1f", request.method, path, response.status_code, elapsed_ms)
    return response


@app.exception_handler(PayloadTooLarge)
async def too_large(_: Request, exc: PayloadTooLarge):
    return JSONResponse(status_code=409, content={"detail": {
        "code": "payload_too_large", "chars": exc.chars, "max_chars": exc.max_chars,
        "fragments_needed": exc.fragments_needed,
        "message": "Os dados excedem a capacidade segura de um QR Code. Gere múltiplos QR Codes numerados."}})


@app.exception_handler(ValueError)
async def value_error_handler(_: Request, exc: ValueError):
    return JSONResponse(status_code=422, content={"detail": str(exc)})


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, _: Exception):
    log.exception("Erro interno não tratado em %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Erro interno inesperado."})


@app.get("/api/health", tags=["health"])
def health():
    from sqlalchemy import text

    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
        return {"status": "ok", "database": "ok"}
    except Exception:
        log.exception("Falha na verificação de saúde do banco de dados.")
        return JSONResponse(status_code=503, content={"status": "degraded", "database": "error"})
