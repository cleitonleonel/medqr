import { CheckCircle2, Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Api, apiError, type AuthConfig } from '@/services/api'
import { useAuth } from '@/services/auth'

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string
            callback: (resp: { credential?: string }) => void
            auto_select?: boolean
            cancel_on_tap_outside?: boolean
            itp_support?: boolean
            use_fedcm_for_prompt?: boolean
            use_fedcm_for_button?: boolean
          }) => void
          prompt: () => void
          disableAutoSelect: () => void
          cancel: () => void
          renderButton: (
            parent: HTMLElement,
            options: {
              type?: 'standard' | 'icon'
              theme?: 'outline' | 'filled_blue' | 'filled_black'
              size?: 'large' | 'medium' | 'small'
              text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin'
              shape?: 'rectangular' | 'pill' | 'circle' | 'square'
              logo_alignment?: 'left' | 'center'
              width?: number
              locale?: string
            },
          ) => void
        }
      }
    }
  }
}

const GIS_SRC = 'https://accounts.google.com/gsi/client'
let cachedConfig: AuthConfig | null = null
let gisScriptPromise: Promise<void> | null = null

function loadGisScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve()
  if (gisScriptPromise) return gisScriptPromise
  gisScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SRC}"]`)
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('Falha ao carregar Google Identity Services')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = GIS_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Falha ao carregar Google Identity Services'))
    document.head.appendChild(script)
  })
  return gisScriptPromise
}

interface Props {
  mode?: 'signin' | 'signup'
  onPending?: (message: string) => void
}

export function GoogleSignInButton({ mode = 'signin', onPending }: Props) {
  const { loginWithToken } = useAuth()
  const navigate = useNavigate()
  const containerRef = useRef<HTMLDivElement>(null)
  const [config, setConfig] = useState<AuthConfig | null>(cachedConfig)
  const [busy, setBusy] = useState(false)
  const [pendingMsg, setPendingMsg] = useState<string | null>(null)

  useEffect(() => {
    if (cachedConfig) return
    let active = true
    Api.authConfig()
      .then((cfg) => {
        cachedConfig = cfg
        if (active) setConfig(cfg)
      })
      .catch(() => {
        /* Offline ou indisponível: oculta botão silenciosamente */
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const clientId = config?.google_enabled ? config.google_client_id : null
    if (!clientId || !containerRef.current) return
    let cancelled = false

    loadGisScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.google?.accounts?.id) return
        const isDark = document.documentElement.classList.contains('dark')
        const width = Math.min(380, Math.max(240, containerRef.current.clientWidth || 320))

        window.google.accounts.id.initialize({
          client_id: clientId,
          auto_select: mode === 'signin',
          cancel_on_tap_outside: true,
          itp_support: true,
          use_fedcm_for_prompt: true,
          use_fedcm_for_button: true,
          callback: async (resp) => {
            if (!resp.credential) return
            setBusy(true)
            setPendingMsg(null)
            try {
              const res = await Api.loginGoogle(resp.credential)
              if (res.status === 'ok' && res.access_token) {
                await loginWithToken(res.access_token)
                navigate('/')
                return
              }
              const msg = res.message || 'Solicitação recebida! Aguarde a aprovação por um administrador.'
              toast.success('Solicitação recebida via Google!')
              if (onPending) {
                onPending(msg)
              } else {
                setPendingMsg(msg)
              }
            } catch (err) {
              toast.error(apiError(err))
            } finally {
              setBusy(false)
            }
          },
        })

        containerRef.current.innerHTML = ''
        window.google.accounts.id.renderButton(containerRef.current, {
          type: 'standard',
          theme: isDark ? 'filled_black' : 'outline',
          size: 'large',
          text: mode === 'signup' ? 'signup_with' : 'signin_with',
          shape: 'pill',
          logo_alignment: 'left',
          width,
          locale: 'pt-BR',
        })

        // Habilita login direto / 1 clique (One Tap + FedCM) para contas já autorizadas
        if (mode === 'signin') {
          window.google.accounts.id.prompt()
        }
      })
      .catch(() => {
        /* Bloqueador de scripts ou sem internet: não quebra a tela */
      })

    return () => {
      cancelled = true
      window.google?.accounts?.id?.cancel?.()
    }
  }, [config, loginWithToken, mode, navigate, onPending])

  if (!config?.google_enabled || !config.google_client_id) return null

  return (
    <div className="space-y-3">
      <div className="relative">
        <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-card px-2 text-muted-foreground">ou continue com</span>
        </div>
      </div>

      <div className="relative flex min-h-11 items-center justify-center">
        <div ref={containerRef} className="flex w-full justify-center" aria-label="Entrar com Google" />
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center rounded-full bg-card/85 backdrop-blur-xs">
            <Loader2 className="size-5 animate-spin text-primary" />
          </div>
        )}
      </div>

      {pendingMsg && (
        <div className="rounded-xl border border-ok/35 bg-ok/10 p-3 text-left text-xs leading-relaxed text-foreground">
          <p className="flex items-center gap-1.5 font-semibold text-ok">
            <CheckCircle2 className="size-4 shrink-0" />
            Solicitação aguardando aprovação
          </p>
          <p className="mt-1 text-muted-foreground">{pendingMsg}</p>
        </div>
      )}
    </div>
  )
}
