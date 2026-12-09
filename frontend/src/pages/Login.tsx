import { FlaskConical, Loader2, Lock, ScanLine, ShieldCheck, WifiOff } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { GoogleSignInButton } from '@/components/GoogleSignInButton'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Logo } from '@/layouts/AppLayout'
import { apiError, getToken } from '@/services/api'
import { useAuth } from '@/services/auth'

const highlights = [
  { icon: WifiOff, label: 'Leitura 100% offline', desc: 'Os dados viajam no próprio QR Code, sem depender de sinal.' },
  { icon: Lock, label: 'Proteção por senha opcional', desc: 'Escolha se a ficha abre direto ou apenas com senha.' },
  { icon: ShieldCheck, label: 'Privacidade LGPD', desc: 'CPF, foto e endereço nunca entram no QR Code.' },
]

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [u, setU] = useState('')
  const [p, setP] = useState('')
  if (getToken()) return <Navigate to="/" replace />
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try { await login(u, p); navigate('/') } catch (err) { toast.error(apiError(err)) } finally { setBusy(false) }
  }
  return (
    <div className="grid min-h-screen md:grid-cols-[1.15fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0F1B33] via-[#122646] to-[#0D4D4A] p-10 text-white md:flex lg:p-14">
        <div className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-teal-400/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 size-80 rounded-full bg-rose-500/15 blur-3xl" />
        <Logo className="relative z-10 text-white" />
        <div className="relative z-10 max-w-lg space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-xs font-medium text-teal-200">
            Para pacientes, médicos e socorristas
          </div>
          <h1 className="text-4xl font-extrabold leading-tight lg:text-5xl">
            Cuidado ágil quando cada segundo importa.
          </h1>
          <p className="text-base text-white/80">
            Pacientes carregam sua ficha médica no QR Code da carteira; médicos e socorristas leem tipo sanguíneo, alergias, medicamentos e contatos na hora — mesmo sem internet.
          </p>
          <div className="grid gap-3 pt-2">
            {highlights.map((h) => (
              <div key={h.label} className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-sm">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/10 text-teal-300">
                  <h.icon className="size-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold">{h.label}</div>
                  <div className="text-xs text-white/65">{h.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <p className="relative z-10 text-xs text-white/50">Funciona sem internet · Privacidade por padrão · Dados no próprio QR Code</p>
      </div>

      <div className="flex items-center justify-center p-5 sm:p-8">
        <Card className="w-full max-w-md space-y-6 rounded-2xl p-6 shadow-lg sm:p-8 rise">
          <div className="space-y-2">
            <Logo className="mb-3 md:hidden" />
            <h2 className="text-2xl font-bold">Entrar no painel</h2>
            <p className="text-sm text-muted-foreground">Acesse o gerenciamento de cadastros e carteiras médicas.</p>
          </div>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="u">Usuário</Label>
              <Input id="u" className="h-11" autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} required autoFocus />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p">Senha</Label>
              <Input id="p" className="h-11" type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} required />
            </div>
            <Button className="h-11 w-full text-base" size="lg" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />}Entrar
            </Button>
          </form>
          <GoogleSignInButton mode="signin" />
          <p className="text-center text-sm text-muted-foreground">
            Ainda não tem conta?{' '}
            <Link to="/cadastro" className="font-semibold text-primary hover:underline">
              Solicitar acesso
            </Link>
          </p>
          <div className="relative">
            <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
            <div className="relative flex justify-center text-xs uppercase"><span className="bg-card px-2 text-muted-foreground">Acesso rápido</span></div>
          </div>
          <div className="space-y-2.5">
            <Button asChild variant="tonal" className="h-11 w-full">
              <Link to="/demo"><FlaskConical />Testar sem cadastro</Link>
            </Button>
            <Button asChild variant="outline" className="h-11 w-full">
              <Link to="/ler"><ScanLine />Ler QR Code sem entrar</Link>
            </Button>
          </div>
        </Card>
      </div>
    </div>
  )
}
