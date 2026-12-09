import jsQR from 'jsqr'
import { FormatError, b43Decode, b64uDecode, fromUtf8, gunzip, rawInflate, utf8 } from './compression'
import { decrypt, sha256Hex } from './crypto'
import { expandKeys, expandMq3Payload, validatePayload } from './medicalPayload'
import { MQ3_ZDICT } from './mq3Dict'
import type { MedicalPayload } from '@/types/medical'
import type { EnvelopeVersion, Mode } from './qrEncoder'
import { verifyPayloadSignature, type SignatureStatus } from './signature'

export interface Fragment { version: EnvelopeVersion; mode: Mode; gid: string; idx: number; total: number; chunk: string }

/** Extrai o envelope MQ1/MQ2/MQ3 de texto puro, #MQ... ou URL https://.../ler#MQ... */
export function extractEnvelope(text: string): string {
  const s = text.trim()
  const hashIdx = s.indexOf('#')
  if (hashIdx >= 0) {
    const frag = s.slice(hashIdx + 1).trim()
    if (frag.startsWith('MQ')) return frag
  }
  return s
}

export function parseFragment(text: string): Fragment {
  const parts = extractEnvelope(text).split('.')
  if (parts.length < 6 || !parts[0].startsWith('MQ')) throw new FormatError('Este QR Code não é uma identificação médica MedQR.')
  if (parts[0] !== 'MQ1' && parts[0] !== 'MQ2' && parts[0] !== 'MQ3') {
    throw new FormatError(`Versão de envelope não suportada: ${parts[0]}.`)
  }
  const version: EnvelopeVersion = parts[0] === 'MQ3' ? 3 : parts[0] === 'MQ2' ? 2 : 1
  const [, mode, gid, i, n] = parts
  const chunk = parts.slice(5).join('.')
  if (mode !== 'G' && mode !== 'E') throw new FormatError('Modo de codificação desconhecido.')
  const idx = Number(i), total = Number(n)
  if (!Number.isInteger(idx) || !Number.isInteger(total) || idx < 1 || idx > total || total > 99) throw new FormatError('Numeração de fragmento inválida.')
  return { version, mode, gid, idx, total, chunk }
}

export interface Progress { version: EnvelopeVersion; gid: string; mode: Mode; total: number; have: number[] }

/** Estado dos fragmentos já lidos (para a barra "2 de 3"). Lança se houver mistura de emissões. */
export function progressOf(texts: string[]): Progress | null {
  if (!texts.length) return null
  const frags = texts.map(parseFragment)
  const f = frags[0]
  if (frags.some((x) => x.version !== f.version || x.gid !== f.gid || x.mode !== f.mode || x.total !== f.total))
    throw new FormatError('Os QR Codes pertencem a cadastros/emissões diferentes.')
  return { version: f.version, gid: f.gid, mode: f.mode, total: f.total, have: [...new Set(frags.map((x) => x.idx))].sort((a, b) => a - b) }
}

export async function reassemble(
  texts: string[],
  passphrase?: string,
  pubKeyB64u?: string | null,
): Promise<{ payload: MedicalPayload; warnings: string[]; signatureStatus: SignatureStatus }> {
  const prog = progressOf(texts)
  if (!prog) throw new FormatError('Nenhum QR Code lido.')
  const byIdx = new Map(texts.map(parseFragment).map((f) => [f.idx, f.chunk]))
  const missing = Array.from({ length: prog.total }, (_, i) => i + 1).filter((i) => !byIdx.has(i))
  if (missing.length) throw new FormatError(`Faltam fragmentos: ${missing.join(', ')} de ${prog.total}.`)
  const body = Array.from({ length: prog.total }, (_, i) => byIdx.get(i + 1)).join('')
  const rawGid = (await sha256Hex(`${prog.mode}.${body}`)).slice(0, 6)
  const expectedGid = prog.version >= 2 ? rawGid.toUpperCase() : rawGid
  if (expectedGid !== prog.gid) throw new FormatError('Dados corrompidos: a verificação de integridade falhou.')
  let blob = prog.version >= 2 ? b43Decode(body) : b64uDecode(body)
  if (prog.mode === 'E') {
    if (!passphrase) throw new FormatError('Este QR Code é criptografado: informe a senha.')
    blob = await decrypt(blob, passphrase, utf8(`MQ${prog.version}.E`))
  }
  const inflated =
    prog.version === 3 ? rawInflate(blob, MQ3_ZDICT) : prog.version === 2 ? rawInflate(blob) : gunzip(blob)
  let obj: unknown
  try {
    obj = JSON.parse(fromUtf8(inflated))
  } catch (e) {
    if (e instanceof FormatError) throw e
    throw new FormatError('Conteúdo descompactado não é JSON válido.')
  }
  if (prog.version === 3) obj = expandMq3Payload(obj)
  else if (prog.version === 2) obj = expandKeys(obj)
  const validated = validatePayload(obj)
  const signatureStatus =
    obj && typeof obj === 'object'
      ? await verifyPayloadSignature(obj as Record<string, unknown>, pubKeyB64u)
      : 'unsigned'
  return { ...validated, signatureStatus }
}

/** Lê um QR Code de um ImageData (câmera ou arquivo). */
export function scanImageData(img: ImageData): string | null {
  return jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' })?.data ?? null
}

/** Tenta usar o BarcodeDetector nativo do navegador (Chrome/Android/Edge) para leitura mais rápida de QRs densos. */
export async function detectNativeQr(source: ImageBitmap | HTMLCanvasElement | HTMLVideoElement): Promise<string | null> {
  const BD = (globalThis as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (s: unknown) => Promise<{ rawValue?: string }[]> } }).BarcodeDetector
  if (!BD) return null
  try {
    const detector = new BD({ formats: ['qr_code'] })
    const hits = await detector.detect(source)
    return hits.find((h) => h.rawValue)?.rawValue ?? null
  } catch {
    return null
  }
}

/** Decodifica um arquivo de imagem; tenta BarcodeDetector nativo e jsQR em múltiplas escalas. */
export async function decodeImageFile(file: File): Promise<string | null> {
  const bmp = await createImageBitmap(file)
  try {
    const native = await detectNativeQr(bmp)
    if (native) return native
    for (const scale of [1, 0.75, 0.5, 0.35]) {
      const maxSide = 2600
      const k = Math.min(scale, maxSide / Math.max(bmp.width, bmp.height))
      const w = Math.max(64, Math.round(bmp.width * k)), h = Math.max(64, Math.round(bmp.height * k))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(bmp, 0, 0, w, h)
      const text = scanImageData(ctx.getImageData(0, 0, w, h))
      if (text) return text
    }
    return null
  } finally {
    bmp.close()
  }
}
