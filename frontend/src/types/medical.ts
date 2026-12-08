export interface Medication { name: string; dosage?: string; presentation?: string; time?: string; posology?: string; notes?: string }
export interface EmergencyContact { name: string; relationship?: string; phone?: string; alt_phone?: string }
export interface Professional { name: string; specialty?: string; phone?: string; institution?: string }

export interface PersonData {
  personal: {
    full_name: string; birth_date?: string | null; cpf?: string | null; sex?: 'F' | 'M' | 'O' | '' | null
    phone?: string | null; address?: string | null; city?: string | null; state?: string | null
    health_plan?: string | null; health_plan_card?: string | null; sus_card?: string | null
    notes?: string | null
  }
  medical: {
    blood_type?: 'A' | 'B' | 'AB' | 'O' | '' | null; rh_factor?: '+' | '-' | '' | null
    drug_allergies: string[]; food_allergies: string[]; drug_intolerances: string[]; chronic_diseases: string[]
    neurological_conditions: string[]; cardiovascular_conditions: string[]; respiratory_conditions: string[]
    ongoing_treatments?: string[]; implants?: string[]
    surgeries: string[]; hospitalizations: string[]; seizures?: string | null; other_conditions: string[]
    vaccines?: string[]; organ_donor?: 'sim' | 'nao' | 'nao_informado' | '' | null; advance_directives?: string | null
  }
  medications: Medication[]
  emergency_contacts: EmergencyContact[]
  professionals: Professional[]
  additional_info?: string | null
}

export interface PersonOut {
  id: number; full_name: string; blood_type: string | null; status: 'completo' | 'incompleto'
  has_photo: boolean; card_count: number; qr_count: number
  public_enabled?: boolean; public_token?: string | null
  created_at: string; updated_at: string; data: PersonData
}
export interface PersonListItem { id: number; full_name: string; blood_type: string | null; status: string; has_photo: boolean; updated_at: string }

/** Payload gravado dentro do QR Code (esquema medical_id v1). */
export interface MedicalPayload {
  version: number
  type: 'medical_id'
  issued_at?: string
  person: {
    name: string; birth_date?: string; sex?: string; blood_type?: string
    phone?: string; city?: string; state?: string
    health_plan?: string; health_plan_card?: string; sus_card?: string
    notes?: string
  }
  medical?: Record<string, string[] | string | undefined>
  medications?: Medication[]
  emergency_contacts?: EmergencyContact[]
  professionals?: Professional[]
  additional_info?: string
  [extra: string]: unknown
}

export const MEDICAL_LISTS: [keyof PersonData['medical'], string][] = [
  ['drug_allergies', 'Alergias medicamentosas'], ['food_allergies', 'Alergias alimentares'],
  ['drug_intolerances', 'Intolerâncias medicamentosas'], ['chronic_diseases', 'Doenças crônicas'],
  ['neurological_conditions', 'Condições neurológicas'], ['cardiovascular_conditions', 'Condições cardiovasculares'],
  ['respiratory_conditions', 'Condições respiratórias'], ['ongoing_treatments', 'Tratamentos em curso'],
  ['implants', 'Implantes, próteses e dispositivos'], ['surgeries', 'Histórico cirúrgico'],
  ['hospitalizations', 'Histórico de internações'], ['other_conditions', 'Outras condições'],
  ['vaccines', 'Vacinas'],
]
