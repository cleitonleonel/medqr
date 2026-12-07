import { Eye, FileDown, Loader2, Pencil, RefreshCw, Search, Trash2, UserPlus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input, Select } from '@/components/ui/input'
import { fmtDateTime, saveBlob } from '@/lib/utils'
import { Api, apiError, tooLarge } from '@/services/api'
import type { PersonListItem } from '@/types/medical'

const PAGE = 15

export default function People() {
  const navigate = useNavigate()
  const [items, setItems] = useState<PersonListItem[]>([])
  const [total, setTotal] = useState(0)
  const [q, setQ] = useState('')
  const [blood, setBlood] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(true)
  const [del, setDel] = useState<PersonListItem | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    Api.list({ q: q || undefined, blood_type: blood || undefined, status: status || undefined, skip: page * PAGE, limit: PAGE })
      .then((r) => { setItems(r.items); setTotal(r.total) })
      .catch((e) => toast.error(apiError(e)))
      .finally(() => setLoading(false))
  }, [q, blood, status, page])

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])
  useEffect(() => setPage(0), [q, blood, status])

  const exportPdf = async (p: PersonListItem) => {
    setBusyId(p.id)
    try {
      saveBlob(await Api.generatePdf(p.id, { encrypt: false, allow_fragments: false, ecc: 'M' }), `carteira-${p.id}.pdf`)
      toast.success('PDF gerado')
    } catch (e) {
      if (tooLarge(e)) { toast.info('Os dados exigem vários QR Codes. Abra o cadastro para escolher como gerar.'); navigate(`/pessoas/${p.id}`) }
      else toast.error(apiError(e))
    } finally { setBusyId(null) }
  }

  const remove = async () => {
    if (!del) return
    try { await Api.remove(del.id); toast.success('Cadastro excluído'); setDel(null); load() } catch (e) { toast.error(apiError(e)) }
  }

  return (
    <div className="space-y-6 rise">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Pessoas</h1>
          <p className="text-sm text-muted-foreground">{total} cadastro(s) encontrado(s)</p>
        </div>
        <Button asChild variant="accent" className="min-h-11">
          <Link to="/pessoas/nova"><UserPlus />Novo cadastro</Link>
        </Button>
      </div>

      <Card className="grid gap-3 rounded-xl p-3.5 shadow-sm sm:grid-cols-[1fr_9.5rem_10.5rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground" />
          <Input className="h-11 pl-9" placeholder="Buscar por nome..." value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar por nome" />
        </div>
        <Select className="h-11" value={blood} onChange={(e) => setBlood(e.target.value)} aria-label="Filtrar por tipo sanguíneo">
          <option value="">Todo sangue</option>{['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => <option key={b}>{b}</option>)}
        </Select>
        <Select className="h-11" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filtrar por situação">
          <option value="">Toda situação</option><option value="completo">Completo</option><option value="incompleto">Incompleto</option>
        </Select>
      </Card>

      <Card className="overflow-hidden rounded-xl shadow-sm">
        {loading && !items.length ? (
          <div className="grid place-items-center p-12"><Loader2 className="animate-spin text-muted-foreground" /></div>
        ) : !items.length ? (
          <div className="p-10 text-center">
            <p className="text-sm text-muted-foreground">Nenhum cadastro encontrado para os filtros aplicados.</p>
          </div>
        ) : (
          <ul className="divide-y">
            {items.map((p) => (
              <li key={p.id} className="flex flex-col gap-3 p-4 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center">
                <Link to={`/pessoas/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3.5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/10 font-bold text-primary">
                    {p.full_name[0]?.toUpperCase()}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{p.full_name}</span>
                    <span className="block text-xs text-muted-foreground">Atualizado em {fmtDateTime(p.updated_at)}</span>
                  </span>
                </Link>
                <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                  <div className="flex items-center gap-1.5">
                    {p.blood_type ? <Badge variant="blood">{p.blood_type}</Badge> : <Badge>Sem tipo</Badge>}
                    <Badge variant={p.status === 'completo' ? 'ok' : 'warn'}>{p.status === 'completo' ? 'Completo' : 'Incompleto'}</Badge>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button asChild size="icon" variant="ghost" className="size-11 sm:size-9" title="Visualizar"><Link to={`/pessoas/${p.id}`} aria-label={`Visualizar ${p.full_name}`}><Eye /></Link></Button>
                    <Button asChild size="icon" variant="ghost" className="size-11 sm:size-9" title="Editar"><Link to={`/pessoas/${p.id}/editar`} aria-label={`Editar ${p.full_name}`}><Pencil /></Link></Button>
                    <Button asChild size="icon" variant="ghost" className="size-11 sm:size-9" title="Gerar novamente a carteira"><Link to={`/pessoas/${p.id}#emitir`} aria-label={`Gerar novamente a carteira de ${p.full_name}`}><RefreshCw /></Link></Button>
                    <Button size="icon" variant="ghost" className="size-11 sm:size-9" title="Exportar PDF" aria-label={`Exportar PDF de ${p.full_name}`} disabled={busyId === p.id} onClick={() => exportPdf(p)}>{busyId === p.id ? <Loader2 className="animate-spin" /> : <FileDown />}</Button>
                    <Button size="icon" variant="ghost" className="size-11 text-destructive hover:text-destructive sm:size-9" title="Excluir" aria-label={`Excluir ${p.full_name}`} onClick={() => setDel(p)}><Trash2 /></Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {total > PAGE && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>{page * PAGE + 1}–{Math.min(total, (page + 1) * PAGE)} de {total}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="min-h-10" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</Button>
            <Button size="sm" variant="outline" className="min-h-10" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>Próxima</Button>
          </div>
        </div>
      )}

      <Dialog open={!!del} onOpenChange={(o) => !o && setDel(null)}>
        <DialogContent>
          <DialogTitle>Excluir cadastro?</DialogTitle>
          <DialogDescription>Os dados de {del?.full_name} serão apagados do servidor. QR Codes já impressos continuam legíveis, pois carregam os dados em si.</DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
            <Button variant="destructive" onClick={remove}>Excluir cadastro</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
