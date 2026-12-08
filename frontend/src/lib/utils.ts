import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export const cn = (...i: ClassValue[]) => twMerge(clsx(i))

export const fmtDate = (iso?: string | null) => {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('pt-BR')
}
export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export function ageOf(birth?: string | null): number | null {
  if (!birth) return null
  const b = new Date(birth + 'T00:00:00')
  if (Number.isNaN(b.getTime())) return null
  const t = new Date()
  let a = t.getFullYear() - b.getFullYear()
  if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) a--
  return a
}

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: filename })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** Baixa um data URL (ex.: data:image/png;base64,...) sem usar fetch() — 100% compatível com CSP estrita. */
export function saveDataUrl(dataUrl: string, filename: string) {
  const [header, b64] = dataUrl.split(',', 2)
  const mime = header.match(/data:([^;]+)/)?.[1] || 'application/octet-stream'
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  saveBlob(new Blob([bytes], { type: mime }), filename)
}

export function printBlob(blob: Blob) {
  const url = URL.createObjectURL(blob)
  const f = Object.assign(document.createElement('iframe'), { src: url })
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  f.onload = () => { f.contentWindow?.focus(); f.contentWindow?.print() }
  document.body.appendChild(f)
  setTimeout(() => { f.remove(); URL.revokeObjectURL(url) }, 120_000)
}
