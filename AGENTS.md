# Regras do Projeto — MedQR

Estas diretrizes aplicam-se a todas as sessões de IA que operarem neste repositório.

## 1. Commits, Versionamento e Git
- **Padrão de commits:** utilizar `:emoji: <tipo>: <mensagem clara>` em português (ex.: `:sparkles: feat: ...`, `:bug: fix: ...`, `:shield: security: ...`, `:art: chore: ...`).
- **Stage seguro:** nunca executar `git add -A` cegamente para não versionar arquivos locais ignoráveis (`backend/medqr.db`, `.env`, `backend/.env`, `backend/.venv`, `frontend/node_modules`, `uploads/`, caches).
- **CI (`.github/workflows/ci.yml`):** valida `ruff`, auditoria AppSec (`security_audit.py`), `pytest` em SQLite limpo e PostgreSQL 16, `vitest`, `tsc --noEmit` e `vite build` a cada push/PR.

## 2. Verificações Obrigatórias Antes de Qualquer Commit
**Regra inviolável antes de todo commit** (sem exceções — inclusive ajustes de CI/CD, workflows, UI ou documentação):
1. **Criar ou atualizar testes automatizados** (backend e/ou frontend) sempre que houver nova funcionalidade, correção de bug ou alteração de fluxo/workflow.
2. **Executar sempre as baterias completas de backend, frontend e segurança** após a última edição (ou via `poetry run python manage.py test`):
   - **Lint Python:** `poetry run ruff check --no-cache backend manage.py`
   - **Auditoria AppSec (segurança):** `poetry run python backend/tools/security_audit.py`
   - **Backend em SQLite limpo + integridade de workflows (mesmo diretório do CI):** `cd backend && poetry run pytest -q` (usa banco temporário, valida `backend/tests/test_workflows.py`, garante independência de CWD e não depende de `medqr.db` local).
   - **Backend em PostgreSQL 16 (quando disponível ou no CI):** validar a suíte completa contra um banco temporário PostgreSQL confirmando `engine.dialect.name == "postgresql"` e removendo o banco ao final.
   - **Frontend & Paridade Python ⇄ TypeScript:** `cd frontend && npm test && npm run typecheck && npm run build` (valida decodificação das fixtures em `shared/fixtures/`).
3. **Checagem obrigatória de linguagem *user-friendly* (UI e mensagens de erro):** antes de todo commit e ao rodar os testes, auditar rótulos, botões, tooltips e mensagens de erro exibíveis ao usuário final (frontend e backend) para garantir **zero jargão técnico** (`payload`, `GZIP`, `DEFLATE`, `Base43`, `Base64`, `zdict`, `ECC`, `MQ1`/`MQ2`/`MQ3`, `AES-256-GCM`), usando sempre linguagem natural do domínio de saúde/prontuário.
4. **Atualizar `README.md` e `docs/`** sempre que a mudança impactar funcionalidades, rotas da API, variáveis de ambiente, deploy ou os protocolos `MQ3`/`MQ2`/`MQ1`.

## 3. Arquitetura, Privacidade (LGPD) e Protocolo QR Offline (`MQ3` / `MQ2` / `MQ1`)
- **Minimização de dados no QR:** CPF, endereço e foto **nunca** entram no payload do QR Code (`build_payload`).
- **Logs sem conteúdo médico:** nunca registrar nome completo, alergias, doenças, medicações ou CPF em logs de aplicação ou na tabela `audit_logs`. Registrar apenas IDs, ação, ator e metadados neutros.
- **Paridade Python ⇄ TypeScript:** qualquer mudança nos formatos `MQ3`/`MQ2`/`MQ1`, Raw DEFLATE/`zdict`, GZIP, Base43/Base64URL, AES-256-GCM ou schema `medical_id` v1 exige atualização sincronizada em `backend/app/services/`, `frontend/src/utils/`, `shared/schema/` (`medical_id.v1.schema.json`, `mq2_keymap.v1.json`, `mq3_zdict.v1.txt`), `shared/fixtures/` e `docs/FORMATO_QR.md`. O arquivo `shared/schema/mq3_zdict.v1.txt` é imutável após emissão (evoluções exigem nova versão de envelope).
- **Segredos e `.env`:** nunca comitar `.env`, `SECRET_KEY`, senhas ou backups de banco. Em produção (`ENVIRONMENT=production`), `SECRET_KEY` (>= 32 chars) é obrigatória e Swagger/ReDoc ficam desabilitados.
- **PWA Offline:** o Service Worker cacheia exclusivamente o *app shell*; respostas `/api/*` (dados médicos) **nunca** entram no cache.
- **Paridade SQLite × PostgreSQL:** `PRAGMA foreign_keys=ON` deve permanecer ativo no SQLite para refletir `ondelete="CASCADE"` do PostgreSQL.
- **Idioma e Linguagem User-Friendly (Crivo Obrigatório):** manter UI, documentação, commits e respostas ao usuário em PT-BR, com links clicáveis para arquivos e símbolos citados. **Toda interface, menu, rótulo, botão, mensagem de erro e funcionalidade direcionada ao usuário final deve ser estritamente *user-friendly*** — evitar jargão técnico na UI (como *payload*, *GZIP*, *ECC*, *tamanho em caracteres*, *protocolo MQ1*, *AES-256-GCM* em rótulos principais) e preferir termos naturais do domínio médico/saúde (ex.: *"Limite do prontuário"*, *"Capacidade da ficha"*, *"Proteger com senha"*, *"Resistência a danos na impressão"*), deixando detalhes técnicos restritos a opções avançadas, tooltips ou documentação técnica.

## 4. Squad Sênior & Crivo Obrigatório (`.agents/skills/`)
As demandas seguem o fluxo enxuto da skill `.agents/skills/squad/SKILL.md` (triagem `P`/`M`/`G`, achados numerados `F01..Fn`, 1 marco por vez e checklist adversarial em 3 ângulos), apoiado pelos especialistas fixos:
- **Arquiteto de Software & Dados (`medqr-arquiteto-e-dados`):** modelagem relacional, migrações Alembic, paridade SQLite/PostgreSQL, anti-IDOR/RBAC e especificação do protocolo `MQ1`.
- **Engenheiro Dev Fullstack (`medqr-dev-fullstack`):** backend FastAPI/Python e frontend React/TypeScript/Vite/PWA sem duplicação de lógica e com paridade Python ⇄ TS.
- **Engenheiro AppSec & LGPD (`medqr-appsec-lgpd`):** auditoria defensiva (OWASP + LGPD dados sensíveis de saúde), Nginx CSP/headers, proteção contra GZIP/image bomb, rate limit e execução de `scripts/security_audit.py`.
- **Designer UI/UX & PWA (`medqr-designer-ux-pwa`):** experiência mobile-first, linguagem estritamente *user-friendly* (sem jargão técnico na UI), alvos de toque `>= 44px`, WCAG AA, temas claro/escuro, leitor offline e legibilidade da carteira PDF/PNG.
- **Engenheiro de QA & Testes (`medqr-qa-engenheiro`):** testes automatizados positivos/negativos/regressão, paridade `shared/fixtures`, SQLite + PostgreSQL 16 e gates de CI.

## 5. Radar de Feedback da Comunidade (GitHub, TabNews e Menções)
No início de novas sessões voltadas a planejamento/evolução, após entregas relevantes ou sempre que solicitado, consultar rapidamente se há novos feedbacks, bugs ou sugestões da comunidade antes de propor próximos passos:
- **GitHub Issues:** `https://api.github.com/repos/cleitonleonel/medqr/issues?state=open` (verificar issues abertas e comentários recentes).
- **TabNews:** `https://www.tabnews.com.br/api/v1/contents/cleitonlc/medqr-uma-aplicacao-para-armazenar-informacoes-medicas-em-qr-codes-com-leitura-offline/children` (ler novos comentários/sugestões na thread oficial).
- **Menções externas:** quando aplicável, buscar menções recentes por `"MedQR"` ou `"medqr.isolutionstech.com.br"` em fóruns e redes técnicas.
- **Formato de entrega:** resumir apenas o que for novo (priorizado por impacto × esforço), sinalizando se alguma sugestão impacta LGPD/privacidade ou o contrato `MQ1`.

## 6. Lições Aprendidas & Armadilhas Conhecidas (Regra de Prevenção)
Todo erro descoberto no CI, em testes reais ou em produção **deve ser registrado aqui** para nunca se repetir:
1. **Caminhos relativos ao CWD em testes do backend:** o CI executa `pytest` com `working-directory: backend`. **Nunca** usar `Path("shared/...")` relativo ao CWD — sempre ancorar via `Path(__file__).resolve().parents[2] / "shared"` e rodar `cd backend && poetry run pytest -q` antes de commitar.
2. **Docker não copia `shared/` em runtime:** `backend/Dockerfile` e `frontend/Dockerfile` têm build context isolado (`backend/` e `frontend/`). Contratos compartilhados (`mq2_keymap.v1.json`, `mq3_zdict.v1.txt`) devem ficar embutidos no código e ter paridade/SHA-256 validados contra `shared/` nos testes.
3. **Compactação de chaves escopada por seção (`MQ2`/`MQ3`):** nunca renomear chaves recursivamente de forma global — escopar às seções conhecidas para não corromper campos futuros desconhecidos nem invalidar a assinatura Ed25519 (`_sig`).
4. **Legibilidade de QR estilizado (`style="dots"`) no `jsQR`:** círculos isolados com margem interna podem quebrar a detecção de alinhamento no `jsQR`. Manter padrões de temporização (`r == 6` ou `c == 6`) nítidos e testar estilizações contra `ZXing` e `jsQR`.
5. **Linguagem *user-friendly* em mensagens de erro:** a checagem de jargão técnico antes do commit abrange não só rótulos da UI, mas também mensagens de exceção (`CompressionError`, `FormatError`, `QRFormatError`) exibidas ao usuário final em `/ler`.
6. **Raspberry Pi OS 32-bit em kernel 64-bit (`linux/arm/v8`):** `uname -m` pode retornar `aarch64` enquanto o Docker/userspace é 32-bit (`armhf` / `linux/arm/v8`). Publicar sempre `platforms: linux/amd64,linux/arm64,linux/arm/v7` no GHCR (e usar `FROM --platform=$BUILDPLATFORM` no stage Node do `frontend/Dockerfile`).
