import { b64uDecode, utf8 } from './compression'

export type SignatureStatus = 'verified' | 'invalid' | 'unsigned'

const PUBKEY_STORAGE = 'medqr_signing_pubkey'

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      out[k] = sortKeysDeep((value as Record<string, unknown>)[k])
    }
    return out
  }
  return value
}

/** Serialização canônica idêntica ao `json.dumps(..., sort_keys=True, separators=(",", ":"), ensure_ascii=False)` do Python. */
export function canonicalPayloadBytes(rawObj: Record<string, unknown>): Uint8Array {
  const clean: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(rawObj)) {
    if (k !== '_sig') clean[k] = v
  }
  return utf8(JSON.stringify(sortKeysDeep(clean)))
}

export function getCachedPublicKey(): string | null {
  const envKey = (import.meta.env.VITE_SIGNING_PUBLIC_KEY as string | undefined)?.trim()
  if (envKey) return envKey
  try {
    return localStorage.getItem(PUBKEY_STORAGE)?.trim() || null
  } catch {
    return null
  }
}

export async function refreshSigningPublicKey(): Promise<string | null> {
  try {
    const r = await fetch('/api/public/signing-key')
    if (!r.ok) return getCachedPublicKey()
    const data = (await r.json()) as { enabled?: boolean; public_key?: string | null }
    if (data.enabled && data.public_key) {
      try { localStorage.setItem(PUBKEY_STORAGE, data.public_key) } catch { /* noop */ }
      return data.public_key
    }
  } catch { /* offline */ }
  return getCachedPublicKey()
}

export async function verifyPayloadSignature(
  rawObj: Record<string, unknown>,
  pubKeyB64u?: string | null,
): Promise<SignatureStatus> {
  const sig = rawObj._sig as { alg?: string; kid?: string; val?: string } | undefined
  if (!sig || typeof sig !== 'object' || !sig.val) return 'unsigned'
  if (sig.alg !== 'Ed25519') return 'invalid'

  const keyStr = pubKeyB64u ?? getCachedPublicKey()
  if (!keyStr || !globalThis.crypto?.subtle) return 'unsigned'

  try {
    const pubBytes = b64uDecode(keyStr)
    const sigBytes = b64uDecode(sig.val)
    const dataBytes = canonicalPayloadBytes(rawObj)
    const key = await globalThis.crypto.subtle.importKey(
      'raw',
      pubBytes.buffer.slice(pubBytes.byteOffset, pubBytes.byteOffset + pubBytes.byteLength) as ArrayBuffer,
      { name: 'Ed25519' },
      false,
      ['verify'],
    )
    const ok = await globalThis.crypto.subtle.verify(
      { name: 'Ed25519' },
      key,
      sigBytes.buffer.slice(sigBytes.byteOffset, sigBytes.byteOffset + sigBytes.byteLength) as ArrayBuffer,
      dataBytes.buffer.slice(dataBytes.byteOffset, dataBytes.byteOffset + dataBytes.byteLength) as ArrayBuffer,
    )
    return ok ? 'verified' : 'invalid'
  } catch {
    return 'invalid'
  }
}
