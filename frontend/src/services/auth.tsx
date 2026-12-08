import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { Api, getToken, setToken } from './api'

interface User { id: number; username: string; role: string }
interface Ctx {
  user: User | null
  loading: boolean
  offline: boolean
  login: (u: string, p: string) => Promise<void>
  loginWithToken: (token: string) => Promise<void>
  logout: () => void
}
const AuthCtx = createContext<Ctx>(null!)
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(!!getToken())
  const [offline, setOffline] = useState(false)

  const logout = useCallback(() => {
    window.google?.accounts?.id?.disableAutoSelect?.()
    setToken(null)
    setUser(null)
    setLoading(false)
  }, [])

  useEffect(() => {
    window.addEventListener('medqr:logout', logout)
    return () => window.removeEventListener('medqr:logout', logout)
  }, [logout])

  useEffect(() => {
    if (!getToken()) return
    Api.me()
      .then(setUser)
      .catch((e) => { if (!e.response) setOffline(true) })
      .finally(() => setLoading(false))
  }, [])

  const loginWithToken = useCallback(async (access_token: string) => {
    setToken(access_token)
    setOffline(false)
    setUser(await Api.me())
  }, [])

  const login = async (username: string, password: string) => {
    const { access_token } = await Api.login(username, password)
    await loginWithToken(access_token)
  }

  return <AuthCtx.Provider value={{ user, loading, offline, login, loginWithToken, logout }}>{children}</AuthCtx.Provider>
}
