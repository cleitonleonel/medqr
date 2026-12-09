# Instalação e Deploy

Este guia cobre a execução do MedQR em **produção com Docker Compose** (incluindo servidores **Raspberry Pi / ARM 32-bit**) e em **desenvolvimento local** com Poetry + `manage.py`.

---

## 1. Variáveis de Ambiente (`.env`)

Copie o modelo e configure os segredos obrigatórios antes de subir o sistema:

```bash
cp .env.example .env
```

Gere chaves criptograficamente fortes:

```bash
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
```

| Variável | Obrigatória | Padrão | Descrição |
|---|---|---|---|
| `ENVIRONMENT` | Não | `production` | `production` desabilita Swagger/ReDoc e exige `SECRET_KEY >= 32` chars. |
| `POSTGRES_PASSWORD` | **Sim** (Docker) | — | Senha do banco PostgreSQL 16. |
| `SECRET_KEY` | **Sim** (prod) | — | Chave de assinatura JWT (`>= 32` caracteres aleatórios). |
| `ADMIN_USERNAME` | Não | `admin` | Usuário administrador criado na inicialização. |
| `ADMIN_PASSWORD` | **Sim** (Docker) | — | Senha inicial do administrador (mín. 10 caracteres recomendado). |
| `CORS_ORIGINS` | Não | `http://localhost:8080` | Origem(ns) permitida(s) separadas por vírgula. |
| `HTTP_PORT` | Não | `8080` | Porta publicada pelo Nginx no host (única porta exposta). |
| `QR_MAX_CHARS` | Não | `900` | Limite de caracteres por QR Code antes de oferecer fragmentação. |
| `QR_READER_BASE_URL` | Não | — | URL pública opcional do leitor para embutir `<url>#MQ1...` nos QR Codes. |
| `APP_BASE_URL` | Não | `https://medqr.isolutionstech.com.br` | URL pública usada nos links do e-mail de boas-vindas. |
| `SMTP_HOST` / `SMTP_PORT` | Não | `smtp.gmail.com` / `587` | Servidor e porta SMTP para envio de e-mail ao aprovar novos usuários. |
| `SMTP_USER` / `SMTP_PASSWORD` | Não | — | Credenciais SMTP (no Gmail, utilize uma **Senha de App** de 16 caracteres). |
| `SMTP_FROM` | Não | `SMTP_USER` | Remetente exibido nos e-mails (ex.: `MedQR <seu-email@gmail.com>`). |
| `SMTP_USE_TLS` / `SMTP_USE_SSL` | Não | `true` / `false` | Modo de criptografia SMTP (`STARTTLS` na porta 587 ou `SSL` na 465). |
| `WELCOME_TUTORIAL_URL` | Não | — | Link opcional para vídeo tutorial curto (além do GIF PT-BR já embutido no e-mail). |

> **Nunca versione o arquivo `.env`**, backups `.db` ou chaves privadas no Git.

---

## 2. Deploy em Produção com Docker Compose

No `docker-compose.yml`, apenas o serviço `frontend` (Nginx) expõe porta no host (`${HTTP_PORT:-8080}:80`). Os serviços `db` (PostgreSQL 16) e `backend` (FastAPI) comunicam-se somente na rede interna do Docker, evitando conflitos com outras portas do servidor (como `3000`, `5432` ou `8000`).

```bash
docker compose up -d --build
```

### Atualização automática via GHCR (Raspberry Pi `aarch64` / ARM64)
A cada `push` na `master`, após todos os testes do CI passarem, o GitHub Actions publica automaticamente as imagens `linux/arm64` em `ghcr.io/<usuario>/medqr-backend:latest` e `ghcr.io/<usuario>/medqr-frontend:latest` (e também com a tag `:sha-<commit>` para rollback).

Na primeira publicação, confirme na aba **Packages** do GitHub que ambos os pacotes estão como **Public** (ou autentique a Pi com `docker login ghcr.io`).

Na Raspberry Pi, você não precisa mais compilar nada localmente — basta puxar a imagem pronta com o mesmo `docker-compose.yml`:

```bash
docker compose pull -q && docker compose up -d
```

Para automatizar a cada 2 minutos via `cron` (`crontab -e` na Raspberry Pi):

```cron
*/2 * * * * cd /caminho/para/medqr && docker compose pull -q && docker compose up -d >/dev/null 2>&1
```

Verifique o status, os logs e como recarregar após editar o `.env` (por exemplo, ao configurar `SMTP_*`):

```bash
docker compose ps
docker compose logs -f --tail=50 backend
docker compose up -d --force-recreate backend
```

### Mudando a porta no servidor
Se a porta `8080` já estiver ocupada no host, ajuste no `.env`:

```env
HTTP_PORT=8085
CORS_ORIGINS=http://SEU_IP_OU_DOMINIO:8085
```

### HTTPS (obrigatório para câmera e WebCrypto no celular)
Os navegadores só liberam `getUserMedia` (câmera) e `crypto.subtle` (WebCrypto para QR criptografado) em **HTTPS** ou `localhost`. Coloque um proxy reverso TLS na frente (ex.: Caddy, Traefik ou Nginx Proxy Manager) apontando para `http://127.0.0.1:${HTTP_PORT}` e configure `CORS_ORIGINS=https://medqr.seudominio.com`.

### Login com Google (Opcional e 100% gratuito via GIS)
Para exibir o botão **Entrar com Google** nas telas `/login` e `/cadastro`, crie um **ID do cliente OAuth 2.0 (Aplicativo da Web)** gratuito no Google Cloud Console com sua origem autorizada (ex.: `https://medqr.seudominio.com`) e adicione ao `.env`:

```env
GOOGLE_CLIENT_ID=SEU_CLIENT_ID.apps.googleusercontent.com
GOOGLE_AUTO_APPROVE=false
```

- Com `GOOGLE_AUTO_APPROVE=false` (padrão), o primeiro login via Google cria uma solicitação pendente em `/usuarios` e o acesso é liberado após aprovação de um administrador (com envio do e-mail de boas-vindas).
- Se `GOOGLE_CLIENT_ID` estiver vazio, o botão do Google permanece oculto automaticamente.

---

## 3. Suporte a Raspberry Pi / ARM 32-bit (`armv7l` / `armhf`)

O `backend/Dockerfile` utiliza **multi-stage build** com detecção automática de arquitetura (`dpkg --print-architecture`):

- Em **`amd64` e `arm64`**: utiliza wheels binários pré-compilados (build rápido).
- Em **`armhf` / `armv7l` (Raspberry Pi OS 32-bit)**:
  - Instala automaticamente `build-essential`, `cmake`, `ninja-build`, `libatomic1`, `libffi-dev`, `libjpeg-dev`, `zlib1g-dev`, `libfreetype-dev` e `libwebp-dev` apenas no stage `builder`.
  - Troca `psycopg[binary]` por `psycopg` puro usando `libpq5` do sistema (já que `psycopg-binary` não publica wheel para `armv7l`).
  - Limita o paralelismo do CMake (`CMAKE_BUILD_PARALLEL_LEVEL=1`) para evitar falta de memória (OOM) durante a compilação do `zxing-cpp`.
  - Copia apenas `/opt/venv` para a imagem final enxuta de runtime.

> No Raspberry Pi 32-bit, o primeiro build leva alguns minutos enquanto compila `pillow`, `zxing-cpp` e `uvloop`; os builds seguintes reutilizam o cache dessa camada.

---

## 4. Desenvolvimento Local (Poetry + `manage.py`)

### Pré-requisitos
- Python **3.12+** e **Poetry**
- Node.js **22+** e **npm**

### Instalação e execução

```bash
poetry install
cd frontend && npm install && cd ..

# Sobe backend (:8000) e frontend (:5173) juntos, criando backend/.env e rodando migrações na 1ª vez:
poetry run python manage.py dev
```

### Comandos do `manage.py`

| Comando | Função |
|---|---|
| `poetry run python manage.py dev` | Sobe FastAPI (`:8000`) + Vite (`:5173`) em paralelo. |
| `poetry run python manage.py runserver` | Sobe apenas a API FastAPI (`http://127.0.0.1:8000/docs`). |
| `poetry run python manage.py migrate` | Executa `alembic upgrade head`. |
| `poetry run python manage.py makemigrations -n nome` | Gera nova migração Alembic a partir dos models. |
| `poetry run python manage.py showmigrations` | Mostra revisão atual e histórico de migrações. |
| `poetry run python manage.py create_admin` | Cria ou atualiza um usuário administrador. |
| `poetry run python manage.py generate-keys` | Gera `SECRET_KEY` e `POSTGRES_PASSWORD` seguros. |
| `poetry run python manage.py test` | Roda `ruff`, auditoria AppSec, `pytest`, `vitest` e `tsc --noEmit`. |
| `poetry run python manage.py visual-qa` | Executa auditoria visual responsiva em Chrome Headless. |

---

## 5. Backup Automático e Restauração Interativa (`manage.py`)

O `manage.py` possui comandos nativos (somente biblioteca padrão Python, sem precisar de Poetry no servidor) para fazer backup do **PostgreSQL rodando no Docker** (ou SQLite com `--mode sqlite`), enviar o backup por e-mail para a conta SMTP configurada e restaurar interativamente:

```bash
# Backup local + envio automático por e-mail (para BACKUP_EMAIL_TO ou SMTP_USER do .env)
python3 manage.py create_backup --send-email

# Listar backups salvos
python3 manage.py list_backups

# Restaurar interativamente (escolhe pelo número e cria backup -pre-restore antes)
python3 manage.py restore_backup
```

### Criptografia AES-256 do backup (recomendado para LGPD)
Crie uma senha forte em `~/.medqr_backup_key` (`chmod 600 ~/.medqr_backup_key`). Quando esse arquivo existe, `create_backup` cifra automaticamente o `.sql.gz` em `.sql.gz.enc` (AES-256-CBC + PBKDF2) antes de salvar/enviar por e-mail, e `restore_backup` descriptografa automaticamente.

### Agendamento automático no servidor com Docker (`crontab` diário às 03:00)
Rode o comando abaixo **no host onde o Docker está executando** (ex.: Raspberry Pi). Ele já inclui o `PATH` para o `docker` funcionar dentro do `cron`:

```bash
mkdir -p "$HOME/backups/medqr" && (crontab -l 2>/dev/null | grep -v "manage.py create_backup"; echo "0 3 * * * PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin cd $HOME/Desktop/medqr && /usr/bin/python3 manage.py create_backup --send-email >> $HOME/backups/medqr/backup.log 2>&1") | crontab -
```

Para conferir se o agendamento foi salvo:
```bash
crontab -l
```

---

## 6. Pipeline de Verificação e CI

O workflow `.github/workflows/ci.yml` executa automaticamente a cada push/PR:
1. **Lint Python:** `ruff check --no-cache backend manage.py`
2. **Backend (SQLite limpo):** `pytest -q`
3. **Backend (PostgreSQL 16):** `alembic upgrade head` + `pytest -q`
4. **Frontend & Paridade:** `npm test` (Vitest + `shared/fixtures/`), `npm run typecheck` (`tsc -b --noEmit`) e `npm run build` (Vite + PWA).
