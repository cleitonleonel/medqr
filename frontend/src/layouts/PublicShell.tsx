import { Moon, Sun, WifiOff } from 'lucide-react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/hooks/useTheme'
import { Logo, useOnline } from './AppLayout'

/** Casca sem login: o leitor de QR Code precisa abrir mesmo sem servidor e sem sessão. */
export default function PublicShell() {
  const online = useOnline()
  const { dark, toggle } = useTheme()
  const location = useLocation()
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-border/70 bg-surface-low/95 px-4 text-foreground backdrop-blur md:px-8">
        <Logo />
        <div className="flex items-center gap-2">
          {!online && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <WifiOff className="size-3.5" />Offline
            </span>
          )}
          <button
            type="button"
            onClick={toggle}
            aria-label="Alternar tema"
            className="grid size-11 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-surface-high hover:text-foreground"
          >
            {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
          </button>
          <Button asChild size="sm" variant="tonal" className="min-h-10 px-4">
            <Link to="/login">Entrar</Link>
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 md:py-10">
        <div key={location.pathname} className="page-enter">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
