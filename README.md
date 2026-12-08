# MedQR — Identificação Médica com QR Code Offline

Sistema completo para cadastro de dados médicos de emergência e emissão de **carteiras CR80 (PDF/PNG)**, **tela de bloqueio (9:16)** e **adesivos** cujo **QR Code carrega os próprios dados** (`MQ1`: JSON enxuto → GZIP → Base64 URL-safe → AES-256-GCM opcional).

O leitor é um **PWA** (`/ler`) que decodifica os dados **100% localmente no navegador**, sem internet, sem login e mesmo com o servidor desligado.

---

## Documentação Completa (GitHub Pages & `docs/`)

Toda a documentação detalhada está organizada em [`docs/`](docs/) e pronta para publicação no **GitHub Pages**:

- **[Visão Geral](docs/README.md)** — Resumo funcional e início rápido.
- **[Instalação e Deploy](docs/INSTALACAO_DEPLOY.md)** — Docker Compose, Raspberry Pi (ARM 32-bit), desenvolvimento local, variáveis `.env` e HTTPS.
- **[Arquitetura do Sistema](docs/ARQUITETURA.md)** — Stack, diagramas Mermaid, paridade Python ⇄ TypeScript e estratégia PWA.
- **[Protocolo QR Offline (`MQ1`)](docs/FORMATO_QR.md)** — Especificação do envelope, fragmentação, criptografia AES-256-GCM e schema `medical_id` v1.
- **[Referência da API REST](docs/API.md)** — Todos os endpoints, RBAC e códigos de status.
- **[Segurança e LGPD](docs/SEGURANCA_LGPD.md)** — Minimização de dados, anti-IDOR, auditoria sem dados clínicos e controles defensivos.

### Como ativar o GitHub Pages no repositório
1. Acesse **Settings → Pages** no GitHub.
2. Em **Build and deployment → Source**, selecione **GitHub Actions** (o workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) já publica a pasta `docs/` automaticamente a cada push em `main`/`master`).
   *(Alternativamente, você também pode escolher **Deploy from a branch** → `main` → `/docs`.)*

---

## Principais Funcionalidades

- **Cadastro médico em 6 etapas** com prévia ao vivo da carteira CR80 (`85,6 × 54 mm`, frente e verso) e medidor em tempo real do tamanho do QR Code.
- **Emissão multiformato:** Carteira CR80 em **PDF** e **PNG**, **Tela de bloqueio 9:16**, **Adesivo PNG**, impressão direta e exportação **JSON**.
- **Protocolo `MQ1` 100% offline:** GZIP nível 9, fragmentação automática acima de `900` caracteres (`QR_MAX_CHARS`) e criptografia opcional **AES-256-GCM** com PBKDF2-HMAC-SHA256 (200.000 iterações).
- **Modo híbrido opcional:** link público revogável (`/p/{token}`) e QR dinâmico para manter a ficha sempre atualizada sem reimprimir o QR (CPF, endereço e foto nunca são expostos).
- **Leitor PWA (`/ler`):** leitura por câmera, upload de imagem ou colagem de código/link `#MQ1`, funcional 100% offline.
- **Interface Material Design 3:** responsiva (mobile-first), temas claro e escuro, contraste WCAG AA e alvos de toque `>= 44 px`.
- **Segurança & LGPD:** RBAC (`admin` / `operator`), anti-IDOR, privacidade granular no QR, rate limit de login, CSP no Nginx e trilha de auditoria sem dados médicos.

---

## Arquitetura em Alto Nível

```mermaid
flowchart LR
  User["Operador / Socorrista"] --> Nginx["Frontend Nginx + PWA (:8080)"]
  Nginx -->|"App Shell (estático)"| SW["Service Worker (Offline)"]
  Nginx -->|"/api/*"| API["Backend FastAPI (:8000)"]
  API --> DB["PostgreSQL 16 / SQLite"]
  API --> Uploads["Volume /data/uploads (Fotos)"]
  User -.->|"Leitura /ler (100% Offline)"| SW
```

---

## Execução com Docker (Produção & Raspberry Pi)

```bash
cp .env.example .env
# Gere uma SECRET_KEY forte (>= 32 caracteres):
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
# Edite o .env definindo POSTGRES_PASSWORD, SECRET_KEY e ADMIN_PASSWORD
docker compose up -d --build
```

- Apenas o `frontend` (Nginx) expõe porta no host (`${HTTP_PORT:-8080}:80`); `db` e `backend` ficam isolados na rede interna do Docker.
- **Suporte a Raspberry Pi / ARM 32-bit (`armv7l`):** o [`backend/Dockerfile`](backend/Dockerfile) usa multi-stage build com detecção automática de arquitetura (compila `pillow`/`zxing-cpp`/`cffi` com `CMAKE_BUILD_PARALLEL_LEVEL=1` e usa `psycopg` + `libpq5`).
- **HTTPS:** necessário no celular para câmera (`getUserMedia`) e WebCrypto (`MQ1.E`). Coloque um proxy TLS (Caddy, Traefik ou Nginx) na frente e configure `CORS_ORIGINS`.

---

## Desenvolvimento Local (Poetry + `manage.py`)

Pré-requisitos: **Python 3.12+**, **Poetry** e **Node.js 22+**.

```bash
poetry install
cd frontend && npm install && cd ..

# Sobe backend (:8000) + frontend (:5173) juntos, cria backend/.env e aplica migrações:
poetry run python manage.py dev
```

Comandos úteis do [`manage.py`](manage.py):
- `poetry run python manage.py migrate` — aplica migrações Alembic (`upgrade head`)
- `poetry run python manage.py makemigrations -n nome` — gera nova migração a partir dos models
- `poetry run python manage.py showmigrations` — exibe revisão atual e histórico
- `poetry run python manage.py create_admin` — cria ou atualiza um administrador
- `poetry run python manage.py generate-keys` — gera `SECRET_KEY` e `POSTGRES_PASSWORD` fortes
- `poetry run python manage.py runserver` — sobe apenas a API FastAPI (`http://127.0.0.1:8000/docs`)
- `poetry run python manage.py test` — roda `ruff`, auditoria AppSec, `pytest`, `vitest` e `tsc --noEmit`

---

## Testes e Verificações

```bash
poetry run python manage.py test
cd frontend && npm run build
```

O diretório [`shared/fixtures/`](shared/fixtures/) mantém payloads e QR Codes de referência gerados pelo backend e validados pelo frontend, garantindo paridade estrita **Python ⇄ TypeScript** no CI (`.github/workflows/ci.yml`) em SQLite e PostgreSQL 16.

---

## Aviso Legal e Privacidade

Dados de saúde são **dados pessoais sensíveis** (LGPD — Lei nº 13.709/2018). Em uso real, valide os fluxos operacionais com profissionais de saúde e com o encarregado de dados (DPO) da sua instituição.
