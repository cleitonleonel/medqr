import { zodResolver } from '@hookform/resolvers/zod'
import { Camera, ChevronLeft, ChevronRight, HeartPulse, Loader2, Pill, Plus, Save, Stethoscope, Trash2, UserRound, Phone, FileText } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Controller, useFieldArray, useForm, useWatch, type FieldErrors, type Resolver } from 'react-hook-form'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { CardBack, CardFront } from '@/components/MedicalCard'
import { PayloadMeter } from '@/components/PayloadMeter'
import { TagInput } from '@/components/TagInput'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Select, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePayloadPreview } from '@/hooks/usePayloadPreview'
import { Api, apiError } from '@/services/api'
import { DEFAULT_MAX_CHARS } from '@/utils/qrEncoder'
import { MEDICAL_LISTS, type PersonData } from '@/types/medical'
import { emptyPerson, personSchema, toFormValues } from '@/types/schema'

const TABS = [
  { id: 'pessoais', label: 'Pessoais', title: 'Dados pessoais', hint: 'Identificação básica do paciente exibida na frente da carteira.', icon: UserRound },
  { id: 'medico', label: 'Médicas', title: 'Informações médicas', hint: 'Tipo sanguíneo, alergias e condições aparecem em destaque para a equipe médica.', icon: HeartPulse },
  { id: 'medicamentos', label: 'Medicamentos', title: 'Medicamentos em uso', hint: 'Ajuda médicos e socorristas a evitar interações medicamentosas.', icon: Pill },
  { id: 'contatos', label: 'Emergência', title: 'Contatos de emergência', hint: 'Aparecem no verso da carteira e permitem discagem imediata em um toque.', icon: Phone },
  { id: 'profissionais', label: 'Profissionais', title: 'Profissionais de saúde', hint: 'Médicos e instituições que acompanham o paciente.', icon: Stethoscope },
  { id: 'adicionais', label: 'Adicionais', title: 'Informações adicionais', hint: 'Instruções extras úteis em situações de atendimento de urgência.', icon: FileText },
] as const
const tabOfError = (e: FieldErrors<PersonData>) =>
  e.personal ? 'pessoais' : e.medical ? 'medico' : e.medications ? 'medicamentos' : e.emergency_contacts ? 'contatos' : e.professionals ? 'profissionais' : 'adicionais'

function Field({ label, error, children, className }: { label: string; error?: string; children: React.ReactNode; className?: string }) {
  return <div className={className}><Label className="mb-1.5 block">{label}</Label>{children}{error && <p className="mt-1 text-xs text-destructive" role="alert">{error}</p>}</div>
}

export default function PersonForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const editing = !!id
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('pessoais')
  const [loading, setLoading] = useState(editing)
  const [saving, setSaving] = useState(false)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [removePhoto, setRemovePhoto] = useState(false)

  const form = useForm<PersonData>({ resolver: zodResolver(personSchema) as unknown as Resolver<PersonData>, defaultValues: emptyPerson, mode: 'onTouched' })
  const { register, control, handleSubmit, reset, formState: { errors } } = form
  const meds = useFieldArray({ control, name: 'medications' })
  const contacts = useFieldArray({ control, name: 'emergency_contacts' })
  const pros = useFieldArray({ control, name: 'professionals' })
  const values = useWatch({ control }) as PersonData
  const merged = useMemo<PersonData>(() => ({ ...emptyPerson, ...values, medical: { ...emptyPerson.medical, ...values.medical }, personal: { ...emptyPerson.personal, ...values.personal } }), [values])
  const preview = usePayloadPreview(merged, DEFAULT_MAX_CHARS, undefined, `${window.location.origin}/ler`)

  useEffect(() => {
    if (!id) return
    Api.get(id).then(async (p) => {
      reset(toFormValues(p.data))
      if (p.has_photo) { try { setPhotoUrl(URL.createObjectURL(await Api.photoBlob(p.id))) } catch { /* sem foto */ } }
    }).catch((e) => { toast.error(apiError(e)); navigate('/pessoas') }).finally(() => setLoading(false))
  }, [id, reset, navigate])

  const pickPhoto = (f?: File) => {
    if (!f) return
    if (!f.type.startsWith('image/')) return toast.error('Escolha um arquivo de imagem.')
    if (f.size > 5 * 1024 * 1024) return toast.error('A foto deve ter até 5 MB.')
    setPhotoFile(f); setRemovePhoto(false); setPhotoUrl(URL.createObjectURL(f))
  }

  const onSubmit = async (data: PersonData) => {
    setSaving(true)
    try {
      const saved = editing ? await Api.update(id!, data) : await Api.create(data)
      if (photoFile) await Api.uploadPhoto(saved.id, photoFile)
      else if (removePhoto) await Api.deletePhoto(saved.id)
      toast.success(editing ? 'Cadastro atualizado' : 'Cadastro criado')
      navigate(`/pessoas/${saved.id}`)
    } catch (e) { toast.error(apiError(e)) } finally { setSaving(false) }
  }

  const idx = TABS.findIndex((t) => t.id === tab)
  const e = errors
  if (loading) return <div className="grid place-items-center p-20"><Loader2 className="animate-spin text-muted-foreground" /></div>

  return (
    <form onSubmit={handleSubmit(onSubmit, (er) => { setTab(tabOfError(er)); toast.error('Corrija os campos destacados.') })} className="rise grid gap-7 xl:grid-cols-[minmax(0,1fr)_25rem]" noValidate>
      <div className="min-w-0 space-y-5">
        <div className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <span className="inline-flex items-center rounded-full bg-primary-container px-3 py-0.5 text-xs font-semibold text-primary-onContainer">
                Etapa {idx + 1} de {TABS.length} · {TABS[idx].title}
              </span>
              <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{editing ? 'Editar cadastro' : 'Novo cadastro'}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{TABS[idx].hint}</p>
            </div>
          </div>
          <div className="h-1 w-full overflow-hidden rounded-full bg-surface-high">
            <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${((idx + 1) / TABS.length) * 100}%` }} />
          </div>
        </div>
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
          <TabsList aria-label="Seções do formulário" className="grid w-full grid-cols-2 sm:grid-cols-3">
            {TABS.map((t) => {
              const count = t.id === 'medicamentos' ? meds.fields.length : t.id === 'contatos' ? contacts.fields.length : t.id === 'profissionais' ? pros.fields.length : 0
              return (
                <TabsTrigger key={t.id} value={t.id}>
                  <t.icon className="size-4 shrink-0" />
                  <span className="truncate">{t.label}</span>
                  {count > 0 && <span className="ml-0.5 rounded-full bg-foreground/10 px-1.5 text-[11px] font-bold">{count}</span>}
                </TabsTrigger>
              )
            })}
          </TabsList>

          <TabsContent value="pessoais">
            <Card className="space-y-6 p-6">
              <div className="flex flex-col gap-4 rounded-xl border border-dashed border-border bg-muted/35 p-4 sm:flex-row sm:items-center">
                <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-xl border bg-background text-muted-foreground shadow-sm">
                  {photoUrl && !removePhoto ? <img src={photoUrl} alt="Foto de identificação" className="size-full object-cover" /> : <Camera className="size-7 opacity-70" />}
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-semibold">Foto de identificação</Label>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="secondary" size="sm" className="min-h-10" asChild>
                      <label className="cursor-pointer">
                        <input type="file" accept="image/*" className="sr-only" onChange={(ev) => pickPhoto(ev.target.files?.[0])} />
                        <Camera className="size-4" />Escolher foto
                      </label>
                    </Button>
                    {photoUrl && !removePhoto && <Button type="button" variant="ghost" size="sm" className="min-h-10 text-destructive" onClick={() => { setRemovePhoto(true); setPhotoFile(null) }}>Remover</Button>}
                  </div>
                  <p className="text-xs text-muted-foreground">Aparece apenas na carteira impressa; nunca é gravada no QR Code.</p>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nome completo *" error={e.personal?.full_name?.message} className="sm:col-span-2"><Input {...register('personal.full_name')} autoComplete="off" /></Field>
                <Field label="Data de nascimento" error={e.personal?.birth_date?.message}><Input type="date" {...register('personal.birth_date')} /></Field>
                <Field label="Sexo"><Select {...register('personal.sex')}><option value="">Não informar</option><option value="F">Feminino</option><option value="M">Masculino</option><option value="O">Outro</option></Select></Field>
                <Field label="CPF (opcional)" error={e.personal?.cpf?.message}><Input inputMode="numeric" placeholder="000.000.000-00" {...register('personal.cpf')} /></Field>
                <Field label="Telefone"><Input type="tel" {...register('personal.phone')} /></Field>
                <Field label="Endereço" className="sm:col-span-2"><Input {...register('personal.address')} /></Field>
                <Field label="Cidade"><Input {...register('personal.city')} /></Field>
                <Field label="Estado (UF)" error={e.personal?.state?.message}><Input maxLength={2} className="uppercase" {...register('personal.state')} /></Field>
                <Field label="Plano de saúde / Convênio (opcional)" error={e.personal?.health_plan?.message}><Input placeholder="Ex.: Unimed, Bradesco Saúde, Amil" {...register('personal.health_plan')} /></Field>
                <Field label="Nº da carteirinha do plano (opcional)" error={e.personal?.health_plan_card?.message}><Input placeholder="Número do convênio" {...register('personal.health_plan_card')} /></Field>
                <Field label="Cartão SUS / CNS (opcional)" error={e.personal?.sus_card?.message} className="sm:col-span-2"><Input inputMode="numeric" placeholder="000 0000 0000 0000 (15 dígitos)" {...register('personal.sus_card')} /></Field>
                <Field label="Observações" className="sm:col-span-2"><Textarea {...register('personal.notes')} /></Field>
              </div>
              <p className="text-xs text-muted-foreground">CPF e endereço ficam apenas no cadastro e na ficha impressa; não são gravados no QR Code. Plano de saúde e SUS podem ser ocultados do QR nas opções avançadas de emissão.</p>
            </Card>
          </TabsContent>

          <TabsContent value="medico">
            <Card className="space-y-5 p-5">
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Tipo sanguíneo"><Select {...register('medical.blood_type')}><option value="">Não informado</option>{['A', 'B', 'AB', 'O'].map((b) => <option key={b}>{b}</option>)}</Select></Field>
                <Field label="Fator Rh"><Select {...register('medical.rh_factor')}><option value="">Não informado</option><option value="+">Positivo (+)</option><option value="-">Negativo (−)</option></Select></Field>
                <Field label="Doador de órgãos">
                  <Select {...register('medical.organ_donor')}>
                    <option value="">Não informado</option>
                    <option value="sim">Sim</option>
                    <option value="nao">Não</option>
                  </Select>
                </Field>
              </div>
              {MEDICAL_LISTS.map(([key, label]) => (
                <Field key={key} label={label}>
                  <Controller control={control} name={`medical.${key}` as 'medical.drug_allergies'} render={({ field }) => <TagInput value={field.value ?? []} onChange={field.onChange} />} />
                </Field>
              ))}
              <Field label="Histórico de convulsões"><Textarea className="min-h-[64px]" {...register('medical.seizures')} /></Field>
              <Field label="Diretivas antecipadas / instruções especiais" error={e.medical?.advance_directives?.message}>
                <Textarea className="min-h-[64px]" placeholder="Ex.: Testamento vital, recusa de transfusão, protocolo médico..." {...register('medical.advance_directives')} />
              </Field>
              <p className="text-xs text-muted-foreground">Digite um item e pressione Enter ou vírgula para adicionar.</p>
            </Card>
          </TabsContent>

          <TabsContent value="medicamentos">
            <div className="space-y-3">
              {meds.fields.length === 0 && <Card className="p-6 text-sm text-muted-foreground">Nenhum medicamento em uso adicionado.</Card>}
              {meds.fields.map((f, i) => (
                <Card key={f.id} className="grid gap-3 p-5 sm:grid-cols-2">
                  <Field label="Nome do medicamento *" error={e.medications?.[i]?.name?.message} className="sm:col-span-2"><Input {...register(`medications.${i}.name`)} /></Field>
                  <Field label="Dosagem"><Input placeholder="50 mg" {...register(`medications.${i}.dosage`)} /></Field>
                  <Field label="Apresentação"><Input placeholder="Comprimido" {...register(`medications.${i}.presentation`)} /></Field>
                  <Field label="Horário de administração"><Input placeholder="08:00 e 20:00" {...register(`medications.${i}.time`)} /></Field>
                  <Field label="Posologia"><Input placeholder="1 comprimido, 2x ao dia" {...register(`medications.${i}.posology`)} /></Field>
                  <Field label="Observações" className="sm:col-span-2"><Input {...register(`medications.${i}.notes`)} /></Field>
                  <div className="sm:col-span-2"><Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => meds.remove(i)}><Trash2 />Remover medicamento</Button></div>
                </Card>
              ))}
              <Button type="button" variant="outline" onClick={() => meds.append({ name: '' })}><Plus />Adicionar medicamento</Button>
            </div>
          </TabsContent>

          <TabsContent value="contatos">
            <div className="space-y-3">
              {contacts.fields.length === 0 && <Card className="p-6 text-sm text-muted-foreground">Adicione ao menos um contato para quem socorre poder ligar.</Card>}
              {contacts.fields.map((f, i) => (
                <Card key={f.id} className="grid gap-3 p-5 sm:grid-cols-2">
                  <Field label="Nome *" error={e.emergency_contacts?.[i]?.name?.message}><Input {...register(`emergency_contacts.${i}.name`)} /></Field>
                  <Field label="Grau de parentesco"><Input {...register(`emergency_contacts.${i}.relationship`)} /></Field>
                  <Field label="Telefone"><Input type="tel" {...register(`emergency_contacts.${i}.phone`)} /></Field>
                  <Field label="Telefone alternativo"><Input type="tel" {...register(`emergency_contacts.${i}.alt_phone`)} /></Field>
                  <div className="sm:col-span-2"><Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => contacts.remove(i)}><Trash2 />Remover contato</Button></div>
                </Card>
              ))}
              <Button type="button" variant="outline" onClick={() => contacts.append({ name: '' })}><Plus />Adicionar contato</Button>
            </div>
          </TabsContent>

          <TabsContent value="profissionais">
            <div className="space-y-3">
              {pros.fields.length === 0 && <Card className="p-6 text-sm text-muted-foreground">Nenhum profissional responsável adicionado.</Card>}
              {pros.fields.map((f, i) => (
                <Card key={f.id} className="grid gap-3 p-5 sm:grid-cols-2">
                  <Field label="Nome do profissional *" error={e.professionals?.[i]?.name?.message}><Input {...register(`professionals.${i}.name`)} /></Field>
                  <Field label="Especialidade"><Input {...register(`professionals.${i}.specialty`)} /></Field>
                  <Field label="Telefone"><Input type="tel" {...register(`professionals.${i}.phone`)} /></Field>
                  <Field label="Instituição de atendimento"><Input {...register(`professionals.${i}.institution`)} /></Field>
                  <div className="sm:col-span-2"><Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => pros.remove(i)}><Trash2 />Remover profissional</Button></div>
                </Card>
              ))}
              <Button type="button" variant="outline" onClick={() => pros.append({ name: '' })}><Plus />Adicionar profissional</Button>
            </div>
          </TabsContent>

          <TabsContent value="adicionais">
            <Card className="p-5"><Field label="Informações importantes não contempladas nas outras seções" error={e.additional_info?.message}><Textarea className="min-h-[160px]" {...register('additional_info')} /></Field></Card>
          </TabsContent>
        </Tabs>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <Button type="button" variant="outline" disabled={idx === 0} onClick={() => setTab(TABS[idx - 1].id)}><ChevronLeft />Anterior</Button>
            <Button type="button" variant="outline" disabled={idx === TABS.length - 1} onClick={() => setTab(TABS[idx + 1].id)}>Próxima<ChevronRight /></Button>
          </div>
          <Button type="submit" variant="accent" size="lg" disabled={saving}>{saving ? <Loader2 className="animate-spin" /> : <Save />}{editing ? 'Salvar alterações' : 'Salvar cadastro'}</Button>
        </div>
      </div>

      <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
        <Card className="space-y-4 p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Prévia da carteira</h2>
            <span className="rounded-full bg-surface-high px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">Tamanho cartão · 85,6×54 mm</span>
          </div>
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Frente</p>
            <CardFront data={merged} photoUrl={removePhoto ? null : photoUrl} />
          </div>
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Verso</p>
            <CardBack data={merged} qrUrl={preview.qrUrl} qrCount={preview.fragments || 1} />
          </div>
          <div className="border-t border-border/70 pt-3.5">
            <PayloadMeter p={preview} max={DEFAULT_MAX_CHARS} />
          </div>
        </Card>
      </aside>
    </form>
  )
}
