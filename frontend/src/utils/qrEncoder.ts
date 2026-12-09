import QRCode from 'qrcode'
import { b43Encode, b64uEncode, gzip, rawDeflate, utf8 } from './compression'
import { encrypt, sha256Hex } from './crypto'
import { compactKeys, compactMq3Payload } from './medicalPayload'
import { MQ3_ZDICT } from './mq3Dict'
import type { MedicalPayload } from '@/types/medical'

export type EnvelopeVersion = 1 | 2 | 3
export const DEFAULT_ENVELOPE_VERSION: EnvelopeVersion = 3
export const FORMAT_PREFIX = 'MQ3'
/** Limite de caracteres por QR Code (igual ao QR_MAX_CHARS do backend). */
export const DEFAULT_MAX_CHARS = 900
/** Limite máximo de caracteres por QR para manter a logo central com leitura rápida. */
export const LOGO_MAX_CHARS = 700

export type Mode = 'G' | 'E'
export interface Encoded { version: EnvelopeVersion; mode: Mode; body: string; rawBytes: number; gzipBytes: number }

export async function encodePayload(
  payload: MedicalPayload,
  passphrase?: string,
  version: EnvelopeVersion = DEFAULT_ENVELOPE_VERSION,
): Promise<Encoded> {
  const rawFull = utf8(JSON.stringify(payload))
  if (version === 3) {
    const wire = utf8(JSON.stringify(compactMq3Payload(payload)))
    const compressed = rawDeflate(wire, MQ3_ZDICT)
    if (passphrase) {
      const blob = await encrypt(compressed, passphrase, utf8('MQ3.E'))
      return { version: 3, mode: 'E', body: b43Encode(blob), rawBytes: rawFull.length, gzipBytes: compressed.length }
    }
    return { version: 3, mode: 'G', body: b43Encode(compressed), rawBytes: rawFull.length, gzipBytes: compressed.length }
  }
  if (version === 2) {
    const wire = utf8(JSON.stringify(compactKeys(payload)))
    const compressed = rawDeflate(wire)
    if (passphrase) {
      const blob = await encrypt(compressed, passphrase, utf8('MQ2.E'))
      return { version: 2, mode: 'E', body: b43Encode(blob), rawBytes: rawFull.length, gzipBytes: compressed.length }
    }
    return { version: 2, mode: 'G', body: b43Encode(compressed), rawBytes: rawFull.length, gzipBytes: compressed.length }
  }

  const gz = gzip(rawFull)
  if (passphrase) {
    const blob = await encrypt(gz, passphrase, utf8('MQ1.E'))
    return { version: 1, mode: 'E', body: b64uEncode(blob), rawBytes: rawFull.length, gzipBytes: gz.length }
  }
  return { version: 1, mode: 'G', body: b64uEncode(gz), rawBytes: rawFull.length, gzipBytes: gz.length }
}

const header = (version: EnvelopeVersion, mode: Mode, gid: string, i: number, n: number) => `MQ${version}.${mode}.${gid}.${i}.${n}.`
const urlPrefix = (readerUrl?: string | null) => {
  const cleaned = readerUrl?.trim().replace(/#+$/, '')
  return cleaned ? `${cleaned}#` : ''
}
export const payloadChars = (e: Encoded, readerUrl?: string | null) =>
  urlPrefix(readerUrl).length + header(e.version, e.mode, '000000', 1, 1).length + e.body.length

export async function splitFragments(e: Encoded, maxChars = DEFAULT_MAX_CHARS, readerUrl?: string | null): Promise<string[]> {
  const rawGid = (await sha256Hex(`${e.mode}.${e.body}`)).slice(0, 6)
  const gid = e.version >= 2 ? rawGid.toUpperCase() : rawGid
  const prefix = urlPrefix(readerUrl)
  const single = prefix + header(e.version, e.mode, gid, 1, 1) + e.body
  if (single.length <= maxChars) return [single]
  const size = maxChars - prefix.length - header(e.version, e.mode, gid, 99, 99).length
  const chunks: string[] = []
  for (let i = 0; i < e.body.length; i += size) chunks.push(e.body.slice(i, i + size))
  return chunks.map((c, i) => prefix + header(e.version, e.mode, gid, i + 1, chunks.length) + c)
}

export type QRModuleStyle = 'square' | 'rounded' | 'dots' | 'classy'
export type QREyeStyle = 'square' | 'rounded' | 'circle'

export interface QRVisualConfig {
  style: QRModuleStyle
  eyeStyle: QREyeStyle
  fgColor: string
  bgColor: string
  gradientColor: string | null
  embedLogo: boolean
}

export const DEFAULT_QR_VISUAL: QRVisualConfig = {
  style: 'rounded',
  eyeStyle: 'rounded',
  fgColor: '#14213D',
  bgColor: '#FFFFFF',
  gradientColor: '#0F766E',
  embedLogo: true,
}

export const QR_PRESETS: { id: string; name: string; visual: QRVisualConfig }[] = [
  { id: 'medqr', name: 'MedQR Clínico', visual: { style: 'rounded', eyeStyle: 'rounded', fgColor: '#14213D', bgColor: '#FFFFFF', gradientColor: '#0F766E', embedLogo: true } },
  { id: 'emergencia', name: 'Emergência', visual: { style: 'dots', eyeStyle: 'circle', fgColor: '#14213D', bgColor: '#FFFFFF', gradientColor: '#D62839', embedLogo: true } },
  { id: 'esmeralda', name: 'Esmeralda', visual: { style: 'classy', eyeStyle: 'rounded', fgColor: '#065F46', bgColor: '#FFFFFF', gradientColor: '#0D9488', embedLogo: true } },
  { id: 'oceano', name: 'Oceano', visual: { style: 'dots', eyeStyle: 'rounded', fgColor: '#0F172A', bgColor: '#FFFFFF', gradientColor: '#2563EB', embedLogo: true } },
  { id: 'ametista', name: 'Ametista', visual: { style: 'classy', eyeStyle: 'circle', fgColor: '#312E81', bgColor: '#FFFFFF', gradientColor: '#9333EA', embedLogo: true } },
  { id: 'classico', name: 'Clássico P&B', visual: { style: 'square', eyeStyle: 'square', fgColor: '#000000', bgColor: '#FFFFFF', gradientColor: null, embedLogo: false } },
]

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

function lerpColor(a: [number, number, number], b: [number, number, number], t: number): string {
  const k = Math.max(0, Math.min(1, t))
  const r = Math.round(a[0] + (b[0] - a[0]) * k)
  const g = Math.round(a[1] + (b[1] - a[1]) * k)
  const bl = Math.round(a[2] + (b[2] - a[2]) * k)
  return `rgb(${r},${g},${bl})`
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, alt = false) {
  const rad = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  if (alt) {
    ctx.moveTo(x + rad, y)
    ctx.lineTo(x + w, y)
    ctx.lineTo(x + w, y + h - rad)
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h)
    ctx.lineTo(x, y + h)
    ctx.lineTo(x, y + rad)
    ctx.quadraticCurveTo(x, y, x + rad, y)
  } else {
    ctx.moveTo(x + rad, y)
    ctx.lineTo(x + w - rad, y)
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad)
    ctx.lineTo(x + w, y + h - rad)
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h)
    ctx.lineTo(x + rad, y + h)
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad)
    ctx.lineTo(x, y + rad)
    ctx.quadraticCurveTo(x, y, x + rad, y)
  }
  ctx.closePath()
}

export async function qrDataUrl(text: string, ecc: 'L' | 'M' | 'Q' = 'M', width = 480, visual?: QRVisualConfig): Promise<string> {
  const useLogo = Boolean(visual?.embedLogo) && text.length <= LOGO_MAX_CHARS
  const effectiveEcc = useLogo && (ecc === 'L' || ecc === 'M') ? 'Q' : ecc
  if (!visual || typeof document === 'undefined') {
    return QRCode.toDataURL(text, { errorCorrectionLevel: effectiveEcc, margin: 4, width, color: { dark: visual?.fgColor ?? '#000000', light: visual?.bgColor ?? '#ffffff' } })
  }

  const qr = QRCode.create(text, { errorCorrectionLevel: effectiveEcc })
  const n = qr.modules.size
  const border = 4
  const total = n + border * 2
  const cell = Math.max(4, Math.floor(width / total))
  const dim = cell * total

  const canvas = document.createElement('canvas')
  canvas.width = dim
  canvas.height = dim
  const ctx = canvas.getContext('2d')
  if (!ctx) return QRCode.toDataURL(text, { errorCorrectionLevel: effectiveEcc, margin: 4, width })

  const fgRgb = hexToRgb(visual.fgColor)
  const gradRgb = visual.gradientColor ? hexToRgb(visual.gradientColor) : null
  const colorAt = (r: number, c: number) => (gradRgb ? lerpColor(fgRgb, gradRgb, (r + c) / Math.max(1, 2 * n)) : visual.fgColor)

  ctx.fillStyle = visual.bgColor
  ctx.fillRect(0, 0, dim, dim)

  const inFinder = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7)

  const drawEye = (er: number, ec: number) => {
    const x0 = (ec + border) * cell
    const y0 = (er + border) * cell
    const s = 7 * cell
    const fg = colorAt(er, ec)
    if (visual.eyeStyle === 'circle') {
      ctx.fillStyle = fg
      ctx.beginPath(); ctx.arc(x0 + s / 2, y0 + s / 2, s / 2, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = visual.bgColor
      ctx.beginPath(); ctx.arc(x0 + s / 2, y0 + s / 2, 2.5 * cell, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = fg
      ctx.beginPath(); ctx.arc(x0 + s / 2, y0 + s / 2, 1.5 * cell, 0, Math.PI * 2); ctx.fill()
    } else if (visual.eyeStyle === 'rounded') {
      ctx.fillStyle = fg
      roundRectPath(ctx, x0, y0, s, s, cell * 1.9); ctx.fill()
      ctx.fillStyle = visual.bgColor
      roundRectPath(ctx, x0 + cell, y0 + cell, 5 * cell, 5 * cell, cell * 1.3); ctx.fill()
      ctx.fillStyle = fg
      roundRectPath(ctx, x0 + 2 * cell, y0 + 2 * cell, 3 * cell, 3 * cell, cell * 0.9); ctx.fill()
    } else {
      ctx.fillStyle = fg
      ctx.fillRect(x0, y0, s, s)
      ctx.fillStyle = visual.bgColor
      ctx.fillRect(x0 + cell, y0 + cell, 5 * cell, 5 * cell)
      ctx.fillStyle = fg
      ctx.fillRect(x0 + 2 * cell, y0 + 2 * cell, 3 * cell, 3 * cell)
    }
  }

  drawEye(0, 0)
  drawEye(0, n - 7)
  drawEye(n - 7, 0)

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.modules.get(r, c) || inFinder(r, c)) continue
      ctx.fillStyle = colorAt(r, c)
      const x = (c + border) * cell
      const y = (r + border) * cell
      if (visual.style === 'dots') {
        if (r === 6 || c === 6) {
          roundRectPath(ctx, x, y, cell, cell, cell * 0.24); ctx.fill()
        } else {
          roundRectPath(ctx, x, y, cell, cell, cell * 0.48); ctx.fill()
        }
      } else if (visual.style === 'rounded') {
        roundRectPath(ctx, x, y, cell, cell, cell * 0.24); ctx.fill()
      } else if (visual.style === 'classy') {
        roundRectPath(ctx, x, y, cell, cell, cell * 0.36, true); ctx.fill()
      } else {
        ctx.fillRect(x, y, cell, cell)
      }
    }
  }

  if (useLogo) {
    const badge = Math.round(dim * 0.15)
    const pad = Math.max(3, Math.round(badge * 0.10))
    const cx = dim / 2
    const cy = dim / 2

    ctx.fillStyle = visual.bgColor
    roundRectPath(ctx, cx - badge / 2 - pad, cy - badge / 2 - pad, badge + pad * 2, badge + pad * 2, (badge + pad * 2) * 0.28)
    ctx.fill()

    ctx.fillStyle = '#D62839'
    roundRectPath(ctx, cx - badge / 2, cy - badge / 2, badge, badge, badge * 0.26)
    ctx.fill()

    const armW = Math.max(4, Math.round(badge * 0.22))
    const armL = Math.round(badge * 0.6)
    ctx.fillStyle = '#FFFFFF'
    roundRectPath(ctx, cx - armW / 2, cy - armL / 2, armW, armL, Math.max(2, armW * 0.2))
    ctx.fill()
    roundRectPath(ctx, cx - armL / 2, cy - armW / 2, armL, armW, Math.max(2, armW * 0.2))
    ctx.fill()
  }

  return canvas.toDataURL('image/png')
}
