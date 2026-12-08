#!/usr/bin/env python3
"""Utilitário de linha de comando estilo Django para gerenciamento do MedQR.

Comandos disponíveis:
    poetry run python manage.py migrate
    poetry run python manage.py makemigrations [-n NOME]
    poetry run python manage.py showmigrations
    poetry run python manage.py create_admin [--username USER] [--password PASS]
    poetry run python manage.py generate-keys
    poetry run python manage.py runserver [--host 127.0.0.1] [--port 8000] [--no-reload]
    poetry run python manage.py dev [--port 8000]
    poetry run python manage.py test [--backend-only | --frontend-only]
    poetry run python manage.py visual-qa [--screenshots] [--out-dir DIR]
    python3 manage.py create_backup [--mode docker|sqlite] [--dir DIR] [--keep-days 14]
    python3 manage.py list_backups [--dir DIR]
    python3 manage.py restore_backup [ARQUIVO] [--mode docker|sqlite] [--dir DIR]
"""

from __future__ import annotations

import argparse
import getpass
import gzip
import os
import secrets
import shutil
import signal
import smtplib
import socket
import subprocess
import sys
import time
from datetime import datetime
from email.message import EmailMessage
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = ROOT_DIR / "backend"
FRONTEND_DIR = ROOT_DIR / "frontend"

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


def _load_env() -> None:
    """Carrega backend/.env (ou .env da raiz) e garante cwd=backend/ para caminhos SQLite relativos."""
    from dotenv import load_dotenv

    os.chdir(BACKEND_DIR)
    for candidate in (BACKEND_DIR / ".env", ROOT_DIR / ".env"):
        if candidate.is_file():
            load_dotenv(candidate, override=False)
            break


def _alembic_config():
    from alembic.config import Config

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    return cfg


def cmd_migrate(_args: argparse.Namespace) -> int:
    from alembic import command

    _load_env()
    print("Aplicando migrações Alembic (upgrade head)...")
    command.upgrade(_alembic_config(), "head")
    print("Migrações aplicadas com sucesso.")
    return 0


def cmd_makemigrations(args: argparse.Namespace) -> int:
    from alembic import command

    _load_env()
    name = args.name or "auto"
    command.revision(_alembic_config(), message=name, autogenerate=True)
    return 0


def cmd_showmigrations(_args: argparse.Namespace) -> int:
    from alembic import command

    _load_env()
    print("=== Versão atual no banco ===")
    command.current(_alembic_config(), verbose=True)
    print("\n=== Histórico de migrações ===")
    command.history(_alembic_config())
    return 0


def cmd_create_admin(args: argparse.Namespace) -> int:
    _load_env()
    from app.core.security import hash_password
    from app.database import SessionLocal
    from app.models import User

    username = args.username or input("Username [admin]: ").strip() or "admin"
    password = args.password
    if not password:
        pwd1 = getpass.getpass("Password (mín. 10 chars): ")
        pwd2 = getpass.getpass("Password (novamente): ")
        if pwd1 != pwd2:
            print("Erro: as senhas não conferem.", file=sys.stderr)
            return 1
        password = pwd1

    if len(password) < 10:
        print("Erro: a senha deve ter no mínimo 10 caracteres.", file=sys.stderr)
        return 1

    with SessionLocal() as db:
        user = db.query(User).filter(User.username == username).first()
        if user:
            user.password_hash = hash_password(password)
            user.role = "admin"
            user.is_active = True
            action = "atualizado"
        else:
            user = User(username=username, password_hash=hash_password(password), role="admin", is_active=True)
            db.add(user)
            action = "criado"
        db.commit()
    print(f"Administrador '{username}' {action} com sucesso.")
    return 0


def cmd_generate_keys(_args: argparse.Namespace) -> int:
    """Gera chaves fortes aleatórias para o .env."""
    print(f"SECRET_KEY={secrets.token_urlsafe(48)}")
    print(f"POSTGRES_PASSWORD={secrets.token_urlsafe(24)}")
    return 0


def _ensure_dev_env() -> None:
    """Garante backend/.env mínimo para desenvolvimento local se ainda não existir."""
    env_file = BACKEND_DIR / ".env"
    if env_file.exists():
        return
    env_file.write_text(
        "ENVIRONMENT=development\n"
        "DATABASE_URL=sqlite:///./medqr.db\n"
        f"SECRET_KEY={secrets.token_urlsafe(48)}\n"
        "ADMIN_USERNAME=admin\n"
        "ADMIN_PASSWORD=admin-dev-123\n"
        "CORS_ORIGINS=http://localhost:5173\n",
        encoding="utf-8",
    )
    print(f"Arquivo criado para desenvolvimento: {env_file.relative_to(ROOT_DIR)} (admin / admin-dev-123)")


def cmd_runserver(args: argparse.Namespace) -> int:
    _ensure_dev_env()
    cmd_migrate(args)
    cmd = [
        sys.executable,
        "-m",
        "uvicorn",
        "app.main:app",
        "--host",
        args.host,
        "--port",
        str(args.port),
    ]
    if not args.no_reload:
        cmd.append("--reload")
    print(f"Subindo MedQR API em http://{args.host}:{args.port} (docs: /docs)")
    return subprocess.call(cmd, cwd=BACKEND_DIR)


def _pick_free_port(preferred: int, host: str = "127.0.0.1") -> int:
    """Retorna a porta preferida se livre, ou busca a próxima porta disponível."""
    for port in range(preferred, preferred + 50):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex((host, port)) != 0:
                return port
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind((host, 0))
        return int(s.getsockname()[1])


def cmd_dev(args: argparse.Namespace) -> int:
    """Sobe backend (FastAPI) e frontend (Vite) simultaneamente para testes locais."""
    _ensure_dev_env()
    cmd_migrate(args)
    npm = shutil.which("npm")
    if not npm:
        print("Erro: 'npm' não encontrado no PATH.", file=sys.stderr)
        return 1

    port = _pick_free_port(args.port)
    if port != args.port:
        print(f"Aviso: porta {args.port} já está em uso; usando a porta {port} para a API do MedQR.")

    env = os.environ.copy()
    env["VITE_PROXY_TARGET"] = f"http://127.0.0.1:{port}"

    back = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app", "--reload", "--host", "127.0.0.1", "--port", str(port)],
        cwd=BACKEND_DIR,
    )
    front = subprocess.Popen([npm, "run", "dev"], cwd=FRONTEND_DIR, env=env)
    print(f"\nMedQR em execução:\n  Frontend: http://localhost:5173\n  Backend:  http://127.0.0.1:{port}/docs\n  (Ctrl+C para encerrar ambos)\n")

    def _shutdown(*_a):
        for p in (front, back):
            if p.poll() is None:
                p.terminate()

    signal.signal(signal.SIGINT, _shutdown)
    signal.signal(signal.SIGTERM, _shutdown)

    try:
        while back.poll() is None and front.poll() is None:
            try:
                back.wait(timeout=1)
            except subprocess.TimeoutExpired:
                continue
    except KeyboardInterrupt:
        _shutdown()
    finally:
        _shutdown()
        for p in (front, back):
            try:
                p.wait(timeout=5)
            except subprocess.TimeoutExpired:
                p.kill()
    return 0


def cmd_test(args: argparse.Namespace) -> int:
    """Executa o gate completo de qualidade (ruff, AppSec, pytest, vitest, typecheck)."""
    steps: list[tuple[str, list[str], Path]] = []
    if not args.frontend_only:
        steps.extend([
            ("Ruff lint", [sys.executable, "-m", "ruff", "check", "--no-cache", "backend", "manage.py"], ROOT_DIR),
            ("Auditoria AppSec", [sys.executable, "backend/tools/security_audit.py"], ROOT_DIR),
            ("Pytest (SQLite limpo)", [sys.executable, "-m", "pytest", "-q"], ROOT_DIR),
        ])
    if not args.backend_only:
        npm = shutil.which("npm") or "npm"
        steps.extend([
            ("Vitest (Frontend)", [npm, "test"], FRONTEND_DIR),
            ("Typecheck (TypeScript)", [npm, "run", "typecheck"], FRONTEND_DIR),
        ])

    for label, cmd, cwd in steps:
        print(f"\n==> {label}")
        rc = subprocess.call(cmd, cwd=cwd)
        if rc != 0:
            print(f"❌ Falha em: {label}", file=sys.stderr)
            return rc
    print("\n✅ Todas as verificações passaram.")
    return 0


def _fmt_size(n: int) -> str:
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return f"{n:.1f} {unit}" if unit != "B" else f"{n} B"
        n /= 1024
    return f"{n} B"


def _list_backup_files(backup_dir: Path) -> list[Path]:
    if not backup_dir.is_dir():
        return []
    return sorted(
        [p for p in backup_dir.iterdir() if p.is_file() and p.name.startswith("medqr-") and (".sql.gz" in p.name or ".db.gz" in p.name)],
        reverse=True,
    )


def _create_backup(backup_dir: Path, mode: str, keep_days: int, suffix: str = "") -> Path:
    backup_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
    key_file = Path.home() / ".medqr_backup_key"

    if mode == "sqlite":
        db_file = BACKEND_DIR / "medqr.db"
        if not db_file.is_file():
            raise FileNotFoundError(f"Banco SQLite não encontrado em {db_file}")
        out_file = backup_dir / f"medqr-{stamp}{suffix}.db.gz"
        print("⏳ Gerando backup do SQLite local...")
        with db_file.open("rb") as src, gzip.open(out_file, "wb", compresslevel=9) as dst:
            shutil.copyfileobj(src, dst)
    else:
        out_file = backup_dir / f"medqr-{stamp}{suffix}.sql.gz"
        print("⏳ Gerando backup do PostgreSQL (Docker Compose)...")
        proc = subprocess.run(
            ["docker", "compose", "exec", "-T", "db", "pg_dump", "-U", "medqr", "--clean", "--if-exists", "medqr"],
            cwd=ROOT_DIR,
            capture_output=True,
            check=False,
        )
        if proc.returncode != 0:
            raise RuntimeError(proc.stderr.decode("utf-8", errors="replace").strip() or "Falha ao executar pg_dump.")
        with gzip.open(out_file, "wb", compresslevel=9) as dst:
            dst.write(proc.stdout)

    if key_file.is_file() and shutil.which("openssl"):
        enc_file = Path(f"{out_file}.enc")
        res = subprocess.run(
            ["openssl", "enc", "-aes-256-cbc", "-pbkdf2", "-salt", "-in", str(out_file), "-out", str(enc_file), "-pass", f"file:{key_file}"],
            check=False,
        )
        if res.returncode == 0:
            out_file.unlink(missing_ok=True)
            out_file = enc_file

    print(f"✅ Backup salvo em: {out_file} ({_fmt_size(out_file.stat().st_size)})")

    if keep_days > 0:
        cutoff = time.time() - (keep_days * 86400)
        for old in _list_backup_files(backup_dir):
            if old != out_file and old.stat().st_mtime < cutoff:
                old.unlink(missing_ok=True)
    return out_file


def _read_env_map() -> dict[str, str]:
    """Lê variáveis do .env da raiz (ou backend/.env) sem exigir pacotes externos."""
    env = dict(os.environ)
    for candidate in (ROOT_DIR / ".env", BACKEND_DIR / ".env"):
        if not candidate.is_file():
            continue
        for raw in candidate.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env.setdefault(k.strip(), v.strip().strip('"').strip("'"))
        break
    return env


def _send_backup_email(backup_file: Path, to_override: str | None = None) -> bool:
    env = _read_env_map()
    host = env.get("SMTP_HOST", "").strip()
    user = env.get("SMTP_USER", "").strip()
    password = env.get("SMTP_PASSWORD", "").strip()
    port = int(env.get("SMTP_PORT", "587") or 587)
    use_ssl = env.get("SMTP_USE_SSL", "false").lower() in ("1", "true", "yes")
    use_tls = env.get("SMTP_USE_TLS", "true").lower() in ("1", "true", "yes")
    to_email = (to_override or env.get("BACKUP_EMAIL_TO") or user).strip()
    sender = (env.get("SMTP_FROM") or user).strip()

    if not (host and user and password and to_email):
        print("⚠️ SMTP não configurado no .env; backup mantido apenas localmente.", file=sys.stderr)
        return False

    size = backup_file.stat().st_size
    if size > 20 * 1024 * 1024:
        print(f"⚠️ Backup ({_fmt_size(size)}) excede o limite seguro de anexo de e-mail (20 MB); mantido localmente.", file=sys.stderr)
        return False

    if "gmail.com" in host.lower():
        password = password.replace(" ", "")

    encrypted = backup_file.name.endswith(".enc")
    msg = EmailMessage()
    msg["Subject"] = f"[MedQR Backup] {backup_file.name}"
    msg["From"] = sender
    msg["To"] = to_email
    msg.set_content(
        "Backup automático do banco de dados MedQR.\n\n"
        f"Arquivo: {backup_file.name}\n"
        f"Tamanho: {_fmt_size(size)}\n"
        f"Criptografado (AES-256): {'Sim' if encrypted else 'Não (recomendado criar ~/.medqr_backup_key)'}\n"
        "Para restaurar: python3 manage.py restore_backup <arquivo>\n"
    )
    msg.add_attachment(
        backup_file.read_bytes(),
        maintype="application",
        subtype="octet-stream",
        filename=backup_file.name,
    )

    try:
        if use_ssl:
            with smtplib.SMTP_SSL(host, port, timeout=30) as srv:
                srv.ehlo()
                srv.login(user, password)
                srv.send_message(msg)
        else:
            with smtplib.SMTP(host, port, timeout=30) as srv:
                srv.ehlo()
                if use_tls:
                    srv.starttls()
                    srv.ehlo()
                srv.login(user, password)
                srv.send_message(msg)
        print(f"📧 Backup enviado por e-mail para {to_email}.")
        if not encrypted:
            print("💡 Dica LGPD: crie ~/.medqr_backup_key (chmod 600) para enviar o backup criptografado em AES-256.")
        return True
    except Exception as exc:
        print(f"⚠️ Backup local salvo, mas falhou ao enviar e-mail: {exc}", file=sys.stderr)
        return False


def cmd_backup(args: argparse.Namespace) -> int:
    """Backup automático, listagem e restauração interativa do banco (Docker PostgreSQL ou SQLite)."""
    backup_dir = Path(args.dir).expanduser()
    key_file = Path.home() / ".medqr_backup_key"

    if args.list:
        files = _list_backup_files(backup_dir)
        if not files:
            print(f"⚠️ Nenhum backup encontrado em {backup_dir}.")
            return 0
        print(f"📦 Backups disponíveis em {backup_dir}:")
        for idx, f in enumerate(files, 1):
            print(f"  [{idx}] {f.name} ({_fmt_size(f.stat().st_size)})")
        return 0

    if args.restore is not None:
        target: Path | None = None
        if args.restore:
            target = Path(args.restore).expanduser()
        else:
            files = _list_backup_files(backup_dir)
            if not files:
                print(f"⚠️ Nenhum backup encontrado em {backup_dir}.", file=sys.stderr)
                return 1
            print(f"📦 Backups disponíveis em {backup_dir}:")
            for idx, f in enumerate(files, 1):
                print(f"  [{idx}] {f.name} ({_fmt_size(f.stat().st_size)})")
            choice = input("\nDigite o número do backup para restaurar (ou 0 para cancelar): ").strip()
            if not choice.isdigit() or int(choice) == 0 or int(choice) > len(files):
                print("❌ Restauração cancelada.")
                return 0
            target = files[int(choice) - 1]

        if not target.is_file():
            print(f"❌ Arquivo não encontrado: {target}", file=sys.stderr)
            return 1

        print(f"\n⚠️ ATENÇÃO: isso vai substituir os dados atuais do MedQR por:\n   {target.name}")
        if input("Digite RESTAURAR para confirmar: ").strip() != "RESTAURAR":
            print("❌ Restauração cancelada.")
            return 0

        try:
            print("🛡️ Criando backup de segurança do estado atual antes de restaurar...")
            _create_backup(backup_dir, args.mode, keep_days=0, suffix="-pre-restore")

            raw_gz: bytes
            if target.name.endswith(".enc"):
                if not key_file.is_file():
                    print(f"❌ Backup criptografado, mas a chave {key_file} não foi encontrada.", file=sys.stderr)
                    return 1
                dec = subprocess.run(
                    ["openssl", "enc", "-d", "-aes-256-cbc", "-pbkdf2", "-in", str(target), "-pass", f"file:{key_file}"],
                    capture_output=True,
                    check=False,
                )
                if dec.returncode != 0:
                    print("❌ Falha ao descriptografar o backup.", file=sys.stderr)
                    return 1
                raw_gz = dec.stdout
            else:
                raw_gz = target.read_bytes()

            payload = gzip.decompress(raw_gz)

            if args.mode == "sqlite":
                db_file = BACKEND_DIR / "medqr.db"
                db_file.write_bytes(payload)
            else:
                print("⏳ Restaurando PostgreSQL (Docker Compose)...")
                res = subprocess.run(
                    ["docker", "compose", "exec", "-T", "db", "psql", "-U", "medqr", "-d", "medqr", "-v", "ON_ERROR_STOP=1"],
                    cwd=ROOT_DIR,
                    input=payload,
                    capture_output=True,
                    check=False,
                )
                if res.returncode != 0:
                    print(res.stderr.decode("utf-8", errors="replace"), file=sys.stderr)
                    return 1

            print(f"✅ Banco restaurado com sucesso a partir de {target.name}!")
            return 0
        except Exception as exc:
            print(f"❌ Erro na restauração: {exc}", file=sys.stderr)
            return 1

    try:
        out = _create_backup(backup_dir, args.mode, args.keep_days)
        if getattr(args, "send_email", False):
            _send_backup_email(out, getattr(args, "email_to", None))
        return 0
    except Exception as exc:
        print(f"❌ Erro no backup: {exc}", file=sys.stderr)
        return 1


def cmd_visual_qa(args: argparse.Namespace) -> int:
    """Executa auditoria visual responsiva em Chrome Headless (Desktop/Tablet/Mobile, Light/Dark)."""
    cmd = [sys.executable, str(ROOT_DIR / "scripts" / "visual_qa_audit.py")]
    if args.screenshots:
        cmd.append("--screenshots")
    if args.out_dir:
        cmd.extend(["--out-dir", args.out_dir])
    return subprocess.call(cmd, cwd=ROOT_DIR)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="manage.py",
        description="CLI de gerenciamento, migrações e desenvolvimento do MedQR.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_mig = sub.add_parser("migrate", help="Aplica as migrações pendentes (alembic upgrade head).")
    p_mig.set_defaults(func=cmd_migrate)

    p_make = sub.add_parser("makemigrations", help="Gera nova migração Alembic a partir dos models.")
    p_make.add_argument("-n", "--name", default=None, help="Nome descritivo para a migração.")
    p_make.set_defaults(func=cmd_makemigrations)

    p_show = sub.add_parser("showmigrations", help="Exibe a versão atual e o histórico de migrações.")
    p_show.set_defaults(func=cmd_showmigrations)

    for alias in ("create_admin", "createsuperuser"):
        p_adm = sub.add_parser(alias, help="Cria ou atualiza um usuário administrador.")
        p_adm.add_argument("--username", default=None, help="Username do administrador.")
        p_adm.add_argument("--password", default=None, help="Senha do administrador (mín. 10 chars).")
        p_adm.set_defaults(func=cmd_create_admin)

    p_keys = sub.add_parser("generate-keys", help="Gera SECRET_KEY e POSTGRES_PASSWORD fortes para o .env.")
    p_keys.set_defaults(func=cmd_generate_keys)

    p_run = sub.add_parser("runserver", help="Aplica migrações e inicia apenas a API FastAPI.")
    p_run.add_argument("--host", default="127.0.0.1")
    p_run.add_argument("--port", type=int, default=8000)
    p_run.add_argument("--no-reload", action="store_true")
    p_run.set_defaults(func=cmd_runserver)

    p_dev = sub.add_parser("dev", help="Inicia backend (FastAPI) e frontend (Vite) juntos.")
    p_dev.add_argument("--port", type=int, default=8000)
    p_dev.set_defaults(func=cmd_dev)

    p_test = sub.add_parser("test", help="Executa lint, auditoria AppSec, pytest, vitest e typecheck.")
    p_test.add_argument("--backend-only", action="store_true")
    p_test.add_argument("--frontend-only", action="store_true")
    p_test.set_defaults(func=cmd_test)

    p_vqa = sub.add_parser("visual-qa", help="Auditoria visual em Chrome Headless (Desktop/Tablet/Mobile, Light/Dark).")
    p_vqa.add_argument("--screenshots", action="store_true", help="Salva screenshots PNG de todas as telas.")
    p_vqa.add_argument("--out-dir", default="/tmp/medqr_visual_qa", help="Diretório para salvar screenshots.")
    p_vqa.set_defaults(func=cmd_visual_qa)

    p_bkp = sub.add_parser("create_backup", aliases=["backup"], help="Cria um backup compactado do banco (Docker PostgreSQL ou SQLite).")
    p_bkp.add_argument("--list", action="store_true", help="Lista os backups disponíveis.")
    p_bkp.add_argument(
        "--restore",
        nargs="?",
        const="",
        default=None,
        metavar="ARQUIVO",
        help="Restaura um backup (interativo se sem arquivo, ou direto se informado).",
    )
    p_bkp.add_argument("--mode", choices=("docker", "sqlite"), default="docker", help="Alvo do banco (padrão: docker).")
    p_bkp.add_argument("--dir", default="~/backups/medqr", help="Diretório de backups (padrão: ~/backups/medqr).")
    p_bkp.add_argument("--keep-days", type=int, default=14, help="Retenção de backups em dias (padrão: 14).")
    p_bkp.add_argument("--send-email", action="store_true", help="Envia o backup como anexo para o e-mail SMTP configurado no .env.")
    p_bkp.add_argument("--email-to", default=None, help="Destinatário do backup (padrão: BACKUP_EMAIL_TO ou SMTP_USER).")
    p_bkp.set_defaults(func=cmd_backup)

    p_lbkp = sub.add_parser("list_backups", help="Lista os backups disponíveis no diretório configurado.")
    p_lbkp.add_argument("--dir", default="~/backups/medqr", help="Diretório de backups (padrão: ~/backups/medqr).")
    p_lbkp.set_defaults(func=cmd_backup, list=True, restore=None, mode="docker", keep_days=14)

    p_rbkp = sub.add_parser("restore_backup", help="Restaura um backup (menu interativo ou arquivo específico).")
    p_rbkp.add_argument("restore", nargs="?", default="", metavar="ARQUIVO", help="Arquivo específico (opcional; omita para menu interativo).")
    p_rbkp.add_argument("--mode", choices=("docker", "sqlite"), default="docker", help="Alvo do banco (padrão: docker).")
    p_rbkp.add_argument("--dir", default="~/backups/medqr", help="Diretório de backups (padrão: ~/backups/medqr).")
    p_rbkp.set_defaults(func=cmd_backup, list=False, keep_days=14)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
