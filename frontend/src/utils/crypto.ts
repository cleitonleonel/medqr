// AES-256-GCM + PBKDF2-HMAC-SHA256 (200k). Mesmo formato do backend: salt(16) | nonce(12) | ciphertext+tag.
import { FormatError, utf8 } from './compression'

const ITER = 200_000
const SALT = 16
const NONCE = 12
const subtle = () => {
  if (!globalThis.crypto?.subtle) throw new FormatError('WebCrypto indisponível (use HTTPS ou localhost).')
  return globalThis.crypto.subtle
}

async function key(pass: string, salt: Uint8Array, usage: KeyUsage[]) {
  const base = await subtle().importKey('raw', utf8(pass) as BufferSource, 'PBKDF2', false, ['deriveKey'])
  return subtle().deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: ITER, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    usage,
  )
}

export async function encrypt(data: Uint8Array, pass: string, aad: Uint8Array): Promise<Uint8Array> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT))
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE))
  const ct = new Uint8Array(
    await subtle().encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad as BufferSource }, await key(pass, salt, ['encrypt']), data as BufferSource),
  )
  const out = new Uint8Array(SALT + NONCE + ct.length)
  out.set(salt, 0)
  out.set(nonce, SALT)
  out.set(ct, SALT + NONCE)
  return out
}

export async function decrypt(blob: Uint8Array, pass: string, aad: Uint8Array): Promise<Uint8Array> {
  if (blob.length < SALT + NONCE + 16) throw new FormatError('Conteúdo criptografado truncado.')
  const salt = blob.slice(0, SALT)
  const nonce = blob.slice(SALT, SALT + NONCE)
  try {
    const pt = await subtle().decrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: aad as BufferSource },
      await key(pass, salt, ['decrypt']),
      blob.slice(SALT + NONCE) as BufferSource,
    )
    return new Uint8Array(pt)
  } catch {
    throw new FormatError('Senha incorreta ou dados adulterados.')
  }
}

export async function sha256Hex(text: string): Promise<string> {
  const h = new Uint8Array(await subtle().digest('SHA-256', utf8(text) as BufferSource))
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('')
}
