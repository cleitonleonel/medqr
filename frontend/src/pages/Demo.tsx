import { Copy, Download, ExternalLink, Eye, FlaskConical, Palette, PenLine, RotateCcw, ScanLine, Sparkles, UserPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { CardBack, CardFront } from '@/components/MedicalCard'
import { MedicalView } from '@/components/MedicalView'
import { PayloadMeter } from '@/components/PayloadMeter'
import { TagInput } from '@/components/TagInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Select } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePayloadPreview } from '@/hooks/usePayloadPreview'
import { saveDataUrl } from '@/lib/utils'
import type { PersonData } from '@/types/medical'
import { emptyPerson } from '@/types/schema'
import { buildPayload } from '@/utils/medicalPayload'
import {
  DEFAULT_MAX_CHARS,
  DEFAULT_QR_VISUAL,
  LOGO_MAX_CHARS,
  QR_PRESETS,
  encodePayload,
  splitFragments,
  type QREyeStyle,
  type QRModuleStyle,
  type QRVisualConfig,
} from '@/utils/qrEncoder'

const DEMO_PERSON: PersonData = {
  ...emptyPerson,
  personal: {
    ...emptyPerson.personal,
    full_name: 'Lucas Ferreira (Exemplo)',
    birth_date: '1992-04-18',
    sex: 'M',
    phone: '(27) 99999-0000',
    city: 'Vitória',
    state: 'ES',
  },
  medical: {
    ...emptyPerson.medical,
    blood_type: 'O',
    rh_factor: '+',
    organ_donor: 'sim',
    drug_allergies: ['Dipirona', 'Penicilina'],
    chronic_diseases: ['Asma leve'],
  },
  medications: [
    { name: 'Budesonida', dosage: '200 mcg', presentation: 'Inalador', posology: '12/12h', time: '08:00 e 20:00' },
  ],
  emergency_contacts: [
    { name: 'Mariana Ferreira', relationship: 'Esposa', phone: '(27) 99888-7766' },
  ],
  additional_info: 'Carrega bombinha de resgate na mochila. Cadastro fictício para demonstração.',
}

export default function Demo() {
  const navigate = useNavigate()
  const [data, setData] = useState<PersonData>(DEMO_PERSON)
  const [visual, setVisual] = useState<QRVisualConfig>(DEFAULT_QR_VISUAL)
  const preview = usePayloadPreview(data, DEFAULT_MAX_CHARS, visual)
  const payload = useMemo(() => buildPayload(data), [data])

  const openInReader = async () => {
    try {
      const enc = await encodePayload(payload)
      const [first] = await splitFragments(enc, DEFAULT_MAX_CHARS)
      navigate(`/ler#${first}`)
    } catch {
      toast.error('Não foi possível abrir este QR no leitor.')
    }
  }

  const copyProtocol = async () => {
    try {
      const enc = await encodePayload(payload)
      const [first] = await splitFragments(enc, DEFAULT_MAX_CHARS)
      await navigator.clipboard.writeText(first)
      toast.success('Código MQ1 copiado! Cole em /ler para testar a decodificação.')
    } catch {
      toast.error('Não foi possível copiar o protocolo MQ1.')
    }
  }

  return (
    <div className="space-y-6 rise">
      <Card className="flex flex-col gap-4 border-primary/25 bg-primary-container/35 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-0.5 text-xs font-semibold text-primary-foreground">
              <FlaskConical className="size-3.5" />Modo Sandbox
            </span>
            <Badge variant="ok">100% no navegador · sem cadastro</Badge>
          </div>
          <h1 className="text-xl font-bold sm:text-2xl">Explore o MedQR com dados fictícios</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Edite a ficha, personalize o QR Code e teste a leitura offline sem criar conta — nada aqui é salvo no servidor.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="tonal" size="sm" className="min-h-10" onClick={openInReader}>
            <ScanLine className="size-4" />Testar no Leitor Offline
          </Button>
          <Button asChild size="sm" className="min-h-10">
            <Link to="/cadastro"><UserPlus className="size-4" />Solicitar conta</Link>
          </Button>
        </div>
      </Card>

      <div className="grid gap-7 lg:grid-cols-[minmax(0,24rem)_1fr] lg:items-start">
        <aside className="space-y-4 lg:sticky lg:top-20">
          <Card className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Prévia da carteira</h2>
              <span className="rounded-full bg-surface-high px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">CR80 · 85,6×54mm</span>
            </div>
            <CardFront data={data} />
            <CardBack data={data} qrUrl={preview.qrUrl} qrCount={preview.fragments || 1} />
            <PayloadMeter p={preview} max={DEFAULT_MAX_CHARS} />
            <div className="space-y-2 border-t border-border/70 pt-3">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="tonal"
                  size="sm"
                  className="min-h-11 flex-1"
                  disabled={!preview.qrUrl}
                  onClick={() => preview.qrUrl && saveDataUrl(preview.qrUrl, 'medqr-demo-qr.png')}
                >
                  <Download className="size-4" />Baixar QR PNG
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  onClick={() => { setData(DEMO_PERSON); setVisual(DEFAULT_QR_VISUAL); toast.success('Dados de exemplo restaurados.') }}
                >
                  <RotateCcw className="size-4" />Resetar
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm" className="min-h-11 flex-1">
                  <Link to="/ler">
                    <ExternalLink className="size-4" />Decodificador (/ler)
                  </Link>
                </Button>
                <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={copyProtocol}>
                  <Copy className="size-4" />Copiar MQ1
                </Button>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Escaneou o QR acima com a câmera do celular? Use o <Link to="/ler" className="font-semibold text-primary hover:underline">Decodificador de protocolo (/ler)</Link> para colar ou ler o código <code>MQ1</code> offline.
              </p>
            </div>
          </Card>
        </aside>

        <section className="min-w-0">
          <Tabs defaultValue="editar" className="space-y-4">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="editar"><PenLine className="size-4 shrink-0" /><span className="truncate">Editar ficha</span></TabsTrigger>
              <TabsTrigger value="estilo"><Palette className="size-4 shrink-0" /><span className="truncate">Estilo QR</span></TabsTrigger>
              <TabsTrigger value="visao"><Eye className="size-4 shrink-0" /><span className="truncate">Socorrista</span></TabsTrigger>
            </TabsList>

            <TabsContent value="editar">
              <Card className="space-y-4 p-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="demo-name">Nome completo</Label>
                    <Input
                      id="demo-name"
                      value={data.personal.full_name}
                      onChange={(e) => setData((d) => ({ ...d, personal: { ...d.personal, full_name: e.target.value } }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="demo-blood">Tipo sanguíneo</Label>
                    <Select
                      id="demo-blood"
                      value={data.medical.blood_type ?? ''}
                      onChange={(e) => setData((d) => ({ ...d, medical: { ...d.medical, blood_type: (e.target.value || undefined) as PersonData['medical']['blood_type'] } }))}
                    >
                      <option value="">Não informado</option>
                      {['A', 'B', 'AB', 'O'].map((b) => <option key={b}>{b}</option>)}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="demo-rh">Fator Rh</Label>
                    <Select
                      id="demo-rh"
                      value={data.medical.rh_factor ?? ''}
                      onChange={(e) => setData((d) => ({ ...d, medical: { ...d.medical, rh_factor: (e.target.value || undefined) as PersonData['medical']['rh_factor'] } }))}
                    >
                      <option value="">Não informado</option>
                      <option value="+">Positivo (+)</option>
                      <option value="-">Negativo (−)</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label>Alergias a medicamentos</Label>
                    <TagInput
                      value={data.medical.drug_allergies}
                      onChange={(list) => setData((d) => ({ ...d, medical: { ...d.medical, drug_allergies: list } }))}
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label>Doenças crônicas / condições</Label>
                    <TagInput
                      value={data.medical.chronic_diseases}
                      onChange={(list) => setData((d) => ({ ...d, medical: { ...d.medical, chronic_diseases: list } }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="demo-ec-name">Contato de emergência</Label>
                    <Input
                      id="demo-ec-name"
                      value={data.emergency_contacts[0]?.name ?? ''}
                      onChange={(e) => setData((d) => ({
                        ...d,
                        emergency_contacts: [{ ...(d.emergency_contacts[0] ?? { name: '' }), name: e.target.value }],
                      }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="demo-ec-phone">Telefone de emergência</Label>
                    <Input
                      id="demo-ec-phone"
                      value={data.emergency_contacts[0]?.phone ?? ''}
                      onChange={(e) => setData((d) => ({
                        ...d,
                        emergency_contacts: [{ ...(d.emergency_contacts[0] ?? { name: 'Contato' }), phone: e.target.value }],
                      }))}
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Digite qualquer alteração acima e observe o QR Code e a carteira CR80 atualizarem em tempo real — 100% no seu navegador.
                </p>
              </Card>
            </TabsContent>

            <TabsContent value="estilo">
              <Card className="space-y-5 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold">Personalizar QR Code</h2>
                  <label className="flex cursor-pointer items-center gap-2 rounded-full bg-surface-low px-3.5 py-1.5 text-xs font-semibold ring-1 ring-border/70">
                    <input
                      type="checkbox"
                      checked={visual.embedLogo}
                      onChange={(e) => setVisual((v) => ({ ...v, embedLogo: e.target.checked }))}
                      className="size-3.5 accent-[hsl(var(--primary))]"
                    />
                    <Sparkles className="size-3.5 text-destructive" />Logo MedQR no centro
                  </label>
                </div>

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
                        onClick={() => setVisual(preset.visual)}
                        className={`flex min-h-11 items-center gap-2 rounded-2xl border px-3 py-2 text-left text-xs font-semibold transition-all ${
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

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Módulos</Label>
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
                          onClick={() => setVisual((v) => ({ ...v, style: val }))}
                          className={`min-h-10 rounded-full px-3 text-xs font-semibold ${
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
                    <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Cantos (olhos)</Label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([
                        ['square', 'Quadrado'],
                        ['rounded', 'Suave'],
                        ['circle', 'Circular'],
                      ] as [QREyeStyle, string][]).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setVisual((v) => ({ ...v, eyeStyle: val }))}
                          className={`min-h-10 rounded-full px-2 text-xs font-semibold ${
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
                <p className="text-xs text-muted-foreground">
                  A logo central é aplicada automaticamente em QRs de até {LOGO_MAX_CHARS} caracteres para garantir leitura rápida pela câmera.
                </p>
              </Card>
            </TabsContent>

            <TabsContent value="visao" className="space-y-4">
              <MedicalView payload={payload} />
            </TabsContent>
          </Tabs>
        </section>
      </div>
    </div>
  )
}
