import { Camera, CameraOff, CheckCircle2, ClipboardPaste, ImageUp, Loader2, Lock, RotateCcw, ShieldCheck, WifiOff } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { MedicalView } from '@/components/MedicalView'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useOnline } from '@/layouts/AppLayout'
import type { MedicalPayload } from '@/types/medical'
import { reassemble, decodeImageFile, detectNativeQr, progressOf, scanImageData, type Progress } from '@/utils/qrDecoder'
import { refreshSigningPublicKey, type SignatureStatus } from '@/utils/signature'

function Camera_({ onText, onStop }: { onText: (t: string) => void; onStop: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    let stream: MediaStream | null = null
    let raf = 0
    let live = true
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    let last = 0
    let busyFrame = false
    const tick = (now: number) => {
      const v = video.current
      if (!live || !v) return
      if (!busyFrame && v.readyState >= 2 && now - last > 100) {
        last = now
        busyFrame = true
        const k = Math.min(1, 1280 / v.videoWidth)
        canvas.width = Math.round(v.videoWidth * k); canvas.height = Math.round(v.videoHeight * k)
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
        detectNativeQr(canvas)
          .then((native) => {
            if (!live) return
            const t = native || scanImageData(ctx.getImageData(0, 0, canvas.width, canvas.height))
            if (t) onText(t)
          })
          .finally(() => { busyFrame = false })
      }
      raf = requestAnimationFrame(tick)
    }
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => { stream = s; if (!live) return s.getTracks().forEach((t) => t.stop()); video.current!.srcObject = s; return video.current!.play().then(() => { raf = requestAnimationFrame(tick) }) })
      .catch((e) => setErr(e?.name === 'NotAllowedError' ? 'Permissão da câmera negada. Libere o acesso ou envie uma imagem.' : 'Não foi possível abrir a câmera. Envie uma imagem do QR Code.'))
    return () => { live = false; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="space-y-3">
      <div className="relative aspect-square max-h-[70vh] w-full overflow-hidden rounded-lg bg-black">
        <video ref={video} playsInline muted className="size-full object-cover" />
        <div className="pointer-events-none absolute inset-[14%] rounded-xl border-2 border-white/80" />
      </div>
      {err && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive" role="alert">{err}</p>}
      <Button variant="outline" className="w-full" onClick={onStop}><CameraOff />Fechar câmera</Button>
    </div>
  )
}

export default function Reader() {
  const online = useOnline()
  const [texts, setTexts] = useState<string[]>([])
  const [camera, setCamera] = useState(false)
  const [pass, setPass] = useState('')
  const [pasted, setPasted] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ payload: MedicalPayload; warnings: string[]; signatureStatus: SignatureStatus } | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [passFails, setPassFails] = useState(0)
  const [lockedUntil, setLockedUntil] = useState(0)
  const textsRef = useRef<string[]>([])

  useEffect(() => {
    refreshSigningPublicKey().catch(() => undefined)
  }, [])

  const finish = useCallback(async (list: string[], passphrase?: string) => {
    if (passphrase && Date.now() < lockedUntil) {
      setError('Aguarde alguns segundos antes de tentar outra senha.')
      return
    }
    setBusy(true)
    try {
      const r = await reassemble(list, passphrase)
      setResult(r); setCamera(false); setError(null); setPassFails(0)
      navigator.vibrate?.(120)
    } catch (e) {
      setError((e as Error).message)
      if (passphrase) {
        const nextFails = passFails + 1
        setPassFails(nextFails)
        if (nextFails >= 3) setLockedUntil(Date.now() + 5000)
      }
    } finally { setBusy(false) }
  }, [lockedUntil, passFails])

  const addText = useCallback((t: string) => {
    const clean = t.trim()
    if (!clean || textsRef.current.includes(clean)) return
    try {
      const next = [...textsRef.current, clean]
      const prog = progressOf(next)
      textsRef.current = next; setTexts(next); setProgress(prog); setError(null)
      navigator.vibrate?.(40)
      if (prog && prog.have.length === prog.total && prog.mode === 'G') finish(next)
      if (prog && prog.have.length === prog.total && prog.mode === 'E') setCamera(false)
    } catch (e) { setError((e as Error).message) }
  }, [finish])

  // Suporta abertura direta via URL com fragmento (/ler#MQ1.G... ou /ler#MQ1.E...)
  useEffect(() => {
    const hash = window.location.hash
    if (hash && hash.startsWith('#MQ')) {
      addText(hash)
      window.history.replaceState(null, '', window.location.pathname)
    }
  }, [addText])

  const reset = () => { textsRef.current = []; setTexts([]); setProgress(null); setResult(null); setError(null); setPass(''); setPasted('') }

  const onPasteSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const lines = pasted.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    if (!lines.length) return
    for (const line of lines) addText(line)
    setPasted('')
  }

  const onFiles = async (files: FileList | null) => {
    if (!files) return
    for (const f of Array.from(files)) {
      try {
        const t = await decodeImageFile(f)
        if (t) addText(t); else toast.error(`Nenhum QR Code encontrado em ${f.name}. Tente uma foto mais nítida e de perto.`)
      } catch { toast.error(`Não foi possível ler ${f.name}.`) }
    }
  }

  if (result)
    return (
      <div className="space-y-5 rise">
        {result.warnings.map((w) => <p key={w} className="rounded-md bg-amber-500/15 p-3 text-sm" role="alert">{w}</p>)}
        <MedicalView payload={result.payload} signatureStatus={result.signatureStatus} />
        <div className="flex flex-wrap gap-2"><Button onClick={reset}><RotateCcw />Ler outro QR Code</Button><Button variant="outline" onClick={() => window.print()}>Imprimir</Button></div>
        <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground"><ShieldCheck className="size-3.5" />Lido neste aparelho. Nada foi enviado nem guardado.</p>
      </div>
    )

  const needPass = progress && progress.have.length === progress.total && progress.mode === 'E'
  return (
    <div className="space-y-5 rise">
      <div className="space-y-2">
        <span className="inline-flex items-center rounded-full bg-primary-container px-3 py-0.5 text-xs font-semibold text-primary-onContainer">
          Atendimento rápido · Médicos e Socorristas
        </span>
        <h1 className="text-2xl font-bold sm:text-3xl">Ler QR Code</h1>
        <p className="text-sm text-muted-foreground">Aponte a câmera para a carteira médica do paciente. A leitura acontece localmente e funciona sem internet.</p>
        <p className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${online ? 'bg-ok/15 text-ok' : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'}`}>
          {online ? <CheckCircle2 className="size-3.5" /> : <WifiOff className="size-3.5" />}{online ? 'Online · leitura continua local' : 'Offline · pronto para ler'}
        </p>
      </div>

      {camera ? <Camera_ onText={addText} onStop={() => setCamera(false)} /> : (
        !needPass && (
          <div className="space-y-4">
            <div className="grid gap-3.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setCamera(true)}
                className="card-hover group flex min-h-32 flex-col items-center justify-center gap-2 rounded-3xl bg-primary p-5 text-primary-foreground shadow-sm hover:brightness-105 active:scale-[0.99]"
              >
                <span className="grid size-12 place-items-center rounded-2xl bg-white/15 transition-transform duration-200 group-hover:scale-105">
                  <Camera className="size-6" />
                </span>
                <span className="font-display text-base font-bold">Usar a câmera</span>
                <span className="text-xs opacity-85">Aponte para a carteira ou tela</span>
              </button>
              <label className="card-hover group flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-input bg-card p-5 text-center hover:border-primary hover:bg-surface-low">
                <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { onFiles(e.target.files); e.target.value = '' }} />
                <span className="grid size-12 place-items-center rounded-2xl bg-primary-container text-primary-onContainer transition-transform group-hover:scale-105">
                  <ImageUp className="size-6" />
                </span>
                <span className="font-display text-base font-bold">Enviar imagem</span>
                <span className="text-xs text-muted-foreground">PNG, JPG ou foto da carteira</span>
              </label>
            </div>
            <Card className="p-5">
              <form onSubmit={onPasteSubmit} className="space-y-3">
                <label htmlFor="mq1-paste" className="flex items-center gap-2 text-sm font-medium">
                  <ClipboardPaste className="size-4 text-muted-foreground" />
                  Ou cole o código <code className="text-xs">MQ1</code> (ou link <code className="text-xs">#MQ1</code>)
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    id="mq1-paste"
                    placeholder="MQ1.G... ou https://.../ler#MQ1.G..."
                    value={pasted}
                    onChange={(e) => setPasted(e.target.value)}
                    autoComplete="off"
                  />
                  <Button type="submit" variant="tonal" className="shrink-0" disabled={!pasted.trim()}>
                    Decodificar
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        )
      )}

      {progress && !needPass && progress.total > 1 && (
        <Card className="space-y-3 p-4">
          <div className="flex items-center justify-between text-sm"><span className="font-medium">Dados em {progress.total} QR Codes</span><span className="text-muted-foreground">{progress.have.length} de {progress.total} lidos</span></div>
          <div className="flex gap-2">{Array.from({ length: progress.total }, (_, i) => i + 1).map((n) => <span key={n} className={`grid size-9 place-items-center rounded-md text-sm font-semibold ${progress.have.includes(n) ? 'bg-ok text-white' : 'bg-muted text-muted-foreground'}`}>{n}</span>)}</div>
          <p className="text-xs text-muted-foreground">Leia os que faltam, em qualquer ordem.</p>
        </Card>
      )}

      {needPass && (
        <Card className="space-y-3 border-accent/40 p-5">
          <h2 className="flex items-center gap-2 font-semibold"><Lock className="size-4" />QR Code criptografado</h2>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); finish(texts, pass) }}>
            <Input type="password" autoFocus autoComplete="off" placeholder="Senha de leitura" value={pass} onChange={(e) => setPass(e.target.value)} aria-label="Senha de leitura" />
            <Button disabled={busy || !pass}>{busy && <Loader2 className="animate-spin" />}Abrir</Button>
          </form>
        </Card>
      )}

      {error && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive" role="alert">{error}</p>}
      {(texts.length > 0 || error) && (
        <Button variant="ghost" className="min-h-11" onClick={reset}>
          <RotateCcw />Recomeçar leitura
        </Button>
      )}
    </div>
  )
}
