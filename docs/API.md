# Referência da API REST

Todas as rotas da API são servidas sob o prefixo `/api` (via proxy Nginx em produção ou diretamente em `http://127.0.0.1:8000/api` em desenvolvimento).

- **Autenticação:** `Authorization: Bearer <token_jwt>`
- **Perfis RBAC:**
  - `operator`: cria, edita, emite carteiras e exclui **apenas os próprios cadastros** (`owner_id`).
  - `admin`: acesso total aos cadastros + gerenciamento de usuários (`/api/users`) + trilha de auditoria (`/api/audit`).
- **Swagger / ReDoc:** disponíveis apenas em `ENVIRONMENT=development` (`/docs` e `/redoc`); desabilitados em produção.

---

## Autenticação e Conta

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `POST` | `/api/auth/login` | Público (rate limit) | Autentica usuário/senha e retorna JWT (`access_token`). |
| `POST` | `/api/auth/google` | Público (rate limit) | Valida ID Token do Google Identity Services (GIS). Se novo e `GOOGLE_AUTO_APPROVE=false`, cria solicitação `pending`; se aprovado, retorna JWT. |
| `POST` | `/api/auth/register` | Público (rate limit) | Envia solicitação de cadastro (`approval_status=pending`) para aprovação do admin. |
| `GET` | `/api/public/auth-config` | Público | Indica se o login com Google está habilitado (`google_enabled`, `google_client_id`). |
| `GET` | `/api/auth/me` | Autenticado | Retorna dados do usuário autenticado (`id`, `username`, `role`). |
| `POST` | `/api/auth/change-password` | Autenticado | Altera a senha do próprio usuário (exige senha atual e nova senha >= 10 chars). |
| `POST` | `/api/auth/logout-all` | Autenticado | Revoga imediatamente todos os tokens JWT ativos do próprio usuário (`token_version`). |

---

## Administração de Usuários e Auditoria (LGPD)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/api/users` | `admin` | Lista todos os usuários do sistema. |
| `POST` | `/api/users` | `admin` | Cria novo usuário (`operator` ou `admin`). |
| `PATCH` | `/api/users/{uid}` | `admin` | Atualiza perfil, status ativo/inativo ou redefine senha (protege auto-bloqueio/rebaixamento do próprio admin). |
| `POST` | `/api/users/{uid}/approve` | `admin` | Aprova solicitação pendente, ativa a conta e envia e-mail de boas-vindas com GIF tutorial PT-BR via SMTP. |
| `POST` | `/api/users/{uid}/reject` | `admin` | Recusa solicitação pendente mantendo a conta inativa. |
| `GET` | `/api/audit` | `admin` | Lista eventos da trilha de auditoria paginados (apenas IDs, ator, ação, IP e metadados neutros — **zero dados médicos**). |

---

## Painel (Estatísticas)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/api/dashboard` | Autenticado | Retorna contadores (`persons`, `cards`, `qr_codes`, `incomplete`) e cadastros recentes filtrados pelo escopo do usuário. |

---

## Pessoas e Emissão de Carteiras

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `POST` | `/api/persons` | Autenticado | Cria um novo cadastro médico validado pelo schema Pydantic. |
| `GET` | `/api/persons` | Autenticado | Lista cadastros com filtros (`q`, `blood_type`, `status`, `skip`, `limit`). |
| `GET` | `/api/persons/{pid}` | Dono ou `admin` | Retorna cadastro completo de uma pessoa. |
| `PUT` | `/api/persons/{pid}` | Dono ou `admin` | Atualiza dados do cadastro. |
| `DELETE` | `/api/persons/{pid}` | Dono ou `admin` | Exclui cadastro e remove foto associada. |
| `POST` | `/api/persons/{pid}/photo` | Dono ou `admin` | Upload de foto (JPEG/PNG/WebP até 5 MB, validação de assinatura mágica e proteção contra image bomb). |
| `GET` | `/api/persons/{pid}/photo` | Dono ou `admin` | Retorna a foto de identificação armazenada. |
| `DELETE` | `/api/persons/{pid}/photo` | Dono ou `admin` | Remove a foto de identificação. |
| `POST` | `/api/persons/{pid}/generate-qr` | Dono ou `admin` | Gera o(s) QR Code(s) `MQ1` (aceita `encrypt`, `passphrase`, `ecc`, `allow_fragments`, `reader_url` e flags de privacidade granular). |
| `POST` | `/api/persons/{pid}/generate-pdf` | Dono ou `admin` | Gera carteira CR80 frente e verso em **PDF** pronta para impressão. |
| `POST` | `/api/persons/{pid}/generate-anamnesis-pdf` | Dono ou `admin` | Gera **Ficha de Anamnese pré-consulta/exames** em PDF A4 (com alertas críticos de alergias, implantes, tratamentos em curso, plano/SUS e área de assinatura). |
| `POST` | `/api/persons/{pid}/generate-png` | Dono ou `admin` | Gera carteira CR80 frente e verso em **PNG** de alta resolução. |
| `POST` | `/api/persons/{pid}/generate-lockscreen` | Dono ou `admin` | Gera imagem **9:16** para tela de bloqueio do celular. |
| `POST` | `/api/persons/{pid}/generate-sticker` | Dono ou `admin` | Gera **adesivo PNG** compacto com QR Code e tipo sanguíneo. |
| `GET` | `/api/persons/{pid}/export-json` | Dono ou `admin` | Exporta JSON completo (`kind=full`) ou apenas payload minimizado do QR (`kind=payload`). |
| `POST` | `/api/persons/{pid}/public-link` | Dono ou `admin` | Ativa ou rotaciona (`rotate=true`) o token público revogável do modo híbrido. |
| `DELETE` | `/api/persons/{pid}/public-link` | Dono ou `admin` | Revoga e desativa o link dinâmico público. |
| `POST` | `/api/persons/{pid}/generate-dynamic-qr` | Dono ou `admin` | Gera QR Code PNG apontando para `/p/{token}`. |

---

## Utilitários de QR e Perfil Público Híbrido

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `POST` | `/api/qr/decode` | Autenticado | Decodifica um ou mais envelopes `MQ1` no backend (suporte complementar; o leitor PWA principal decodifica 100% no navegador). |
| `POST` | `/api/qr/decode-image` | Autenticado | Lê QR Code a partir de imagem enviada (`zxing-cpp` + proteção contra image bomb). |
| `GET` | `/api/public/p/{token}` | Público | Retorna payload médico minimizado de um link dinâmico ativo (**nunca** inclui CPF, endereço ou foto). |

---

## Códigos de Status Principais

| Código | Significado |
|---|---|
| `200` / `201` / `204` | Operação concluída com sucesso. |
| `400` / `422` | Payload inválido, senha curta ou erro de decodificação. |
| `401` | Token ausente, inválido ou expirado. |
| `403` | Sem permissão (RBAC ou tentativa de acesso a cadastro de outro operador). |
| `404` | Registro, foto ou link público não encontrado/revogado. |
| `413` | Payload excede `QR_MAX_CHARS` sem `allow_fragments=true` (retorna `chars`, `max_chars` e `fragments_needed`) ou arquivo acima do limite. |
| `429` | Muitas tentativas de login (rate limit ativo). |
