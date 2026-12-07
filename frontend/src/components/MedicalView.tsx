import { Droplet, HeartPulse, Phone, Pill, ShieldAlert, Stethoscope, UserRound } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { ageOf, fmtDate } from '@/lib/utils'
import type { MedicalPayload } from '@/types/medical'
import { MEDICAL_LISTS } from '@/types/medical'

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
export function MedicalView({ payload }: { payload: MedicalPayload }) {
  const { person: p, medical: m = {} } = payload
  const allergies = [...arr(m.drug_allergies), ...arr(m.food_allergies).map((a) => `${a} (alimentar)`), ...arr(m.drug_intolerances).map((a) => `${a} (intolerância)`)]
  const age = ageOf(p.birth_date)
  const lists = MEDICAL_LISTS.filter(([k]) => !['drug_allergies', 'food_allergies', 'drug_intolerances'].includes(k as string)).map(([k, label]) => [label, arr(m[k as string])] as const).filter(([, v]) => v.length)
  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-lg border bg-card">
        <div className="flex items-center gap-4 bg-primary p-5 text-primary-foreground">
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-2xl font-bold leading-tight">{p.name}</h2>
            <p className="mt-1 text-sm opacity-80">
              {[p.birth_date ? `${fmtDate(p.birth_date)}${age !== null ? ` · ${age} anos` : ''}` : null, p.sex ? sexLabel[p.sex] ?? p.sex : null, [p.city, p.state].filter(Boolean).join('/') || null].filter(Boolean).join(' · ')}
            </p>
            {p.phone && <a href={`tel:${p.phone}`} className="mt-1 inline-flex items-center gap-1.5 text-sm underline"><Phone className="size-3.5" />{p.phone}</a>}
          </div>
          <div className="grid size-20 shrink-0 place-items-center rounded-xl bg-destructive text-center text-destructive-foreground">
            <div><Droplet className="mx-auto size-4 opacity-80" /><div className="text-2xl font-bold leading-none">{p.blood_type || '—'}</div></div>
          </div>
        </div>
        {allergies.length > 0 && (
          <div className="flex items-start gap-3 border-t border-destructive/30 bg-destructive/10 p-4 text-destructive">
            <ShieldAlert className="mt-0.5 size-5 shrink-0" />
            <div><div className="text-sm font-semibold">Alergias e intolerâncias</div><div className="text-base font-medium">{allergies.join(' · ')}</div></div>
          </div>
        )}
      </div>

      {payload.emergency_contacts?.length ? (
        <Section icon={<Phone />} title="Contatos de emergência">
          <ul className="grid gap-2 sm:grid-cols-2">
            {payload.emergency_contacts.map((c, i) => (
              <li key={i} className="rounded-md bg-muted p-3">
                <div className="font-medium">{c.name}{c.relationship && <span className="font-normal text-muted-foreground"> · {c.relationship}</span>}</div>
                {[c.phone, c.alt_phone].filter(Boolean).map((t) => <a key={t} href={`tel:${t}`} className="mr-3 inline-block text-lg font-semibold text-accent underline">{t}</a>)}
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
