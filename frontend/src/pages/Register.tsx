import { ArrowLeft, CheckCircle2, Loader2, MailCheck, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { toast } from 'sonner'
import { GoogleSignInButton } from '@/components/GoogleSignInButton'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Logo } from '@/layouts/AppLayout'
import { Api, apiError, getToken } from '@/services/api'

export default function Register() {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  if (getToken()) return <Navigate to="/" replace />

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      const res = await Api.register({
        full_name: fullName.trim(),
        email: email.trim(),
        username: username.trim(),
        password,
      })
      setDone(res.message)
      toast.success('Solicitação enviada com sucesso!')
    } catch (err) {
      toast.error(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-screen md:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0F1B33] via-[#122646] to-[#0D4D4A] p-10 text-white md:flex lg:p-14">
        <div className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-teal-400/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 size-80 rounded-full bg-rose-500/15 blur-3xl" />
        <Logo className="relative z-10 text-white" />
        <div className="relative z-10 max-w-lg space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-xs font-medium text-teal-200">
            Para qualquer pessoa · Pacientes, Familiares e Profissionais
          </div>
          <h1 className="text-3xl font-extrabold leading-tight lg:text-4xl">
            Crie sua conta e receba a liberação por e-mail.
          </h1>
          <p className="text-sm leading-relaxed text-white/80">
            Após a aprovação de um administrador, enviamos um e-mail de boas-vindas com o guia rápido em português para você emitir sua carteira médica com QR Code offline.
          </p>
          <div className="overflow-hidden rounded-2xl border border-white/15 bg-white/5 shadow-xl">
            <img src="/tutorial-medqr.gif" alt="Tutorial rápido de uso do MedQR em português" className="w-full" />
          </div>
        </div>
        <p className="relative z-10 text-xs text-white/55">MedQR · Privacidade LGPD desde a concepção</p>
      </div>

      <div className="flex items-center justify-center p-5 sm:p-8">
        <Card className="page-enter w-full max-w-md space-y-6 p-6 shadow-lg sm:p-8">
          {done ? (
            <div className="space-y-5 py-4 text-center">
              <span className="mx-auto grid size-14 place-items-center rounded-full bg-ok/15 text-ok">
                <MailCheck className="size-7" />
              </span>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold">Solicitação enviada!</h2>
                <p className="text-sm leading-relaxed text-muted-foreground">{done}</p>
              </div>
              <div className="rounded-2xl border border-border/70 bg-surface-low p-3.5 text-left text-xs text-muted-foreground">
                <p className="flex items-center gap-1.5 font-semibold text-foreground">
                  <CheckCircle2 className="size-4 text-ok" />O que acontece agora?
                </p>
                <p className="mt-1">
                  Nossa equipe revisará seu pedido e, assim que aprovado, você receberá o e-mail de boas-vindas {email ? <>em <strong>{email}</strong></> : 'no seu e-mail cadastrado'} com o passo a passo.
                </p>
              </div>
              <Button asChild className="w-full">
                <Link to="/login"><ArrowLeft />Voltar para o login</Link>
              </Button>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <Logo className="mb-3 md:hidden" />
                <h2 className="text-2xl font-bold">Solicitar acesso</h2>
                <p className="text-sm text-muted-foreground">Preencha seus dados abaixo e aguarde a liberação por e-mail.</p>
              </div>
              <form onSubmit={onSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="reg-name">Nome completo</Label>
                  <Input id="reg-name" required minLength={3} maxLength={120} placeholder="Ex.: Maria Clara Silva" value={fullName} onChange={(e) => setFullName(e.target.value)} autoFocus />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reg-email">E-mail</Label>
                  <Input id="reg-email" type="email" required maxLength={160} placeholder="seu-email@exemplo.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reg-user">Usuário desejado</Label>
                  <Input id="reg-user" required minLength={3} maxLength={64} pattern="[A-Za-z0-9_.\-]+" placeholder="ex.: ana.silva" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reg-pass">Senha (mín. 10 caracteres)</Label>
                  <Input id="reg-pass" type="password" required minLength={10} maxLength={256} placeholder="Crie uma senha forte" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
                </div>
                <Button className="w-full" size="lg" disabled={busy}>
                  {busy ? <Loader2 className="animate-spin" /> : <UserPlus />}
                  Enviar solicitação
                </Button>
              </form>
              <GoogleSignInButton mode="signup" onPending={setDone} />
              <div className="text-center text-sm text-muted-foreground">
                Já tem acesso?{' '}
                <Link to="/login" className="font-semibold text-primary hover:underline">
                  Entrar no painel
                </Link>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
