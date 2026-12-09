import { useEffect, useState } from 'react'
import type { PersonData } from '@/types/medical'
import { buildPayload } from '@/utils/medicalPayload'
import { DEFAULT_MAX_CHARS, DEFAULT_QR_VISUAL, encodePayload, payloadChars, qrDataUrl, splitFragments, type QRVisualConfig } from '@/utils/qrEncoder'

export interface PayloadPreview { chars: number; fragments: number; rawBytes: number; gzipBytes: number; qrUrl: string | null }
const empty: PayloadPreview = { chars: 0, fragments: 0, rawBytes: 0, gzipBytes: 0, qrUrl: null }

/** Gera o payload e o QR Code localmente (sem servidor) com debounce, para pré-visualização e indicador de tamanho. */
export function usePayloadPreview(
  data: PersonData,
  max = DEFAULT_MAX_CHARS,
  visual: QRVisualConfig = DEFAULT_QR_VISUAL,
  readerUrl?: string,
): PayloadPreview {
  const [p, setP] = useState(empty)
  const key = JSON.stringify(data)
  const visualKey = JSON.stringify(visual)
  useEffect(() => {
    if (!data.personal.full_name.trim()) { setP(empty); return }
    let live = true
    const t = setTimeout(async () => {
      try {
        const enc = await encodePayload(buildPayload(data))
        const frags = await splitFragments(enc, max, readerUrl)
        const qrUrl = frags.length === 1 ? await qrDataUrl(frags[0], 'M', 480, visual) : null
        if (live) setP({ chars: payloadChars(enc, readerUrl), fragments: frags.length, rawBytes: enc.rawBytes, gzipBytes: enc.gzipBytes, qrUrl })
      } catch { if (live) setP(empty) }
    }, 120)
    return () => { live = false; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, max, visualKey, readerUrl])
  return p
}
