import { Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, Card, ErrorNote, Field, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { DEFAULT_LEAVE_HOURS } from '../../domain/aggregate'
import { orgRows } from '../../domain/org'
import { WEEKDAY_SHORT, monthGrid } from '../../domain/time'
import type { LeaveRequest, LeaveType } from '../../domain/types'
import { useAsync } from '../../lib/hooks'
import { useT } from '../../lib/i18n'
import { personColor } from './colors'
import { usePersonOrder } from './PersonColor'
import { TeamPicker } from './TeamSheets'
import { useTimesheets } from './TimesheetsLayout'
import { useColorPrefs } from './useColorPrefs'
import { GROUP_TIMESHEET } from '../../lib/features'

export const LEAVE_LABEL: Record<LeaveType, string> = {
  annual: 'Annual leave',
  half_am: 'Half-day AM',
  half_pm: 'Half-day PM',
  sick: 'Sick leave',
  company: 'Company leave',
  biz_trip: 'Business trip',
  parental: 'Parental leave',
  gemba_walk: 'Gemba walk',
}
const LEAVE_COLOR: Record<LeaveType, string> = {
  annual: 'bg-primary text-white',
  half_am: 'bg-sage text-primary',
  half_pm: 'bg-sage text-primary',
  sick: 'bg-cat-meeting',
  company: 'bg-[#d9d9d9]',
  biz_trip: 'bg-cat-general',
  parental: 'bg-[#fbcfe8]',
  gemba_walk: 'bg-[#fde68a]',
}

/**
 * Leave: your month with your leave, and (2026-11-29) the leave of the teammates you check — everyone's
 * leave is open to all (type, dates, hours, and since 0031 its reason).
 */
export function LeavePage() {
  const tr = useT()
  const { store } = useStore()
  const user = useUser()
  const { date, engineer, setDate, profiles } = useTimesheets()
  const { prefs, update } = useColorPrefs()
  const order = usePersonOrder()
  const canEdit = engineer.id === user.id || user.role === 'admin'
  const grid = monthGrid(date)
  const month = date.slice(0, 7)

  // everyone but the person whose leave this is, in Org Chart order
  const people = useMemo(() => {
    const list = orgRows(profiles).filter((r) => r.person.id !== engineer.id)
    const top = Math.min(...list.map((r) => r.depth))
    return list.map((r) => ({ ...r, depth: r.depth - top }))
  }, [profiles, engineer.id])
  const shown = prefs.leaveTeam.filter((id) => people.some((r) => r.person.id === id))
  const setShown = (ids: string[]) => void update((p) => ({ ...p, leaveTeam: ids }))
  const nameOf = (id: string) => profiles.find((p) => p.id === id)?.name ?? ''

  const q = useAsync(() => store.listTeamLeave([engineer.id, ...shown], grid[0], grid[41]), [store, engineer.id, grid[0], shown.join(',')])
  const [form, setForm] = useState({ leave_type: 'annual' as LeaveType, start_date: date, end_date: date, hours_per_day: 8, note: '' })
  const [error, setError] = useState<Error | null>(null)

  async function submit() {
    try {
      await store.addLeave({ ...form, user_id: engineer.id })
      setError(null)
      q.reload()
    } catch (e) {
      setError(e as Error)
    }
  }

  async function remove(id: string) {
    try {
      await store.deleteLeave(id)
      q.reload()
    } catch (e) {
      setError(e as Error)
    }
  }

  const leaves = q.data ?? []
  const mine = (l: LeaveRequest) => l.user_id === engineer.id
  const chip = (l: LeaveRequest) =>
    mine(l) ? (
      <div key={l.id} className={cx('mt-1 truncate rounded-chip px-2 text-[11px] font-semibold', LEAVE_COLOR[l.leave_type])} title={[LEAVE_LABEL[l.leave_type], l.note].filter(Boolean).join(' · ')} data-testid="leave-chip" data-person={l.user_id}>
        {LEAVE_LABEL[l.leave_type]}
      </div>
    ) : (
      <div
        key={l.id}
        className="mt-1 flex items-center gap-1 truncate rounded-chip border border-black/10 bg-white/90 px-1.5 text-[11px] font-semibold"
        title={[nameOf(l.user_id), LEAVE_LABEL[l.leave_type], l.note].filter(Boolean).join(' · ')}
        data-testid="leave-chip"
        data-person={l.user_id}
      >
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: personColor(l.user_id, prefs, order) }} />
        <span className="truncate">
          {nameOf(l.user_id)} · {LEAVE_LABEL[l.leave_type]}
        </span>
      </div>
    )

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Card title={new Date(`${month}-01T00:00:00Z`).toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })}>
        <div className="grid grid-cols-7 gap-1 text-sm">
          {WEEKDAY_SHORT.map((d) => (
            <div key={d} className="rounded-chip bg-sage-light py-1 text-center font-semibold">
              {d}
            </div>
          ))}
          {grid.map((d) => {
            const dayLeaves = leaves.filter((l) => d >= l.start_date && d <= l.end_date)
            return (
              <button
                key={d}
                onClick={() => setDate(d)}
                className={cx('min-h-20 min-w-0 rounded-chip border border-line p-1 text-left align-top', d.slice(0, 7) !== month && 'opacity-40', d === date && 'ring-2 ring-primary')}
              >
                <div className="text-xs font-semibold">{Number(d.slice(8))}</div>
                {/* yours first, then the checked people in check order */}
                {[...dayLeaves.filter(mine), ...shown.flatMap((id) => dayLeaves.filter((l) => l.user_id === id))].map(chip)}
              </button>
            )
          })}
        </div>
      </Card>

      <div className="flex flex-col gap-4">
        <Card title={tr('Request leave')}>
          <div className="space-y-3">
            <Field label="Type">
              <select
                className="field"
                value={form.leave_type}
                disabled={!canEdit}
                onChange={(e) => {
                  const t = e.target.value as LeaveType
                  setForm({ ...form, leave_type: t, hours_per_day: DEFAULT_LEAVE_HOURS[t] })
                }}
              >
                {Object.entries(LEAVE_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="From">
                <input type="date" className="field" value={form.start_date} disabled={!canEdit} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
              </Field>
              <Field label="To">
                <input type="date" className="field" value={form.end_date} disabled={!canEdit} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
              </Field>
            </div>
            <Field label="Hours per day">
              <input type="number" step="0.5" min="0.5" max="24" className="field" value={form.hours_per_day} disabled={!canEdit} onChange={(e) => setForm({ ...form, hours_per_day: Number(e.target.value) })} />
            </Field>
            <Field label="Note">
              <input className="field" value={form.note} disabled={!canEdit} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="사유 (선택) · 모두에게 보입니다" />
            </Field>
            <ErrorNote error={error ?? q.error} />
            <Button className="w-full" onClick={() => void submit()} disabled={!canEdit}>
              Submit
            </Button>
            <p className="text-xs text-muted">
              Weekdays only.{GROUP_TIMESHEET && <> Fills “00.Timelog--Leave” (company leave / business trip go to their own rows) in the group timesheet.</>} 휴가 종류 · 날짜 · 사유는 모두에게
              보입니다.
            </p>
          </div>
        </Card>

        <Card title="팀원 휴가">
          <p className="mb-2 text-xs text-muted">체크한 사람의 휴가가 달력에 함께 나옵니다 (Home의 휴가 위젯도 같은 사람) · 끌어서 순서 바꾸기</p>
          {people.length ? <TeamPicker people={people} checked={shown} onChange={setShown} /> : <p className="text-sm text-muted">다른 사람이 없습니다.</p>}
        </Card>

        <Card title={tr('This month')}>
          <ul className="space-y-2 text-sm">
            {leaves.length === 0 && <li className="text-muted">{tr('No leave.')}</li>}
            {leaves.map((l) => (
              <li key={l.id} className="flex items-center gap-2" data-testid="leave-item" data-person={l.user_id}>
                <span className="min-w-0 flex-1">
                  {!mine(l) && <span className="text-muted">{nameOf(l.user_id)} · </span>}
                  <strong>{LEAVE_LABEL[l.leave_type]}</strong> · {l.start_date.slice(5)}
                  {l.end_date !== l.start_date && `–${l.end_date.slice(5)}`} · {l.hours_per_day}h/day
                </span>
                {canEdit && mine(l) && (
                  <button aria-label="Delete leave" className="rounded-control p-1 text-muted hover:bg-sage-light" onClick={() => void remove(l.id)}>
                    <Trash2 size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  )
}
