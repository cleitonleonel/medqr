# Segurança e Privacidade (LGPD)

Dados médicos são **dados pessoais sensíveis** sob a LGPD (Lei nº 13.709/2018). O MedQR aplica privacidade desde a concepção (*Privacy by Design*) em todas as camadas.

---

## 1. Minimização de Dados no QR Code

- **CPF, endereço residencial e foto nunca entram no QR Code** nem no perfil público híbrido (`/p/{token}`).
- Campos vazios são removidos antes da serialização (`medical_id` v1).
- **Privacidade granular:** na emissão da carteira, o operador pode escolher incluir ou omitir seções opcionais (`medicamentos`, `profissionais`, `vacinas`, `informações adicionais`), mantendo sempre os dados vitais de emergência (nome, tipo sanguíneo, alergias, condições e contatos).
- **Aviso explícito de exposição:** ao gerar QR sem criptografia (recomendado para emergências onde o socorrista não sabe a senha), a interface exibe alerta claro de privacidade.

---

## 2. Criptografia Opcional (`MQ1.E`)

- **Algoritmo:** AES-256-GCM autenticado (`AAD = MQ1.E`) aplicado após a compressão GZIP.
- **Derivação de chave:** PBKDF2-HMAC-SHA256 com **200.000 iterações** e `salt` aleatório de 16 bytes.
- **Zero conhecimento:** a senha de leitura **nunca** é salva no banco nem incluída no QR Code. A descriptografia ocorre 100% no navegador do socorrista via WebCrypto API.

---

## 3. Autenticação, RBAC e Anti-IDOR

- **Senhas:** `bcrypt` com pré-hash SHA-256 (evita o limite silencioso de 72 bytes do bcrypt).
- **Sessão:** JWT assinado com `SECRET_KEY` (`>= 32` caracteres obrigatórios em `ENVIRONMENT=production`).
- **Rate limit de login:** proteção contra força bruta na rota `/api/auth/login`.
- **RBAC + Anti-IDOR:**
  - `operator` só visualiza, edita, emite ou exclui registros onde `owner_id == current_user.id`.
  - `admin` gerencia usuários e audita eventos, com proteção contra auto-desativação ou remoção do próprio privilégio administrativo.

---

## 4. Trilha de Auditoria sem Dados Médicos

A tabela `audit_logs` registra **apenas**:
- Ator (`user_id`, `username`)
- Ação (`login`, `person.create`, `person.update`, `person.delete`, `qr.generate`, `public_link.enable`, etc.)
- Alvo (`target_type`, `target_id`), IP e timestamp

**Nunca** são gravados nomes de pacientes, CPF, alergias, doenças, medicações ou payloads nos logs de aplicação ou em `audit_logs`.

---

## 5. Proteções Defensivas

| Vetor | Controle aplicado |
|---|---|
| **GZIP Bomb** | Limite estrito de bytes na descompressão tanto no Python quanto no TypeScript (`pako`). |
| **Image Bomb** | `Image.MAX_IMAGE_PIXELS = 25_000_000`, validação de tamanho (5 MB) e assinatura mágica no upload de foto e leitura de QR. |
| **Path Traversal** | Nomes de arquivo gerados a partir do ID numérico validado e resolução confinada ao `UPLOAD_DIR`. |
| **XSS / Clickjacking / Sniffing** | Headers no Nginx (`frontend/security_headers.conf`): `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`. |
| **Cache de Dados Médicos** | Service Worker cacheia somente o app shell; respostas `/api/*` nunca são cacheadas. |
| **Integridade Referencial** | `PRAGMA foreign_keys=ON` no SQLite espelhando `ON DELETE CASCADE` do PostgreSQL 16. |

---

## 6. Auditoria Automatizada

Em ambiente local com as skills da squad, execute:

```bash
poetry run python .agents/skills/medqr-appsec-lgpd/scripts/security_audit.py
```

O script verifica estaticamente headers de segurança, segredos hardcoded, configuração de produção, minimização no payload e padrões de risco no backend e frontend.
