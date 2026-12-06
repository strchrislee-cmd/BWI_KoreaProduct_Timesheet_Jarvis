import { useMemo, useState } from 'react'
import { Button, Card, ErrorNote, Field, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { DEFAULT_LEAVE_HOURS } from '../../domain/aggregate'
import { LEAVE_LABEL, canDeleteLeave, canSetLeaveFor, daysText, showsLeave, upcomingLeave } from '../../domain/leave'
import { orgRows } from '../../domain/org'
import { WEEKDAY_SHORT, addDays, monthGrid, todayLocal } from '../../domain/time'
import type { LeaveRequest, LeaveType } from '../../domain/types'
import { useAsync } from '../../lib/hooks'
import { useT } from '../../lib/i18n'
import { personColor } from './colors'
import { LEAVE_COLOR, LeaveCard } from './LeaveCard'
import { balanceDetail, useLeaveBalances } from './LeaveBalance'
import { usePersonOrder } from './PersonColor'
import { TeamPicker } from './TeamSheets'
import { useTimesheets } from './TimesheetsLayout'
import { useColorPrefs } from './useColorPrefs'
import { GROUP_TIMESHEET } from '../../lib/features'

/**
 * Calendar (Team → Leave until 2026-12-02): your month with your leave, and (2026-11-29) the leave of the teammates
 * you check — everyone's leave is open to all (type, dates, hours, and since 0031 its reason). Upcoming: the next
 * five that have not ended, as item cards. Person (2026-12-02, 0032): leave can be put in for anyone of the same Org
 * Chart team (any level; admins: anyone); it applies at once, the card shows who put it in, and the team gets a 새로운
 * 소식. The person, whoever put it in, or an admin may delete it. Admins are not on the team (2026-12-04): not in the
 * lists, and their leave is not shown.
 */
export function LeavePage() {
  const tr = useT()
  const { store } = useStore()
  const user = useUser()
  const { date, engineer, setDate, profiles } = useTimesheets()
  const { prefs, update } = useColorPrefs()
  const order = usePersonOrder()
  const grid = monthGrid(date)
  const month = date.slice(0, 7)

  // everyone but the person whose leave this is (and the admins), in Org Chart order
  const people = useMemo(() => {
    const list = orgRows(profiles).filter((r) => r.person.id !== engineer.id && showsLeave(r.person))
    const top = Math.min(...list.map((r) => r.depth))
    return list.map((r) => ({ ...r, depth: r.depth - top }))
  }, [profiles, engineer.id])
  const shown = prefs.leaveTeam.filter((id) => people.some((r) => r.person.id === id))
  const setShown = (ids: string[]) => void update((p) => ({ ...p, leaveTeam: ids }))
  const nameOf = (id: string) => profiles.find((p) => p.id === id)?.name ?? ''
  // whose leave is read: the page's person unless an admin, then the checked people
  const ids = [...(showsLeave(engineer.id === user.id ? user : profiles.find((p) => p.id === engineer.id)) ? [engineer.id] : []), ...shown]

  const q = useAsync(() => store.listTeamLeave(ids, grid[0], grid[41]), [store, grid[0], ids.join(',')])
  // Upcoming: from today (not the page's date), far enough ahead for the next five
  const today = todayLocal()
  const ahead = useAsync(() => store.listTeamLeave(ids, today, addDays(today, 730)), [store, today, ids.join(',')])
  // 잔여휴가 (0036): what the Org Chart says, minus the Annual leave / half days / Company leave put in after that day
  const balances = useLeaveBalances(ids)
  const [form, setForm] = useState({ leave_type: 'annual' as LeaveType, start_date: date, end_date: date, hours_per_day: 8, note: '' })
  const [error, setError] = useState<Error | null>(null)
  // whose leave the form puts in: me, then the people of my team (everyone for an admin); never an admin
  const settable = useMemo(() => [user, ...orgRows(profiles).map((r) => r.person).filter((p) => p.id !== user.id && canSetLeaveFor(user, p))].filter(showsLeave), [user, profiles])
  const [whoPick, setWho] = useState('')
  const who = settable.some((p) => p.id === whoPick) ? whoPick : settable.some((p) => p.id === engineer.id) ? engineer.id : (settable[0]?.id ?? user.id)

  async function submit() {
    try {
      await store.addLeave({ ...form, user_id: who })
      // so what was just put in shows: check that person on the calendar
      if (who !== engineer.id && !shown.includes(who)) setShown([...shown, who])
      setError(null)
      q.reload()
      ahead.reload()
      balances.reload()
    } catch (e) {
      setError(e as Error)
    }
  }

  async function remove(id: string) {
    try {
      await store.deleteLeave(id)
      q.reload()
      ahead.reload()
      balances.reload()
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
        <Card title={tr('Request calendar')}>
          <div className="space-y-3">
            <Field label="Person">
              <select className="field" value={who} aria-label="Person" onChange={(e) => setWho(e.target.value)}>
                {settable.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id === user.id ? `나-${p.name}` : p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Type">
              <select
                className="field"
                value={form.leave_type}
               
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
                <input type="date" className="field" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
              </Field>
              <Field label="To">
                <input type="date" className="field" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
              </Field>
            </div>
            <Field label="Hours per day">
              <input type="number" step="0.5" min="0.5" max="24" className="field" value={form.hours_per_day} onChange={(e) => setForm({ ...form, hours_per_day: Number(e.target.value) })} />
            </Field>
            <Field label="Note">
              <input className="field" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="사유 (선택) · 모두에게 보입니다" />
            </Field>
            <ErrorNote error={error ?? q.error} />
            <Button className="w-full" onClick={() => void submit()}>
              Submit
            </Button>
            {who !== user.id && <p className="text-xs font-semibold text-primary">{settable.find((p) => p.id === who)?.name}의 일정으로 바로 들어갑니다 · 카드에 '등록: {user.name}' · 팀의 새로운 소식(업무)에 남습니다</p>}
            <p className="text-xs text-muted">
              일수는 주말 포함 모든 날을 셉니다.{GROUP_TIMESHEET && <> Fills “00.Timelog--Leave” on weekdays (company leave / business trip go to their own rows) in the group timesheet.</>} 휴가 종류 · 날짜 · 사유는
              모두에게 보입니다. 관리자는 팀이 아니라서 목록 · 달력에 나오지 않습니다.
            </p>
          </div>
        </Card>

        <Card title="잔여휴가">
          <p className="mb-2 text-xs text-muted">Org Chart에서 관리자 · L3가 넣은 기준일의 남은 일수(또는 입사일로 계산한 올해 연차)에서, 그 뒤에 넣은 Annual leave · 반차 · Company leave(회사 지정일)(평일)를 뺀 값입니다.</p>
          {!ids.length ? (
            <p className="text-sm text-muted">보여 줄 사람이 없습니다.</p>
          ) : balances.error ? (
            <ErrorNote error={balances.error} />
          ) : !balances.data ? (
            <p className="text-sm text-muted">…</p>
          ) : (
            <ul className="space-y-1">
              {ids.map((id) => {
                const row = balances.data?.rows.get(id)
                return (
                  <li key={id} className="rounded-control bg-white/70 px-2.5 py-1.5 text-sm" data-testid="leave-balance-row" data-person={id}>
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: personColor(id, prefs, order) }} />
                      <span className="min-w-0 flex-1 truncate font-semibold">{id === user.id ? user.name : nameOf(id)}</span>
                      {row ? (
                        <b className={cx('whitespace-nowrap', row.remaining < 0 ? 'text-red-700' : 'text-primary')} data-testid="leave-balance-days">
                          {daysText(row.remaining)}
                        </b>
                      ) : (
                        <span className="text-xs text-muted" data-testid="leave-balance-days">
                          미입력
                        </span>
                      )}
                    </div>
                    {row && <p className="truncate pl-4 text-xs text-muted">{balanceDetail(row)}</p>}
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <Card title="팀원 휴가">
          <p className="mb-2 text-xs text-muted">체크한 사람의 휴가가 달력에 함께 나옵니다 (Home의 휴가 & 회사 지정일 위젯도 같은 사람) · 끌어서 순서 바꾸기</p>
          {people.length ? <TeamPicker people={people} checked={shown} onChange={setShown} /> : <p className="text-sm text-muted">다른 사람이 없습니다.</p>}
        </Card>

        <Card title={tr('Upcoming')}>
          {(() => {
            const next = upcomingLeave(ahead.data ?? [], today)
            if (!ahead.data) return ahead.error ? <ErrorNote error={ahead.error} /> : <p className="text-sm text-muted">…</p>
            if (next.length === 0) return <p className="text-sm text-muted">{tr('No upcoming.')}</p>
            return (
              <ul className="space-y-1.5">
                {next.map((l) => (
                  <LeaveCard
                    key={l.id}
                    testId="leave-item"
                    leave={l}
                    today={today}
                    person={l.user_id === user.id ? user.name : nameOf(l.user_id)}
                    color={personColor(l.user_id, prefs, order)}
                    registrar={l.created_by && l.created_by !== l.user_id ? (l.created_by === user.id ? '나' : nameOf(l.created_by) || '알 수 없음') : undefined}
                    onDelete={canDeleteLeave(user, l) ? () => remove(l.id) : undefined}
                  />
                ))}
              </ul>
            )
          })()}
        </Card>
      </div>
    </div>
  )
}
