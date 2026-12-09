import { ArrowRight, IdCard, QrCode, ScanLine, ShieldCheck, UserPlus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { fmtDateTime } from '@/lib/utils'
import { Api, apiError, type Dashboard as D } from '@/services/api'
import { useAuth } from '@/services/auth'

function greetingOfHour() {
  const h = new Date().getHours()
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

export default function Dashboard() {
  const { user } = useAuth()
  const [d, setD] = useState<D | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { Api.dashboard().then(setD).catch((e) => setErr(apiError(e))) }, [])

  const stats = [
    { label: 'Pessoas cadastradas', value: d?.persons, icon: Users, tone: 'bg-primary-container text-primary-onContainer' },
    { label: 'Carteiras geradas', value: d?.cards, icon: IdCard, tone: 'bg-secondary text-secondary-foreground' },
    { label: 'QR Codes emitidos', value: d?.qr_codes, icon: QrCode, tone: 'bg-destructive/12 text-destructive' },
  ]

  return (
    <div className="space-y-7 rise">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full bg-primary-container px-3 py-0.5 text-xs font-semibold text-primary-onContainer">
            Cuidado &amp; Identificação Médica
          </span>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{greetingOfHour()}, {user?.username}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {d
              ? d.incomplete
                ? `${d.incomplete} cadastro(s) ainda sem tipo sanguíneo ou contato de emergência.`
                : 'Todos os cadastros estão completos e prontos para o atendimento.'
              : 'Preparando seus indicadores…'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild className="flex-1 sm:flex-none">
            <Link to="/pessoas/nova"><UserPlus />Cadastrar pessoa</Link>
          </Button>
          <Button asChild variant="tonal" className="flex-1 sm:flex-none">
            <Link to="/pessoas"><IdCard />Gerar carteira</Link>
          </Button>
        </div>
      </div>

      {err && <p className="rounded-2xl bg-destructive/10 p-3.5 text-sm text-destructive" role="alert">{err}</p>}

      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <Card key={s.label} className="card-hover flex items-center gap-4 p-5">
            <span className={`grid size-12 shrink-0 place-items-center rounded-2xl ${s.tone}`}>
              <s.icon className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="font-display text-3xl font-bold tabular-nums leading-none">
                {s.value ?? <span className="inline-block h-7 w-12 animate-pulse rounded-lg bg-surface-high" />}
              </div>
              <div className="mt-1.5 text-xs font-medium text-muted-foreground">{s.label}</div>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_21rem]">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Cadastros recentes</h2>
            <Link to="/pessoas" className="text-xs font-semibold text-primary hover:underline">Ver todos</Link>
          </div>
          <Card className="divide-y divide-border/70 overflow-hidden">
            {d?.recent.length === 0 && (
              <div className="p-8 text-center">
                <p className="text-sm text-muted-foreground">Nenhum cadastro ainda. Comece criando o primeiro.</p>
                <Button asChild size="sm" className="mt-3">
                  <Link to="/pessoas/nova"><UserPlus />Novo cadastro</Link>
                </Button>
              </div>
            )}
            {d?.recent.map((p) => (
              <Link
                key={p.id}
                to={`/pessoas/${p.id}`}
                className="flex items-center gap-3.5 p-4 transition-colors hover:bg-surface-low"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-container text-sm font-bold text-primary-onContainer">
                  {p.full_name[0]?.toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{p.full_name}</div>
                  <div className="text-xs text-muted-foreground">Atualizado em {fmtDateTime(p.updated_at)}</div>
                </div>
                {p.blood_type && <Badge variant="blood">{p.blood_type}</Badge>}
                <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </Card>
        </section>

        <aside className="space-y-3">
          <h2 className="text-lg font-semibold">Leitor offline</h2>
          <Card className="relative overflow-hidden border-0 bg-gradient-to-br from-[#0F1B33] via-[#13294d] to-[#0f5e59] p-5 text-white shadow-md">
            <div className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full bg-teal-400/20 blur-2xl" />
            <div className="relative space-y-4">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-teal-200">
                <ShieldCheck className="size-3.5" />100% local no aparelho
              </div>
              <p className="text-sm leading-relaxed text-white/80">
                Escaneie uma carteira com a câmera, envie uma imagem ou cole o código de uma ficha. Funciona mesmo sem internet.
              </p>
              <Button asChild variant="secondary" className="w-full font-semibold">
                <Link to="/ler"><ScanLine />Abrir leitor de QR Code</Link>
              </Button>
            </div>
          </Card>
        </aside>
      </div>
    </div>
  )
}
