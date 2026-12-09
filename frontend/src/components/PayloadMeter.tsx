import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PayloadPreview } from '@/hooks/usePayloadPreview'

export function PayloadMeter({ p, max }: { p: PayloadPreview; max: number }) {
  const pct = Math.min(100, Math.round((p.chars / max) * 100))
  const frag = p.fragments > 1
  return (
    <div className="space-y-2 text-sm" aria-live="polite">
      <div className="flex items-baseline justify-between">
        <span className="font-medium">Limite do prontuário</span>
        <span className="tabular-nums text-muted-foreground">{frag ? 'Acima de 1 QR Code' : `${pct}% usado`}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={cn('h-full rounded-full transition-all', frag ? 'bg-destructive' : pct > 75 ? 'bg-amber-500' : 'bg-ok')} style={{ width: `${pct}%` }} />
      </div>
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        {frag ? <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-destructive" /> : <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-ok" />}
        {frag
          ? `Prontuário extenso: será dividido em ${p.fragments} QR Codes numerados para manter a leitura fácil.`
          : 'Cabe em um único QR Code — leitura rápida pela câmera.'}
      </p>
    </div>
  )
}
