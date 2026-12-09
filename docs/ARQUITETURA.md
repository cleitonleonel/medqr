# Arquitetura do Sistema

O MedQR foi projetado em duas camadas desacopladas com **paridade criptográfica e de serialização estrita** entre o backend (Python) e o frontend (TypeScript), garantindo que qualquer QR Code gerado pelo servidor seja lido localmente no navegador sem rede.

---

## Stack Tecnológica

| Camada | Tecnologias |
|---|---|
| **Backend (API)** | Python 3.12+, FastAPI, SQLAlchemy 2, Alembic, Pydantic v2, PyJWT, bcrypt, Cryptography (AES-256-GCM / PBKDF2), ReportLab, Pillow, `qrcode`, `zxing-cpp`. |
| **Banco de Dados** | PostgreSQL 16 (produção / Docker / CI) e SQLite com `PRAGMA foreign_keys=ON` (desenvolvimento local / testes rápidos). |
| **Frontend (SPA + PWA)** | React 18, TypeScript, Vite, Tailwind CSS (tokens Material Design 3), Radix UI, React Hook Form + Zod, `pako` (GZIP), WebCrypto API, `jsQR` / BarcodeDetector, `vite-plugin-pwa` (Workbox). |
| **Infraestrutura** | Docker Compose (`postgres:16-alpine`, `python:3.12-slim` multi-stage, `nginx:1.27-alpine`), GitHub Actions CI + GitHub Pages. |

---

## Diagrama de Arquitetura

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

## Fluxo do Protocolo Offline (`MQ3` padrão · `MQ2`/`MQ1` legados)

```mermaid
flowchart TD
  Form["Cadastro Médico (PersonData)"] --> Minimize["Minimização LGPD (remove CPF, endereço, foto e campos vazios)"]
  Minimize --> JSON["JSON medical_id v1 (+ _sig Ed25519 opcional)"]
  JSON --> Compact["Compactação de chaves + normalização reversível + Raw DEFLATE c/ zdict PT-BR"]
  Compact --> Enc{"Criptografar?"}
  Enc -->|Não| B43G["Base43 Alfanumérico → MQ3.G.GID.idx.total.dados"]
  Enc -->|Sim| AES["PBKDF2 (200k) + AES-256-GCM → MQ3.E.GID.idx.total.dados"]
  B43G --> Split["Fragmentação se > QR_MAX_CHARS (900)"]
  AES --> Split
  Split --> QR["QR Code PNG / Carteira CR80 PDF / Lockscreen 9:16 / Adesivo"]
```

---

## Paridade Python ⇄ TypeScript

Toda alteração nos protocolos `MQ3`/`MQ2`/`MQ1`, na compressão Raw DEFLATE (com/sem `zdict`) / GZIP, na codificação Base43/Base64URL, na criptografia AES-256-GCM ou no schema `medical_id` v1 é validada por fixtures compartilhadas em `shared/fixtures/`, pelo mapa `shared/schema/mq2_keymap.v1.json`, pelo dicionário congelado `shared/schema/mq3_zdict.v1.txt` e pelo JSON Schema em `shared/schema/medical_id.v1.schema.json`:

| Responsabilidade | Backend (Python) | Frontend (TypeScript) |
|---|---|---|
| Montagem, minimização, mapa `MQ2` e normalização `MQ3` | `backend/app/services/qr_service.py` | `frontend/src/utils/medicalPayload.ts` |
| Dicionário médico congelado (`zdict` `MQ3`) | `backend/app/services/mq3_dict.py` | `frontend/src/utils/mq3Dict.ts` |
| Compressão Raw DEFLATE/GZIP e Base43/Base64URL | `backend/app/services/compression_service.py` | `frontend/src/utils/compression.ts` |
| Criptografia AES-256-GCM | `backend/app/services/crypto_service.py` | `frontend/src/utils/crypto.ts` |
| Envelopes `MQ3`/`MQ2`/`MQ1` e fragmentação | `backend/app/services/qr_service.py` | `frontend/src/utils/qrEncoder.ts` / `qrDecoder.ts` |
| Testes de paridade | `backend/tests/test_pipeline.py` | `frontend/src/utils/__tests__/pipeline.test.ts` |

---

## Estrutura de Diretórios

```text
medqr/
├── backend/
│   ├── alembic/                 # Migrações versionadas (SQLite e PostgreSQL 16)
│   ├── app/
│   │   ├── routers/             # auth.py, persons.py, qr.py, public.py, stats.py
│   │   ├── services/            # qr, compression, crypto, pdf, image, audit
│   │   ├── models.py            # User, Person, AuditLog
│   │   ├── schemas.py           # Validação Pydantic v2
│   │   ├── security.py          # bcrypt + SHA-256 pré-hash, JWT, RBAC, rate limit
│   │   └── config.py            # pydantic-settings
│   ├── tests/                   # Suíte Pytest (SQLite limpo + PostgreSQL 16)
│   └── Dockerfile               # Multi-stage compatível com amd64, arm64 e armv7l
├── frontend/
│   ├── src/
│   │   ├── components/          # MedicalCard, MedicalView, PayloadMeter, ui/* (M3)
│   │   ├── layouts/             # AppLayout (Drawer + Bottom Nav M3), PublicShell
│   │   ├── pages/               # Dashboard, People, PersonForm, PersonDetail, Reader, Users, Login, PublicProfile
│   │   ├── services/            # api.ts, auth.tsx
│   │   └── utils/               # Pipeline MQ1 100% offline
│   ├── nginx.conf               # Proxy reverso /api/* + SPA fallback + headers
│   ├── security_headers.conf    # CSP, HSTS, X-Frame-Options, Referrer-Policy
│   └── Dockerfile               # Build Node 22 + Runtime Nginx 1.27 Alpine
├── shared/
│   ├── fixtures/                # Payloads e QRs de referência (Python ⇄ TS)
│   └── schema/                  # medical_id.v1.schema.json
├── docs/                        # Documentação oficial (GitHub Pages)
├── docker-compose.yml           # Orquestração PostgreSQL + Backend + Frontend
└── manage.py                    # CLI unificada de dev, migrações, chaves e testes
```

---

## Estratégia PWA e Offline

- O Service Worker gerado pelo `vite-plugin-pwa` faz precache **exclusivamente do app shell** (HTML, JS, CSS, fontes e ícones).
- Rotas `/api/*` **nunca** entram no cache do Service Worker, garantindo que dados médicos autenticados não permaneçam em cache HTTP offline.
- A rota pública `/ler` funciona sem login e sem rede: decodifica QR Codes via câmera (`getUserMedia`), upload de imagem ou texto/link `#MQ1`.
