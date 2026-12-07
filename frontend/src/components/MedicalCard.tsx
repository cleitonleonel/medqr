import { Cross } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import type { PersonData } from '@/types/medical'
import { ageOf, fmtDate } from '@/lib/utils'

const NAVY = '#14213D', RED = '#D62839', TEAL = '#0F766E', PAPER = '#FAFAF7', GREY = '#6B7280'
const u = (mm: number) => `${((mm / 85.6) * 100).toFixed(3)}cqw` // 1 mm do cartão CR80 = fração da largura
const pt = (p: number) => u(p * 0.3528)

function Box({ x, y, w, h, style, children }: { x: number; y: number; w?: number; h?: number; style?: CSSProperties; children?: ReactNode }) {
  return <div style={{ position: 'absolute', left: u(x), top: u(y), width: w ? u(w) : undefined, height: h ? u(h) : undefined, ...style }}>{children}</div>
}
const clamp = (n: number): CSSProperties => ({ display: '-webkit-box', WebkitLineClamp: n, WebkitBoxOrient: 'vertical', overflow: 'hidden' })

export function cardSummary(d: PersonData) {
  const m = d.medical
  const alerts = [...m.drug_allergies, ...m.food_allergies.map((a) => `${a} (alim.)`), ...m.drug_intolerances.map((a) => `${a} (intol.)`)]
  const conditions = [...m.chronic_diseases, ...m.neurological_conditions, ...m.cardiovascular_conditions, ...m.respiratory_conditions, ...m.other_conditions]
  if (m.seizures) conditions.push('Convulsões')
  return {
    alerts, conditions,
    blood: `${m.blood_type ?? ''}${m.rh_factor ?? ''}` || '—',
    contacts: d.emergency_contacts.map((c) => ({ label: c.name + (c.relationship ? ` (${c.relationship})` : ''), phone: [c.phone, c.alt_phone].filter(Boolean).join(' / ') })),
  }
}

interface Props { data: PersonData; photoUrl?: string | null; qrUrl?: string | null; qrCount?: number; className?: string }

function Shell({ children, label }: { children: ReactNode; label: string }) {
  return (
    <figure className="w-full" style={{ containerType: 'inline-size' }} aria-label={label}>
      <div className="relative overflow-hidden shadow-[0_6px_24px_-8px_rgba(20,33,61,.45)] ring-1 ring-black/10" style={{ aspectRatio: '85.6 / 54', borderRadius: u(3.2), background: PAPER, color: NAVY }}>
        {children}
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: u(1.2), background: TEAL }} />
      </div>
    </figure>
  )
}

export function CardFront({ data, photoUrl }: Props) {
  const s = cardSummary(data)
  const name = data.personal.full_name || 'Nome completo'
  const age = ageOf(data.personal.birth_date)
  return (
    <Shell label="Frente da carteira médica">
      <Box x={0} y={0} w={85.6} h={9} style={{ background: NAVY }} />
      <Box x={3.5} y={0} h={9} style={{ display: 'flex', alignItems: 'center', color: '#fff', fontWeight: 700, fontSize: pt(8) }}>IDENTIFICAÇÃO MÉDICA</Box>
      <Box x={77.4} y={1.9} w={5.2} h={5.2}><Cross style={{ width: '100%', height: '100%', color: RED }} strokeWidth={4} /></Box>
      <Box x={3.5} y={12} w={20} h={26} style={{ background: '#E5E7EB', border: `${u(0.3)} solid ${NAVY}`, display: 'grid', placeItems: 'center', color: GREY, fontWeight: 700, fontSize: pt(18) }}>
        {photoUrl ? <img src={photoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?')}
      </Box>
      <Box x={27} y={12} w={55} style={{ lineHeight: 1.15 }}>
        <div style={{ fontWeight: 700, fontSize: pt(9.5), ...clamp(2) }}>{name}</div>
        <div style={{ color: GREY, fontSize: pt(7), marginTop: u(0.8) }}>Nasc. {fmtDate(data.personal.birth_date)}{age !== null ? ` · ${age} anos` : ''}</div>
      </Box>
      <Box x={27} y={28} w={17} h={10} style={{ background: RED, color: '#fff', borderRadius: u(1.5), display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: pt(14) }}>{s.blood}</Box>
      <Box x={46} y={28} h={10} style={{ display: 'flex', alignItems: 'center', color: GREY, fontSize: pt(6.5), fontWeight: 500 }}>Tipo sanguíneo</Box>
      <Box x={3.5} y={40} w={78.6} style={{ lineHeight: 1.3 }}>
        {s.alerts.length > 0 && <div style={{ color: RED, fontWeight: 700, fontSize: pt(6.3), ...clamp(2) }}>ALERGIAS: {s.alerts.join(', ')}</div>}
        {s.conditions.length > 0 && <div style={{ fontSize: pt(6.3), ...clamp(s.alerts.length ? 1 : 2) }}>CONDIÇÕES: {s.conditions.join(', ')}</div>}
      </Box>
    </Shell>
  )
}

export function CardBack({ data, qrUrl, qrCount = 1 }: Props) {
  const s = cardSummary(data)
  return (
    <Shell label="Verso da carteira médica">
      <Box x={0} y={0} w={85.6} h={7} style={{ background: NAVY }} />
      <Box x={3.5} y={0} h={7} style={{ display: 'flex', alignItems: 'center', color: '#fff', fontWeight: 700, fontSize: pt(7.5) }}>EM CASO DE EMERGÊNCIA</Box>
      <Box x={2} y={8.5} w={44} h={44}>
        {qrUrl && qrCount === 1 ? (
          <img src={qrUrl} alt="QR Code com os dados médicos" style={{ width: '100%', height: '100%', imageRendering: 'pixelated' }} />
        ) : (
          <div style={{ width: '100%', height: '100%', border: `${u(0.35)} dashed #94A3B8`, borderRadius: u(2), background: '#F1F5F9', padding: u(3.5), display: 'grid', placeItems: 'center', textAlign: 'center', color: '#475569', fontWeight: 600, fontSize: pt(6.8), lineHeight: 1.35 }}>
            {qrCount > 1 ? `Dados distribuídos em ${qrCount} QR Codes. Veja a folha completa.` : 'QR Code será gerado ao preencher o cadastro.'}
          </div>
        )}
      </Box>
      <Box x={48} y={9} w={34.6}>
        {s.contacts.slice(0, 3).map((c, i) => (
          <div key={i} style={{ marginBottom: u(1.2) }}>
            <div style={{ fontWeight: 700, fontSize: pt(6.5), lineHeight: 1.15, ...clamp(2) }}>{c.label}</div>
            <div style={{ color: RED, fontSize: pt(7) }}>{c.phone || '—'}</div>
          </div>
        ))}
        {!s.contacts.length && <div style={{ color: GREY, fontSize: pt(6.5) }}>Sem contatos cadastrados</div>}
      </Box>
      <Box x={48} y={41} w={34.6} style={{ color: GREY, fontSize: pt(5.5), lineHeight: 1.25 }}>Aponte a câmera: os dados estão no próprio QR Code e abrem sem internet.</Box>
    </Shell>
  )
}
