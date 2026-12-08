import { AlertTriangle, Braces, ChevronDown, Copy, Download, FileDown, FileImage, FileText, Globe, Link2, Loader2, Lock, Palette, Pencil, Printer, QrCode, RefreshCw, ShieldAlert, Smartphone, Sparkles, Sticker, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { CardBack, CardFront } from '@/components/MedicalCard'
import { MedicalView } from '@/components/MedicalView'
import { PayloadMeter } from '@/components/PayloadMeter'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input, Select } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePayloadPreview } from '@/hooks/usePayloadPreview'
import { printBlob, saveBlob, saveDataUrl } from '@/lib/utils'
import { Api, apiError, tooLarge, type QROptions, type QRResult, type TooLarge } from '@/services/api'
import type { PersonOut } from '@/types/medical'
import { buildPayload } from '@/utils/medicalPayload'
import { DEFAULT_MAX_CHARS, DEFAULT_QR_VISUAL, LOGO_MAX_CHARS, QR_PRESETS, type QREyeStyle, type QRModuleStyle, type QRVisualConfig } from '@/utils/qrEncoder'

type Action = 'qr' | 'pdf' | 'anamnesis' | 'png' | 'print' | 'lockscreen' | 'sticker'

export default function PersonDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { hash } = useLocation()
  const issueRef = useRef<HTMLElement>(null)
  const [p, setP] = useState<PersonOut | null>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  const [encrypt, setEncrypt] = useState(false)
  const [embedUrl, setEmbedUrl] = useState(false)
  const [incMeds, setIncMeds] = useState(true)
  const [incPros, setIncPros] = useState(true)
  const [incVaccines, setIncVaccines] = useState(true)
  const [incHealthPlan, setIncHealthPlan] = useState(true)
  const [incExtra, setIncExtra] = useState(true)
  const [pass, setPass] = useState('')
  const [ecc, setEcc] = useState<QROptions['ecc']>('M')
  const [visual, setVisual] = useState<QRVisualConfig>(DEFAULT_QR_VISUAL)
  const [result, setResult] = useState<QRResult | null>(null)
  const [busy, setBusy] = useState<Action | null>(null)
  const [linkBusy, setLinkBusy] = useState(false)
  const [pending, setPending] = useState<{ action: Action; info: TooLarge } | null>(null)
  const [confirmDel, setConfirmDel] = useState(false)

  const load = () => Api.get(id!).then(setP).catch((e) => { toast.error(apiError(e)); navigate('/pessoas') })
  useEffect(() => { load() /* eslint-disable-next-line */ }, [id])
  useEffect(() => {
    if (!p?.has_photo) { setPhoto(null); return }
    let url: string | null = null
    Api.photoBlob(p.id).then((b) => setPhoto((url = URL.createObjectURL(b)))).catch(() => setPhoto(null))
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [p?.id, p?.has_photo])
  useEffect(() => { if (p && hash === '#emitir') issueRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [p, hash])

  const preview = usePayloadPreview(p?.data ?? ({ personal: { full_name: '' } } as PersonOut['data']), DEFAULT_MAX_CHARS, visual)
  const payload = useMemo(() => (p ? buildPayload(p.data) : null), [p])
  const passInvalid = encrypt && pass.length < 8

  const run = async (action: Action, allow = false) => {
    if (!p) return
    if (passInvalid) return toast.error('A senha precisa ter ao menos 8 caracteres.')
    const o: QROptions = {
      encrypt,
      passphrase: encrypt ? pass : undefined,
      allow_fragments: allow,
      ecc,
      reader_url: embedUrl ? `${window.location.origin}/ler` : undefined,
      include_medications: incMeds,
      include_professionals: incPros,
      include_vaccines: incVaccines,
      include_health_plan: incHealthPlan,
      include_additional_info: incExtra,
      qr_style: visual.style,
      qr_eye_style: visual.eyeStyle,
      qr_fg_color: visual.fgColor,
      qr_bg_color: visual.bgColor,
      qr_gradient_color: visual.gradientColor,
      embed_logo: visual.embedLogo,
    }
    setBusy(action)
    try {
      if (action === 'qr') { setResult(await Api.generateQr(p.id, o)); toast.success('QR Code gerado') }
      else if (action === 'lockscreen') {
        saveBlob(await Api.generateLockscreen(p.id, o), `tela-bloqueio-medqr-${p.id}.png`)
        toast.success('Papel de parede (9:16) gerado')
      } else if (action === 'sticker') {
        saveBlob(await Api.generateSticker(p.id, o), `adesivo-medqr-${p.id}.png`)
        toast.success('Adesivo PNG gerado')
      } else if (action === 'anamnesis') {
        saveBlob(await Api.generateAnamnesisPdf(p.id, o), `ficha-anamnese-${p.id}.pdf`)
        toast.success('Ficha de anamnese PDF gerada')
      } else {
        const blob = await (action === 'png' ? Api.generatePng(p.id, o) : Api.generatePdf(p.id, o))
        if (action === 'print') printBlob(blob)
        else saveBlob(blob, `carteira-medica-${p.id}.${action}`)
        if (!result) Api.generateQr(p.id, o).then(setResult).catch(() => undefined)
      }
      load()
    } catch (e) {
      const t = tooLarge(e)
      if (t) setPending({ action, info: t }); else toast.error(apiError(e))
    } finally { setBusy(null) }
  }

  const togglePublicLink = async (rotate = false) => {
    if (!p) return
    setLinkBusy(true)
    try {
      await Api.enablePublicLink(p.id, rotate)
      toast.success(rotate ? 'Novo link gerado (o anterior foi revogado).' : 'Link dinâmico ativado.')
      await load()
    } catch (e) { toast.error(apiError(e)) } finally { setLinkBusy(false) }
  }

  const disablePublicLink = async () => {
    if (!p) return
    setLinkBusy(true)
    try {
      await Api.revokePublicLink(p.id)
      toast.success('Link dinâmico desativado e revogado.')
      await load()
    } catch (e) { toast.error(apiError(e)) } finally { setLinkBusy(false) }
  }

  const downloadDynamicQr = async () => {
    if (!p) return
    setLinkBusy(true)
    try {
      saveBlob(await Api.generateDynamicQr(p.id, window.location.origin), `qr-dinamico-medqr-${p.id}.png`)
      toast.success('QR dinâmico baixado.')
      await load()
    } catch (e) { toast.error(apiError(e)) } finally { setLinkBusy(false) }
  }

  const json = async (kind: 'full' | 'payload') => { if (p) saveBlob(await Api.exportJson(p.id, kind), `medqr-${kind}-${p.id}.json`) }
  const remove = async () => { try { await Api.remove(p!.id); toast.success('Cadastro excluído'); navigate('/pessoas') } catch (e) { toast.error(apiError(e)) } }

  if (!p) return <div className="grid place-items-center p-20"><Loader2 className="animate-spin text-muted-foreground" /></div>
  const single = result?.fragments.length === 1 ? result.fragments[0].png_data_url : result ? null : preview.qrUrl
  const count = result ? result.fragments.length : preview.fragments || 1
  const Btn = ({ a, icon, children }: { a: Action; icon: React.ReactNode; children: React.ReactNode }) => (
    <Button variant="outline" disabled={busy !== null} onClick={() => run(a)}>{busy === a ? <Loader2 className="animate-spin" /> : icon}{children}</Button>
  )

  return (
    <div className="space-y-6 rise">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-bold sm:text-3xl">{p.full_name}</h1>
          {p.blood_type && <Badge variant="blood">{p.blood_type}</Badge>}
          <Badge variant={p.status === 'completo' ? 'ok' : 'warn'}>{p.status === 'completo' ? 'Completo' : 'Incompleto'}</Badge>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline"><Link to={`/pessoas/${p.id}/editar`}><Pencil />Editar</Link></Button>
          <Button variant="outline" className="text-destructive" onClick={() => setConfirmDel(true)}><Trash2 />Excluir</Button>
        </div>
      </div>

      <div className="grid gap-7 lg:grid-cols-[minmax(0,25rem)_1fr] lg:items-start">
        <aside className="space-y-4 lg:sticky lg:top-6">
          <Card className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Carteira médica</h2>
              <span className="rounded-full bg-surface-high px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">CR80 · 85,6×54mm</span>
            </div>
            <CardFront data={p.data} photoUrl={photo} />
            <CardBack data={p.data} qrUrl={single} qrCount={count} />
            <div className="flex items-center justify-between border-t border-border/70 pt-3 text-xs text-muted-foreground">
              <span>Emitida {p.card_count}×</span>
              <span>{p.qr_count} QR Code(s) gerado(s)</span>
            </div>
          </Card>
        </aside>

        <section ref={issueRef} id="emitir" className="min-w-0">
          <Tabs defaultValue="emitir" className="space-y-4">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="emitir"><QrCode className="size-4 shrink-0" /><span className="truncate">Emitir</span></TabsTrigger>
              <TabsTrigger value="estilo"><Palette className="size-4 shrink-0" /><span className="truncate">Estilo QR</span></TabsTrigger>
              <TabsTrigger value="ficha"><FileText className="size-4 shrink-0" /><span className="truncate">Ficha &amp; Link</span></TabsTrigger>
            </TabsList>

            <TabsContent value="emitir" className="space-y-5">
              <Card className="space-y-5 p-5 sm:p-6">
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold">Emitir carteira e QR Code</h2>
                  <p className="text-xs text-muted-foreground">Escolha o formato desejado — todos usam o estilo selecionado na aba Estilo QR.</p>
                </div>

                <PayloadMeter p={preview} max={DEFAULT_MAX_CHARS} />

                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  <Button disabled={busy !== null} onClick={() => run('qr')}>{busy === 'qr' ? <Loader2 className="animate-spin" /> : <QrCode />}Gerar QR Code</Button>
                  <Button variant="tonal" disabled={busy !== null} onClick={() => run('pdf')}>{busy === 'pdf' ? <Loader2 className="animate-spin" /> : <FileDown />}Carteira PDF</Button>
                  <Button variant="tonal" disabled={busy !== null} onClick={() => run('anamnesis')}>{busy === 'anamnesis' ? <Loader2 className="animate-spin" /> : <FileText />}Anamnese PDF</Button>
                  <Button variant="tonal" disabled={busy !== null} onClick={() => run('png')}>{busy === 'png' ? <Loader2 className="animate-spin" /> : <FileImage />}Carteira PNG</Button>
                  <Btn a="lockscreen" icon={<Smartphone />}>Tela de bloqueio</Btn>
                  <Btn a="sticker" icon={<Sticker />}>Adesivo PNG</Btn>
                  <Btn a="print" icon={<Printer />}>Imprimir</Btn>
                </div>

                <div className="space-y-3 border-t border-border/70 pt-4">
                  <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-input bg-background/60 px-3.5 text-sm">
                    <input type="checkbox" checked={encrypt} onChange={(e) => setEncrypt(e.target.checked)} className="size-4 accent-[hsl(var(--primary))]" />
                    <Lock className="size-4 shrink-0" />
                    <span>Criptografar QR Code com senha (AES-256-GCM)</span>
                  </label>

                  {encrypt ? (
                    <div className="space-y-2 rounded-2xl border border-primary/35 bg-primary-container/35 p-4">
                      <Label htmlFor="pass">Senha de leitura</Label>
                      <Input id="pass" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Mínimo de 8 caracteres" />
                      <p className="text-xs text-muted-foreground">A senha não vai no QR nem é salva no servidor. Se for perdida, não há como recuperar os dados.</p>
                    </div>
                  ) : (
                    <p className="flex items-start gap-2 rounded-2xl bg-destructive/10 p-3 text-xs text-destructive">
                      <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                      Sem senha, qualquer pessoa que escanear lê os dados médicos — ideal para emergências.
                    </p>
                  )}

                  <details className="group rounded-2xl border border-border/70 bg-surface-low px-4 py-3">
                    <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium text-foreground">
                      <span>Opções avançadas (privacidade granular, ECC e câmera nativa)</span>
                      <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="mt-4 space-y-4 border-t border-border/60 pt-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="ecc">Correção de erros</Label>
                        <Select id="ecc" value={ecc} onChange={(e) => setEcc(e.target.value as QROptions['ecc'])}>
                          <option value="L">L · 7% (mais compacto)</option>
                          <option value="M">M · 15% (recomendado)</option>
                          <option value="Q">Q · 25% (mais robusto)</option>
                        </Select>
                      </div>

                      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-input bg-card px-3.5 py-2 text-sm">
                        <input type="checkbox" checked={embedUrl} onChange={(e) => setEmbedUrl(e.target.checked)} className="size-4 accent-[hsl(var(--primary))]" />
                        <Link2 className="size-4 shrink-0" />
                        <span>Abrir pela câmera nativa (URL <code className="text-xs">#MQ1</code> — dados continuam locais)</span>
                      </label>

                      <div className="space-y-2">
                        <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Seções opcionais no QR Code</Label>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {[
                            ['Medicamentos', incMeds, setIncMeds],
                            ['Profissionais', incPros, setIncPros],
                            ['Vacinas', incVaccines, setIncVaccines],
                            ['Plano de saúde / SUS', incHealthPlan, setIncHealthPlan],
                            ['Observações / adicionais', incExtra, setIncExtra],
                          ].map(([label, val, setter]) => (
                            <label key={label as string} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={val as boolean}
                                onChange={(e) => (setter as (v: boolean) => void)(e.target.checked)}
                                className="size-4 accent-[hsl(var(--primary))]"
                              />
                              {label as string}
                            </label>
                          ))}
                        </div>
                        <p className="text-[11px] text-muted-foreground">Nome, tipo sanguíneo, alergias, condições e contatos de emergência são sempre incluídos.</p>
                      </div>
                    </div>
                  </details>
                </div>
              </Card>

              {result && (
                <Card className="space-y-4 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">
                      {result.fragments.length > 1 ? `${result.fragments.length} QR Codes numerados` : 'QR Code gerado'}
                      {result.encrypted && <Badge className="ml-2" variant="ok"><Lock className="size-3" />criptografado</Badge>}
                    </h3>
                    <span className="text-xs text-muted-foreground">{result.payload_chars} caracteres · GZIP {result.gzip_bytes} B</span>
                  </div>
                  {result.fragments.length > 1 && <p className="text-xs text-muted-foreground">Leia todos os QR Codes, em qualquer ordem, no leitor do MedQR para reconstruir os dados.</p>}
                  <div className="grid gap-4 sm:grid-cols-2">
                    {result.fragments.map((f) => (
                      <figure key={f.index} className="space-y-2 rounded-2xl border bg-white p-3.5 text-center text-black">
                        <img src={f.png_data_url} alt={`QR Code ${f.index} de ${f.total}`} className="mx-auto w-full max-w-[16rem]" style={{ imageRendering: 'pixelated' }} />
                        <figcaption className="text-xs">QR {f.index} de {f.total} · versão {f.version}</figcaption>
                        <Button size="sm" variant="outline" className="bg-white text-black" onClick={() => saveDataUrl(f.png_data_url, `qr-${p.id}-${f.index}de${f.total}.png`)}><Download />Baixar PNG</Button>
                      </figure>
                    ))}
                  </div>
                </Card>
              )}
            </TabsContent>

            <TabsContent value="estilo">
              <Card className="space-y-5 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold">Personalizar QR Code</h2>
                    <p className="text-xs text-muted-foreground">Veja a prévia em tempo real no verso da carteira ao lado.</p>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 rounded-full bg-surface-low px-3.5 py-1.5 text-xs font-semibold ring-1 ring-border/70">
                    <input
                      type="checkbox"
                      checked={visual.embedLogo}
                      onChange={(e) => { setResult(null); setVisual((v) => ({ ...v, embedLogo: e.target.checked })) }}
                      className="size-3.5 accent-[hsl(var(--primary))]"
                    />
                    <Sparkles className="size-3.5 text-destructive" />Logo MedQR no centro
                  </label>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Modelos prontos</Label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {QR_PRESETS.map((preset) => {
                      const active =
                        visual.style === preset.visual.style &&
                        visual.eyeStyle === preset.visual.eyeStyle &&
                        visual.fgColor === preset.visual.fgColor &&
                        visual.gradientColor === preset.visual.gradientColor &&
                        visual.embedLogo === preset.visual.embedLogo
                      const swatch = preset.visual.gradientColor
                        ? `linear-gradient(135deg, ${preset.visual.fgColor}, ${preset.visual.gradientColor})`
                        : preset.visual.fgColor
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => { setResult(null); setVisual(preset.visual) }}
                          className={`flex min-h-11 items-center gap-2.5 rounded-2xl border px-3 py-2 text-left text-xs font-semibold transition-all ${
                            active
                              ? 'border-primary bg-primary-container text-primary-onContainer shadow-sm'
                              : 'border-border/70 bg-surface-low text-foreground hover:bg-surface-high/60'
                          }`}
                        >
                          <span className="size-5 shrink-0 rounded-full ring-1 ring-black/15" style={{ background: swatch }} />
                          <span className="truncate">{preset.name}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Formato dos módulos</Label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {([
                        ['square', 'Clássico'],
                        ['rounded', 'Arredondado'],
                        ['dots', 'Pontos'],
                        ['classy', 'Orgânico'],
                      ] as [QRModuleStyle, string][]).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => { setResult(null); setVisual((v) => ({ ...v, style: val })) }}
                          className={`min-h-10 rounded-full px-3 text-xs font-semibold transition-colors ${
                            visual.style === val
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-surface-low text-muted-foreground ring-1 ring-border/70 hover:text-foreground'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Cantos (olhos do QR)</Label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([
                        ['square', 'Quadrado'],
                        ['rounded', 'Suave'],
                        ['circle', 'Circular'],
                      ] as [QREyeStyle, string][]).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => { setResult(null); setVisual((v) => ({ ...v, eyeStyle: val })) }}
                          className={`min-h-10 rounded-full px-2 text-xs font-semibold transition-colors ${
                            visual.eyeStyle === val
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-surface-low text-muted-foreground ring-1 ring-border/70 hover:text-foreground'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-2xl border border-border/70 bg-surface-low px-3.5 py-2 text-xs font-semibold">
                    <span>Cor principal</span>
                    <input
                      type="color"
                      value={visual.fgColor}
                      onChange={(e) => { setResult(null); setVisual((v) => ({ ...v, fgColor: e.target.value.toUpperCase() })) }}
                      className="size-6 cursor-pointer rounded border-0 bg-transparent"
                    />
                  </label>

                  <div className="flex min-h-11 items-center justify-between gap-2 rounded-2xl border border-border/70 bg-surface-low px-3.5 py-2 text-xs font-semibold">
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={Boolean(visual.gradientColor)}
                        onChange={(e) => {
                          setResult(null)
                          setVisual((v) => ({ ...v, gradientColor: e.target.checked ? (v.gradientColor || '#0F766E') : null }))
                        }}
                        className="size-3.5 accent-[hsl(var(--primary))]"
                      />
                      <span>Degradê</span>
                    </label>
                    {visual.gradientColor && (
                      <input
                        type="color"
                        value={visual.gradientColor}
                        onChange={(e) => { setResult(null); setVisual((v) => ({ ...v, gradientColor: e.target.value.toUpperCase() })) }}
                        className="size-6 cursor-pointer rounded border-0 bg-transparent"
                      />
                    )}
                  </div>

                  <label className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-2xl border border-border/70 bg-surface-low px-3.5 py-2 text-xs font-semibold">
                    <span>Fundo</span>
                    <input
                      type="color"
                      value={visual.bgColor}
                      onChange={(e) => { setResult(null); setVisual((v) => ({ ...v, bgColor: e.target.value.toUpperCase() })) }}
                      className="size-6 cursor-pointer rounded border-0 bg-transparent"
                    />
                  </label>
                </div>

                <p className="text-xs text-muted-foreground">
                  {preview.chars > LOGO_MAX_CHARS
                    ? `Este QR tem ${preview.chars} caracteres (acima de ${LOGO_MAX_CHARS}): a logo central é omitida automaticamente para manter leitura rápida pela câmera.`
                    : `A logo central é aplicada automaticamente em QRs de até ${LOGO_MAX_CHARS} caracteres (e no QR dinâmico), elevando o ECC para Q (25%).`}
                </p>
              </Card>
            </TabsContent>

            <TabsContent value="ficha" className="space-y-5">
              <div className="space-y-3">
                <h2 className="text-base font-semibold">O que quem escanear vai ver</h2>
                {payload && <MedicalView payload={payload} />}
              </div>

              <Card className="space-y-3 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 font-semibold"><Globe className="size-4 text-primary" />Link dinâmico online (opcional)</h3>
                  <Badge variant={p.public_enabled ? 'ok' : 'default'}>{p.public_enabled ? 'Ativo' : 'Desativado'}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  Gera um link revogável que exibe os dados atualizados sem reimprimir o QR (CPF, endereço e foto nunca são expostos).
                </p>
                {p.public_enabled && p.public_token ? (
                  <div className="space-y-3">
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input readOnly value={`${window.location.origin}/p/${p.public_token}`} aria-label="URL pública dinâmica" />
                      <Button
                        type="button"
                        variant="outline"
                        className="shrink-0"
                        onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/p/${p.public_token}`); toast.success('Link copiado!') }}
                      >
                        <Copy className="size-4" />Copiar
                      </Button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" className="min-h-10" disabled={linkBusy} onClick={downloadDynamicQr}>
                        <QrCode className="size-4" />Baixar QR dinâmico
                      </Button>
                      <Button type="button" variant="outline" size="sm" className="min-h-10" disabled={linkBusy} onClick={() => togglePublicLink(true)}>
                        <RefreshCw className="size-4" />Gerar novo link
                      </Button>
                      <Button type="button" variant="destructive" size="sm" className="min-h-10" disabled={linkBusy} onClick={disablePublicLink}>
                        Desativar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button type="button" variant="outline" disabled={linkBusy} onClick={() => togglePublicLink(false)}>
                    {linkBusy ? <Loader2 className="animate-spin" /> : <Globe className="size-4" />}Ativar link dinâmico
                  </Button>
                )}
              </Card>

              <Card className="space-y-3 p-5">
                <h3 className="font-semibold">Exportar dados em JSON</h3>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => json('full')}><Braces />Cadastro completo</Button>
                  <Button variant="outline" onClick={() => json('payload')}><Braces />Conteúdo do QR Code</Button>
                </div>
              </Card>
            </TabsContent>
          </Tabs>
        </section>
      </div>

      <Dialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <DialogContent>
          <DialogTitle className="flex items-center gap-2"><AlertTriangle className="size-5 text-amber-500" />Dados grandes demais para um QR Code</DialogTitle>
          <DialogDescription>
            O conteúdo tem {pending?.info.chars} caracteres e o limite seguro por QR Code é {pending?.info.max_chars}. Podemos gerar {pending?.info.fragments_needed} QR Codes numerados; ao lê-los todos, o leitor reconstrói os dados completos. Você também pode reduzir o cadastro.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
            <Button variant="accent" onClick={() => { const a = pending!.action; setPending(null); run(a, true) }}>Gerar {pending?.info.fragments_needed} QR Codes</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDel} onOpenChange={setConfirmDel}>
        <DialogContent>
          <DialogTitle>Excluir cadastro?</DialogTitle>
          <DialogDescription>Os dados de {p.full_name} serão apagados do servidor. QR Codes já impressos continuam legíveis, pois carregam os dados em si.</DialogDescription>
          <div className="mt-5 flex justify-end gap-2"><DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose><Button variant="destructive" onClick={remove}>Excluir cadastro</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
