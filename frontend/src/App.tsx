import { Loader2, ScanLine, WifiOff } from 'lucide-react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { Button } from '@/components/ui/button'
import AppLayout from '@/layouts/AppLayout'
import PublicShell from '@/layouts/PublicShell'
import Dashboard from '@/pages/Dashboard'
import Demo from '@/pages/Demo'
import Login from '@/pages/Login'
import PersonDetail from '@/pages/PersonDetail'
import PersonForm from '@/pages/PersonForm'
import People from '@/pages/People'
import PublicProfile from '@/pages/PublicProfile'
import Reader from '@/pages/Reader'
import Register from '@/pages/Register'
import Users from '@/pages/Users'
import { getToken } from '@/services/api'
import { AuthProvider, useAuth } from '@/services/auth'

function RequireAdmin() {
  const { user } = useAuth()
  if (user && user.role !== 'admin') return <Navigate to="/" replace />
  return <Users />
}

function RequireAuth() {
  const { user, loading, offline } = useAuth()
  if (!getToken()) return <Navigate to="/login" replace />
  if (loading) return <div className="grid min-h-screen place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
  if (offline && !user)
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        <div className="max-w-sm space-y-4">
          <WifiOff className="mx-auto size-10 text-muted-foreground" />
          <h1 className="text-xl font-bold">Servidor indisponível</h1>
          <p className="text-sm text-muted-foreground">O cadastro precisa do servidor. A leitura de QR Code funciona normalmente, sem internet.</p>
          <Button asChild size="lg"><Link to="/ler"><ScanLine />Ler QR Code</Link></Button>
        </div>
      </div>
    )
  return <AppLayout />
}

const Chooser = () => (getToken() ? <AppLayout /> : <PublicShell />)

export default function App() {
  return (
    <AuthProvider>
      <Toaster richColors position="top-center" />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/cadastro" element={<Register />} />
        <Route element={<Chooser />}><Route path="/ler" element={<Reader />} /></Route>
        <Route element={<PublicShell />}>
          <Route path="/demo" element={<Demo />} />
          <Route path="/p/:token" element={<PublicProfile />} />
        </Route>
        <Route element={<RequireAuth />}>
          <Route index element={<Dashboard />} />
          <Route path="/pessoas" element={<People />} />
          <Route path="/pessoas/nova" element={<PersonForm />} />
          <Route path="/pessoas/:id" element={<PersonDetail />} />
          <Route path="/pessoas/:id/editar" element={<PersonForm />} />
          <Route path="/usuarios" element={<RequireAdmin />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  )
}
