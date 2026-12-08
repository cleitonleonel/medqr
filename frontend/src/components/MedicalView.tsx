import { CreditCard, Droplet, HeartPulse, Phone, Pill, ShieldAlert, ShieldCheck, ShieldQuestion, Stethoscope, UserRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { ageOf, fmtDate } from '@/lib/utils'
import type { MedicalPayload } from '@/types/medical'
import { MEDICAL_LISTS } from '@/types/medical'
import type { SignatureStatus } from '@/utils/signature'

const sexLabel: Record<string, string> = { F: 'Feminino', M: 'Masculino', O: 'Outro' }
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <Card className="p-5">
      <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted-foreground [&_svg]:size-4">{icon}{title}</h3>
      {children}
    </Card>
  )
}

/** Exibe o payload médico lido do QR Code. Usado pelo leitor offline e pela tela de detalhe. */
export function MedicalView({ payload, signatureStatus }: { payload: MedicalPayload; signatureStatus?: SignatureStatus }) {
  const { person: p, medical: m = {} } = payload
  const allergies = [...arr(m.drug_allergies), ...arr(m.food_allergies).map((a) => `${a} (alimentar)`), ...arr(m.drug_intolerances).map((a) => `${a} (intolerância)`)]
  const age = ageOf(p.birth_date)
  const lists = MEDICAL_LISTS.filter(([k]) => !['drug_allergies', 'food_allergies', 'drug_intolerances'].includes(k as string)).map(([k, label]) => [label, arr(m[k as string])] as const).filter(([, v]) => v.length)
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-3xl border border-border/75 bg-card shadow-[0_2px_8px_rgba(0,0,0,0.05)]">
        <div className="flex items-center gap-4 bg-[#14213D] p-5 text-white sm:p-6">
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-2xl font-bold leading-tight">{p.name}</h2>
            <p className="mt-1 text-sm text-white/80">
              {[p.birth_date ? `${fmtDate(p.birth_date)}${age !== null ? ` · ${age} anos` : ''}` : null, p.sex ? sexLabel[p.sex] ?? p.sex : null, [p.city, p.state].filter(Boolean).join('/') || null].filter(Boolean).join(' · ')}
            </p>
            {p.phone && (
              <a href={`tel:${p.phone}`} className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-sm font-medium text-white hover:bg-white/20">
                <Phone className="size-3.5" />{p.phone}
              </a>
            )}
          </div>
          <div className={`grid size-20 shrink-0 place-items-center rounded-2xl text-center ${p.blood_type ? 'bg-[#D62839] text-white shadow-sm' : 'border border-white/20 bg-white/10 text-white/75'}`}>
            <div>
              <Droplet className="mx-auto mb-0.5 size-4 opacity-85" />
              <div className="text-2xl font-extrabold leading-none">{p.blood_type || '—'}</div>
            </div>
          </div>
        </div>
        {allergies.length > 0 && (
          <div className="flex items-start gap-3 border-t border-destructive/25 bg-destructive/10 p-4 text-destructive sm:px-6">
            <ShieldAlert className="mt-0.5 size-5 shrink-0" />
            <div><div className="text-xs font-bold uppercase tracking-wider">Alergias e intolerâncias</div><div className="mt-0.5 text-base font-semibold">{allergies.join(' · ')}</div></div>
          </div>
        )}
        {signatureStatus === 'verified' && (
          <div className="flex items-center gap-2 border-t border-ok/25 bg-ok/10 px-4 py-2.5 text-xs font-semibold text-ok sm:px-6">
            <ShieldCheck className="size-4 shrink-0" />Autenticidade verificada offline (assinatura digital Ed25519 válida)
          </div>
        )}
        {signatureStatus === 'invalid' && (
          <div className="flex items-center gap-2 border-t border-destructive/30 bg-destructive/15 px-4 py-2.5 text-xs font-semibold text-destructive sm:px-6" role="alert">
            <ShieldAlert className="size-4 shrink-0" />Assinatura digital inválida — este QR Code pode ter sido adulterado
          </div>
        )}
        {signatureStatus === 'unsigned' && (
          <div className="flex items-center gap-2 border-t border-border/60 bg-surface-low px-4 py-2 text-xs text-muted-foreground sm:px-6">
            <ShieldQuestion className="size-4 shrink-0" />QR Code sem assinatura digital de origem
          </div>
        )}
      </div>

      {(p.health_plan || p.health_plan_card || p.sus_card) && (
        <Section icon={<CreditCard />} title="Plano de saúde e SUS">
          <dl className="space-y-2 text-sm">
            {p.health_plan && (
              <div className="grid gap-1 sm:grid-cols-[13rem_1fr]">
                <dt className="text-muted-foreground">Plano / Convênio</dt>
                <dd className="font-medium">{p.health_plan}</dd>
              </div>
            )}
            {p.health_plan_card && (
              <div className="grid gap-1 sm:grid-cols-[13rem_1fr]">
                <dt className="text-muted-foreground">Nº da carteirinha</dt>
                <dd className="font-mono">{p.health_plan_card}</dd>
              </div>
            )}
            {p.sus_card && (
              <div className="grid gap-1 sm:grid-cols-[13rem_1fr]">
                <dt className="text-muted-foreground">Cartão SUS (CNS)</dt>
                <dd className="font-mono">{p.sus_card}</dd>
              </div>
            )}
          </dl>
        </Section>
      )}

      {payload.emergency_contacts?.length ? (
        <Section icon={<Phone />} title="Contatos de emergência">
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {payload.emergency_contacts.map((c, i) => (
              <li key={i} className="rounded-2xl border border-border/60 bg-surface-low p-3.5">
                <div className="font-semibold">{c.name}{c.relationship && <span className="font-normal text-muted-foreground"> · {c.relationship}</span>}</div>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {[c.phone, c.alt_phone].filter(Boolean).map((t) => (
                    <a key={t} href={`tel:${t}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-primary-container px-3.5 py-1 text-sm font-semibold text-primary-onContainer transition-opacity hover:opacity-90">
                      <Phone className="size-3.5" />{t}
                    </a>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {(lists.length > 0 || m.seizures || m.organ_donor || m.advance_directives) && (
        <Section icon={<HeartPulse />} title="Condições, vacinas e histórico">
          <dl className="space-y-2.5 text-sm">
            {m.organ_donor && m.organ_donor !== 'nao_informado' && (
              <div className="grid gap-1 sm:grid-cols-[13rem_1fr]">
                <dt className="text-muted-foreground">Doador de órgãos</dt>
                <dd><Badge variant={m.organ_donor === 'sim' ? 'ok' : 'default'}>{m.organ_donor === 'sim' ? 'Sim, doador de órgãos' : 'Não doador'}</Badge></dd>
              </div>
            )}
            {lists.map(([label, v]) => <div key={label} className="grid gap-1 sm:grid-cols-[13rem_1fr]"><dt className="text-muted-foreground">{label}</dt><dd className="flex flex-wrap gap-1.5">{v.map((i) => <Badge key={i}>{i}</Badge>)}</dd></div>)}
            {m.seizures && <div className="grid gap-1 sm:grid-cols-[13rem_1fr]"><dt className="text-muted-foreground">Histórico de convulsões</dt><dd>{String(m.seizures)}</dd></div>}
            {m.advance_directives && <div className="grid gap-1 sm:grid-cols-[13rem_1fr]"><dt className="text-muted-foreground">Diretivas antecipadas</dt><dd className="whitespace-pre-wrap">{String(m.advance_directives)}</dd></div>}
          </dl>
        </Section>
      )}

      {payload.medications?.length ? (
        <Section icon={<Pill />} title="Medicamentos em uso">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground"><tr><th className="py-1 pr-3 font-medium">Medicamento</th><th className="pr-3 font-medium">Dosagem</th><th className="pr-3 font-medium">Posologia</th><th className="font-medium">Horário</th></tr></thead>
              <tbody className="divide-y">
                {payload.medications.map((md, i) => (
                  <tr key={i} className="align-top">
                    <td className="py-2 pr-3 font-medium">{md.name}{md.presentation && <div className="text-xs font-normal text-muted-foreground">{md.presentation}</div>}{md.notes && <div className="text-xs font-normal text-muted-foreground">{md.notes}</div>}</td>
                    <td className="pr-3">{md.dosage ?? '—'}</td><td className="pr-3">{md.posology ?? '—'}</td><td>{md.time ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      ) : null}

      {payload.professionals?.length ? (
        <Section icon={<Stethoscope />} title="Profissionais responsáveis">
          <ul className="space-y-2 text-sm">
            {payload.professionals.map((d, i) => (
              <li key={i}><span className="font-medium">{d.name}</span>{[d.specialty, d.institution].filter(Boolean).map((x) => <span key={x} className="text-muted-foreground"> · {x}</span>)}{d.phone && <a href={`tel:${d.phone}`} className="ml-2 underline">{d.phone}</a>}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      {(payload.additional_info || p.notes) && (
        <Section icon={<UserRound />} title="Informações adicionais">
          {p.notes && <p className="whitespace-pre-wrap text-sm">{p.notes}</p>}
          {payload.additional_info && <p className="whitespace-pre-wrap text-sm">{payload.additional_info}</p>}
        </Section>
      )}
      {payload.issued_at && <p className="text-center text-xs text-muted-foreground">Emitido em {fmtDate(payload.issued_at)} · esquema medical_id v{payload.version}</p>}
    </div>
  )
}
