import { Moon, Sun, WifiOff } from 'lucide-react'
import { Link, Outlet } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/hooks/useTheme'
import { Logo, useOnline } from './AppLayout'

/** Casca sem login: o leitor de QR Code precisa abrir mesmo sem servidor e sem sessão. */
export default function PublicShell() {
  const online = useOnline()
  const { dark, toggle } = useTheme()
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/10 bg-sidebar/95 px-4 py-2.5 text-white backdrop-blur md:px-8">
        <Logo />
        <div className="flex items-center gap-2">
          {!online && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-300">
              <WifiOff className="size-3.5" />Offline
            </span>
          )}
          <button
            onClick={toggle}
            aria-label="Alternar tema"
            className="grid size-11 place-items-center rounded-md hover:bg-white/10"
          >
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
          <Button asChild size="sm" variant="secondary" className="min-h-10">
            <Link to="/login">Entrar</Link>
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6 md:py-10"><Outlet /></main>
    </div>
  )
}
