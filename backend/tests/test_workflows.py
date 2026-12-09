"""Testes de integridade dos workflows de CI/CD (.github/workflows/*.yml)."""
from __future__ import annotations

from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
WORKFLOWS_DIR = ROOT / ".github" / "workflows"


def _load_workflow(name: str) -> dict:
    path = WORKFLOWS_DIR / name
    assert path.exists(), f"Workflow ausente: {path}"
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    assert isinstance(data, dict) and "jobs" in data, f"Workflow inválido: {name}"
    return data


def test_all_workflows_are_valid_yaml():
    files = list(WORKFLOWS_DIR.glob("*.yml")) + list(WORKFLOWS_DIR.glob("*.yaml"))
    assert files, "Nenhum workflow encontrado em .github/workflows/"
    for wf in files:
        data = yaml.safe_load(wf.read_text(encoding="utf-8"))
        assert isinstance(data, dict) and data.get("jobs"), f"{wf.name} sem seção 'jobs' válida."


def test_pages_workflow_separates_build_and_deploy_jobs():
    """Evita race condition 'No artifacts named github-pages were found' no deploy-pages@v4."""
    wf = _load_workflow("pages.yml")
    jobs: dict = wf["jobs"]

    upload_job = None
    deploy_job = None
    upload_path = None
    upload_uses = ""
    deploy_uses = ""

    for job_name, job_cfg in jobs.items():
        for step in job_cfg.get("steps", []):
            uses = str(step.get("uses", ""))
            if uses.startswith("actions/upload-pages-artifact@"):
                upload_job = job_name
                upload_uses = uses
                upload_path = (step.get("with") or {}).get("path")
            if uses.startswith("actions/deploy-pages@"):
                deploy_job = job_name
                deploy_uses = uses

    assert upload_job is not None, "pages.yml precisa de step actions/upload-pages-artifact."
    assert deploy_job is not None, "pages.yml precisa de step actions/deploy-pages."
    assert upload_job != deploy_job, (
        "upload-pages-artifact e deploy-pages devem ficar em jobs separados para evitar race condition."
    )

    needs = jobs[deploy_job].get("needs")
    needs_list = [needs] if isinstance(needs, str) else list(needs or [])
    assert upload_job in needs_list, f"Job '{deploy_job}' precisa declarar needs: {upload_job}."

    assert upload_uses.endswith("@v4") or upload_uses.endswith("@v5"), f"Versão antiga: {upload_uses}"
    assert deploy_uses.endswith("@v4") or deploy_uses.endswith("@v5"), f"Versão antiga: {deploy_uses}"

    assert upload_path, "upload-pages-artifact precisa definir 'with.path'."
    docs_dir = (ROOT / upload_path).resolve()
    assert docs_dir.is_dir(), f"Diretório '{upload_path}' não existe."
    assert (docs_dir / "index.html").is_file(), f"'{upload_path}/index.html' ausente."


def test_ci_workflow_enforces_mandatory_gates():
    text = (WORKFLOWS_DIR / "ci.yml").read_text(encoding="utf-8")
    for required in ("ruff", "security_audit.py", "pytest", "npm test", "typecheck", "build"):
        assert required in text, f"Gate obrigatório '{required}' ausente em ci.yml."


def test_ci_publish_ghcr_requires_all_tests_and_push_only():
    wf = _load_workflow("ci.yml")
    publish = wf["jobs"]["publish-ghcr"]
    needs = set(publish.get("needs") or [])
    assert {"backend-lint-and-appsec", "backend-sqlite", "backend-postgres", "frontend"}.issubset(needs)
    cond = str(publish.get("if", ""))
    assert "github.event_name == 'push'" in cond
    assert publish.get("permissions", {}).get("packages") == "write"
    text = (WORKFLOWS_DIR / "ci.yml").read_text(encoding="utf-8")
    assert "linux/amd64,linux/arm64,linux/arm/v7" in text
