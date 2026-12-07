import QRCode from 'qrcode'
import { b64uEncode, gzip, utf8 } from './compression'
import { encrypt, sha256Hex } from './crypto'
import type { MedicalPayload } from '@/types/medical'

export const FORMAT_PREFIX = 'MQ1'
/** Limite de caracteres por QR Code (igual ao QR_MAX_CHARS do backend). */
export const DEFAULT_MAX_CHARS = 900

export type Mode = 'G' | 'E'
export interface Encoded { mode: Mode; body: string; rawBytes: number; gzipBytes: number }

export async function encodePayload(payload: MedicalPayload, passphrase?: string): Promise<Encoded> {
  const raw = utf8(JSON.stringify(payload))
  const gz = gzip(raw)
  if (passphrase) {
    const blob = await encrypt(gz, passphrase, utf8(`${FORMAT_PREFIX}.E`))
    return { mode: 'E', body: b64uEncode(blob), rawBytes: raw.length, gzipBytes: gz.length }
  }
  return { mode: 'G', body: b64uEncode(gz), rawBytes: raw.length, gzipBytes: gz.length }
}

const header = (mode: Mode, gid: string, i: number, n: number) => `${FORMAT_PREFIX}.${mode}.${gid}.${i}.${n}.`
export const payloadChars = (e: Encoded) => header(e.mode, '000000', 1, 1).length + e.body.length

export async function splitFragments(e: Encoded, maxChars = DEFAULT_MAX_CHARS): Promise<string[]> {
  const gid = (await sha256Hex(`${e.mode}.${e.body}`)).slice(0, 6)
  const single = header(e.mode, gid, 1, 1) + e.body
  if (single.length <= maxChars) return [single]
  const size = maxChars - header(e.mode, gid, 99, 99).length
  const chunks: string[] = []
  for (let i = 0; i < e.body.length; i += size) chunks.push(e.body.slice(i, i + size))
  return chunks.map((c, i) => header(e.mode, gid, i + 1, chunks.length) + c)
}

export async function qrDataUrl(text: string, ecc: 'L' | 'M' | 'Q' = 'M', width = 480): Promise<string> {
  return QRCode.toDataURL(text, { errorCorrectionLevel: ecc, margin: 4, width, color: { dark: '#000000', light: '#ffffff' } })
}
