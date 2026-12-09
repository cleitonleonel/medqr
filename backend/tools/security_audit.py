#!/usr/bin/env python3
"""Auditoria estática defensiva (AppSec & LGPD) para o projeto MedQR."""
from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def check_nginx_headers() -> list[str]:
    issues: list[str] = []
    nginx_conf = ROOT / "frontend" / "nginx.conf"
    if not nginx_conf.exists():
        return ["frontend/nginx.conf ausente."]
    text = nginx_conf.read_text(encoding="utf-8")
    blocks = re.findall(r"location\s+[^{]+\{[^}]*\}", text, flags=re.S)
    for blk in blocks:
        if "add_header" in blk and "Content-Security-Policy" not in blk and "security_headers" not in blk:
            header = blk.splitlines()[0].strip()
            issues.append(
                f"frontend/nginx.conf: bloco '{header}' declara add_header sem preservar headers de segurança/CSP."
            )
    if "limit_req_zone" not in text or "limit_req_status 429" not in text:
        issues.append("frontend/nginx.conf: rate limiting L7 (limit_req_zone / limit_req_status 429) ausente.")
    sec_headers = ROOT / "frontend" / "security_headers.conf"
    if not sec_headers.exists():
        issues.append("frontend/security_headers.conf ausente.")
    else:
        sec_text = sec_headers.read_text(encoding="utf-8")
        for required in (
            "Strict-Transport-Security",
            "Content-Security-Policy",
            "X-Content-Type-Options",
            "X-Frame-Options",
            "Referrer-Policy",
            "Permissions-Policy",
        ):
            if required not in sec_text:
                issues.append(f"frontend/security_headers.conf: header '{required}' ausente.")
    return issues


def check_main_hardening() -> list[str]:
    issues: list[str] = []
    main_py = ROOT / "backend" / "app" / "main.py"
    text = main_py.read_text(encoding="utf-8")
    if 'allow_methods=["*"]' in text or "allow_methods=['*']" in text:
        issues.append("backend/app/main.py: CORS allow_methods usa wildcard '*'.")
    if 'allow_headers=["*"]' in text or "allow_headers=['*']" in text:
        issues.append("backend/app/main.py: CORS allow_headers usa wildcard '*'.")
    if "docs_url" not in text:
        issues.append("backend/app/main.py: Swagger/OpenAPI não desabilitado explicitamente em produção.")
    return issues


def check_sqlite_fk() -> list[str]:
    session_py = ROOT / "backend" / "app" / "database" / "session.py"
    text = session_py.read_text(encoding="utf-8")
    if "PRAGMA foreign_keys=ON" not in text:
        return ["backend/app/database/session.py: PRAGMA foreign_keys=ON ausente para SQLite."]
    return []


def check_qr_decode_image_validation() -> list[str]:
    qr_py = ROOT / "backend" / "app" / "routers" / "qr.py"
    text = qr_py.read_text(encoding="utf-8")
    if "body: dict" in text:
        return ["backend/app/routers/qr.py: /api/qr/decode-image aceita 'body: dict' sem schema Pydantic/limite."]
    return []


def check_pwa_no_api_cache() -> list[str]:
    vite_cfg = ROOT / "frontend" / "vite.config.ts"
    text = vite_cfg.read_text(encoding="utf-8")
    if "runtimeCaching: []" not in text:
        return ["frontend/vite.config.ts: runtimeCaching não está vazio (risco de cachear dados médicos)."]
    return []


def check_no_secrets_committed() -> list[str]:
    issues: list[str] = []
    for rel in (".env", "backend/.env"):
        if (ROOT / rel).exists():
            gi = (ROOT / ".gitignore").read_text(encoding="utf-8") if (ROOT / ".gitignore").exists() else ""
            if ".env" not in gi:
                issues.append(f".gitignore não ignora '{rel}'.")
    return issues


def main() -> int:
    checks = [
        check_nginx_headers,
        check_main_hardening,
        check_sqlite_fk,
        check_qr_decode_image_validation,
        check_pwa_no_api_cache,
        check_no_secrets_committed,
    ]
    all_issues: list[str] = []
    for fn in checks:
        all_issues.extend(fn())

    if all_issues:
        print("❌ Auditoria AppSec MedQR encontrou pendências:")
        for i, item in enumerate(all_issues, 1):
            print(f"  {i}. {item}")
        return 1

    print("✅ Auditoria AppSec MedQR: 0 pendências críticas.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
