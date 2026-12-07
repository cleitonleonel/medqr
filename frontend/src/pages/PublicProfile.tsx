import { Globe, Loader2, ShieldAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { MedicalView } from '@/components/MedicalView'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { fmtDateTime } from '@/lib/utils'
import { Api, apiError } from '@/services/api'
import type { MedicalPayload } from '@/types/medical'

export default function PublicProfile() {
  const { token } = useParams()
  const [data, setData] = useState<{ payload: MedicalPayload; updated_at: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!token) {
      setErr('Link inválido.')
      setLoading(false)
      return
    }
    Api.publicProfile(token)
      .then(setData)
      .catch((e) => setErr(apiError(e)))
      .finally(() => setLoading(false))
  }, [token])

  if (loading) {
    return (
      <div className="grid place-items-center py-20">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (err || !data) {
    return (
      <Card className="mx-auto max-w-md space-y-4 p-6 text-center rise">
        <ShieldAlert className="mx-auto size-10 text-destructive" />
        <h1 className="text-xl font-bold">Perfil indisponível</h1>
        <p className="text-sm text-muted-foreground">{err ?? 'Este link foi revogado ou não existe.'}</p>
        <Button asChild variant="outline"><Link to="/ler">Abrir leitor offline</Link></Button>
      </Card>
    )
  }

  return (
    <div className="space-y-4 rise">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-4 py-2.5 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5 font-medium text-accent">
          <Globe className="size-3.5" />Perfil dinâmico online (atualizado em {fmtDateTime(data.updated_at)})
        </span>
        <Button size="sm" variant="outline" onClick={() => window.print()}>Imprimir</Button>
      </div>
      <MedicalView payload={data.payload} />
    </div>
  )
}
