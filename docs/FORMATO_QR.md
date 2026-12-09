# Formato do QR Code MedQR (`MQ3`, `MQ2` e `MQ1`)

O MedQR suporta três versões de envelope offline com **100% de retrocompatibilidade** no leitor:
- **`MQ3` (padrão atual):** compactação de chaves (`mq2_keymap.v1.json`) + normalização 100% reversível (datas ISO, `organ_donor`, `type` implícito) + **Raw DEFLATE** com **dicionário médico PT-BR congelado** (`mq3_zdict.v1.txt`, ~26 KB dentro da janela de 32 KB do Deflate) + **Base43 alfanumérico URL-safe**. Reduz a matriz QR Code para **v10/v13** na ficha padrão (vs v19/v24 no `MQ1`) e acomoda fichas clínicas complexas em **1 único QR Code**.
- **`MQ2` (legado suportado):** compactação de chaves + Raw DEFLATE sem dicionário + Base43 alfanumérico.
- **`MQ1` (legado suportado):** JSON completo + GZIP (nível 9, `mtime=0`) + Base64 URL-safe. Todos os cartões `MQ1` e `MQ2` já impressos continuam sendo lidos normalmente.

## Pipeline

### `MQ3` (padrão)
```text
Formulário → JSON (remove vazios) → [Assinatura Ed25519 em _sig]
          → Compactação de chaves (mq2_keymap.v1.json) + normalização reversível → UTF-8
          → Raw DEFLATE (RFC 1951, nível 9, zdict=mq3_zdict.v1.txt)
          → [AES-256-GCM opcional, AAD="MQ3.E"]
          → Base43 alfanumérico URL-safe → envelope MQ3 → QR Code
```

### `MQ2` (legado)
```text
Formulário → JSON (remove vazios) → [Assinatura Ed25519 em _sig]
          → Compactação de chaves (mq2_keymap.v1.json) → UTF-8
          → Raw DEFLATE (RFC 1951, nível 9)
          → [AES-256-GCM opcional, AAD="MQ2.E"]
          → Base43 alfanumérico URL-safe → envelope MQ2 → QR Code
```

### `MQ1` (legado)
```text
Formulário → JSON (remove vazios) → [Assinatura Ed25519 em _sig] → UTF-8
          → GZIP (1f 8b, nível 9, mtime=0)
          → [AES-256-GCM opcional, AAD="MQ1.E"]
          → Base64 URL-safe (sem "=") → envelope MQ1 → QR Code
```

## Envelope (texto gravado no QR)
```text
MQ3.<modo>.<gid>.<idx>.<total>.<dados>
MQ2.<modo>.<gid>.<idx>.<total>.<dados>
MQ1.<modo>.<gid>.<idx>.<total>.<dados>
```
Opcionalmente, o QR Code pode incluir a URL do leitor antes do fragmento `#` para abertura direta pela câmera nativa do celular:
```text
https://seu-dominio/ler#MQ3.<modo>.<gid>.<idx>.<total>.<dados>
```
Tudo após `#` (fragmento de URL, RFC 3986) **nunca é enviado ao servidor HTTP**; o leitor `/ler` extrai o envelope localmente e limpa o `#` da barra de endereço após a leitura. O leitor aceita indistintamente texto puro `MQ3...`/`MQ2...`/`MQ1...`, `#MQ...` ou URL com `#MQ...`.

| Campo | Significado |
|---|---|
| `MQ3` / `MQ2` / `MQ1` | Identificador do formato (`MQ`) + versão do envelope (`3` padrão · `2` e `1` legados) |
| `modo` | `G` = compactado · `E` = compactado + AES-256-GCM |
| `gid` | 6 hex do SHA-256 de `<modo>.<dados>` completos (MAIÚSCULO no `MQ2`/`MQ3`, minúsculo no `MQ1`): agrupa fragmentos e detecta corrupção |
| `idx/total` | Fragmento atual e total (QR único = `1.1`, máximo `99`) |
| `dados` | `MQ3`/`MQ2`: Base43 (`0-9A-Z$*+-./:`) · `MQ1`: Base64 URL-safe (`A-Za-z0-9-_`) |

### Base43 alfanumérico URL-safe (`MQ2` e `MQ3`)
- Alfabeto (43 caracteres): `0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$*+-./:`
- Contém exclusivamente caracteres do **modo Alfanumérico do QR Code** (ISO/IEC 18004 — 5,5 bits/char em vez de 8 bits/char do modo Byte) **e** 100% válidos sem escape em fragmentos de URL (RFC 3986, removendo espaço e `%`).
- Codificação: grupos de 2 bytes (16 bits, $43^3 = 79.507 \ge 65.536$) → 3 caracteres em little-endian base 43; 1 byte final → 2 caracteres ($43^2 = 1.849 \ge 256$). Valores fora da faixa (`> 65535` ou `> 255`) são rejeitados.

### Compactação de chaves (`MQ2`/`MQ3`), normalização e `zdict` (`MQ3`)
- **Mapa de chaves por seção:** [`shared/schema/mq2_keymap.v1.json`](../shared/schema/mq2_keymap.v1.json) mapeia apenas chaves conhecidas dentro de cada bloco (`root`, `person`, `medical`, `medications`, `emergency_contacts`, `professionals`, `_sig`). Chaves futuras desconhecidas são preservadas sem alteração.
- **Normalização 100% reversível (`MQ3`):** `issued_at` e `birth_date` (`YYYY-MM-DD` ↔ `YYYYMMDD`), `organ_donor` (`nao_informado`/`sim`/`nao` ↔ `0`/`1`/`2`) e `type` padrão (`"medical_id"`) implícito. Por ser 100% *lossless*, preserva intacta a assinatura Ed25519 (`_sig`).
- **Dicionário médico PT-BR congelado (`MQ3`):** [`shared/schema/mq3_zdict.v1.txt`](../shared/schema/mq3_zdict.v1.txt) (~26 KB, abaixo do teto de 32 KB da janela Deflate), embutido em `backend/app/services/mq3_dict.py` e `frontend/src/utils/mq3Dict.ts` e validado por SHA-256 nos testes automatizados. **Nunca deve ser alterado após emissão** (evoluções exigem `MQ4`).

Fragmentação: acima de `QR_MAX_CHARS` (padrão 900) o corpo é dividido em partes numeradas. O leitor aceita qualquer ordem, ignora duplicados, impede mistura de emissões/versões diferentes, informa o que falta e valida o `gid` ao final.

## Criptografia (opcional)
- Aplicada **depois** da compressão (dados cifrados não comprimem).
- **Parâmetros versionados (`MQ3.E` / `MQ2.E` / `MQ1.E`):** PBKDF2-HMAC-SHA256, `200.000` iterações, `salt` de 16 bytes → chave AES-256 de 32 bytes.
- Blob: `salt(16) | nonce(12) | ciphertext+tag(16)`; AAD = `MQ3.E`, `MQ2.E` ou `MQ1.E` conforme a versão.
- A **senha nunca entra no QR nem é armazenada**. Leitura offline: o leitor pede a senha e executa PBKDF2 + AES-GCM com WebCrypto (requer HTTPS ou localhost, condição já exigida pelo PWA), com backoff local após 3 falhas consecutivas.
- Sem senha, não há recuperação.

## Assinatura Digital Offline (Ed25519 — opcional)
- Para diferenciar **integridade estrutural** (`gid`) de **autenticidade de origem**, o backend pode assinar o payload canônico (`JSON` com chaves completas ordenadas recursivamente, sem `_sig`) com **Ed25519** quando `SIGNING_PRIVATE_KEY` está configurada no `.env`.
- A assinatura é embutida no campo `_sig: { "alg": "Ed25519", "kid": "v1", "val": "<b64u>" }` (64 bytes raw / ~86 chars Base64 URL-safe), funcionando de forma idêntica em `MQ1`, `MQ2` e `MQ3`.
- A chave pública é exposta em `GET /api/public/signing-key` (e cacheada localmente pelo PWA), permitindo verificação **100% offline** em `/ler` com selo visual claro: **Verificada**, **Sem assinatura** ou **Adulterada**.

## Esquema do payload (`medical_id`, versão 1)
Veja `shared/schema/medical_id.v1.schema.json`. Campos vazios são omitidos. **Não entram no QR**: foto, CPF, endereço (minimização de dados).

### Regras de compatibilidade
- `version` maior que a suportada: o leitor exibe o que reconhece e mostra um aviso.
- Campos desconhecidos são ignorados, nunca rejeitados.
- Mudanças que removam ou alterem o significado de campos exigem nova `version`; adições são compatíveis.
- Envelope desconhecido (`MQ9`) é recusado com mensagem clara.
- Proteção contra *gzip/deflate bomb*: saída descompactada limitada a `2 MB` (`MAX_DECOMPRESSED_BYTES`) no backend e no frontend.
