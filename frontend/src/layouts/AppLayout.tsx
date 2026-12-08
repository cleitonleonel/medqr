import { KeyRound, LayoutDashboard, LogOut, Moon, PanelLeftClose, PanelLeftOpen, ScanLine, Shield, Sun, UserPlus, Users, WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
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

export const Logo = ({ className, compact = false }: { className?: string; compact?: boolean }) => (
  <span className={cn('inline-flex items-center gap-2.5 font-display text-xl font-extrabold tracking-tight', className)}>
    <svg viewBox="0 0 64 64" className="size-8 shrink-0" aria-hidden><rect width="64" height="64" rx="14" fill="#D62839" /><path d="M26 14h12v12h12v12H38v12H26V38H14V26h12z" fill="#fff" /></svg>
    <span className={cn('overflow-hidden whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.2,0,0,1)]', compact ? 'w-0 opacity-0' : 'w-auto opacity-100')}>
      MedQR
    </span>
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
  const location = useLocation()
  const [pwdOpen, setPwdOpen] = useState(false)
  const [curPwd, setCurPwd] = useState('')
  const [newPwd, setNewPwd] = useState('')
  const [savingPwd, setSavingPwd] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('medqr_sidebar_collapsed') === '1' } catch { return false }
  })

  const toggleSidebar = () => {
    setCollapsed((prev) => {
      const next = !prev
      try { localStorage.setItem('medqr_sidebar_collapsed', next ? '1' : '0') } catch { /* noop */ }
      return next
    })
  }

  const nav = user?.role === 'admin'
    ? [...baseNav, { to: '/usuarios', label: 'Usuários', icon: Shield, end: true }]
    : baseNav

  const onLogoutAll = async () => {
    setSavingPwd(true)
    try {
      await Api.logoutAll()
      toast.success('Todas as sessões foram encerradas.')
      setPwdOpen(false)
      logout()
      navigate('/login')
    } catch (err) {
      toast.error(apiError(err))
    } finally {
      setSavingPwd(false)
    }
  }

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
      'flex min-h-12 items-center rounded-full py-2.5 text-sm transition-all duration-200',
      collapsed ? 'justify-center px-0' : 'gap-3.5 px-4',
      isActive
        ? 'bg-primary-container font-semibold text-primary-onContainer'
        : 'font-medium text-muted-foreground hover:bg-surface-high/70 hover:text-foreground',
    )

  return (
    <div className={cn('min-h-screen transition-[padding] duration-300 ease-[cubic-bezier(0.2,0,0,1)]', collapsed ? 'md:pl-20' : 'md:pl-64')}>
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden flex-col overflow-hidden border-r border-border/70 bg-surface-low px-3 py-4 text-foreground transition-[width] duration-300 ease-[cubic-bezier(0.2,0,0,1)] md:flex',
          collapsed ? 'w-20' : 'w-64',
        )}
      >
        <div className={cn('mb-6 flex items-center pt-1', collapsed ? 'justify-center' : 'justify-between px-1.5')}>
          <button
            type="button"
            onClick={toggleSidebar}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
            title={collapsed ? 'Expandir menu' : 'Recolher menu'}
            className={cn(
              'group flex min-h-11 items-center rounded-2xl transition-colors hover:bg-surface-high/70',
              collapsed ? 'justify-center px-2' : 'w-full justify-between px-2.5',
            )}
          >
            <Logo compact={collapsed} />
            {!collapsed && (
              <PanelLeftClose className="size-4 shrink-0 text-muted-foreground opacity-65 transition-opacity group-hover:opacity-100" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1" aria-label="Principal">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={link} title={collapsed ? n.label : undefined}>
              <n.icon className="size-[19px] shrink-0" />
              <span className={cn('overflow-hidden whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.2,0,0,1)]', collapsed ? 'w-0 opacity-0' : 'w-auto opacity-100')}>
                {n.label}
              </span>
            </NavLink>
          ))}
        </nav>

        <div className="space-y-1 border-t border-border/70 pt-3">
          {!online && (
            <p
              title="Offline · leitor ativo"
              className={cn(
                'mb-1 flex items-center rounded-full bg-amber-500/15 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300',
                collapsed ? 'justify-center px-0' : 'gap-2 px-3.5',
              )}
            >
              <WifiOff className="size-3.5 shrink-0" />
              {!collapsed && <span>Offline · leitor ativo</span>}
            </p>
          )}
          {collapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label="Expandir menu lateral"
              title="Expandir menu"
              className="flex min-h-11 w-full items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-high/70 hover:text-foreground"
            >
              <PanelLeftOpen className="size-[18px]" />
            </button>
          )}
          <button
            type="button"
            onClick={toggle}
            title={dark ? 'Tema claro' : 'Tema escuro'}
            aria-label={dark ? 'Tema claro' : 'Tema escuro'}
            className={cn(
              'flex min-h-11 w-full items-center rounded-full py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface-high/70 hover:text-foreground',
              collapsed ? 'justify-center px-0' : 'gap-3.5 px-4',
            )}
          >
            {dark ? <Sun className="size-[18px] shrink-0" /> : <Moon className="size-[18px] shrink-0" />}
            <span className={cn('overflow-hidden whitespace-nowrap transition-all duration-300', collapsed ? 'w-0 opacity-0' : 'w-auto opacity-100')}>
              {dark ? 'Tema claro' : 'Tema escuro'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setPwdOpen(true)}
            title="Alterar senha"
            aria-label="Alterar senha"
            className={cn(
              'flex min-h-11 w-full items-center rounded-full py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-surface-high/70 hover:text-foreground',
              collapsed ? 'justify-center px-0' : 'gap-3.5 px-4',
            )}
          >
            <KeyRound className="size-[18px] shrink-0" />
            <span className={cn('overflow-hidden whitespace-nowrap transition-all duration-300', collapsed ? 'w-0 opacity-0' : 'w-auto opacity-100')}>
              Alterar senha
            </span>
          </button>

          {collapsed ? (
            <button
              type="button"
              aria-label="Sair"
              title={`Sair (${user?.username ?? ''})`}
              onClick={() => { logout(); navigate('/login') }}
              className="mt-2 flex min-h-11 w-full items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-surface-high hover:text-foreground"
            >
              <LogOut className="size-[18px]" />
            </button>
          ) : (
            <div className="mt-2 flex items-center justify-between rounded-2xl border border-border/70 bg-card px-3 py-2 text-sm">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-container text-xs font-bold text-primary-onContainer">
                  {user?.username?.[0]?.toUpperCase() ?? 'U'}
                </span>
                <span className="truncate font-semibold">{user?.username}</span>
              </div>
              <button
                type="button"
                aria-label="Sair"
                title="Sair"
                onClick={() => { logout(); navigate('/login') }}
                className="grid size-10 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-surface-high hover:text-foreground"
              >
                <LogOut className="size-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border/70 bg-surface-low/95 px-4 text-foreground backdrop-blur md:hidden">
        <Logo />
        <div className="flex items-center gap-0.5">
          {!online && <WifiOff className="mr-1.5 size-4 text-amber-600 dark:text-amber-300" aria-label="Sem internet" />}
          <button type="button" onClick={toggle} aria-label="Alternar tema" className="grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-surface-high hover:text-foreground">{dark ? <Sun className="size-5" /> : <Moon className="size-5" />}</button>
          <button type="button" onClick={() => setPwdOpen(true)} aria-label="Alterar senha" className="grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-surface-high hover:text-foreground"><KeyRound className="size-5" /></button>
          <button type="button" onClick={() => { logout(); navigate('/login') }} aria-label="Sair" className="grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-surface-high hover:text-foreground"><LogOut className="size-5" /></button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-28 pt-5 md:px-8 md:pb-12 md:pt-8">
        <div key={location.pathname} className="page-enter">
          <Outlet />
        </div>
      </main>

      <nav
        className={cn(
          'fixed inset-x-0 bottom-0 z-30 grid border-t border-border/75 bg-surface-low/95 px-1 pb-[env(safe-area-inset-bottom)] pt-1.5 backdrop-blur md:hidden',
          nav.length === 5 ? 'grid-cols-5' : 'grid-cols-4',
        )}
        aria-label="Principal (celular)"
      >
        {nav.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className="group flex min-h-14 flex-col items-center justify-center gap-1 pb-1.5 text-[11px] font-medium">
            {({ isActive }) => (
              <>
                <span className={cn('grid h-8 w-14 place-items-center rounded-full transition-colors', isActive ? 'bg-primary-container text-primary-onContainer' : 'text-muted-foreground group-hover:bg-surface-high/60')}>
                  <n.icon className="size-5" />
                </span>
                <span className={cn('truncate', isActive ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                  {n.label.replace('Novo cadastro', 'Novo').replace('Ler QR Code', 'Leitor')}
                </span>
              </>
            )}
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
          <div className="mt-5 border-t border-border/70 pt-4">
            <p className="mb-2 text-xs text-muted-foreground">
              Deseja encerrar sua sessão em todos os aparelhos conectados?
            </p>
            <Button type="button" variant="outline" size="sm" className="min-h-10 w-full text-destructive" disabled={savingPwd} onClick={onLogoutAll}>
              <LogOut className="size-4" />Sair de todos os dispositivos
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
