import { Bell, Clock, FlaskConical, ImagePlus, KeyRound, Layers, RefreshCw, UserRound, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { BACKGROUND_CHANGED } from '../components/BackgroundLayer'
import { ColorMenu, Swatch } from '../components/ColorMenu'
import { FlowCanvas } from '../components/FlowCanvas'
import { PageTitle } from '../components/Shell'
import { TimeRangePicker } from '../components/TimeRangePicker'
import { askConfirm, confirmThen } from '../components/confirm'
import { Button, Card, ErrorNote, Field, Modal, TONE, cx } from '../components/ui'
import { LocalStore } from '../data/localStore'
import { useStore, useUser } from '../data/StoreContext'
import { usePreferences } from '../data/usePreferences'
import { FLOW_SPEEDS, type BackgroundMode, type Prefs, type ReminderMode, type UiStyle } from '../data/preferences'
import { passwordProblem, type PasswordProblem } from '../domain/password'
import { isSelectable, sortProjects } from '../domain/projects'
import { todayLocal } from '../domain/time'
import { ROLES } from '../domain/roles'
import type { Profile, Role } from '../domain/types'
import { crossSeconds } from '../lib/flowGradient'
import { compressImage } from '../lib/files'
import { showDesktopNotification } from '../lib/desktopNotify'
import { ensurePush, type PushState } from '../lib/push'
import { SHOW_REMINDER_TOAST } from '../components/ReminderToast'
import { AUTH_LINK } from '../lib/authLink'
import { LANG_CHOICES, useT } from '../lib/i18n'
import { supportsRefraction } from '../lib/liquidGlass'
import { PANEL_OPACITY_DEFAULT, PANEL_OPACITY_MIN, applyPanelOpacity } from '../lib/panelOpacity'
import { useAsync } from '../lib/hooks'
import { NONWORK_KEY, categoryColor } from './timesheets/colors'
import { GroupColorControl } from './timesheets/GroupColor'
import { KIND_LABEL, displayName } from './timesheets/projectUi'
import { useColorPrefs } from './timesheets/useColorPrefs'

type ProfileForm = Pick<
  Profile,
  'name' | 'engineer_code' | 'timezone' | 'work_start' | 'work_end' | 'lunch_start' | 'lunch_end' | 'daily_target_hours' | 'template_style'
>

export function Settings() {
  const tr = useT()
  const { store, refreshUser } = useStore()
  const user = useUser()
  const [form, setForm] = useState<ProfileForm>(user)
  const [saved, setSaved] = useState('')
  const [error, setError] = useState<Error | null>(null)


  const set = <K extends keyof ProfileForm>(k: K, v: ProfileForm[K]) => setForm({ ...form, [k]: v })

  async function saveProfile() {
    try {
      if (!/^\d{2}:\d{2}$/.test(form.work_start) || !/^\d{2}:\d{2}$/.test(form.work_end)) throw new Error('Use HH:MM for work hours')
      await store.updateProfile(user.id, form)
      await refreshUser()
      setSaved('Profile saved')
      setError(null)
    } catch (e) {
      setError(e as Error)
    }
  }

  /** closing the Profile or Work hours popup drops unsaved edits (both popups share one form) */
  const resetForm = () => {
    setForm(user)
    setSaved('')
    setError(null)
  }
  const saveRow = (
    <div className="mt-4 space-y-2">
      <ErrorNote error={error} />
      {saved && <p className="rounded-control bg-sage px-4 py-2 text-sm font-semibold text-primary" role="status">{saved}</p>}
      <Button onClick={() => void saveProfile()}>Save profile</Button>
    </div>
  )

  return (
    <div>
      <PageTitle>{tr('Settings')}</PageTitle>
      {/* 2026-12-14: each card is a small tile (Home's old 0.5 × 1) with its current values; press it for the card */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-8" data-testid="settings-tiles">
        <SettingsTile id="profile" title="Profile" icon={<UserRound size={15} />} summary={[user.name, user.engineer_code, user.email]} onClose={resetForm}>
          <div className="space-y-3">
            <Field label="E-mail">
              <input className="field" value={user.email} disabled />
            </Field>
            <Field label="Name">
              <input className="field" value={form.name} onChange={(e) => set('name', e.target.value)} />
            </Field>
            <Field label="Engineer code" hint="Matches your column header in the group timesheet">
              <input className="field" value={form.engineer_code} onChange={(e) => set('engineer_code', e.target.value)} />
            </Field>
            <Field label="Time zone">
              <input className="field" value={form.timezone} onChange={(e) => set('timezone', e.target.value)} />
            </Field>
          </div>
          {saveRow}
        </SettingsTile>

        <SettingsTile
          id="hours"
          title="Work hours"
          icon={<Clock size={15} />}
          summary={[`${user.work_start} → ${user.work_end}`, `점심 ${user.lunch_start}–${user.lunch_end}`, `목표 ${user.daily_target_hours}h`]}
          onClose={resetForm}
        >
          <div className="space-y-3">
            <Field label="Default start → end" hint="New days start with these hours; each day can be changed in the Daily Log.">
              <TimeRangePicker
                start={form.work_start}
                end={form.work_end}
                targetHours={form.daily_target_hours}
                lunchStart={form.lunch_start}
                lunchEnd={form.lunch_end}
                onChange={(r) => setForm({ ...form, work_start: r.start, work_end: r.end })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Lunch start">
                <input type="time" step="1800" className="field" value={form.lunch_start} onChange={(e) => set('lunch_start', e.target.value)} />
              </Field>
              <Field label="Lunch end">
                <input type="time" step="1800" className="field" value={form.lunch_end} onChange={(e) => set('lunch_end', e.target.value)} />
              </Field>
            </div>
            <Field label="Daily target (h)">
              <input type="number" step="0.5" className="field" value={form.daily_target_hours} onChange={(e) => set('daily_target_hours', Number(e.target.value))} />
            </Field>
            <Field label="Excel template style" hint="Template download arrives in phase 2">
              <select className="field" value={form.template_style} onChange={(e) => set('template_style', e.target.value as Profile['template_style'])}>
                <option value="compact">Compact</option>
                <option value="detailed">Detailed</option>
                <option value="project_first">Project-first</option>
              </select>
            </Field>
          </div>
          {saveRow}
        </SettingsTile>
        {store.mode === 'supabase' && <PasswordCard />}
        <NotificationsCard />
        <UiStyleCard />
        <BackgroundCard />
        {user.role === 'admin' && <TestDataCard />}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {/* demo only (2026-11-30: the "Mode: Supabase" line is gone — nothing to do with it) */}
        {store.mode === 'demo' && (
          <Card title="Data">
            <p className="text-sm">
              Mode: <strong>Demo (this browser only)</strong>
            </p>
            {/* preview what an L1–L3 user sees (with Supabase, admins set levels in Admin) */}
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-semibold text-muted">데모: 등급 바꿔 보기</span>
              <select
                aria-label="Demo role"
                className="field"
                value={user.role}
                onChange={async (e) => {
                  if (!(store instanceof LocalStore)) return
                  await store.setDemoRole(e.target.value as Role)
                  await refreshUser()
                }}
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label} — {r.desc}
                  </option>
                ))}
              </select>
            </label>
            <Button
              variant="outline"
              className="mt-3"
              onClick={() =>
                void askConfirm({ title: 'Delete all demo data in this browser?', confirm: 'Reset' }).then((ok) => {
                  if (!ok) return
                  LocalStore.reset()
                  window.location.reload()
                })
              }
            >
              Reset demo data
            </Button>
          </Card>
        )}
        <CategoryColorsCard />
      </div>
    </div>
  )
}

/** 2026-12-14: a settings card as a small tile (Home's old 0.5 × 1 — one column of eight, one row):
 * the title and the current values; pressing it opens the whole card as a popup. */
function SettingsTile({
  id,
  title,
  icon,
  summary,
  children,
  startOpen = false,
  wide,
  onClose,
}: {
  id: string
  title: string
  icon: ReactNode
  summary: (string | false | null | undefined)[]
  children: ReactNode
  startOpen?: boolean
  wide?: boolean
  onClose?: () => void
}) {
  const [open, setOpen] = useState(startOpen)
  return (
    <>
      <button
        type="button"
        data-testid={`settings-tile-${id}`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="glass flex h-[9.5rem] min-w-0 flex-col rounded-card p-3.5 text-left transition-transform hover:-translate-y-0.5"
      >
        <span className="flex min-w-0 items-center gap-1.5 font-display text-sm font-bold">
          <span className="shrink-0 text-primary">{icon}</span>
          <span className="truncate">{title}</span>
        </span>
        <span className="mt-2 flex min-w-0 flex-1 flex-col gap-0.5 overflow-hidden text-xs font-medium" data-testid="settings-tile-summary">
          {summary.filter(Boolean).map((s, i) => (
            <span key={i} className="truncate" title={s as string}>
              {s}
            </span>
          ))}
        </span>
        <span className="text-[11px] font-light text-muted">눌러서 바꾸기</span>
      </button>
      {open && (
        <Modal
          title={title}
          wide={wide}
          onClose={() => {
            setOpen(false)
            onClose?.()
          }}
        >
          {children}
        </Modal>
      )}
    </>
  )
}

/** Personal colors for every category (Daily Log rows, dropdowns, Today) and the saved palette. */
function CategoryColorsCard() {
  const { store } = useStore()
  const projectsQ = useAsync(() => store.listProjects(), [store])
  const colors = useColorPrefs()
  const [open, setOpen] = useState<{ key: string; name: string; anchor: DOMRect } | null>(null)
  const active = sortProjects((projectsQ.data ?? []).filter(isSelectable))
  const groups = [
    ...(['project', 'timelog', 'local_section'] as const).map((kind) => ({
      title: KIND_LABEL[kind],
      major: true,
      items: active.filter((p) => p.kind === kind).map((p) => ({ key: p.id, name: displayName(p), color: categoryColor('work', p, colors.prefs) })),
    })),
    { title: 'Non-work', major: false, items: [{ key: NONWORK_KEY, name: 'Non-work 기본 색 (항목 색은 Projects → Mapping)', color: categoryColor('nonwork', undefined, colors.prefs) }] },
  ].filter((g) => g.items.length)

  return (
    <Card title="카테고리 색상" className="lg:col-span-3">
      <p className="mb-3 text-sm text-muted">Daily Log의 행·드롭다운·Today에 쓰이는 색입니다. 나에게만 적용됩니다. 그리드에서 카테고리 칸을 고른 뒤 ● 를 눌러도 바꿀 수 있습니다.</p>
      <ErrorNote error={colors.error ?? projectsQ.error} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {groups.map((g) => (
          <div key={g.title} className="min-w-0">
            {g.major ? (
              <h3 className="mb-1 flex flex-wrap items-center gap-2 text-xs font-semibold uppercase text-muted">
                <GroupColorControl label={g.title} items={g.items} colors={colors}>
                  <span>{g.title}</span>
                </GroupColorControl>
              </h3>
            ) : (
              <h3 className="mb-1 text-xs font-semibold uppercase text-muted">{g.title}</h3>
            )}
            <ul>
              {g.items.map((it) => (
                <li key={it.key} className="flex items-center gap-2 py-1 text-sm">
                  <span onClick={(e) => setOpen({ key: it.key, name: it.name, anchor: (e.target as HTMLElement).getBoundingClientRect() })}>
                    <Swatch color={it.color} label={`Color of ${it.name}`} />
                  </span>
                  <span className="min-w-0 flex-1 truncate" title={it.name}>
                    {it.name}
                  </span>
                  {colors.isCustom(it.key) && <span className="shrink-0 text-[11px] text-muted">사용자 지정</span>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {open && (
        <ColorMenu
          key={open.key}
          anchor={open.anchor}
          title={open.name}
          note="그룹 프로젝트 이름은 마스터 시트에서 관리되어 여기서는 색만 바꿀 수 있습니다."
          value={groups.flatMap((g) => g.items).find((it) => it.key === open.key)?.color ?? '#A3A3A3'}
          isCustom={colors.isCustom(open.key)}
          saved={colors.prefs.palette}
          onPick={(hex) => void colors.setCategoryColor(open.key, hex)}
          onSave={(hex) => void colors.savePreset(hex)}
          onRemoveSaved={(hex) => void colors.removePreset(hex)}
          onClose={() => setOpen(null)}
        />
      )}
      <h3 className="mb-1 mt-4 text-xs font-semibold uppercase text-muted">내 색상 프리셋</h3>
      {colors.prefs.palette.length === 0 ? (
        <p className="text-sm text-muted">색상 선택 창에서 “프리셋에 저장”을 누르면 여기에 보관됩니다.</p>
      ) : (
        <ul className="flex flex-wrap gap-2" data-testid="saved-palette">
          {colors.prefs.palette.map((c) => (
            <li key={c} className="flex items-center gap-1 rounded-chip border border-line py-0.5 pl-1 pr-2 font-mono text-xs">
              <span className="h-4 w-4 rounded-[4px] border border-black/15" style={{ backgroundColor: c }} />
              {c}
              <button aria-label={`Remove saved color ${c}`} className={cx('rounded-full', TONE.dangerText)} onClick={() => void colors.removePreset(c)}>
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

const PASSWORD_PROBLEM_KO: Record<PasswordProblem, string> = {
  'Password must be at least 8 characters': '비밀번호는 8자 이상이어야 합니다.',
  'The two passwords do not match': '두 칸의 비밀번호가 서로 다릅니다.',
}

/** Set or change the signed-in user's password (sign-in with e-mail + password). */
function PasswordCard() {
  const { store } = useStore()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // signed in with an e-mail link (invite, forgotten password): ask for a password right here
  const [fromLink, setFromLink] = useState(AUTH_LINK.signedIn)

  async function save() {
    setMsg('')
    const problem = passwordProblem(password, confirm)
    if (problem) return setError(PASSWORD_PROBLEM_KO[problem])
    setBusy(true)
    try {
      await store.changePassword(password)
      setPassword('')
      setConfirm('')
      setError(null)
      setFromLink(false)
      setMsg('저장했습니다. 다음부터 이메일과 이 비밀번호로 로그인할 수 있습니다.')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <SettingsTile
      id="password"
      title="비밀번호"
      icon={<KeyRound size={15} />}
      summary={fromLink ? ['메일 링크로 로그인함', '비밀번호를 정해 주세요'] : ['이메일 + 비밀번호 로그인', '새 비밀번호 정하기']}
      startOpen={AUTH_LINK.signedIn}
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        {fromLink && (
          <p className="rounded-control bg-accent-soft px-3 py-2 text-sm font-semibold" role="status" data-testid="set-password-prompt">
            메일 링크로 로그인했습니다. 여기서 비밀번호를 정해 두면 다음부터 메일 없이 이메일과 비밀번호로 로그인합니다.
          </p>
        )}
        <Field label="새 비밀번호" hint="8자 이상">
          <input
            type="password"
            className="field"
            autoComplete="new-password"
            aria-label="New password"
            autoFocus={fromLink}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Field label="한 번 더 입력">
          <input type="password" className="field" autoComplete="new-password" aria-label="Confirm new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        <ErrorNote error={error} />
        {msg && <p className="rounded-control bg-sage px-3 py-2 text-sm font-semibold text-primary" role="status">{msg}</p>}
        <Button type="submit" variant="outline" disabled={busy}>
          비밀번호 저장
        </Button>
        <p className="text-xs text-muted">관리자에게 받은 임시 비밀번호도 여기서 바꾸세요. 비밀번호를 잊으면 로그인 화면의 "Forgot password?"로 메일 링크를 받아 들어온 뒤 다시 정하면 됩니다.</p>
      </form>
    </SettingsTile>
  )
}

/** Admins only: show the test accounts (@teamembedded.test) in people lists; everyone else never sees them. */
function TestDataCard() {
  const { prefs, update, error } = usePreferences()
  return (
    <SettingsTile id="testdata" title="테스트 데이터" icon={<FlaskConical size={15} />} summary={[prefs.showTestData ? '테스트 계정 보기 켜짐' : '테스트 계정 숨김', '관리자만']}>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" aria-label="Show test data" checked={prefs.showTestData} onChange={(e) => void update((p) => ({ ...p, showTestData: e.target.checked }))} />
        테스트 데이터 보기
      </label>
      <p className="mt-2 text-xs text-muted">
        이메일이 <code>@teamembedded.test</code>인 테스트 계정을 팀원 줄·조직도·사람 고르기에 보여 줍니다. 일반 직원에게는 항상 숨겨지고, 테스트 계정끼리는 서로 보입니다. 관리자 화면의 계정 목록에는 늘 보입니다.
      </p>
      <ErrorNote error={error} />
    </SettingsTile>
  )
}

/** 30-minute browser reminders (A4). */
function NotificationsCard() {
  const { store } = useStore()
  const { prefs, update, error } = usePreferences()
  const supported = typeof Notification !== 'undefined'
  const [permission, setPermission] = useState<string>(supported ? Notification.permission : 'unsupported')
  const [msg, setMsg] = useState('')
  /** the server's push for this browser (2026-11-30) */
  const [push, setPush] = useState<PushState | null>(null)
  const [pushMsg, setPushMsg] = useState('')
  const serverPush = store.mode === 'supabase' && prefs.reminder !== 'off'
  useEffect(() => {
    if (serverPush && permission === 'granted') void ensurePush(store).then(setPush)
  }, [serverPush, permission, store])

  async function reconnect() {
    setPushMsg('')
    setPush(null)
    setPush(await ensurePush(store, true))
  }
  async function testPush() {
    setPushMsg('보내는 중…')
    try {
      const r = await store.sendTestPush()
      setPushMsg(r.sent ? `서버 알림을 보냈습니다 (브라우저 ${r.sent}개${r.failed ? `, 실패 ${r.failed}개: ${r.errors.join(' / ')}` : ''}). 몇 초 안에 화면 구석에 떠야 합니다.` : `보내지 못했습니다: ${r.errors.join(' / ')}`)
    } catch (e) {
      setPushMsg((e as Error).message)
    }
  }

  /** off, or on with a style; turning it on asks the browser for notifications (the in-app popup works either way) */
  async function choose(mode: ReminderMode) {
    setMsg('')
    if (mode !== 'off' && supported && Notification.permission !== 'granted') {
      const p = await Notification.requestPermission()
      setPermission(p)
      if (p !== 'granted') setMsg('브라우저에서 알림이 차단되어 있어 앱 안의 창만 뜹니다. 주소창의 사이트 설정에서 알림을 허용해 주세요.')
    }
    await update((p) => ({ ...p, reminder: mode }))
  }

  const status = { granted: '허용됨', denied: '차단됨', default: '아직 묻지 않음', unsupported: '이 브라우저는 지원하지 않음' }[permission] ?? permission

  return (
    <SettingsTile
      id="notifications"
      title="알림"
      icon={<Bell size={15} />}
      summary={[
        prefs.reminder === 'off' ? '30분 알림 꺼짐' : '30분 알림 켜짐',
        prefs.reminder === 'input' && '직접 입력',
        prefs.reminder === 'doing' && 'Doing 카드로 기록',
        `권한 ${status}`,
      ]}
    >
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="checkbox" aria-label="30-minute reminders" checked={prefs.reminder !== 'off'} onChange={(e) => void choose(e.target.checked ? 'input' : 'off')} />
        30분마다 기록 알림
      </label>
      {prefs.reminder !== 'off' && (
        <label className="mt-2 block text-sm">
          <span className="mb-1 block font-semibold text-muted">방식</span>
          <select aria-label="Reminder style" className="field" value={prefs.reminder} onChange={(e) => void choose(e.target.value as ReminderMode)}>
            <option value="input">직접 입력 — Project·Type·Task를 적는 창</option>
            <option value="doing">Doing 카드로 기록 — Daily Kanban의 Log Enable</option>
          </select>
        </label>
      )}
      <p className="mt-2 text-xs text-muted">매시 정각·30분에, 방금 끝난 30분이 비어 있으면 알려 드립니다. 평일 근무시간에만, 점심은 제외합니다.</p>
      <p className="mt-1 text-xs text-muted">
        <strong>직접 입력</strong>: 화면 오른쪽 아래 입력 창에서 바로 기록하거나 <strong>이전 업무 계속</strong>으로 빈 칸을 채웁니다. <strong>Doing 카드로 기록</strong>: Doing 카드를 한 번에 기록하거나 고쳐 적습니다(Daily Kanban의 Log Enable과 같은 설정).
      </p>
      <p className="mt-1 text-xs text-muted">브라우저 권한이 허용되어 있으면 방금 끝난 30분이 비어 있을 때마다 <strong>PC 알림</strong>이 화면 구석에 떠서 누르거나 닫을 때까지 남고, 누르면 TeamEmbedded 창이 앞으로 나옵니다. 앱을 보고 있으면 앱 안 입력 창도 함께 뜨고, 거기서 답하면 PC 알림도 닫힙니다.</p>
      {permission === 'denied' && (
        <p className="mt-1 text-xs text-[#9a3a0e]" data-testid="notification-denied-help">
          알림이 차단되어 있습니다: 주소창 왼쪽 자물쇠(사이트 정보) → 알림 → 허용, 그리고 Windows 설정 → 시스템 → 알림에서 Chrome · Edge 알림이 켜져 있는지 확인해 주세요.
        </p>
      )}
      <p className="mt-2 text-sm">
        브라우저 권한: <strong data-testid="notification-permission">{status}</strong>
      </p>
      {serverPush && permission === 'granted' && (
        <div className="mt-2 rounded-control bg-white/60 px-3 py-2" data-testid="server-push">
          <p className="text-sm">
            서버 알림:{' '}
            <strong data-testid="server-push-state">{!push ? '확인 중…' : push.state === 'on' ? '켜짐 (이 브라우저)' : push.state === 'off' ? '꺼짐' : '연결 안 됨'}</strong>
          </p>
          <p className="text-xs text-muted">
            {push?.state === 'off'
              ? push.reason
              : push?.state === 'error'
                ? `${push.message} — 회사 네트워크가 브라우저 알림 서버를 막으면 연결되지 않습니다. 그때는 TeamEmbedded 탭을 열어 두면 앱이 알립니다.`
                : 'TeamEmbedded 탭이 잠들거나 닫혀 있어도, 브라우저가 켜져 있으면 서버가 정각 · 30분에 알림을 보냅니다.'}
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            <Button variant="outline" className="!px-2.5 !py-1 text-xs" onClick={() => void reconnect()}>
              다시 연결
            </Button>
            {push?.state === 'on' && (
              <Button variant="outline" className="!px-2.5 !py-1 text-xs" onClick={() => void testPush()}>
                서버 알림 시험
              </Button>
            )}
          </div>
          {pushMsg && (
            <p className="mt-1 text-xs" role="status">
              {pushMsg}
            </p>
          )}
        </div>
      )}
      <ErrorNote error={error ?? (msg || null)} />
      {prefs.reminder !== 'off' && (
        <Button variant="outline" className="mr-2 mt-2" onClick={() => window.dispatchEvent(new Event(SHOW_REMINDER_TOAST))}>
          입력 창 띄워 보기
        </Button>
      )}
      {supported && permission === 'granted' && (
        <Button variant="outline" className="mt-2" onClick={() => void showDesktopNotification('TeamEmbedded · 테스트 알림', { body: '알림이 정상적으로 동작합니다. 누르거나 닫을 때까지 남아 있습니다.', tag: 'te-notify-test', url: '/settings', sticky: true })}>
          테스트 알림
        </Button>
      )}
    </SettingsTile>
  )
}

/** Glass UI background: random gradient pattern or an uploaded photo (A8; Unsplash removed 2026-12-06). */
const UI_STYLES: { value: UiStyle; label: string; desc: string }[] = [
  { value: 'blur', label: '블러', desc: '뿌옇게 흐린 유리. 배경이 은은하게 비칩니다.' },
  { value: 'liquid', label: '리퀴드 글래스', desc: '맑은 유리. 배경이 그대로 비치고, 가장자리가 렌즈처럼 휘어 보입니다.' },
]

function UiStyleCard() {
  const { prefs, update, error } = usePreferences()
  return (
    <SettingsTile
      id="ui-style"
      title="화면 스타일"
      icon={<Layers size={15} />}
      summary={[UI_STYLES.find((o) => o.value === prefs.uiStyle)?.label, `패널 ${prefs.panelOpacity[prefs.uiStyle]}%`, LANG_CHOICES.find((l) => l.value === prefs.language)?.label]}
    >
      <ErrorNote error={error} />
      <div className="grid gap-2 sm:grid-cols-2">
        {UI_STYLES.map((o) => (
          <label
            key={o.value}
            className={`flex cursor-pointer flex-col gap-1 rounded-control border p-3 text-sm ${prefs.uiStyle === o.value ? 'border-primary bg-white/60' : 'border-white/60 bg-white/30'}`}
          >
            <span className="flex items-center gap-2 font-semibold">
              <input type="radio" name="ui-style" aria-label={o.label} checked={prefs.uiStyle === o.value} onChange={() => void update((p) => ({ ...p, uiStyle: o.value }))} />
              {o.label}
              {o.value === 'blur' && <span className="text-xs font-normal text-muted">(기본)</span>}
            </span>
            <span className="text-xs text-muted">{o.desc}</span>
          </label>
        ))}
      </div>
      {prefs.uiStyle === 'liquid' && !supportsRefraction() && (
        <p className="mt-2 text-xs text-muted">이 브라우저에서는 가장자리 휘어짐 없이 맑은 유리로만 보입니다. Chrome·Edge에서는 휘어짐까지 보입니다.</p>
      )}
      <PanelOpacitySlider
        key={prefs.uiStyle}
        style={prefs.uiStyle}
        value={prefs.panelOpacity[prefs.uiStyle]}
        onCommit={(style, v) => void update((p) => ({ ...p, panelOpacity: { ...p.panelOpacity, [style]: v } }))}
      />
      <h3 className="mb-1.5 mt-4 text-sm font-semibold text-muted">언어 · Language</h3>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Language">
        {LANG_CHOICES.map((l) => (
          <label
            key={l.value}
            className={`flex cursor-pointer flex-col gap-0.5 rounded-control border p-3 ${prefs.language === l.value ? 'border-primary bg-white/60' : 'border-white/60 bg-white/30'}`}
          >
            <span className="flex items-center gap-2 text-sm font-semibold">
              <input type="radio" name="language" aria-label={l.label} checked={prefs.language === l.value} onChange={() => void update((p) => ({ ...p, language: l.value }))} />
              {l.label}
            </span>
            <span className="text-xs text-muted">{l.desc}</span>
          </label>
        ))}
      </div>
    </SettingsTile>
  )
}

/** How much background shows through the panels, per UI style: previews live, saves when you stop dragging. */
function PanelOpacitySlider({ style, value, onCommit }: { style: UiStyle; value: number; onCommit: (style: UiStyle, v: number) => void }) {
  const [draft, setDraft] = useState(value)
  const pending = useRef<{ timer: number; value: number } | null>(null)
  const commit = useRef(onCommit)
  commit.current = onCommit
  const flush = () => {
    if (!pending.current) return
    window.clearTimeout(pending.current.timer)
    commit.current(style, pending.current.value)
    pending.current = null
  }
  useEffect(() => flush, []) // save a change still waiting when the slider unmounts (style switch, leaving Settings)
  const change = (v: number) => {
    setDraft(v)
    applyPanelOpacity(style, v)
    if (pending.current) window.clearTimeout(pending.current.timer)
    pending.current = { value: v, timer: window.setTimeout(flush, 400) }
  }
  const def = PANEL_OPACITY_DEFAULT[style]
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between text-sm font-semibold text-muted">
        <span>패널 불투명도 · {UI_STYLES.find((o) => o.value === style)?.label}</span>
        <span className="font-mono text-ink" data-testid="panel-opacity-value">
          {draft}%
        </span>
      </div>
      <input
        type="range"
        aria-label="Panel opacity"
        min={PANEL_OPACITY_MIN}
        max={100}
        step={1}
        value={draft}
        onChange={(e) => change(Number(e.target.value))}
        className="w-full accent-primary"
      />
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
        높을수록 배경이 덜 비칩니다 (기본 {def}%)
        {draft !== def && (
          <button type="button" className="underline hover:text-ink" onClick={() => change(def)}>
            기본값으로
          </button>
        )}
      </p>
    </div>
  )
}

function BackgroundCard() {
  const { store } = useStore()
  const user = useUser()
  const { prefs, update, error } = usePreferences()
  const [upload, setUpload] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<Error | null>(null)
  const mode = prefs.background.mode

  useEffect(() => {
    void store.getBackground(user.id).then(setUpload, () => setUpload(null))
  }, [store, user.id])

  const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const setBackground = (patch: Partial<Prefs['background']>) =>
    update((p) => ({ ...p, background: { ...p.background, ...patch } }))

  async function onFile(file: File) {
    setBusy(true)
    setErr(null)
    try {
      const data = await compressImage(file)
      await store.saveBackground(user.id, data)
      setUpload(data)
      await setBackground({ mode: 'upload' })
      window.dispatchEvent(new Event(BACKGROUND_CHANGED))
    } catch (e) {
      setErr(e as Error)
    } finally {
      setBusy(false)
    }
  }

  async function removeUpload() {
    try {
      await store.saveBackground(user.id, null)
      setUpload(null)
      if (mode === 'upload') await setBackground({ mode: 'gradient' })
      window.dispatchEvent(new Event(BACKGROUND_CHANGED))
    } catch (e) {
      setErr(e as Error)
    }
  }

  // called as a function, not <Option>: a component defined inside this one would remount its
  // children (and restart the live preview) on every render
  const Option = ({ value, label, children, disabled }: { value: BackgroundMode; label: string; children?: ReactNode; disabled?: boolean }) => (
    <div key={value} className={`rounded-control border p-3 ${mode === value ? 'border-primary bg-white/60' : 'border-white/60 bg-white/30'} ${disabled ? 'text-muted' : ''}`}>
      <label className="flex items-center gap-2 text-sm font-semibold">
        <input type="radio" name="background" aria-label={label} checked={mode === value} disabled={disabled} onChange={() => void setBackground({ mode: value })} />
        {label}
      </label>
      {children}
    </div>
  )

  return (
    <SettingsTile
      id="background"
      title="배경"
      icon={<ImagePlus size={15} />}
      wide
      summary={
        mode === 'upload'
          ? ['내 사진']
          : ['무작위 그라데이션', prefs.background.seed ? '고정된 패턴' : '매일 새로운 패턴', prefs.background.animate ? `흐르기 · ${FLOW_SPEEDS.find((x) => x.value === prefs.background.speed)?.label}` : '멈춤']
      }
    >
      <ErrorNote error={err ?? error} />
      <div className="grid gap-3 sm:grid-cols-2">
        {Option({
          value: 'gradient',
          label: '무작위 그라데이션 패턴',
          children: (
            <>
              {/* live preview: the same flowing gradient at the chosen speed */}
              <FlowCanvas
                testId="gradient-preview"
                className="mt-2 block h-20 w-full rounded-control border border-white/60"
                seed={prefs.background.seed ?? todayLocal()}
                speed={prefs.background.speed}
                animate={prefs.background.animate}
                scale={1}
              />
              <p className="mt-1 text-xs text-muted">{prefs.background.seed ? '고정된 패턴' : '매일 새로운 패턴'}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button variant="outline" className="!px-2.5 !py-1 text-xs" onClick={() => void setBackground({ mode: 'gradient', seed: Math.random().toString(36).slice(2, 10) })}>
                  <RefreshCw size={12} /> 다른 패턴
                </Button>
                {prefs.background.seed && (
                  <Button variant="ghost" className="!px-2.5 !py-1 text-xs" onClick={() => void setBackground({ seed: null })}>
                    매일 자동으로
                  </Button>
                )}
              </div>
              <label className="mt-3 flex items-center gap-2 text-xs font-semibold">
                <input type="checkbox" aria-label="Flowing gradient" checked={prefs.background.animate} onChange={(e) => void setBackground({ animate: e.target.checked })} />
                물결처럼 흐르기 (오른쪽 → 왼쪽)
              </label>
              {prefs.background.animate && (
                <div role="group" aria-label="Flow speed" className="mt-1.5 flex flex-wrap items-center gap-1 text-xs">
                  <span className="mr-1 whitespace-nowrap text-muted">속도</span>
                  {FLOW_SPEEDS.map((sp) => (
                    <button
                      key={sp.value}
                      aria-pressed={prefs.background.speed === sp.value}
                      className={`whitespace-nowrap rounded-chip px-2 py-0.5 ${prefs.background.speed === sp.value ? 'bg-primary text-white' : 'bg-black/5 hover:bg-black/10'}`}
                      onClick={() => void setBackground({ speed: sp.value })}
                    >
                      {sp.label} <span className="opacity-70">{crossSeconds(sp.value)}초</span>
                    </button>
                  ))}
                </div>
              )}
              {prefs.background.animate && (
                <p className="mt-1 text-xs text-muted" data-testid="flow-speed-hint">
                  물결이 오른쪽→왼쪽으로 화면을 지나가는 데 약 {crossSeconds(prefs.background.speed)}초 · 위 미리보기가 이 속도로 흐릅니다
                </p>
              )}
              {prefs.background.animate && reducedMotion && <p className="mt-1 text-xs text-muted">OS의 ‘동작 줄이기’가 켜져 있어 움직이지 않습니다.</p>}
            </>
          ),
        })}
        {Option({
          value: 'upload',
          label: '내 사진',
          disabled: !upload,
          children: (
            <>
              {upload && <img src={upload} alt="Uploaded background" className="mt-2 h-16 w-full rounded-control object-cover" />}
              <div className="mt-2 flex flex-wrap gap-1.5">
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-control border border-primary bg-white px-2.5 py-1 text-xs font-semibold text-primary hover:bg-sage-light">
                  <ImagePlus size={12} /> {busy ? '올리는 중…' : '사진 업로드'}
                  <input
                    type="file"
                    accept="image/*"
                    aria-label="Background photo"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      if (f) void onFile(f)
                    }}
                  />
                </label>
                {upload && (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => confirmThen({ title: '배경 사진을 삭제할까요?', message: '올린 사진이 지워지고 기본 배경으로 돌아갑니다.', confirm: '삭제' }, () => removeUpload())}
                  >
                    삭제
                  </Button>
                )}
              </div>
              <p className="mt-1 text-xs text-muted">긴 변 1920px로 줄여 저장합니다. 나에게만 보입니다.</p>
            </>
          ),
        })}
      </div>
    </SettingsTile>
  )
}
