<div align="center">
  <a href="https://medqr.isolutionstech.com.br/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-medqr-dark.svg" />
      <source media="(prefers-color-scheme: light)" srcset="docs/assets/logo-medqr-light.svg" />
      <img src="docs/assets/logo-medqr-light.svg" alt="MedQR — Identificação Médica Offline" width="400" />
    </picture>
  </a>

  <h3>🩺 Carteira médica de emergência com QR Code autossuficiente e leitura 100% offline</h3>

  <p>
    Os dados clínicos viajam <strong>dentro do próprio QR Code</strong> (protocolo <code>MQ1</code>) — sem depender de internet, sem API e sem login na hora do socorro.
  </p>

  <p>
    <a href="https://medqr.isolutionstech.com.br/">
      <img src="https://img.shields.io/badge/🌐%20Acessar%20Sistema-medqr.isolutionstech.com.br-0F766E?style=for-the-badge" alt="Acessar MedQR" />
    </a>
    <a href="https://medqr.isolutionstech.com.br/demo">
      <img src="https://img.shields.io/badge/🧪%20Testar%20Sandbox-Sem%20Cadastro-D62839?style=for-the-badge" alt="Testar Modo Sandbox" />
    </a>
    <a href="https://medqr.isolutionstech.com.br/ler">
      <img src="https://img.shields.io/badge/📷%20Leitor%20Offline-PWA%20Sem%20Login-14213D?style=for-the-badge" alt="Abrir Leitor Offline" />
    </a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Protocolo-MQ1%20Offline-0F766E?style=flat-square" alt="Protocolo MQ1 Offline" />
    <img src="https://img.shields.io/badge/Python-3.12%2B-14213D?style=flat-square&logo=python&logoColor=white" alt="Python 3.12+" />
    <img src="https://img.shields.io/badge/React-18%20%2B%20TypeScript-0F766E?style=flat-square&logo=react&logoColor=white" alt="React 18 + TypeScript" />
    <img src="https://img.shields.io/badge/UI-Material%20Design%203-0F766E?style=flat-square&logo=materialdesign&logoColor=white" alt="Material Design 3" />
    <img src="https://img.shields.io/badge/Docker-amd64%20%7C%20arm64%20%7C%20armv7l-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Multi-arch" />
    <img src="https://img.shields.io/badge/LGPD-Privacy%20by%20Design-D62839?style=flat-square" alt="LGPD Privacy by Design" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/Licen%C3%A7a-MIT-14213D?style=flat-square" alt="Licença MIT" /></a>
  </p>

  <p>
    <a href="#-schema-do-protocolo-offline-mq1">🧬 Schema MQ1</a> ·
    <a href="#-galeria-de-telas">📸 Telas</a> ·
    <a href="#-principais-funcionalidades">✨ Recursos</a> ·
    <a href="#-arquitetura-em-alto-nível">🏗️ Arquitetura</a> ·
    <a href="#-execução-rápida-com-docker-produção--raspberry-pi">🐳 Docker & Raspberry Pi</a> ·
    <a href="#-documentação-completa-github-pages">📚 Documentação</a>
  </p>
</div>

---

## 🌐 Acesse Agora

Experimente o **MedQR** em produção:
- **🔗 Plataforma completa:** **[https://medqr.isolutionstech.com.br/](https://medqr.isolutionstech.com.br/)**
- **🧪 Modo Sandbox (sem cadastro — edite, baixe carteirinha CR80 PNG ou importe um QR antigo para atualizar):** **[https://medqr.isolutionstech.com.br/demo](https://medqr.isolutionstech.com.br/demo)**
- **📷 Leitor / Decodificador Offline (sem login):** **[https://medqr.isolutionstech.com.br/ler](https://medqr.isolutionstech.com.br/ler)**

---

## 🧬 Schema do Protocolo Offline (`MQ3` · retrocompatível com `MQ2` e `MQ1`)

O formato dos dados que viajam dentro do QR Code é aberto, versionado e validado em **Python e TypeScript** pelo mesmo JSON Schema:

- **📄 JSON Schema oficial (`v1`):** [`shared/schema/medical_id.v1.schema.json`](shared/schema/medical_id.v1.schema.json)
- **🗺️ Mapa de chaves compactas (`MQ2`/`MQ3`):** [`shared/schema/mq2_keymap.v1.json`](shared/schema/mq2_keymap.v1.json)
- **📚 Dicionário médico PT-BR (`zdict` `MQ3`):** [`shared/schema/mq3_zdict.v1.txt`](shared/schema/mq3_zdict.v1.txt)
- **📦 Fixtures de paridade Python ⇄ TypeScript (`MQ1` + `MQ2` + `MQ3`):** [`shared/fixtures/`](shared/fixtures/)
- **📖 Especificação completa (Raw DEFLATE + `zdict`, Base43, GZIP, Base64URL, AES-256-GCM, Ed25519 e fragmentação):** [`docs/FORMATO_QR.md`](docs/FORMATO_QR.md)

| Bloco no QR (`medical_id` v1) | Campos incluídos |
|---|---|
| **`person`** | `name`, `birth_date`, `sex`, `blood_type`, `phone`, `city`, `state`, `notes` |
| **`medical`** | `drug_allergies`, `food_allergies`, `drug_intolerances`, `chronic_diseases`, `neurological_conditions`, `cardiovascular_conditions`, `respiratory_conditions`, `surgeries`, `hospitalizations`, `other_conditions`, `seizures`, `vaccines` *(opcional)*, `organ_donor`, `advance_directives` |
| **`medications`** *(opcional)* | `name`, `dosage`, `presentation`, `time`, `posology`, `notes` |
| **`emergency_contacts`** | `name`, `relationship`, `phone`, `alt_phone` |
| **`professionals`** *(opcional)* | `name`, `specialty`, `phone`, `institution` |
| **`additional_info`** *(opcional)* | Instruções rápidas de emergência |

> 🔒 **Privacidade LGPD (minimização):** **CPF, endereço completo e foto nunca entram no QR Code** (`build_payload`). Campos opcionais podem ser omitidos individualmente na hora da emissão.

---

## 📸 Galeria de Telas

Interface responsiva seguindo **Material Design 3** do Google, com temas **claro e escuro**, contraste **WCAG AA** e pré-visualização em tempo real da carteira médica CR80.

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/screenshots/dashboard_desktop_dark.png" alt="Painel Principal — Tema Escuro" /><br />
      <sub><strong>📊 Painel Principal (Dark · Material Design 3)</strong></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/screenshots/person_new_desktop_light.png" alt="Novo Cadastro com Prévia da Carteira CR80" /><br />
      <sub><strong>🪪 Cadastro em 6 Etapas + Prévia CR80 ao Vivo (Light)</strong></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/screenshots/person_detail_desktop_light.png" alt="Emissão da Carteira CR80 e QR Offline" /><br />
      <sub><strong>🖨️ Emissão PDF/PNG, Tela de Bloqueio 9:16 e Link Híbrido</strong></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/screenshots/reader_desktop_dark.png" alt="Leitor PWA 100% Offline" /><br />
      <sub><strong>📷 Leitor PWA 100% Offline (Câmera, Imagem ou Código MQ1)</strong></sub>
    </td>
  </tr>
</table>

<p align="center">
  <strong>📱 Experiência Mobile-First (Navigation Bar M3 & Alvos de Toque ≥ 44 px)</strong>
</p>

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/screenshots/dashboard_mobile_light.png" alt="Painel Mobile Light" width="290" /><br />
      <sub><strong>📱 Painel Mobile (Tema Claro)</strong></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/screenshots/reader_mobile_dark.png" alt="Leitor Offline Mobile Dark" width="290" /><br />
      <sub><strong>🚨 Leitor de Emergência Offline (Tema Escuro)</strong></sub>
    </td>
  </tr>
</table>

---

## ✨ Principais Funcionalidades

Em emergências médicas, cada segundo conta — e nem sempre há sinal de internet. O **MedQR** embute os dados vitais (nome, tipo sanguíneo, alergias, condições crônicas, medicamentos e contatos de emergência) **diretamente no QR Code** com compressão `GZIP` + `Base64 URL-safe` e criptografia opcional `AES-256-GCM`.

| | Recurso | Como funciona |
| :-: | :--- | :--- |
| 📝 | **Cadastro em 6 etapas** | Dados pessoais, informações médicas, medicamentos, contatos de emergência, profissionais e observações — com prévia ao vivo da carteira CR80 e medidor de tamanho do QR. |
| 🪪 | **Emissão & QR Personalizado** | Carteira **CR80 (`85,6 × 54 mm`)** em **PDF** e **PNG**, **Tela de bloqueio 9:16**, **Adesivo PNG** e **QR Code customizável** (logo MedQR no centro, 6 modelos prontos, degradê, cores e formatos de módulos/cantos). |
| 📡 | **Leitor PWA 100% Offline** | Rota `/ler` funciona sem login e sem internet (câmera, upload de imagem ou código/link `#MQ1`), remontando automaticamente QR Codes múltiplos em qualquer ordem. |
| ✉️ | **Cadastro com Aprovação & SMTP** | Tela pública `/cadastro` para solicitação de acesso; o admin aprova/recusa em `/usuarios` e o sistema envia e-mail padronizado de boas-vindas com **GIF tutorial em PT-BR** via SMTP (`.env`). |
| 🔗 | **Modo Híbrido Opcional** | Link público revogável (`/p/{token}`) e QR dinâmico para manter a ficha atualizada sem reimprimir a carteira (nunca expõe CPF, endereço ou foto). |
| 🛡️ | **Segurança, Ed25519 & LGPD** | Minimização de dados no QR, criptografia **AES-256-GCM** (PBKDF2 200k), **assinatura digital offline Ed25519** verificável no leitor, revogação real de sessões JWT (`token_version`), RBAC/anti-IDOR e auditoria sem dados clínicos. |
| 🎨 | **Material Design 3** | Superfícies tonais claro/escuro, navegação adaptativa (Drawer + Bottom Navigation Pill), contraste WCAG AA e 0 overflow em Desktop, Tablet e Mobile. |

---

## 🏗️ Arquitetura em Alto Nível

```mermaid
flowchart LR
  User["👤 Operador / Socorrista"] --> Nginx["🌐 Frontend Nginx + PWA (:8080)"]
  Nginx -->|"App Shell (estático)"| SW["⚡ Service Worker (Offline)"]
  Nginx -->|"/api/*"| API["🚀 Backend FastAPI (:8000)"]
  API --> DB["🗄️ PostgreSQL 16 / SQLite"]
  API --> Uploads["🖼️ Volume /data/uploads (Fotos)"]
  User -.->|"📷 Leitura /ler (100% Offline)"| SW
```

---

## 🐳 Execução Rápida com Docker (Produção & Raspberry Pi)

```bash
cp .env.example .env

# 🔐 Gere uma SECRET_KEY forte (>= 32 caracteres):
python3 -c "import secrets; print(secrets.token_urlsafe(48))"

# ✏️ Edite o .env definindo POSTGRES_PASSWORD, SECRET_KEY e ADMIN_PASSWORD
docker compose up -d --build
```

- 🔌 **Sem conflito de portas:** apenas o `frontend` (Nginx) publica porta no host (`${HTTP_PORT:-8080}:80`); `db` e `backend` ficam isolados na rede interna do Docker.
- 🍓 **Pronto para Raspberry Pi / ARM 32-bit (`armv7l`):** o [`backend/Dockerfile`](backend/Dockerfile) detecta a arquitetura automaticamente em *multi-stage build*, compila `pillow`, `zxing-cpp` e `cffi` com `CMAKE_BUILD_PARALLEL_LEVEL=1` e usa `psycopg` + `libpq5`.
- 🔒 **HTTPS:** obrigatório no celular para câmera (`getUserMedia`) e WebCrypto (`MQ1.E`). Coloque um proxy TLS (Caddy, Traefik ou Nginx) na frente e configure `CORS_ORIGINS`.
- 📋 **Logs e recarga do `.env` em produção:**
  ```bash
  docker compose logs -f --tail=50 backend      # acompanhar logs em tempo real
  docker compose up -d --force-recreate backend # recarregar após editar o .env (ex.: SMTP)
  ```

---

## 💻 Desenvolvimento Local (Poetry + `manage.py`)

Pré-requisitos: **Python 3.12+**, **Poetry** e **Node.js 22+**.

```bash
poetry install
cd frontend && npm install && cd ..

# 🚀 Sobe backend (:8000) + frontend (:5173), cria backend/.env e aplica migrações:
poetry run python manage.py dev
```

> 💡 **Dica:** no modo local, o backend lê **`backend/.env`** (no Docker Compose, lê o **`.env`** da raiz). Para testar e-mail SMTP localmente, coloque as variáveis `SMTP_*` em `backend/.env`.

<details>
<summary><strong>🛠️ Ver todos os comandos do <code>manage.py</code></strong></summary>

| Comando | Descrição |
|---|---|
| `poetry run python manage.py dev` | Sobe API FastAPI (`:8000`) + Vite (`:5173`) em paralelo. |
| `poetry run python manage.py runserver` | Sobe apenas a API FastAPI (`http://127.0.0.1:8000/docs`). |
| `poetry run python manage.py migrate` | Aplica migrações Alembic (`upgrade head`). |
| `poetry run python manage.py makemigrations -n nome` | Gera nova migração Alembic a partir dos models. |
| `poetry run python manage.py showmigrations` | Mostra revisão atual e histórico de migrações. |
| `poetry run python manage.py create_admin` | Cria ou atualiza um usuário administrador. |
| `poetry run python manage.py generate-keys` | Gera `SECRET_KEY` e `POSTGRES_PASSWORD` seguros. |
| `poetry run python manage.py test` | Executa `ruff`, auditoria AppSec, `pytest`, `vitest` e `tsc --noEmit`. |
| `poetry run python manage.py visual-qa` | Auditoria visual e responsiva automatizada em Chrome Headless (42 combinações). |
| `python3 manage.py create_backup [--send-email]` | Faz backup compactado do PostgreSQL no Docker (ou `--mode sqlite`) e envia opcionalmente por e-mail SMTP. |
| `python3 manage.py list_backups` | Lista os backups salvos com data e tamanho. |
| `python3 manage.py restore_backup [ARQUIVO]` | Restaura um backup de forma interativa (cria backup `-pre-restore` antes). |

</details>

---

## 📚 Documentação Completa (GitHub Pages)

Toda a documentação técnica está em [`docs/`](docs/) e é publicada automaticamente no **GitHub Pages** pelo workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml):

| Guia | Conteúdo |
|---|---|
| 📘 **[Visão Geral](docs/README.md)** | Introdução, galeria, recursos principais e início rápido. |
| 🚀 **[Instalação e Deploy](docs/INSTALACAO_DEPLOY.md)** | Variáveis `.env`, Docker Compose, Raspberry Pi (`armv7l`), HTTPS, Poetry e CI. |
| 🏗️ **[Arquitetura do Sistema](docs/ARQUITETURA.md)** | Stack, diagramas Mermaid, paridade Python ⇄ TypeScript e estratégia PWA. |
| 🧬 **[Protocolo QR Offline (`MQ1`)](docs/FORMATO_QR.md)** | Envelope, compressão GZIP, fragmentação, criptografia AES-256-GCM e schema `medical_id` v1. |
| 📡 **[Referência da API REST](docs/API.md)** | Endpoints completos, papéis RBAC e códigos de resposta. |
| 🛡️ **[Segurança e LGPD](docs/SEGURANCA_LGPD.md)** | Minimização de dados, anti-IDOR, auditoria sem dados clínicos e controles defensivos. |

---

## ✅ Qualidade, Paridade e CI

```bash
poetry run python manage.py test
cd frontend && npm run build
```

O pipeline [`.github/workflows/ci.yml`](.github/workflows/ci.yml) valida automaticamente a cada push/PR:
- 🧹 `ruff` (lint Python)
- 🧪 `pytest` em **SQLite limpo** e **PostgreSQL 16** (com `alembic upgrade head`)
- 🔁 `vitest` (incluindo paridade **Python ⇄ TypeScript** via [`shared/fixtures/`](shared/fixtures/))
- 📦 `tsc -b --noEmit` e `vite build` (bundle + Service Worker PWA)

---

## ⚖️ Privacidade, Aviso Legal e Licença

- **LGPD:** dados de saúde são **dados pessoais sensíveis** (Lei nº 13.709/2018). Em ambiente assistencial real, valide os fluxos operacionais com profissionais de saúde e com o encarregado de dados (DPO) da sua instituição.
- **Licença:** distribuído sob a **[Licença MIT](LICENSE)**.
