# Regras do Projeto — MedQR

Estas diretrizes aplicam-se a todas as sessões de IA que operarem neste repositório.

## 1. Commits, Versionamento e Git
- **Padrão de commits:** utilizar `:emoji: <tipo>: <mensagem clara>` em português (ex.: `:sparkles: feat: ...`, `:bug: fix: ...`, `:shield: security: ...`, `:art: chore: ...`).
- **Stage seguro:** nunca executar `git add -A` cegamente para não versionar arquivos locais ignoráveis (`backend/medqr.db`, `.env`, `backend/.env`, `backend/.venv`, `frontend/node_modules`, `uploads/`, caches).
- **CI (`.github/workflows/ci.yml`):** valida `ruff`, auditoria AppSec (`security_audit.py`), `pytest` em SQLite limpo e PostgreSQL 16, `vitest`, `tsc --noEmit` e `vite build` a cada push/PR.

## 2. Verificações Obrigatórias Antes de Concluir
Sempre validar todas as camadas afetadas após a última edição e **antes de qualquer commit** (nunca subir commit sem rodar os testes, inclusive em ajustes de CI/CD, workflows ou documentação — ou via comando único `poetry run python manage.py test`):
- **Lint Python:** `poetry run ruff check --no-cache backend manage.py`
- **Auditoria AppSec:** `poetry run python backend/tools/security_audit.py`
- **Backend em SQLite limpo + integridade de workflows:** `poetry run pytest -q` (usa banco temporário, valida `backend/tests/test_workflows.py` e não depende de `medqr.db` local).
- **Backend em PostgreSQL 16 (quando disponível ou no CI):** validar a suíte completa contra um banco temporário PostgreSQL confirmando `engine.dialect.name == "postgresql"` e removendo o banco ao final.
- **Frontend & Paridade Python ⇄ TypeScript:** `cd frontend && npm test && npm run typecheck && npm run build` (valida decodificação das fixtures em `shared/fixtures/`).

## 3. Arquitetura, Privacidade (LGPD) e Protocolo QR Offline (`MQ1`)
- **Minimização de dados no QR:** CPF, endereço e foto **nunca** entram no payload do QR Code (`build_payload`).
- **Logs sem conteúdo médico:** nunca registrar nome completo, alergias, doenças, medicações ou CPF em logs de aplicação ou na tabela `audit_logs`. Registrar apenas IDs, ação, ator e metadados neutros.
- **Paridade Python ⇄ TypeScript:** qualquer mudança no formato `MQ1`, GZIP, AES-256-GCM ou schema `medical_id` v1 exige atualização sincronizada em `backend/app/services/`, `frontend/src/utils/`, `shared/schema/medical_id.v1.schema.json`, `shared/fixtures/` e `docs/FORMATO_QR.md`.
- **Segredos e `.env`:** nunca comitar `.env`, `SECRET_KEY`, senhas ou backups de banco. Em produção (`ENVIRONMENT=production`), `SECRET_KEY` (>= 32 chars) é obrigatória e Swagger/ReDoc ficam desabilitados.
- **PWA Offline:** o Service Worker cacheia exclusivamente o *app shell*; respostas `/api/*` (dados médicos) **nunca** entram no cache.
- **Paridade SQLite × PostgreSQL:** `PRAGMA foreign_keys=ON` deve permanecer ativo no SQLite para refletir `ondelete="CASCADE"` do PostgreSQL.
- **Idioma:** manter UI, documentação, commits e respostas ao usuário em PT-BR, com links clicáveis para arquivos e símbolos citados.

## 4. Squad Sênior & Crivo Obrigatório (`.agents/skills/`)
As demandas seguem o fluxo enxuto da skill `.agents/skills/squad/SKILL.md` (triagem `P`/`M`/`G`, achados numerados `F01..Fn`, 1 marco por vez e checklist adversarial em 3 ângulos), apoiado pelos especialistas fixos:
- **Arquiteto de Software & Dados (`medqr-arquiteto-e-dados`):** modelagem relacional, migrações Alembic, paridade SQLite/PostgreSQL, anti-IDOR/RBAC e especificação do protocolo `MQ1`.
- **Engenheiro Dev Fullstack (`medqr-dev-fullstack`):** backend FastAPI/Python e frontend React/TypeScript/Vite/PWA sem duplicação de lógica e com paridade Python ⇄ TS.
- **Engenheiro AppSec & LGPD (`medqr-appsec-lgpd`):** auditoria defensiva (OWASP + LGPD dados sensíveis de saúde), Nginx CSP/headers, proteção contra GZIP/image bomb, rate limit e execução de `scripts/security_audit.py`.
- **Designer UI/UX & PWA (`medqr-designer-ux-pwa`):** experiência mobile-first, alvos de toque `>= 44px`, WCAG AA, temas claro/escuro, leitor offline e legibilidade da carteira PDF/PNG.
- **Engenheiro de QA & Testes (`medqr-qa-engenheiro`):** testes automatizados positivos/negativos/regressão, paridade `shared/fixtures`, SQLite + PostgreSQL 16 e gates de CI.
