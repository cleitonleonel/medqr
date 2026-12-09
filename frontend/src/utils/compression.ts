import { Gunzip, Inflate, deflateSync, gzipSync } from 'fflate'

export const MAX_DECOMPRESSED_BYTES = 2_000_000
// 43 caracteres do modo Alfanumérico do QR Code (ISO/IEC 18004) que também são
// 100% válidos sem escape em fragmentos de URL (RFC 3986): remove espaço e '%'.
export const B43_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$*+-./:'
const B43_INDEX = new Map<string, number>([...B43_ALPHABET].map((ch, idx) => [ch, idx]))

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

/** Raw DEFLATE (RFC 1951, nível 9) com dicionário opcional (MQ2 sem dict, MQ3 com zdict). */
export function rawDeflate(data: Uint8Array, dictionary?: Uint8Array): Uint8Array {
  return dictionary ? deflateSync(data, { level: 9, dictionary }) : deflateSync(data, { level: 9 })
}

/** Descompacta Raw DEFLATE em streaming (com dicionário opcional) e proteção contra deflate bomb. */
export function rawInflate(data: Uint8Array, dictionary?: Uint8Array): Uint8Array {
  if (!data.length) throw new FormatError('Código da ficha médica vazio ou incompleto.')
  const chunks: Uint8Array[] = []
  let total = 0
  let overflow = false
  let done = false
  const onChunk = (chunk: Uint8Array, final: boolean) => {
    total += chunk.length
    if (total > MAX_DECOMPRESSED_BYTES) {
      overflow = true
      throw new FormatError('Conteúdo descompactado excede o limite permitido.')
    }
    chunks.push(chunk)
    if (final) done = true
  }
  const stream = dictionary ? new Inflate({ dictionary }, onChunk) : new Inflate(onChunk)
  try {
    const STEP = 4096
    for (let i = 0; i < data.length; i += STEP) {
      const end = Math.min(i + STEP, data.length)
      stream.push(data.subarray(i, end), end === data.length)
    }
  } catch (e) {
    if (overflow || e instanceof FormatError) {
      throw new FormatError('Conteúdo descompactado excede o limite permitido.')
    }
    throw new FormatError('Não foi possível ler os dados do QR Code (conteúdo corrompido).')
  }
  if (!done) throw new FormatError('Não foi possível ler os dados do QR Code (conteúdo incompleto).')
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

/** Codifica bytes em Base43 (2 bytes -> 3 chars, 1 byte -> 2 chars) para QR Alphanumeric + RFC 3986. */
export function b43Encode(bytes: Uint8Array): string {
  const out: string[] = []
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      let x = (bytes[i] << 8) | bytes[i + 1]
      const c = x % 43
      x = Math.floor(x / 43)
      const b = x % 43
      const a = Math.floor(x / 43)
      out.push(B43_ALPHABET[c] + B43_ALPHABET[b] + B43_ALPHABET[a])
    } else {
      const x = bytes[i]
      out.push(B43_ALPHABET[x % 43] + B43_ALPHABET[Math.floor(x / 43)])
    }
  }
  return out.join('')
}

/** Decodifica Base43 validando alfabeto, comprimento e limites de 16/8 bits. */
export function b43Decode(text: string): Uint8Array {
  const n = text.length
  if (n % 3 === 1) throw new FormatError('Código da ficha médica inválido.')
  const out = new Uint8Array(Math.floor(n / 3) * 2 + (n % 3 === 2 ? 1 : 0))
  let pos = 0
  for (let i = 0; i < n; i += 3) {
    const rem = n - i
    const c = B43_INDEX.get(text[i])
    const b = B43_INDEX.get(text[i + 1])
    const a = rem >= 3 ? B43_INDEX.get(text[i + 2]) : 0
    if (c === undefined || b === undefined || a === undefined) throw new FormatError('Código da ficha médica inválido.')
    if (rem >= 3) {
      const x = c + 43 * b + 1849 * a
      if (x > 0xffff) throw new FormatError('Código da ficha médica inválido.')
      out[pos++] = x >> 8
      out[pos++] = x & 0xff
    } else {
      const x = c + 43 * b
      if (x > 0xff) throw new FormatError('Código da ficha médica inválido.')
      out[pos++] = x
    }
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
