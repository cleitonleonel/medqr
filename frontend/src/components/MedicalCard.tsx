import { Cross, QrCode } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import type { PersonData } from '@/types/medical'
import { ageOf, fmtDate } from '@/lib/utils'

const NAVY = '#14213D', RED = '#D62839', TEAL = '#0F766E', PAPER = '#FFFFFF', SLATE = '#475569', MUTED = '#64748B'
const u = (mm: number) => `${((mm / 85.6) * 100).toFixed(3)}cqw` // 1 mm do cartão CR80 = fração da largura
const pt = (p: number) => u(p * 0.3528)

function Box({ x, y, w, h, style, children }: { x: number; y: number; w?: number; h?: number; style?: CSSProperties; children?: ReactNode }) {
  return <div style={{ position: 'absolute', left: u(x), top: u(y), width: w ? u(w) : undefined, height: h ? u(h) : undefined, ...style }}>{children}</div>
}
const clamp = (n: number): CSSProperties => ({ display: '-webkit-box', WebkitLineClamp: n, WebkitBoxOrient: 'vertical', overflow: 'hidden' })

export function cardSummary(d: PersonData) {
  const m = d.medical
  const alerts = [...m.drug_allergies, ...m.food_allergies.map((a) => `${a} (alim.)`), ...m.drug_intolerances.map((a) => `${a} (intol.)`)]
  const conditions = [
    ...m.chronic_diseases,
    ...m.neurological_conditions,
    ...m.cardiovascular_conditions,
    ...m.respiratory_conditions,
    ...(m.ongoing_treatments ?? []),
    ...(m.implants ?? []),
    ...m.other_conditions,
  ]
  if (m.seizures) conditions.push('Convulsões')
  const blood = `${m.blood_type ?? ''}${m.rh_factor ?? ''}`
  return {
    alerts,
    conditions,
    hasBlood: Boolean(blood),
    blood: blood || '—',
    organDonor: m.organ_donor === 'sim',
    contacts: d.emergency_contacts
      .filter((c) => c.name?.trim() || c.phone?.trim())
      .map((c) => ({ label: (c.name || 'Contato') + (c.relationship ? ` (${c.relationship})` : ''), phone: [c.phone, c.alt_phone].filter(Boolean).join(' / ') })),
  }
}

interface Props { data: PersonData; photoUrl?: string | null; qrUrl?: string | null; qrCount?: number; className?: string }

function Shell({ children, label }: { children: ReactNode; label: string }) {
  return (
    <figure className="w-full" style={{ containerType: 'inline-size' }} aria-label={label}>
      <div className="relative overflow-hidden shadow-[0_8px_24px_-10px_rgba(15,23,42,.38)] ring-1 ring-black/10" style={{ aspectRatio: '85.6 / 54', borderRadius: u(3.2), background: PAPER, color: NAVY }}>
        {children}
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: u(1.2), background: TEAL }} />
      </div>
    </figure>
  )
}

export function CardFront({ data, photoUrl }: Props) {
  const s = cardSummary(data)
  const hasName = Boolean(data.personal.full_name?.trim())
  const name = hasName ? data.personal.full_name : 'Nome completo'
  const age = ageOf(data.personal.birth_date)
  const birthText = data.personal.birth_date ? `Nasc. ${fmtDate(data.personal.birth_date)}${age !== null ? ` · ${age} anos` : ''}` : 'Nascimento não informado'
  return (
    <Shell label="Frente da carteira médica">
      <Box x={0} y={0} w={85.6} h={8.5} style={{ background: NAVY }} />
      <Box x={3.5} y={0} h={8.5} style={{ display: 'flex', alignItems: 'center', color: '#fff', fontWeight: 700, fontSize: pt(7.4), letterSpacing: '0.06em' }}>IDENTIFICAÇÃO MÉDICA</Box>
      <Box x={77.6} y={1.95} w={4.6} h={4.6}><Cross style={{ width: '100%', height: '100%', color: RED }} strokeWidth={4} /></Box>

      <Box
        x={3.5}
        y={11}
        w={19}
        h={23.5}
        style={{
          background: '#EEF2F6',
          border: `${u(0.3)} solid #CBD5E1`,
          borderRadius: u(2.4),
          overflow: 'hidden',
          display: 'grid',
          placeItems: 'center',
          color: SLATE,
          fontWeight: 700,
          fontSize: pt(15),
          letterSpacing: '0.02em',
        }}
      >
        {photoUrl ? <img src={photoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?')}
      </Box>

      <Box x={25.5} y={11} w={56.6} style={{ lineHeight: 1.2 }}>
        <div style={{ fontWeight: 700, fontSize: pt(9.4), color: hasName ? NAVY : MUTED, ...clamp(2) }}>{name}</div>
        <div style={{ color: MUTED, fontSize: pt(6.6), marginTop: u(0.9) }}>{birthText}</div>
      </Box>

      <Box x={25.5} y={24.8} w={56.6} h={9.6} style={{ display: 'flex', alignItems: 'center', gap: u(2.4) }}>
        {s.hasBlood ? (
          <>
            <div style={{ minWidth: u(15.5), height: '100%', paddingInline: u(2.2), background: RED, color: '#fff', borderRadius: u(2), display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: pt(12.5), lineHeight: 1 }}>
              {s.blood}
            </div>
            <div style={{ lineHeight: 1.2 }}>
              <div style={{ color: SLATE, fontSize: pt(6.4), fontWeight: 600 }}>Tipo sanguíneo</div>
              {s.organDonor && <div style={{ color: TEAL, fontSize: pt(5.6), fontWeight: 600, marginTop: u(0.4) }}>Doador de órgãos</div>}
            </div>
          </>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: u(2), height: '100%', paddingInline: u(2.4), borderRadius: u(2), background: '#F8FAFC', border: `${u(0.28)} dashed #CBD5E1`, width: '100%' }}>
            <span style={{ fontWeight: 700, fontSize: pt(9), color: '#94A3B8' }}>—</span>
            <span style={{ color: MUTED, fontSize: pt(6.2), fontWeight: 500 }}>Tipo sanguíneo não informado</span>
          </div>
        )}
      </Box>

      <Box x={3.5} y={37} w={78.6} h={13.5} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: u(1.2), lineHeight: 1.28 }}>
        {s.alerts.length > 0 && (
          <div style={{ background: '#FEF2F2', border: `${u(0.25)} solid #FECACA`, borderRadius: u(1.6), padding: `${u(1.1)} ${u(2)}`, color: '#B91C1C', fontWeight: 700, fontSize: pt(6.1), ...clamp(2) }}>
            ALERGIAS: {s.alerts.join(', ')}
          </div>
        )}
        {s.conditions.length > 0 && (
          <div style={{ color: '#1E293B', fontSize: pt(6.1), fontWeight: 500, paddingInline: u(0.4), ...clamp(s.alerts.length ? 1 : 2) }}>
            <strong style={{ color: NAVY }}>CONDIÇÕES:</strong> {s.conditions.join(', ')}
          </div>
        )}
        {!s.alerts.length && !s.conditions.length && (
          <div style={{ background: '#F8FAFC', border: `${u(0.25)} solid #E2E8F0`, borderRadius: u(1.8), padding: `${u(2)} ${u(2.6)}`, color: MUTED, fontSize: pt(6.1), fontWeight: 500 }}>
            Sem alergias ou condições clínicas informadas
          </div>
        )}
      </Box>
    </Shell>
  )
}

export function CardBack({ data, qrUrl, qrCount = 1 }: Props) {
  const s = cardSummary(data)
  return (
    <Shell label="Verso da carteira médica">
      <Box x={0} y={0} w={85.6} h={7.5} style={{ background: NAVY }} />
      <Box x={3.5} y={0} h={7.5} style={{ display: 'flex', alignItems: 'center', color: '#fff', fontWeight: 700, fontSize: pt(7.2), letterSpacing: '0.06em' }}>EM CASO DE EMERGÊNCIA</Box>

      <Box x={3.2} y={10} w={39.5} h={39.5}>
        {qrUrl && qrCount === 1 ? (
          <div style={{ width: '100%', height: '100%', padding: u(1), borderRadius: u(2.2), border: `${u(0.28)} solid #E2E8F0`, background: '#fff' }}>
            <img src={qrUrl} alt="QR Code com os dados médicos" style={{ width: '100%', height: '100%', imageRendering: 'pixelated' }} />
          </div>
        ) : (
          <div style={{ width: '100%', height: '100%', border: `${u(0.32)} dashed #CBD5E1`, borderRadius: u(2.4), background: '#F8FAFC', padding: u(3.2), display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: u(1.8), textAlign: 'center', color: SLATE, fontWeight: 600, fontSize: pt(6.3), lineHeight: 1.35 }}>
            <QrCode style={{ width: u(8), height: u(8), color: '#94A3B8' }} strokeWidth={1.75} />
            <span>{qrCount > 1 ? `Dados em ${qrCount} QR Codes. Veja a folha completa.` : 'QR Code gerado ao preencher o cadastro'}</span>
          </div>
        )}
      </Box>

      <Box x={45.5} y={10} w={36.9} h={39.5} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: u(1.4) }}>
          <div style={{ fontSize: pt(5.4), fontWeight: 700, letterSpacing: '0.08em', color: MUTED }}>CONTATOS DE EMERGÊNCIA</div>
          {s.contacts.length > 0 ? (
            s.contacts.slice(0, 3).map((c, i) => (
              <div key={i} style={{ paddingBottom: u(0.8), borderBottom: i < Math.min(s.contacts.length, 3) - 1 ? `${u(0.2)} solid #F1F5F9` : undefined }}>
                <div style={{ fontWeight: 700, fontSize: pt(6.3), lineHeight: 1.15, color: NAVY, ...clamp(1) }}>{c.label}</div>
                <div style={{ color: RED, fontWeight: 600, fontSize: pt(6.7), marginTop: u(0.3) }}>{c.phone || '—'}</div>
              </div>
            ))
          ) : (
            <div style={{ background: '#F8FAFC', border: `${u(0.28)} dashed #CBD5E1`, borderRadius: u(2), padding: `${u(2.6)} ${u(2.4)}`, color: MUTED, fontSize: pt(6.1), lineHeight: 1.35 }}>
              Adicione contatos na aba <strong style={{ color: SLATE }}>Emergência</strong> para exibir aqui.
            </div>
          )}
        </div>

        <div style={{ borderTop: `${u(0.25)} solid #E2E8F0`, paddingTop: u(1.6), color: MUTED, fontSize: pt(5.4), lineHeight: 1.3 }}>
          Leitura 100% offline · aponte a câmera para o QR Code.
        </div>
      </Box>
    </Shell>
  )
}
