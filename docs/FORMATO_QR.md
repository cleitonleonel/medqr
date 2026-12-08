# Formato do QR Code MedQR

## Pipeline
```
Formulário → JSON (remove vazios) → UTF-8 → GZIP (1f 8b, nível 9, mtime=0)
          → [AES-256-GCM opcional] → Base64 URL-safe (sem "=") → envelope → QR Code
```

## Envelope (texto gravado no QR)
```
MQ1.<modo>.<gid>.<idx>.<total>.<dados>
```
Opcionalmente, o QR Code pode incluir a URL do leitor antes do fragmento `#` para abertura direta pela câmera nativa do celular:
```
https://seu-dominio/ler#MQ1.<modo>.<gid>.<idx>.<total>.<dados>
```
Tudo após `#` (fragmento de URL, RFC 3986) **nunca é enviado ao servidor HTTP**; o leitor `/ler` extrai o envelope localmente e limpa o `#` da barra de endereço após a leitura. O leitor aceita indistintamente texto puro `MQ1...`, `#MQ1...` ou URL com `#MQ1...`.
| Campo | Significado |
|---|---|
| `MQ1` | Identificador do formato (`MQ`) + versão do envelope (`1`) |
| modo | `G` = GZIP · `E` = GZIP + AES-256-GCM |
| gid | 6 hex do SHA-256 de `modo.dados` completos: agrupa fragmentos e detecta corrupção |
| idx/total | Fragmento atual e total (QR único = `1.1`) |
| dados | Base64 URL-safe (alfabeto `A-Za-z0-9-_`, sem `.`) |

Fragmentação: acima de `QR_MAX_CHARS` (padrão 900) o corpo é dividido em partes numeradas. O leitor aceita qualquer ordem, ignora duplicados, informa o que falta e valida o `gid` ao final.

## Criptografia (opcional)
- Aplicada **depois** do GZIP (dados cifrados não comprimem).
- **Parâmetros versionados (`MQ1.E`):** PBKDF2-HMAC-SHA256, `200.000` iterações, `salt` de 16 bytes → chave AES-256 de 32 bytes.
- Blob: `salt(16) | nonce(12) | ciphertext+tag(16)`; AAD = `MQ1.E`.
- A **senha nunca entra no QR nem é armazenada**. Leitura offline: o leitor pede a senha e executa PBKDF2 + AES-GCM com WebCrypto (requer HTTPS ou localhost, condição já exigida pelo PWA), com backoff local após 3 falhas consecutivas.
- Sem senha, não há recuperação.

## Assinatura Digital Offline (Ed25519 — opcional)
- Para diferenciar **integridade estrutural** (`gid`) de **autenticidade de origem**, o backend pode assinar o payload canônico (`JSON` com chaves ordenadas recursivamente, sem `_sig`) com **Ed25519** quando `SIGNING_PRIVATE_KEY` está configurada no `.env`.
- A assinatura é embutida no campo `_sig: { "alg": "Ed25519", "kid": "v1", "val": "<b64u>" }` (64 bytes raw / ~86 chars Base64 URL-safe), mantendo **100% de retrocompatibilidade** com leitores `MQ1` legados.
- A chave pública é exposta em `GET /api/public/signing-key` (e cacheada localmente pelo PWA), permitindo verificação **100% offline** em `/ler` com selo visual claro: **Verificada**, **Sem assinatura** ou **Adulterada**.

## Esquema do payload (`medical_id`, versão 1)
Veja `shared/schema/medical_id.v1.schema.json`. Campos vazios são omitidos. **Não entram no QR**: foto, CPF, endereço (minimização de dados).

### Regras de compatibilidade
- `version` maior que a suportada: o leitor exibe o que reconhece e mostra um aviso.
- Campos desconhecidos são ignorados, nunca rejeitados.
- Mudanças que removam ou alterem o significado de campos exigem nova `version`; adições são compatíveis.
- Envelope desconhecido (`MQ9`) é recusado com mensagem clara.

## Capacidade
Um QR Code no limite (versão 40, correção M) comporta ~2 300 bytes, mas a leitura por câmera de celular fica confiável bem abaixo disso; por isso o limite padrão de 900 caracteres. O sistema calcula o tamanho antes de gerar e oferece múltiplos QR Codes quando excede.
