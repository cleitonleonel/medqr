import { Check, KeyRound, Loader2, Mail, Shield, Trash2, UserCheck, UserPlus, UserX, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input, Select } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Api, apiError, type AuditLogItem, type UserItem } from '@/services/api'
import { useAuth } from '@/services/auth'

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export default function Users() {
  const { user: me } = useAuth()
  const [users, setUsers] = useState<UserItem[]>([])
  const [audit, setAudit] = useState<AuditLogItem[]>([])
  const [auditTotal, setAuditTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  // Formulário de criação
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<'operator' | 'admin'>('operator')

  // Redefinição de senha rápida e confirmação de exclusão
  const [resetId, setResetId] = useState<number | null>(null)
  const [resetPass, setResetPass] = useState('')
  const [delUser, setDelUser] = useState<UserItem | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [u, a] = await Promise.all([Api.listUsers(), Api.listAudit({ limit: 50 })])
      setUsers(u)
      setAudit(a.items)
      setAuditTotal(a.total)
    } catch (e) {
      toast.error(apiError(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await Api.createUser({ username: username.trim(), password, role })
      toast.success('Usuário criado com sucesso.')
      setUsername('')
      setPassword('')
      setRole('operator')
      await load()
    } catch (err) {
      toast.error(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  const onToggleActive = async (u: UserItem) => {
    try {
      await Api.updateUser(u.id, { is_active: !u.is_active })
      toast.success(u.is_active ? `Usuário ${u.username} desativado.` : `Usuário ${u.username} reativado.`)
      await load()
    } catch (err) {
      toast.error(apiError(err))
    }
  }

  const onToggleRole = async (u: UserItem) => {
    const nextRole = u.role === 'admin' ? 'operator' : 'admin'
    try {
      await Api.updateUser(u.id, { role: nextRole })
      toast.success(`Perfil de ${u.username} alterado para ${nextRole}.`)
      await load()
    } catch (err) {
      toast.error(apiError(err))
    }
  }

  const onResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!resetId) return
    setBusy(true)
    try {
      await Api.updateUser(resetId, { password: resetPass })
      toast.success('Senha redefinida com sucesso.')
      setResetId(null)
      setResetPass('')
      await load()
    } catch (err) {
      toast.error(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  const onApprove = async (u: UserItem) => {
    setBusy(true)
    try {
      const res = await Api.approveUser(u.id)
      toast.success(
        res.email_sent
          ? `${u.username} aprovado(a) e e-mail de boas-vindas enviado!`
          : `${u.username} aprovado(a)! Configure SMTP no .env para envio automático de e-mail.`,
      )
      await load()
    } catch (err) {
      toast.error(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  const onReject = async (u: UserItem) => {
    setBusy(true)
    try {
      await Api.rejectUser(u.id)
      toast.success(`Solicitação de ${u.username} recusada.`)
      await load()
    } catch (err) {
      toast.error(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  const onDeleteUser = async () => {
    if (!delUser) return
    setBusy(true)
    try {
      await Api.deleteUser(delUser.id)
      toast.success(`Usuário ${delUser.username} excluído permanentemente.`)
      setDelUser(null)
      await load()
    } catch (err) {
      toast.error(apiError(err))
    } finally {
      setBusy(false)
    }
  }

  const pendingUsers = users.filter((u) => u.approval_status === 'pending')
  const approvedOrOtherUsers = users.filter((u) => u.approval_status !== 'pending')

  return (
    <div className="space-y-6 rise">
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-bold">
          <Shield className="size-7 text-accent" />
          Administração &amp; Auditoria
        </h1>
        <p className="mt-1 text-muted-foreground">
          Aprove solicitações de novos usuários, gerencie operadores e acompanhe a trilha de auditoria LGPD.
        </p>
      </div>

      <Tabs defaultValue={pendingUsers.length > 0 ? 'pending' : 'users'} className="space-y-4">
        <TabsList>
          <TabsTrigger value="users" className="min-h-11">Usuários ({approvedOrOtherUsers.length})</TabsTrigger>
          <TabsTrigger value="pending" className="min-h-11">
            Solicitações
            {pendingUsers.length > 0 && (
              <span className="ml-1 rounded-full bg-destructive px-2 py-0.5 text-[11px] font-bold text-destructive-foreground">
                {pendingUsers.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="audit" className="min-h-11">Auditoria ({auditTotal})</TabsTrigger>
        </TabsList>

        <TabsContent value="pending" className="space-y-3">
          {pendingUsers.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              Nenhuma solicitação de cadastro pendente no momento.
            </Card>
          ) : (
            pendingUsers.map((u) => (
              <Card key={u.id} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{u.full_name || u.username}</span>
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      Pendente
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>@{u.username}</span>
                    {u.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="size-3.5" />{u.email}
                      </span>
                    )}
                    <span>Solicitado em {fmtDate(u.created_at)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" className="min-h-11" disabled={busy} onClick={() => onApprove(u)}>
                    <Check className="size-4" />Aprovar e enviar e-mail
                  </Button>
                  <Button variant="outline" size="sm" className="min-h-11 text-destructive" disabled={busy} onClick={() => onReject(u)}>
                    <X className="size-4" />Recusar
                  </Button>
                </div>
              </Card>
            ))
          )}
        </TabsContent>

        <TabsContent value="users" className="space-y-5">
          <Card className="p-5">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold">
              <UserPlus className="size-4" />Novo usuário
            </h2>
            <form onSubmit={onCreate} className="grid gap-4 sm:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="new-username">Usuário</Label>
                <Input
                  id="new-username"
                  required
                  minLength={3}
                  maxLength={64}
                  placeholder="ex.: enfermeira.ana"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-password">Senha (mín. 10 caracteres)</Label>
                <Input
                  id="new-password"
                  type="password"
                  required
                  minLength={10}
                  maxLength={256}
                  placeholder="••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-role">Perfil</Label>
                <Select
                  id="new-role"
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'operator' | 'admin')}
                >
                  <option value="operator">Operador</option>
                  <option value="admin">Administrador</option>
                </Select>
              </div>
              <div className="flex items-end">
                <Button type="submit" className="min-h-11 w-full" disabled={busy}>
                  {busy ? <Loader2 className="animate-spin" /> : <UserPlus />}
                  Criar usuário
                </Button>
              </div>
            </form>
          </Card>

          {loading ? (
            <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
          ) : (
            <div className="space-y-3">
              {approvedOrOtherUsers.map((u) => {
                const isMe = u.id === me?.id
                return (
                  <Card key={u.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{u.username}</span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${u.role === 'admin' ? 'bg-accent/15 text-accent' : 'bg-muted text-muted-foreground'}`}>
                          {u.role === 'admin' ? 'Administrador' : 'Operador'}
                        </span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${u.is_active ? 'bg-ok/15 text-ok' : 'bg-destructive/15 text-destructive'}`}>
                          {u.is_active ? 'Ativo' : 'Inativo'}
                        </span>
                        {isMe && <span className="text-xs text-muted-foreground">(você)</span>}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">Criado em {fmtDate(u.created_at)}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-h-11"
                        onClick={() => { setResetId(resetId === u.id ? null : u.id); setResetPass('') }}
                      >
                        <KeyRound className="size-4" />Redefinir senha
                      </Button>
                      {!isMe && (
                        <>
                          <Button variant="outline" size="sm" className="min-h-11" onClick={() => onToggleRole(u)}>
                            {u.role === 'admin' ? 'Tornar operador' : 'Tornar admin'}
                          </Button>
                          <Button
                            variant={u.is_active ? 'destructive' : 'secondary'}
                            size="sm"
                            className="min-h-11"
                            onClick={() => onToggleActive(u)}
                          >
                            {u.is_active ? <UserX className="size-4" /> : <UserCheck className="size-4" />}
                            {u.is_active ? 'Desativar' : 'Reativar'}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="min-h-11 text-destructive hover:text-destructive"
                            aria-label={`Excluir ${u.username}`}
                            onClick={() => setDelUser(u)}
                          >
                            <Trash2 className="size-4" />Excluir
                          </Button>
                        </>
                      )}
                    </div>
                  </Card>
                )
              })}
            </div>
          )}

          {resetId !== null && (
            <Card className="border-accent/40 p-5">
              <form onSubmit={onResetPassword} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1 space-y-1.5">
                  <Label htmlFor="reset-pass">Nova senha para usuário #{resetId} (mín. 10 caracteres)</Label>
                  <Input
                    id="reset-pass"
                    type="password"
                    required
                    minLength={10}
                    value={resetPass}
                    onChange={(e) => setResetPass(e.target.value)}
                    placeholder="Nova senha forte"
                  />
                </div>
                <div className="flex gap-2">
                  <Button type="submit" className="min-h-11" disabled={busy}>Salvar senha</Button>
                  <Button type="button" variant="ghost" className="min-h-11" onClick={() => setResetId(null)}>Cancelar</Button>
                </div>
              </form>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="audit">
          <Card className="divide-y">
            {audit.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">Nenhum evento registrado ainda.</p>
            ) : (
              audit.map((ev) => (
                <div key={ev.id} className="flex flex-col gap-1 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <span className="font-mono text-xs font-semibold text-accent">{ev.action}</span>
                    <span className="mx-2 text-muted-foreground">·</span>
                    <span className="font-medium">{ev.username}</span>
                    {ev.target_id && <span className="ml-2 text-xs text-muted-foreground">({ev.target_type} #{ev.target_id})</span>}
                    {ev.detail && <p className="mt-0.5 text-xs text-muted-foreground">{ev.detail}</p>}
                  </div>
                  <div className="text-xs text-muted-foreground sm:text-right">
                    <div>{fmtDate(ev.created_at)}</div>
                    {ev.ip && <div className="font-mono">{ev.ip}</div>}
                  </div>
                </div>
              ))
            )}
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!delUser} onOpenChange={(o) => !o && setDelUser(null)}>
        <DialogContent>
          <DialogTitle>Excluir usuário permanentemente?</DialogTitle>
          <DialogDescription>
            A conta <strong>{delUser?.username}</strong> e os cadastros vinculados a ela serão removidos do servidor. QR Codes já impressos continuam legíveis offline.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild><Button variant="outline">Cancelar</Button></DialogClose>
            <Button variant="destructive" disabled={busy} onClick={onDeleteUser}>
              {busy ? <Loader2 className="animate-spin" /> : <Trash2 className="size-4" />}
              Excluir usuário
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
