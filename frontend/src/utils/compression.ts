import { Gunzip, gzipSync } from 'fflate'

export const MAX_DECOMPRESSED_BYTES = 2_000_000

export class FormatError extends Error {}

export function gzip(data: Uint8Array): Uint8Array {
  return gzipSync(data, { level: 9, mtime: 0 })
}

export function gunzip(data: Uint8Array): Uint8Array {
  if (data[0] !== 0x1f || data[1] !== 0x8b) throw new FormatError('Conteúdo não possui cabeçalho GZIP válido.')
  const chunks: Uint8Array[] = []
  let total = 0
  let overflow = false
  const stream = new Gunzip((chunk) => {
    total += chunk.length
    if (total > MAX_DECOMPRESSED_BYTES) {
      overflow = true
      throw new FormatError('Conteúdo descompactado excede o limite permitido.')
    }
    chunks.push(chunk)
  })
  try {
    // Alimenta em blocos pequenos para interromper antes de alocar toda a saída de um GZIP bomb.
    const STEP = 4096
    for (let i = 0; i < data.length; i += STEP) {
      const end = Math.min(i + STEP, data.length)
      stream.push(data.subarray(i, end), end === data.length)
    }
  } catch (e) {
    if (overflow || e instanceof FormatError) {
      throw new FormatError('Conteúdo descompactado excede o limite permitido.')
    }
    throw new FormatError('GZIP corrompido.')
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

export function b64uEncode(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function b64uDecode(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new FormatError('Base64 URL-safe inválido.')
  const std = text.replace(/-/g, '+').replace(/_/g, '/')
  try {
    const bin = atob(std + '='.repeat((4 - (std.length % 4)) % 4))
    return Uint8Array.from(bin, (c) => c.charCodeAt(0))
  } catch {
    throw new FormatError('Base64 URL-safe inválido.')
  }
}

export const utf8 = (s: string) => new TextEncoder().encode(s)
export const fromUtf8 = (b: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(b)
