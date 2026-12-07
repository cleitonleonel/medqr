# MedQR — identificação médica com QR Code offline

Cadastro de pessoas e dados médicos que gera uma carteira (PDF/PNG) cujo **QR Code carrega os próprios dados**: GZIP + Base64 URL-safe, sem URL e sem API. O leitor é um PWA que roda 100% no navegador, sem internet e com o backend desligado.

## Execução com Docker (produção)
```bash
cp .env.example .env
# edite .env: POSTGRES_PASSWORD, SECRET_KEY (>=32 chars), ADMIN_PASSWORD
docker compose up -d --build
```
Acesse http://localhost:8080 (Swagger em `/api/docs` via backend: `docker compose exec backend ...` ou exponha a porta 8000 para depuração).
Para instalar o PWA no celular e usar a câmera é necessário **HTTPS** (ou `localhost`): coloque um proxy TLS (Caddy, Traefik, Nginx) na frente.

## Desenvolvimento local (Poetry + `manage.py`)
```bash
# Dependências (Python 3.12+ com Poetry e Node 22+)
poetry install
cd frontend && npm install && cd ..

# Subir backend (:8000) + frontend (:5173) juntos com 1 comando:
# (cria backend/.env de dev e roda as migrações automaticamente na 1ª vez)
poetry run python manage.py dev
```
Outros comandos úteis do `manage.py`:
- `poetry run python manage.py migrate` — aplica migrações Alembic (`upgrade head`)
- `poetry run python manage.py makemigrations -n nome` — gera nova migração a partir dos models
- `poetry run python manage.py showmigrations` — mostra versão atual e histórico
- `poetry run python manage.py create_admin` — cria ou atualiza um administrador
- `poetry run python manage.py generate-keys` — gera `SECRET_KEY` e `POSTGRES_PASSWORD` fortes
- `poetry run python manage.py runserver` — sobe apenas a API FastAPI (`http://127.0.0.1:8000/docs`)
- `poetry run python manage.py test` — roda ruff + AppSec + pytest + vitest (pipeline + componentes React) + typecheck
- `poetry run python manage.py visual-qa` — auditoria visual e responsiva em Chrome Headless (7 telas × Desktop/Tablet/Mobile × Light/Dark; aceita `--screenshots`)

## Testes e Verificações
```bash
poetry run python manage.py test
cd frontend && npm run build
```
`shared/fixtures` contém payloads gerados pelo backend que o frontend precisa decodificar (garante paridade Python ⇄ TypeScript).

## Estrutura
`backend/app` (routers, services `qr/compression/crypto/pdf/image/audit`, models, schemas) · `frontend/src` (pages, components, `utils/qrEncoder|qrDecoder|compression|medicalPayload|crypto`) · `shared/` (fixtures e JSON Schema) · `docs/FORMATO_QR.md` (formato, versão, criptografia) · `AGENTS.md` e `.agents/skills/` (governança da squad de engenharia).

## Decisões técnicas
- **Dados em coluna JSON** (`persons.data`) validada por Pydantic: funciona igual em SQLite e PostgreSQL; nome, tipo sanguíneo e situação ficam em colunas próprias para busca/filtro.
- **Payload enxuto**: foto, CPF e endereço não vão ao QR; campos vazios são removidos.
- **Limite de 900 caracteres por QR** (configurável) por legibilidade em câmeras de celular; acima disso, QR Codes numerados com remontagem e checagem de integridade.
- **Criptografia opcional** AES-256-GCM com senha (PBKDF2). QR sem criptografia exibe aviso explícito de privacidade.
- **PWA**: só o app shell é cacheado; respostas da API (dados médicos) nunca. O leitor (`/ler`) não exige login. O token de sessão fica em `localStorage`.
- **Segurança**: bcrypt (com pré-hash SHA-256), JWT, perfis `admin`/`operator` (operador vê só os próprios cadastros), limite de tentativas de login, ORM parametrizado, CORS configurável, CSP no Nginx, logs sem conteúdo médico.

## Usuários e Auditoria
O administrador é criado no primeiro start com `ADMIN_USERNAME`/`ADMIN_PASSWORD`. Administradores gerenciam usuários (criar, ativar/desativar, alterar perfil, redefinir senha) e consultam a trilha de auditoria LGPD diretamente em `/usuarios` (ou via `/api/users` e `/api/audit`). Qualquer usuário pode alterar sua própria senha pelo menu lateral/superior.

## Limitações conhecidas
- O rate limit de login é em memória (por processo); com várias réplicas, use um proxy/WAF.
- O leitor decodifica um QR por quadro/imagem; QR múltiplos são lidos um a um.
- Em caso real de saúde, valide o uso com profissionais e com a LGPD (dados de saúde são dados sensíveis).
