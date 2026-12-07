import { KeyRound, LayoutDashboard, LogOut, Moon, ScanLine, Shield, Sun, UserPlus, Users, WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { useTheme } from '@/hooks/useTheme'
import { Api, apiError } from '@/services/api'
import { useAuth } from '@/services/auth'

const baseNav = [
  { to: '/', label: 'Painel', icon: LayoutDashboard, end: true },
  { to: '/pessoas', label: 'Pessoas', icon: Users, end: true },
  { to: '/pessoas/nova', label: 'Novo cadastro', icon: UserPlus, end: true },
  { to: '/ler', label: 'Ler QR Code', icon: ScanLine, end: true },
]

export const Logo = ({ className }: { className?: string }) => (
  <span className={cn('inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-tight', className)}>
    <svg viewBox="0 0 64 64" className="size-7" aria-hidden><rect width="64" height="64" rx="14" fill="#D62839" /><path d="M26 14h12v12h12v12H38v12H26V38H14V26h12z" fill="#fff" /></svg>
    MedQR
  </span>
)

export function useOnline() {
  const [on, setOn] = useState(navigator.onLine)
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false)
    window.addEventListener('online', a); window.addEventListener('offline', b)
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b) }
  }, [])
  return on
}

export default function AppLayout() {
  const { user, logout } = useAuth()
  const { dark, toggle } = useTheme()
  const online = useOnline()
  const navigate = useNavigate()
  const [pwdOpen, setPwdOpen] = useState(false)
  const [curPwd, setCurPwd] = useState('')
  const [newPwd, setNewPwd] = useState('')
  const [savingPwd, setSavingPwd] = useState(false)

  const nav = user?.role === 'admin'
    ? [...baseNav, { to: '/usuarios', label: 'Usuários', icon: Shield, end: true }]
    : baseNav

  const onChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingPwd(true)
    try {
      await Api.changePassword(curPwd, newPwd)
      toast.success('Senha alterada com sucesso.')
      setPwdOpen(false)
      setCurPwd('')
      setNewPwd('')
    } catch (err) {
      toast.error(apiError(err))
    } finally {
      setSavingPwd(false)
    }
  }

  const link = ({ isActive }: { isActive: boolean }) =>
    cn(
      'flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all',
      isActive
        ? 'bg-accent/20 text-white ring-1 ring-accent/40 shadow-sm'
        : 'text-sidebar-foreground/75 hover:bg-white/10 hover:text-white',
    )

  return (
    <div className="min-h-screen md:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-white/10 bg-sidebar p-4 text-sidebar-foreground md:flex">
        <Logo className="mb-8 mt-2 px-2 text-white" />
        <nav className="flex-1 space-y-1.5" aria-label="Principal">
          {nav.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={link}><n.icon className="size-4 shrink-0" />{n.label}</NavLink>)}
        </nav>
        <div className="space-y-1 border-t border-white/10 pt-4">
          {!online && <p className="flex items-center gap-2 px-2 pb-1 text-xs text-amber-300"><WifiOff className="size-3.5" />Sem internet · leitor ativo</p>}
          <button onClick={toggle} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3.5 py-2 text-sm text-sidebar-foreground/75 transition-colors hover:bg-white/10 hover:text-white">
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}{dark ? 'Tema claro' : 'Tema escuro'}
          </button>
          <button onClick={() => setPwdOpen(true)} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3.5 py-2 text-sm text-sidebar-foreground/75 transition-colors hover:bg-white/10 hover:text-white">
            <KeyRound className="size-4" />Alterar senha
          </button>
          <div className="mt-2 flex items-center justify-between rounded-xl bg-white/5 px-3 py-1.5 text-sm">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent/25 text-xs font-bold text-teal-200">
                {user?.username?.[0]?.toUpperCase() ?? 'U'}
              </span>
              <span className="truncate font-medium text-white/90">{user?.username}</span>
            </div>
            <button aria-label="Sair" title="Sair" onClick={() => { logout(); navigate('/login') }} className="grid size-9 place-items-center rounded-lg text-white/70 hover:bg-white/10 hover:text-white"><LogOut className="size-4" /></button>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/10 bg-sidebar/95 px-4 py-2 text-white backdrop-blur md:hidden">
        <Logo />
        <div className="flex items-center gap-1">
          {!online && <WifiOff className="mr-1 size-4 text-amber-300" aria-label="Sem internet" />}
          <button onClick={toggle} aria-label="Alternar tema" className="grid size-11 place-items-center rounded-md hover:bg-white/10">{dark ? <Sun className="size-4" /> : <Moon className="size-4" />}</button>
          <button onClick={() => setPwdOpen(true)} aria-label="Alterar senha" className="grid size-11 place-items-center rounded-md hover:bg-white/10"><KeyRound className="size-4" /></button>
          <button onClick={() => { logout(); navigate('/login') }} aria-label="Sair" className="grid size-11 place-items-center rounded-md hover:bg-white/10"><LogOut className="size-4" /></button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-28 pt-6 md:px-8 md:pb-10 md:pt-8"><Outlet /></main>

      <nav
        className={cn(
          'fixed inset-x-0 bottom-0 z-30 grid border-t bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(0,0,0,0.06)] backdrop-blur md:hidden',
          nav.length === 5 ? 'grid-cols-5' : 'grid-cols-4',
        )}
        aria-label="Principal (celular)"
      >
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cn('flex min-h-12 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium', isActive ? 'text-accent' : 'text-muted-foreground')}>
            <n.icon className="size-5" />{n.label.replace('Novo cadastro', 'Novo')}
          </NavLink>
        ))}
      </nav>

      <Dialog open={pwdOpen} onOpenChange={setPwdOpen}>
        <DialogContent>
          <DialogTitle className="mb-3">Alterar minha senha</DialogTitle>
          <form onSubmit={onChangePassword} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cur-pwd">Senha atual</Label>
              <Input id="cur-pwd" type="password" required value={curPwd} onChange={(e) => setCurPwd(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-pwd">Nova senha (mín. 10 caracteres)</Label>
              <Input id="new-pwd" type="password" required minLength={10} value={newPwd} onChange={(e) => setNewPwd(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setPwdOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={savingPwd}>Salvar nova senha</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
