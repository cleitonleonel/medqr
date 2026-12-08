<p align="center">
  <a href="https://medqr.isolutionstech.com.br/">
    <img src="assets/logo-medqr-light.svg" alt="MedQR — Identificação Médica Offline" width="340" />
  </a>
</p>

# MedQR — Documentação Oficial

> 🌐 **Site oficial:** [https://medqr.isolutionstech.com.br/](https://medqr.isolutionstech.com.br/) · 🧪 **Modo Sandbox (sem cadastro):** [https://medqr.isolutionstech.com.br/demo](https://medqr.isolutionstech.com.br/demo) · 📷 **Leitor Offline (PWA):** [https://medqr.isolutionstech.com.br/ler](https://medqr.isolutionstech.com.br/ler)

**MedQR** é um sistema completo de **identificação médica de emergência** que gera carteiras físicas e digitais (CR80 em PDF/PNG, tela de bloqueio 9:16 e adesivo) com **QR Code autossuficiente e 100% offline** (protocolo `MQ1`).

---

## 📸 Galeria de Telas

| Painel Principal (Dark · M3) | Cadastro + Prévia CR80 (Light · M3) |
|---|---|
| ![Painel Principal](assets/screenshots/dashboard_desktop_dark.png) | ![Cadastro e Prévia CR80](assets/screenshots/person_new_desktop_light.png) |

| Emissão da Carteira & QR Offline | Leitor PWA 100% Offline |
|---|---|
| ![Emissão da Carteira](assets/screenshots/person_detail_desktop_light.png) | ![Leitor Offline](assets/screenshots/reader_desktop_dark.png) |

Os dados médicos essenciais viajam **dentro do próprio QR Code** (JSON enxuto → GZIP → Base64 URL-safe → AES-256-GCM opcional). O leitor é um **PWA** que decodifica tudo localmente no navegador — mesmo sem sinal de internet e sem depender do servidor.

---

## Principais Recursos

| Área | Funcionalidades |
|---|---|
| **Cadastro Médico** | Formulário em 6 etapas (Dados pessoais, Informações médicas, Medicamentos, Emergência, Profissionais, Adicionais) com prévia ao vivo da carteira CR80 (frente e verso) e medidor de tamanho do QR. |
| **Emissão de Artefatos** | Carteira CR80 (`85,6 × 54 mm`) em **PDF** e **PNG**, **Papel de parede 9:16** para tela de bloqueio, **Adesivo PNG**, impressão direta e exportação **JSON**. |
| **Protocolo `MQ1` Offline** | Compressão GZIP nível 9, fragmentação automática em múltiplos QR Codes acima do limite seguro (`900` chars) e criptografia opcional **AES-256-GCM** com PBKDF2-HMAC-SHA256. |
| **Leitor PWA (`/ler`)** | Leitura por câmera, upload de imagem ou colagem de código/link `#MQ1`. Funciona sem login e sem internet (app shell cacheado via Service Worker). |
| **Modo Híbrido (Opcional)** | Link público revogável (`/p/{token}`) e QR dinâmico para exibir dados atualizados sem reimprimir a carteira (nunca expõe CPF, endereço ou foto). |
| **Segurança & LGPD** | RBAC (`admin` / `operator`), anti-IDOR, minimização de dados no QR, privacidade granular por seção, rate limit de login, CSP no Nginx e trilha de auditoria sem dados clínicos. |
| **Design System** | Interface responsiva mobile-first seguindo **Material Design 3**, temas claro e escuro, contraste WCAG AA e alvos de toque `>= 44 px`. |

---

## Navegação da Documentação

- **[Instalação e Deploy](INSTALACAO_DEPLOY.md)** — Docker Compose, Raspberry Pi (ARM 32-bit), desenvolvimento local com Poetry + `manage.py`, HTTPS e migrações Alembic.
- **[Arquitetura do Sistema](ARQUITETURA.md)** — Visão técnica, stack, diagramas de fluxo, paridade Python ⇄ TypeScript e estratégia PWA.
- **[Protocolo QR Offline (`MQ1`)](FORMATO_QR.md)** — Especificação do envelope, compressão, fragmentação, criptografia AES-256-GCM e compatibilidade de versões.
- **[Referência da API REST](API.md)** — Todos os endpoints, papéis RBAC, parâmetros e códigos de status.
- **[Segurança e LGPD](SEGURANCA_LGPD.md)** — Modelo de ameaças, controles defensivos, minimização de dados e auditoria estática.

---

## Início Rápido (Docker)

```bash
cp .env.example .env
# Gere uma SECRET_KEY forte (>= 32 caracteres) e defina POSTGRES_PASSWORD e ADMIN_PASSWORD
python3 -c "import secrets; print(secrets.token_urlsafe(48))"
docker compose up -d --build
```

Acesse em **`http://localhost:8080`** (ou na porta definida em `HTTP_PORT`).
