import { FormatError } from './compression'
import type { MedicalPayload, PersonData } from '@/types/medical'
import { emptyPerson } from '@/types/schema'

export const PAYLOAD_VERSION = 1
export const PAYLOAD_TYPE = 'medical_id'

/** Mapa canônico por seção de chaves longas -> curtas do protocolo MQ2 (espelha shared/schema/mq2_keymap.v1.json). */
export const MQ2_KEY_MAP: Record<string, Record<string, string>> = {
  root: {
    version: 'v',
    type: 't',
    issued_at: 'i',
    person: 'p',
    medical: 'm',
    medications: 'd',
    emergency_contacts: 'e',
    professionals: 'r',
    additional_info: 'a',
    _sig: '_s',
  },
  person: {
    name: 'n',
    birth_date: 'b',
    sex: 's',
    blood_type: 'bt',
    phone: 'ph',
    city: 'c',
    state: 'st',
    health_plan: 'hp',
    health_plan_card: 'hc',
    sus_card: 'sc',
    notes: 'nt',
  },
  medical: {
    drug_allergies: 'da',
    food_allergies: 'fa',
    drug_intolerances: 'di',
    chronic_diseases: 'cd',
    neurological_conditions: 'nc',
    cardiovascular_conditions: 'cc',
    respiratory_conditions: 'rc',
    ongoing_treatments: 'ot',
    implants: 'im',
    surgeries: 'su',
    hospitalizations: 'ho',
    other_conditions: 'oc',
    seizures: 'sz',
    vaccines: 'va',
    organ_donor: 'od',
    advance_directives: 'ad',
  },
  medications: {
    name: 'n',
    dosage: 'ds',
    presentation: 'pr',
    time: 'tm',
    posology: 'ps',
    notes: 'nt',
  },
  emergency_contacts: {
    name: 'n',
    relationship: 'rl',
    phone: 'ph',
    alt_phone: 'ap',
  },
  professionals: {
    name: 'n',
    specialty: 'sp',
    phone: 'ph',
    institution: 'in',
  },
  _sig: {
    alg: 'g',
    kid: 'k',
    val: 'w',
  },
}

const MQ2_REVERSE_KEY_MAP: Record<string, Record<string, string>> = Object.fromEntries(
  Object.entries(MQ2_KEY_MAP).map(([section, map]) => [
    section,
    Object.fromEntries(Object.entries(map).map(([full, short]) => [short, full])),
  ]),
)

const mapRecord = (obj: unknown, map: Record<string, string>): unknown => {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) out[map[k] ?? k] = v
  return out
}

const mapRecordList = (items: unknown, map: Record<string, string>): unknown =>
  Array.isArray(items) ? items.map((item) => mapRecord(item, map)) : items

/** Converte chaves conhecidas do payload para aliases curtos (MQ2), preservando chaves desconhecidas. */
export function compactKeys<T>(obj: T): T {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj
  const rootMap = MQ2_KEY_MAP.root
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    let mapped: unknown = v
    if (k === 'person' || k === 'medical' || k === '_sig') mapped = mapRecord(v, MQ2_KEY_MAP[k])
    else if (k === 'medications' || k === 'emergency_contacts' || k === 'professionals') mapped = mapRecordList(v, MQ2_KEY_MAP[k])
    out[rootMap[k] ?? k] = mapped
  }
  return out as T
}

/** Restaura chaves curtas (MQ2/MQ3) para os nomes completos do schema medical_id, preservando chaves desconhecidas. */
export function expandKeys<T>(obj: T): T {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj
  const rootRev = MQ2_REVERSE_KEY_MAP.root
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    const fullK = rootRev[k] ?? k
    let restored: unknown = v
    if (fullK === 'person' || fullK === 'medical' || fullK === '_sig') restored = mapRecord(v, MQ2_REVERSE_KEY_MAP[fullK])
    else if (fullK === 'medications' || fullK === 'emergency_contacts' || fullK === 'professionals') restored = mapRecordList(v, MQ2_REVERSE_KEY_MAP[fullK])
    out[fullK] = restored
  }
  return out as T
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const COMPACT_DATE_RE = /^\d{8}$/
const ORGAN_DONOR_TO_INT: Record<string, number> = { nao_informado: 0, sim: 1, nao: 2 }
const INT_TO_ORGAN_DONOR: Record<number, string> = { 0: 'nao_informado', 1: 'sim', 2: 'nao' }

/** Compacta chaves + normalizações 100% reversíveis do MQ3 (datas ISO, organ_donor e type padrão implícito). */
export function compactMq3Payload(payload: MedicalPayload): Record<string, unknown> {
  const c = { ...(compactKeys(payload) as unknown as Record<string, unknown>) }
  if (c.t === PAYLOAD_TYPE) delete c.t
  if (typeof c.i === 'string' && ISO_DATE_RE.test(c.i)) c.i = c.i.replace(/-/g, '')
  if (c.p && typeof c.p === 'object' && !Array.isArray(c.p)) {
    const p = { ...(c.p as Record<string, unknown>) }
    if (typeof p.b === 'string' && ISO_DATE_RE.test(p.b)) p.b = p.b.replace(/-/g, '')
    c.p = p
  }
  if (c.m && typeof c.m === 'object' && !Array.isArray(c.m)) {
    const m = { ...(c.m as Record<string, unknown>) }
    if (typeof m.od === 'string' && m.od in ORGAN_DONOR_TO_INT) m.od = ORGAN_DONOR_TO_INT[m.od]
    c.m = m
  }
  return c
}

/** Reverte normalizações do MQ3 e restaura chaves completas (100% lossless para assinatura Ed25519). */
export function expandMq3Payload(obj: unknown): unknown {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj
  const c = { ...(obj as Record<string, unknown>) }
  if (!('t' in c) && !('type' in c)) c.t = PAYLOAD_TYPE
  if (typeof c.i === 'string' && COMPACT_DATE_RE.test(c.i)) {
    c.i = `${c.i.slice(0, 4)}-${c.i.slice(4, 6)}-${c.i.slice(6, 8)}`
  }
  if (c.p && typeof c.p === 'object' && !Array.isArray(c.p)) {
    const p = { ...(c.p as Record<string, unknown>) }
    if (typeof p.b === 'string' && COMPACT_DATE_RE.test(p.b)) {
      p.b = `${p.b.slice(0, 4)}-${p.b.slice(4, 6)}-${p.b.slice(6, 8)}`
    }
    c.p = p
  }
  if (c.m && typeof c.m === 'object' && !Array.isArray(c.m)) {
    const m = { ...(c.m as Record<string, unknown>) }
    if (typeof m.od === 'number' && m.od in INT_TO_ORGAN_DONOR) m.od = INT_TO_ORGAN_DONOR[m.od]
    c.m = m
  }
  return expandKeys(c)
}
const MEDICAL_KEYS = [
  'drug_allergies', 'food_allergies', 'drug_intolerances', 'chronic_diseases', 'neurological_conditions',
  'cardiovascular_conditions', 'respiratory_conditions', 'ongoing_treatments', 'implants',
  'surgeries', 'hospitalizations', 'seizures', 'other_conditions',
  'vaccines', 'organ_donor', 'advance_directives',
] as const

const STRING_MEDICAL_KEYS = new Set<string>(['seizures', 'organ_donor', 'advance_directives'])

const isEmpty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length === 0)

/** Remove null, '', [] e {} recursivamente (preserva 0 e false). */
export function minify<T>(obj: T): T {
  if (Array.isArray(obj)) return obj.map(minify).filter((v) => !isEmpty(v)) as T
  if (obj && typeof obj === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(obj)) {
      const m = minify(v)
      if (!isEmpty(m)) out[k] = m
    }
    return out as T
  }
  return obj
}

const clean = (a: string[] | undefined) => (a ?? []).map((s) => s.trim()).filter(Boolean)
const str = (s: string | null | undefined) => (s && s.trim() ? s.trim() : undefined)

/** CPF, endereço e foto não entram no QR Code (minimização de dados). */
export function buildPayload(d: PersonData, issuedAt?: string): MedicalPayload {
  const p = d.personal
  const m = d.medical
  const medical: Record<string, unknown> = {}
  for (const k of MEDICAL_KEYS) {
    medical[k] = STRING_MEDICAL_KEYS.has(k) ? str(m[k] as string | null | undefined) : clean(m[k] as string[] | undefined)
  }
  return minify({
    version: PAYLOAD_VERSION,
    type: PAYLOAD_TYPE,
    issued_at: issuedAt ?? new Date().toISOString().slice(0, 10),
    person: {
      name: p.full_name.trim(), birth_date: str(p.birth_date), sex: str(p.sex), blood_type: `${m.blood_type ?? ''}${m.rh_factor ?? ''}`,
      phone: str(p.phone), city: str(p.city), state: str(p.state),
      health_plan: str(p.health_plan), health_plan_card: str(p.health_plan_card), sus_card: str(p.sus_card),
      notes: str(p.notes),
    },
    medical,
    medications: d.medications,
    emergency_contacts: d.emergency_contacts,
    professionals: d.professionals,
    additional_info: str(d.additional_info),
  }) as MedicalPayload
}

export function validatePayload(obj: unknown): { payload: MedicalPayload; warnings: string[] } {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new FormatError('Payload não é um objeto JSON.')
  const p = obj as MedicalPayload
  if (p.type !== PAYLOAD_TYPE) throw new FormatError('Tipo de payload desconhecido.')
  if (!Number.isInteger(p.version) || p.version < 1) throw new FormatError('Versão do payload ausente ou inválida.')
  const warnings: string[] = []
  if (p.version > PAYLOAD_VERSION)
    warnings.push(`Payload na versão ${p.version}; este leitor suporta até a ${PAYLOAD_VERSION}. Alguns campos podem não ser exibidos.`)
  if (!p.person || typeof p.person.name !== 'string' || !p.person.name) throw new FormatError('Payload sem nome da pessoa.')
  for (const k of ['medications', 'emergency_contacts', 'professionals'] as const)
    if (k in p && !Array.isArray(p[k])) throw new FormatError(`Campo '${k}' inválido.`)
  return { payload: p, warnings }
}

/** Reconstrói um PersonData editável a partir de um MedicalPayload decodificado de um QR MQ1. */
export function payloadToPersonData(p: MedicalPayload): PersonData {
  const btRaw = (p.person.blood_type ?? '').trim().toUpperCase()
  const btMatch = btRaw.match(/^(AB|A|B|O)\s*([+-])?$/)
  const bloodType = (btMatch?.[1] ?? '') as PersonData['medical']['blood_type']
  const rhFactor = (btMatch?.[2] ?? '') as PersonData['medical']['rh_factor']
  const m = p.medical ?? {}
  const asList = (v: string[] | string | undefined): string[] => (Array.isArray(v) ? [...v] : [])
  const asText = (v: string[] | string | undefined): string => (typeof v === 'string' ? v : '')

  return {
    personal: {
      ...emptyPerson.personal,
      full_name: p.person.name ?? '',
      birth_date: p.person.birth_date ?? '',
      sex: (p.person.sex ?? '') as PersonData['personal']['sex'],
      phone: p.person.phone ?? '',
      city: p.person.city ?? '',
      state: p.person.state ?? '',
      health_plan: p.person.health_plan ?? '',
      health_plan_card: p.person.health_plan_card ?? '',
      sus_card: p.person.sus_card ?? '',
      notes: p.person.notes ?? '',
    },
    medical: {
      ...emptyPerson.medical,
      blood_type: bloodType,
      rh_factor: rhFactor,
      drug_allergies: asList(m.drug_allergies),
      food_allergies: asList(m.food_allergies),
      drug_intolerances: asList(m.drug_intolerances),
      chronic_diseases: asList(m.chronic_diseases),
      neurological_conditions: asList(m.neurological_conditions),
      cardiovascular_conditions: asList(m.cardiovascular_conditions),
      respiratory_conditions: asList(m.respiratory_conditions),
      ongoing_treatments: asList(m.ongoing_treatments),
      implants: asList(m.implants),
      surgeries: asList(m.surgeries),
      hospitalizations: asList(m.hospitalizations),
      seizures: asText(m.seizures),
      other_conditions: asList(m.other_conditions),
      vaccines: asList(m.vaccines),
      organ_donor: asText(m.organ_donor) as PersonData['medical']['organ_donor'],
      advance_directives: asText(m.advance_directives),
    },
    medications: (p.medications ?? []).map((med) => ({
      name: med.name ?? '',
      dosage: med.dosage ?? '',
      presentation: med.presentation ?? '',
      time: med.time ?? '',
      posology: med.posology ?? '',
      notes: med.notes ?? '',
    })),
    emergency_contacts: (p.emergency_contacts ?? []).map((ec) => ({
      name: ec.name ?? '',
      relationship: ec.relationship ?? '',
      phone: ec.phone ?? '',
      alt_phone: ec.alt_phone ?? '',
    })),
    professionals: (p.professionals ?? []).map((dr) => ({
      name: dr.name ?? '',
      specialty: dr.specialty ?? '',
      phone: dr.phone ?? '',
      institution: dr.institution ?? '',
    })),
    additional_info: p.additional_info ?? '',
  }
}
