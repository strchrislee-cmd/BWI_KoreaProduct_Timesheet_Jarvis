import { KeyRound, Shield, Trash2, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import { PageTitle } from '../components/Shell'
import { askConfirm, confirmThen } from '../components/confirm'
import { Button, Card, ErrorNote, Field, Modal, Pill } from '../components/ui'
import { useStore, useUser } from '../data/StoreContext'
import { passwordProblem } from '../domain/password'
import type { InviteSent, Profile, Role } from '../domain/types'
import { useAsync } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { ROLES, roleLabel } from '../domain/roles'
import { AdminAi } from './AdminAi'
import { AdminGalaxyAi } from './AdminGalaxyAi'
import { AdminBackup } from './AdminBackup'
import { AdminChips } from './AdminChips'
import { AdminTeams } from './AdminTeams'

export function Admin() {
  const tr = useT()
  const { store, refreshUser } = useStore()
  const me = useUser()
  const profiles = useAsync(() => store.listProfiles(), [store])
  const invitations = useAsync(() => store.listInvitations(), [store])
  const [form, setForm] = useState({ email: '', role: 'l1' as Role, can_export: true, password: '' })
  const [error, setError] = useState<Error | null>(null)
  const [notice, setNotice] = useState('')
  // Users table: whose password is being set (temporary password typed in the dialog)
  const [pwFor, setPwFor] = useState<Profile | null>(null)
  const [pwValue, setPwValue] = useState('')

  async function run(fn: () => Promise<void>, ok?: string) {
    try {
      await fn()
      setError(null)
      if (ok) setNotice(ok)
    } catch (e) {
      setError(e as Error)
    }
  }

  const invite = (input: { email: string; role: Role; can_export: boolean; password?: string } = form) =>
    run(async () => {
      const problem = input.password ? passwordProblem(input.password) : null
      if (problem) throw new Error(problem)
      const { sent } = await store.invite(input)
      if (input === form) setForm({ ...form, email: '', password: '' })
      invitations.reload()
      profiles.reload()
      // see api/_lib/inviteCore.ts: an existing account gets a sign-in link (or, with a password, that password)
      const notices: Record<InviteSent, string> = {
        invite: `Invitation sent to ${input.email}`,
        login_link: `${input.email}: 이미 계정이 있는 주소라 로그인 링크를 다시 보냈습니다.`,
        password_new: `${input.email}: 계정을 만들었습니다(메일 없음). 임시 비밀번호를 직접 전달해 주세요.`,
        password_reset: `${input.email}: 이미 계정이 있어 비밀번호를 방금 입력한 임시 비밀번호로 바꿨습니다(메일 없음).`,
      }
      setNotice(notices[sent])
    })

  const update = (id: string, patch: { role?: Role; can_export?: boolean; name?: string; engineer_code?: string }) =>
    run(async () => {
      await store.updateProfile(id, patch)
      profiles.reload()
      if (id === me.id) await refreshUser()
    })

  const setPassword = (p: Profile) =>
    run(async () => {
      const problem = passwordProblem(pwValue)
      if (problem) throw new Error(problem)
      await store.setUserPassword(p.id, pwValue)
      setPwFor(null)
      setNotice(`${p.email}: 비밀번호를 바꿨습니다(메일 없음). 임시 비밀번호를 직접 전달해 주세요.`)
    })

  const removeUser = async (p: Profile) => {
    const ok = await askConfirm({
      title: `${p.name} (${p.email}) 계정을 삭제할까요?`,
      message: '로그인 계정과 이 사람의 시간 기록·휴가·근무시간·업무 템플릿·개인 별칭이 모두 지워지고 되돌릴 수 없습니다.',
      confirm: '계정 삭제',
    })
    if (!ok) return
    void run(async () => {
      await store.deleteUser(p.id)
      profiles.reload()
      invitations.reload()
      setNotice(`${p.email} 계정을 삭제했습니다.`)
    })
  }

  const pending = (invitations.data ?? []).filter((i) => i.status === 'pending')
  const admins = (profiles.data ?? []).filter((p) => p.role === 'admin').length

  return (
    <div>
      <PageTitle>{tr('Admin')}</PageTitle>
      <div className="mb-4 grid gap-4 md:grid-cols-3">
        <Card>
          <div className="flex items-center gap-3">
            <Users className="text-primary" />
            <div>
              <div className="text-sm font-semibold text-muted">Members</div>
              <div className="font-display text-4xl font-extrabold">{profiles.data?.length ?? '–'}</div>
            </div>
          </div>
        </Card>
        <Card className={pending.length ? 'bg-accent-soft' : ''}>
          <div className="text-sm font-semibold text-muted">Pending invites</div>
          <div className="font-display text-4xl font-extrabold text-accent">{pending.length}</div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <Shield className="text-primary" />
            <div>
              <div className="text-sm font-semibold text-muted">Admins</div>
              <div className="font-display text-4xl font-extrabold">{admins}</div>
            </div>
          </div>
        </Card>
      </div>

      <div className="mb-4 space-y-2">
        <ErrorNote error={error ?? profiles.error ?? invitations.error} />
        {notice && <p className="rounded-control bg-sage px-4 py-2 text-sm font-semibold text-primary" role="status">{notice}</p>}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card title="Users" className="min-w-0">
          {/* phones: the table scrolls inside its card instead of widening the page (2026-12-14) */}
          <div className="overflow-x-auto">
          <table className="sheet">
            <thead>
              <tr>
                <th title="관리자가 이름과 Engineer code(괄호 안, 그룹 시트 · 이니셜에 쓰임)를 바로 고칩니다">Name · Engineer code</th>
                <th>E-mail</th>
                <th>Role</th>
                <th>Can export</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(profiles.data ?? []).map((p) => (
                <tr key={p.id}>
                  <td>
                    {/* 2026-11-29: admins change a person's name and Engineer code here (Enter or leaving the box saves) */}
                    <span className="flex items-center gap-1">
                      <input
                        key={`name-${p.name}`}
                        aria-label={`Name of ${p.email}`}
                        className="cell-input !w-36 font-semibold"
                        maxLength={80}
                        defaultValue={p.name}
                        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                        onBlur={(e) => {
                          const name = e.target.value.trim()
                          if (!name) e.target.value = p.name
                          else if (name !== p.name) void update(p.id, { name })
                        }}
                      />
                      <input
                        key={`code-${p.engineer_code}`}
                        aria-label={`Engineer code of ${p.email}`}
                        className="cell-input !w-20 font-mono text-xs text-muted"
                        placeholder="코드"
                        maxLength={20}
                        defaultValue={p.engineer_code}
                        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                        onBlur={(e) => {
                          const engineer_code = e.target.value.trim()
                          if (engineer_code !== p.engineer_code) void update(p.id, { engineer_code })
                        }}
                      />
                    </span>
                  </td>
                  <td>{p.email}</td>
                  <td>
                    <select aria-label={`Role of ${p.email}`} className="cell-input" value={p.role} onChange={(e) => void update(p.id, { role: e.target.value as Role })}>
                      {ROLES.map((r) => (
                        <option key={r.value} value={r.value}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input type="checkbox" aria-label={`Export permission of ${p.email}`} checked={p.can_export} onChange={(e) => void update(p.id, { can_export: e.target.checked })} />
                  </td>
                  <td className="whitespace-nowrap text-right">
                    {p.id === me.id ? (
                      <span className="text-xs text-muted">나 · 비밀번호는 설정에서</span>
                    ) : (
                      <span className="inline-flex gap-1">
                        {store.mode === 'supabase' && (
                          <Button
                            variant="edit"
                            size="sm"
                            aria-label={`Set password of ${p.email}`}
                            onClick={() => {
                              setPwFor(p)
                              setPwValue('')
                              setError(null)
                            }}
                          >
                            <KeyRound size={14} /> 비밀번호
                          </Button>
                        )}
                        <Button
                          variant="danger"
                          size="sm"
                          aria-label={`Delete user ${p.email}`}
                          onClick={() => void removeUser(p)}
                        >
                          <Trash2 size={14} /> 삭제
                        </Button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          <h3 className="mb-2 mt-6 font-bold">Invitations</h3>
          <div className="overflow-x-auto">
          <table className="sheet">
            <thead>
              <tr>
                <th>E-mail</th>
                <th>Role</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(invitations.data ?? []).map((i) => (
                <tr key={i.id}>
                  <td>{i.email}</td>
                  <td>{roleLabel(i.role)}</td>
                  <td>
                    <Pill tone={i.status === 'pending' ? 'orange' : i.status === 'accepted' ? 'green' : 'grey'}>{i.status}</Pill>
                  </td>
                  <td>
                    <span className="flex justify-end gap-1">
                      {i.status === 'pending' && (
                        <Button variant="edit" size="sm" onClick={() => void invite({ email: i.email, role: i.role, can_export: i.can_export })}>
                          다시 보내기
                        </Button>
                      )}
                      {i.status === 'pending' ? (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() =>
                            confirmThen({ title: `${i.email} 초대를 취소할까요?`, message: '보낸 초대 링크로는 더 가입할 수 없습니다.', confirm: 'Revoke', cancel: '닫기' }, () => run(async () => (await store.revokeInvitation(i.id), invitations.reload())))
                          }
                        >
                          Revoke
                        </Button>
                      ) : (
                        <Button
                          variant="danger"
                          size="sm"
                          aria-label={`Delete invitation ${i.email}`}
                          onClick={() =>
                            confirmThen({ title: `${i.email} 초대 기록을 지울까요?`, confirm: '삭제' }, () => run(async () => (await store.deleteInvitation(i.id), invitations.reload())))
                          }
                        >
                          삭제
                        </Button>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
              {invitations.data?.length === 0 && (
                <tr>
                  <td colSpan={4} className="text-muted">
                    No invitations yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </Card>

        <Card title={<span className="flex items-center gap-2"><UserPlus size={18} /> Invite user</span>}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              void invite()
            }}
          >
            <Field label="E-mail">
              <input type="email" required className="field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="new.member@company.com" />
            </Field>
            <Field label="Role">
              <select className="field" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label} — {r.desc}
                  </option>
                ))}
              </select>
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.can_export} onChange={(e) => setForm({ ...form, can_export: e.target.checked })} /> Can export group timesheet
            </label>
            <Field label="임시 비밀번호 (선택)" hint="비워 두면 초대 메일을 보냅니다. 넣으면 메일 없이 바로 계정을 만들고(이미 있으면 비밀번호를 바꿈) 그 비밀번호로 로그인합니다. 8자 이상.">
              <input
                type="text"
                className="field"
                autoComplete="off"
                spellCheck={false}
                aria-label="Temporary password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </Field>
            <Button type="submit" className="w-full">
              {form.password ? 'Create account' : 'Send invite'}
            </Button>
            <p className="text-xs text-muted">
              {form.password
                ? 'No e-mail is sent. Give the person this password; they can change it in Settings.'
                : 'The invitee gets an e-mail link; their account is created with this role when they open it.'}
            </p>
          </form>
        </Card>
      </div>

      <div className="mt-4">
        <AdminAi profiles={profiles.data ?? []} />
      </div>

      <div className="mt-4">
        <AdminGalaxyAi />
      </div>

      <div className="mt-4">
        <AdminChips />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <AdminTeams />
        <AdminBackup />
      </div>

      {pwFor && (
        <Modal title="비밀번호 설정" onClose={() => setPwFor(null)}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              void setPassword(pwFor)
            }}
          >
            <p className="text-sm">
              <strong>{pwFor.name}</strong> ({pwFor.email})의 비밀번호를 바꿉니다. 메일은 보내지 않으니 직접 전달해 주세요. 본인은 설정에서 다시 바꿀 수 있습니다.
            </p>
            <Field label="임시 비밀번호" hint="8자 이상">
              <input
                type="text"
                className="field"
                autoComplete="off"
                spellCheck={false}
                autoFocus
                aria-label="New temporary password"
                value={pwValue}
                onChange={(e) => setPwValue(e.target.value)}
              />
            </Field>
            <ErrorNote error={error} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="neutral" onClick={() => setPwFor(null)}>
                취소
              </Button>
              <Button type="submit">저장</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
