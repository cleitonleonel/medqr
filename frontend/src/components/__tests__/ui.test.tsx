// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MedicalView } from '@/components/MedicalView'
import Demo from '@/pages/Demo'
import Login from '@/pages/Login'
import Reader from '@/pages/Reader'
import Register from '@/pages/Register'
import Users from '@/pages/Users'
import { encodePayload, splitFragments } from '@/utils/qrEncoder'
import { Api } from '@/services/api'
import type { MedicalPayload } from '@/types/medical'

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
  Toaster: () => null,
}))

vi.mock('@/services/auth', () => ({
  useAuth: vi.fn(() => ({
    user: { id: 1, username: 'admin', role: 'admin' },
    loading: false,
    offline: false,
    login: vi.fn(),
    logout: vi.fn(),
  })),
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('MedicalView (Carteira & Leitor Offline)', () => {
  it('renderiza dados médicos críticos, alergias, medicamentos e contatos', () => {
    const payload: MedicalPayload = {
      version: 1,
      type: 'medical_id',
      issued_at: '2026-12-07',
      person: {
        name: 'Maria Clara Souza',
        birth_date: '1988-05-12',
        sex: 'F',
        blood_type: 'O-',
        city: 'Vitória',
        state: 'ES',
        health_plan: 'Unimed Nacional',
        health_plan_card: '0012.3456.7890-1',
        sus_card: '7000 0123 4567 890',
      },
      medical: {
        drug_allergies: ['Dipirona', 'Penicilina'],
        chronic_diseases: ['Asma'],
        ongoing_treatments: ['Quimioterapia'],
        implants: ['Marca-passo cardíaco'],
        vaccines: ['Tétano 2025'],
        organ_donor: 'sim',
        advance_directives: 'Sem restrições.',
      },
      medications: [{ name: 'Budesonida', dosage: '200 mcg', posology: '12/12h' }],
      emergency_contacts: [{ name: 'João Souza', relationship: 'Esposo', phone: '(27) 99999-1111' }],
      additional_info: 'Carrega inalador na bolsa.',
    }

    render(<MedicalView payload={payload} />)
    expect(screen.getByText('Maria Clara Souza')).toBeInTheDocument()
    expect(screen.getByText('O-')).toBeInTheDocument()
    expect(screen.getByText('Unimed Nacional')).toBeInTheDocument()
    expect(screen.getByText('0012.3456.7890-1')).toBeInTheDocument()
    expect(screen.getByText('7000 0123 4567 890')).toBeInTheDocument()
    expect(screen.getByText(/Dipirona/)).toBeInTheDocument()
    expect(screen.getByText(/Penicilina/)).toBeInTheDocument()
    expect(screen.getByText('Asma')).toBeInTheDocument()
    expect(screen.getByText('Quimioterapia')).toBeInTheDocument()
    expect(screen.getByText('Marca-passo cardíaco')).toBeInTheDocument()
    expect(screen.getByText('Tétano 2025')).toBeInTheDocument()
    expect(screen.getByText(/Sim, doador de órgãos/i)).toBeInTheDocument()
    expect(screen.getByText('Sem restrições.')).toBeInTheDocument()
    expect(screen.getByText('Budesonida')).toBeInTheDocument()
    expect(screen.getByText('João Souza')).toBeInTheDocument()
    expect(screen.getByText('Carrega inalador na bolsa.')).toBeInTheDocument()
  })
})

describe('Reader (Leitor Offline /ler)', () => {
  it('exibe controles principais de câmera, imagem e colar código MQ1', () => {
    render(
      <MemoryRouter>
        <Reader />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: /Ler QR Code/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Usar a câmera/i })).toBeInTheDocument()
    expect(screen.getByText(/Enviar imagem/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/Ou cole o código/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Abrir ficha/i })).toBeDisabled()
  })
})

describe('Login (/login)', () => {
  it('renderiza formulário de acesso e link para leitor offline sem login', () => {
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    )
    expect(screen.getByLabelText(/Usuário/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/Senha/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Entrar/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Testar sem cadastro/i })).toHaveAttribute('href', '/demo')
    expect(screen.getByRole('link', { name: /Ler QR Code/i })).toHaveAttribute('href', '/ler')
  })

  it('inicializa Google GIS com auto_select, FedCM e prompt quando habilitado', async () => {
    const initialize = vi.fn()
    const renderButton = vi.fn()
    const prompt = vi.fn()
    const cancel = vi.fn()
    vi.spyOn(Api, 'authConfig').mockResolvedValue({
      google_enabled: true,
      google_client_id: 'test-client.apps.googleusercontent.com',
    })
    window.google = {
      accounts: {
        id: { initialize, renderButton, prompt, cancel, disableAutoSelect: vi.fn() },
      },
    }

    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    )

    await waitFor(() => expect(initialize).toHaveBeenCalled())
    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        client_id: 'test-client.apps.googleusercontent.com',
        auto_select: true,
        use_fedcm_for_prompt: true,
        use_fedcm_for_button: true,
      }),
    )
    expect(renderButton).toHaveBeenCalled()
    expect(prompt).toHaveBeenCalled()
    delete window.google
  })
})

describe('Demo (Modo Sandbox /demo)', () => {
  it('renderiza ficha fictícia editável, prévia CR80 e abas de personalização sem login', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <Demo />
      </MemoryRouter>,
    )
    expect(screen.getByText(/Modo Demonstração/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Baixar Carteirinha PNG/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Abrir Leitor \(\/ler\)/i })).toHaveAttribute('href', '/ler')
    expect(screen.getByRole('button', { name: /Copiar código/i })).toBeInTheDocument()
    expect(screen.getByText(/Limite do prontuário/i)).toBeInTheDocument()
    const nameInput = screen.getByLabelText(/Nome completo/i)
    await user.clear(nameInput)
    await user.type(nameInput, 'Paciente Teste Sandbox')
    expect(screen.getByText('Paciente Teste Sandbox')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Estilo QR/i }))
    expect(screen.getByText(/MedQR Clínico/i)).toBeInTheDocument()

    // Fluxo de importar QR MQ1 para editar e reemitir sem cadastro
    const importedEnc = await encodePayload({
      version: 1,
      type: 'medical_id',
      person: { name: 'Carla Importada QR', blood_type: 'AB+' },
      medical: { drug_allergies: ['Amoxicilina'] },
    })
    const [fragment] = await splitFragments(importedEnc, 1200)
    await user.click(screen.getByRole('tab', { name: /Importar QR/i }))
    fireEvent.change(screen.getByLabelText(/Ou cole o código da ficha médica/i), { target: { value: fragment } })
    await user.click(screen.getByRole('button', { name: /Carregar ficha no editor/i }))

    await waitFor(() => expect(screen.getByLabelText(/Nome completo/i)).toHaveValue('Carla Importada QR'))
  })
})

describe('Register (Solicitação de acesso /cadastro)', () => {
  it('envia solicitação pública de cadastro e exibe confirmação', async () => {
    vi.spyOn(Api, 'register').mockResolvedValue({
      message: 'Solicitação enviada com sucesso.',
      username: 'maria.silva',
      approval_status: 'pending',
    })
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <Register />
      </MemoryRouter>,
    )
    await user.type(screen.getByLabelText(/Nome completo/i), 'Maria Clara Silva')
    await user.type(screen.getByLabelText(/E-mail/i), 'maria@exemplo.com')
    await user.type(screen.getByLabelText(/Usuário desejado/i), 'maria.silva')
    await user.type(screen.getByLabelText(/Senha/i), 'SenhaSuperForte123!')
    await user.click(screen.getByRole('button', { name: /Enviar solicitação/i }))

    await waitFor(() => expect(screen.getByText(/Solicitação enviada!/i)).toBeInTheDocument())
  })
})

describe('Users (Administração & Auditoria LGPD)', () => {
  beforeEach(() => {
    vi.spyOn(Api, 'listUsers').mockResolvedValue([
      { id: 1, username: 'admin', role: 'admin', is_active: true, created_at: '2026-12-07T12:00:00Z' },
      { id: 2, username: 'enf.ana', role: 'operator', is_active: true, created_at: '2026-12-07T13:00:00Z' },
    ])
    vi.spyOn(Api, 'listAudit').mockResolvedValue({
      total: 1,
      items: [
        {
          id: 10,
          user_id: 1,
          username: 'admin',
          action: 'person.create',
          target_type: 'person',
          target_id: '42',
          ip: '127.0.0.1',
          detail: null,
          created_at: '2026-12-07T14:00:00Z',
        },
      ],
    })
  })

  it('lista usuários, protege o próprio admin e exibe aba de auditoria LGPD', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <Users />
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByText('enf.ana')).toBeInTheDocument())
    // O próprio admin (id=1) não tem botão "Desativar", mas o operador (id=2) tem
    expect(screen.getAllByRole('button', { name: /Desativar/i })).toHaveLength(1)

    // Alterna para a aba Auditoria
    await user.click(screen.getByRole('tab', { name: /Auditoria/i }))
    await waitFor(() => expect(screen.getByText('person.create')).toBeInTheDocument())
  })
})
