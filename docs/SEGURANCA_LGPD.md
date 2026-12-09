# Segurança e Privacidade (LGPD)

Dados médicos são **dados pessoais sensíveis** sob a LGPD (Lei nº 13.709/2018). O MedQR aplica privacidade desde a concepção (*Privacy by Design*) em todas as camadas.

---

## 1. Minimização de Dados no QR Code

- **CPF, endereço residencial e foto nunca entram no QR Code** nem no perfil público híbrido (`/p/{token}`).
- Campos vazios são removidos antes da serialização (`medical_id` v1).
- **Privacidade granular:** na emissão da carteira, o operador pode escolher incluir ou omitir seções opcionais (`medicamentos`, `profissionais`, `vacinas`, `plano de saúde / SUS`, `informações adicionais`), mantendo sempre os dados vitais de emergência (nome, tipo sanguíneo, alergias, condições, implantes, tratamentos em curso e contatos).
- **Aviso explícito de exposição:** ao gerar QR sem criptografia (recomendado para emergências onde o socorrista não sabe a senha), a interface exibe alerta claro de privacidade.

---

## 2. Criptografia Opcional (`MQ1.E`)

- **Algoritmo:** AES-256-GCM autenticado (`AAD = MQ1.E`) aplicado após a compressão GZIP.
- **Derivação de chave:** PBKDF2-HMAC-SHA256 com **200.000 iterações** e `salt` aleatório de 16 bytes.
- **Zero conhecimento:** a senha de leitura **nunca** é salva no banco nem incluída no QR Code. A descriptografia ocorre 100% no navegador do socorrista via WebCrypto API.

---

## 3. Autenticação, RBAC, Revogação de Sessão e Anti-IDOR

- **Senhas:** `bcrypt` com pré-hash SHA-256 (evita o limite silencioso de 72 bytes do bcrypt).
- **Sessão e Revogação Real:** JWT assinado com `SECRET_KEY` (`>= 32` caracteres obrigatórios em `ENVIRONMENT=production`) contendo `ver` (`token_version`). Trocar senha, alterar perfil, desativar usuário ou acionar `POST /api/auth/logout-all` incrementa `token_version` e **invalida imediatamente todos os tokens anteriores**.
- **Rate limit em múltiplas camadas (anti força bruta e anti-flood):**
  - **Nginx (`frontend/nginx.conf`):** `limit_req_zone` por IP real (`CF-Connecting-IP` / `$remote_addr`) com `10 req/min` (`burst=10`) em `/api/auth/*`, `20 req/s` (`burst=30`) em `/api/*`, `limit_conn 40` e retorno `429 Too Many Requests`.
  - **Backend (`auth.py` + `utils/net.py`):** janela deslizante por `(IP, usuário)` e por `IP` em `/api/auth/login` e `/api/auth/register`, extraindo o IP real com proteção anti-spoofing (confia em `CF-Connecting-IP`/`X-Real-IP`/`X-Forwarded-For` apenas de peers privados/loopback).
  - **Leitor offline `/ler`:** backoff local progressivo após 3 tentativas incorretas de senha em QR `MQ1.E`.
- **RBAC + Anti-IDOR:**
  - `operator` só visualiza, edita, emite ou exclui registros onde `owner_id == current_user.id`.
  - `admin` aprova/recusa solicitações, gerencia/exclui usuários e audita eventos, com proteção contra auto-desativação, auto-exclusão ou remoção do próprio privilégio administrativo.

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
| **XSS / Clickjacking / Sniffing / HSTS** | Headers no Nginx (`frontend/security_headers.conf`): `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`. |
| **Cache de Dados Médicos** | Service Worker cacheia somente o app shell; respostas `/api/*` nunca são cacheadas. |
| **Integridade Referencial** | `PRAGMA foreign_keys=ON` no SQLite espelhando `ON DELETE CASCADE` do PostgreSQL 16. |

---

## 6. Retenção, Exclusão, Backup e Auditoria Automatizada

- **Exclusão definitiva (Direito ao Apagamento — LGPD):** excluir uma pessoa (`DELETE /api/persons/{pid}`) ou um usuário (`DELETE /api/users/{uid}`) remove os registros no banco (`ON DELETE CASCADE`) e apaga permanentemente as fotos vinculadas em `UPLOAD_DIR`, preservando apenas a trilha de auditoria sem dados clínicos (`ON DELETE SET NULL`).
- **Backups em produção:** recomenda-se dump diário do PostgreSQL (`pg_dump`) cifrado em repouso (`age`/`gpg`) fora do servidor, com teste periódico de restauração e rotação de chaves.
- **Auditoria AppSec obrigatória no CI:** o script versionado `backend/tools/security_audit.py` roda obrigatoriamente em todo push/PR via `.github/workflows/ci.yml`:

```bash
poetry run python backend/tools/security_audit.py
```

O script verifica estaticamente headers de segurança/CSP, segredos hardcoded, configuração de produção, `PRAGMA foreign_keys=ON`, validação de upload e bloqueio de cache de `/api/*` no PWA.
