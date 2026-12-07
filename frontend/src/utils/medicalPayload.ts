import { FormatError } from './compression'
import type { MedicalPayload, PersonData } from '@/types/medical'

export const PAYLOAD_VERSION = 1
export const PAYLOAD_TYPE = 'medical_id'
const MEDICAL_KEYS = [
  'drug_allergies', 'food_allergies', 'drug_intolerances', 'chronic_diseases', 'neurological_conditions',
  'cardiovascular_conditions', 'respiratory_conditions', 'surgeries', 'hospitalizations', 'seizures', 'other_conditions',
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
      phone: str(p.phone), city: str(p.city), state: str(p.state), notes: str(p.notes),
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
