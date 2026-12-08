import axios, { AxiosError } from 'axios'
import type { PersonData, PersonListItem, PersonOut } from '@/types/medical'

const TOKEN_KEY = 'medqr-token'
export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY))

export const http = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? '/api', timeout: 30_000 })
http.interceptors.request.use((c) => {
  const t = getToken()
  if (t) c.headers.Authorization = `Bearer ${t}`
  return c
})
http.interceptors.response.use(
  (r) => r,
  (e: AxiosError) => {
    const url = e.config?.url ?? ''
    if (e.response?.status === 401 && !url.includes('/auth/login') && !url.includes('/auth/google')) {
      setToken(null)
      window.dispatchEvent(new Event('medqr:logout'))
    }
    return Promise.reject(e)
  },
)

export interface TooLarge { code: 'payload_too_large'; chars: number; max_chars: number; fragments_needed: number }
export const tooLarge = (e: unknown): TooLarge | null => {
  const d = (e as AxiosError<{ detail: TooLarge }>)?.response?.data?.detail
  return d && typeof d === 'object' && 'code' in d && d.code === 'payload_too_large' ? d : null
}

async function blobError(e: AxiosError): Promise<AxiosError> {
  // respostas blob com erro chegam como Blob: converte para JSON
  if (e.response?.data instanceof Blob) {
    try { e.response.data = JSON.parse(await e.response.data.text()) } catch { /* mantém */ }
  }
  return e
}

export function apiError(e: unknown): string {
  const err = e as AxiosError<{ detail?: unknown }>
  if (!err.response) return 'Sem conexão com o servidor. A leitura de QR Code continua disponível offline.'
  const d = err.response.data?.detail
  if (typeof d === 'string') return d
  if (Array.isArray(d)) return d.map((x: { loc?: string[]; msg: string }) => `${x.loc?.slice(1).join('.') ?? ''}: ${x.msg}`).join('; ')
  if (d && typeof d === 'object' && 'message' in d) return String((d as { message: string }).message)
  return `Erro ${err.response.status}`
}

export type QRModuleStyle = 'square' | 'rounded' | 'dots' | 'classy'
export type QREyeStyle = 'square' | 'rounded' | 'circle'

export interface QROptions {
  encrypt: boolean; passphrase?: string; allow_fragments: boolean; ecc: 'L' | 'M' | 'Q'; reader_url?: string
  include_medications?: boolean; include_professionals?: boolean; include_additional_info?: boolean; include_vaccines?: boolean; include_health_plan?: boolean
  qr_style?: QRModuleStyle; qr_eye_style?: QREyeStyle
  qr_fg_color?: string; qr_bg_color?: string; qr_gradient_color?: string | null; embed_logo?: boolean
}
export interface PublicLink { public_enabled: boolean; public_token: string | null }
export interface QRResult {
  encrypted: boolean; payload_chars: number; raw_json_bytes: number; gzip_bytes: number
  fragments: { index: number; total: number; chars: number; version: number; png_data_url: string }[]
}
export interface Dashboard { persons: number; cards: number; qr_codes: number; incomplete: number; recent: PersonListItem[] }
export interface UserItem {
  id: number; username: string; full_name?: string | null; email?: string | null
  role: 'admin' | 'operator'; is_active: boolean; approval_status?: 'approved' | 'pending' | 'rejected'; created_at: string
}
export interface AuditLogItem {
  id: number; user_id: number | null; username: string; action: string
  target_type: string; target_id: string | null; ip: string | null; detail: string | null; created_at: string
}

export interface AuthConfig { google_enabled: boolean; google_client_id: string | null }
export interface GoogleLoginOut {
  status: 'ok' | 'pending'
  access_token?: string | null
  token_type?: string | null
  message?: string | null
}

const blobPost = (url: string, o: QROptions) =>
  http.post<Blob>(url, o, { responseType: 'blob' }).then((r) => r.data).catch(async (e) => { throw await blobError(e) })

export const Api = {
  authConfig: () => http.get<AuthConfig>('/public/auth-config').then((r) => r.data),
  login: (username: string, password: string) => http.post<{ access_token: string }>('/auth/login', { username, password }).then((r) => r.data),
  loginGoogle: (credential: string) => http.post<GoogleLoginOut>('/auth/google', { credential }).then((r) => r.data),
  me: () => http.get<{ id: number; username: string; role: string }>('/auth/me').then((r) => r.data),
  dashboard: () => http.get<Dashboard>('/stats/dashboard').then((r) => r.data),
  list: (params: Record<string, string | number | undefined>) =>
    http.get<{ items: PersonListItem[]; total: number }>('/persons', { params }).then((r) => r.data),
  get: (id: number | string) => http.get<PersonOut>(`/persons/${id}`).then((r) => r.data),
  create: (d: PersonData) => http.post<PersonOut>('/persons', d).then((r) => r.data),
  update: (id: number | string, d: PersonData) => http.put<PersonOut>(`/persons/${id}`, d).then((r) => r.data),
  remove: (id: number) => http.delete(`/persons/${id}`),
  uploadPhoto: (id: number, f: File) => { const fd = new FormData(); fd.append('file', f); return http.post(`/persons/${id}/photo`, fd) },
  deletePhoto: (id: number) => http.delete(`/persons/${id}/photo`),
  photoBlob: (id: number) => http.get<Blob>(`/persons/${id}/photo`, { responseType: 'blob' }).then((r) => r.data),
  generateQr: (id: number, o: QROptions) => http.post<QRResult>(`/persons/${id}/generate-qr`, o).then((r) => r.data),
  generatePdf: (id: number, o: QROptions) => blobPost(`/persons/${id}/generate-pdf`, o),
  generateAnamnesisPdf: (id: number, o: QROptions) => blobPost(`/persons/${id}/generate-anamnesis-pdf`, o),
  generatePng: (id: number, o: QROptions) => blobPost(`/persons/${id}/generate-png`, o),
  generateLockscreen: (id: number, o: QROptions) => blobPost(`/persons/${id}/generate-lockscreen`, o),
  generateSticker: (id: number, o: QROptions) => blobPost(`/persons/${id}/generate-sticker`, o),
  enablePublicLink: (id: number, rotate = false) =>
    http.post<PublicLink>(`/persons/${id}/public-link`, null, { params: { rotate } }).then((r) => r.data),
  revokePublicLink: (id: number) => http.delete<PublicLink>(`/persons/${id}/public-link`).then((r) => r.data),
  generateDynamicQr: (id: number, base_url: string) =>
    http.post<Blob>(`/persons/${id}/generate-dynamic-qr`, null, { params: { base_url }, responseType: 'blob' }).then((r) => r.data),
  publicProfile: (token: string) =>
    http.get<{ payload: import('@/types/medical').MedicalPayload; updated_at: string }>(`/public/p/${token}`).then((r) => r.data),
  exportJson: (id: number, kind: 'full' | 'payload') =>
    http.get<Blob>(`/persons/${id}/export-json`, { params: { kind }, responseType: 'blob' }).then((r) => r.data),
  changePassword: (current_password: string, new_password: string) =>
    http.post('/auth/change-password', { current_password, new_password }),
  logoutAll: () => http.post('/auth/logout-all'),
  register: (d: { full_name: string; email: string; username: string; password: string }) =>
    http.post<{ message: string; username: string; approval_status: string }>('/auth/register', d).then((r) => r.data),
  listUsers: () => http.get<UserItem[]>('/users').then((r) => r.data),
  createUser: (d: { username: string; password: string; role: 'admin' | 'operator' }) =>
    http.post<UserItem>('/users', d).then((r) => r.data),
  updateUser: (id: number, d: { role?: 'admin' | 'operator'; is_active?: boolean; password?: string }) =>
    http.patch<UserItem>(`/users/${id}`, d).then((r) => r.data),
  approveUser: (id: number) =>
    http.post<{ user: UserItem; email_sent: boolean }>(`/users/${id}/approve`).then((r) => r.data),
  rejectUser: (id: number) =>
    http.post<UserItem>(`/users/${id}/reject`).then((r) => r.data),
  deleteUser: (id: number) => http.delete(`/users/${id}`),
  listAudit: (params?: { action?: string; username?: string; skip?: number; limit?: number }) =>
    http.get<{ items: AuditLogItem[]; total: number }>('/audit', { params }).then((r) => r.data),
}
