import { z } from 'zod'
import type { PersonData } from './medical'

function validCpf(raw: string) {
  const d = raw.replace(/\D/g, '').split('').map(Number)
  if (d.length !== 11 || new Set(d).size === 1) return false
  return [9, 10].every((n) => ((d.slice(0, n).reduce((s, v, i) => s + v * (n + 1 - i), 0) * 10) % 11) % 10 === d[n])
}

const text = (max: number) => z.string().max(max, `Máximo de ${max} caracteres`).optional()
const list = z.array(z.string().max(200)).max(50)

export const personSchema = z.object({
  personal: z.object({
    full_name: z.string().trim().min(2, 'Informe o nome completo').max(200),
    birth_date: z.string().optional().refine((v) => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v <= new Date().toISOString().slice(0, 10) && v >= '1900-01-01'), 'Data de nascimento inválida'),
    cpf: z.string().max(14).optional().refine((v) => !v || validCpf(v), 'CPF inválido'),
    sex: z.enum(['F', 'M', 'O', '']).optional(),
    phone: text(30), address: text(300), city: text(100), state: z.string().max(2, 'Use a sigla (UF)').optional(),
    health_plan: text(120),
    health_plan_card: text(60),
    sus_card: z.string().max(25).optional().refine((v) => !v || v.replace(/\D/g, '').length === 15, 'Cartão SUS (CNS) deve conter 15 dígitos'),
    notes: text(1000),
  }),
  medical: z.object({
    blood_type: z.enum(['A', 'B', 'AB', 'O', '']).optional(),
    rh_factor: z.enum(['+', '-', '']).optional(),
    drug_allergies: list, food_allergies: list, drug_intolerances: list, chronic_diseases: list,
    neurological_conditions: list, cardiovascular_conditions: list, respiratory_conditions: list,
    ongoing_treatments: list.default([]), implants: list.default([]),
    surgeries: list, hospitalizations: list, other_conditions: list, seizures: text(500),
    vaccines: list.default([]),
    organ_donor: z.enum(['sim', 'nao', 'nao_informado', '']).optional(),
    advance_directives: text(500),
  }),
  medications: z.array(z.object({
    name: z.string().trim().min(1, 'Informe o nome do medicamento').max(120),
    dosage: text(60), presentation: text(60), time: text(60), posology: text(120), notes: text(300),
  })).max(50),
  emergency_contacts: z.array(z.object({
    name: z.string().trim().min(1, 'Informe o nome do contato').max(120),
    relationship: text(60), phone: text(30), alt_phone: text(30),
  })).max(20),
  professionals: z.array(z.object({
    name: z.string().trim().min(1, 'Informe o nome do profissional').max(120),
    specialty: text(80), phone: text(30), institution: text(120),
  })).max(20),
  additional_info: text(3000),
})

export const emptyPerson: PersonData = {
  personal: {
    full_name: '', birth_date: '', cpf: '', sex: '', phone: '', address: '', city: '', state: '',
    health_plan: '', health_plan_card: '', sus_card: '', notes: '',
  },
  medical: {
    blood_type: '', rh_factor: '', drug_allergies: [], food_allergies: [], drug_intolerances: [], chronic_diseases: [],
    neurological_conditions: [], cardiovascular_conditions: [], respiratory_conditions: [],
    ongoing_treatments: [], implants: [], surgeries: [], hospitalizations: [],
    seizures: '', other_conditions: [], vaccines: [], organ_donor: '', advance_directives: '',
  },
  medications: [], emergency_contacts: [], professionals: [], additional_info: '',
}

/** Normaliza dados vindos da API (null → '') para o formulário. */
export function toFormValues(d: PersonData): PersonData {
  const nz = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v ?? ''])) as T
  return {
    personal: nz(d.personal), medical: { ...emptyPerson.medical, ...nz(d.medical) },
    medications: d.medications.map(nz), emergency_contacts: d.emergency_contacts.map(nz), professionals: d.professionals.map(nz),
    additional_info: d.additional_info ?? '',
  }
}
