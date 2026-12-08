import { useMemo, useRef, useState } from 'react'
import { Button, Card, ErrorNote, Field, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { DEFAULT_LEAVE_HOURS } from '../../domain/aggregate'
import { LEAVE_LABEL, anniversary, canDeleteLeave, canSetLeaveFor, daysText, serviceBadge, serviceLength, serviceText, showsLeave, upcomingLeave } from '../../domain/leave'
import { orgRows } from '../../domain/org'
import { holidayNames } from '../../domain/holidays'
import { addDays, monthGrid, todayLocal } from '../../domain/time'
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
 * 2026-12-07: the month runs 일월화수목금토 with the weekend shaded; Request calendar folds (open it to write; it
 * unfolds downwards) so Upcoming sits under the month; Upcoming's "…" → 일정 수정 fills the same form (0038: the
 * person, whoever put it in, an admin); 잔여휴가 became 팀원정보 — 입사일 · 근속 · 잔여휴가, a 5 / 10 / … badge from
 * five / ten years on, and every year's anniversary from 30 days before.
 * 2026-12-08: 대한민국 공휴일 (domain/holidays) — the day number in red, the name beside it, shaded like the weekend.
 */
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** the weekend's day numbers and header: Sunday red, Saturday blue (public holidays red too) */
const WEEKEND_TEXT: Record<number, string> = { 0: 'text-[#c0262d]', 6: 'text-[#1d4ed8]' }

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
  const blank = () => ({ leave_type: 'annual' as LeaveType, start_date: date, end_date: date, hours_per_day: 8, note: '' })
  const [form, setForm] = useState(blank)
  const [error, setError] = useState<Error | null>(null)
  // Request calendar: folded until opened to write; editing (Upcoming "…" → 일정 수정) fills it with that leave
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<LeaveRequest | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  // whose leave the form puts in: me, then the people of my team (everyone for an admin); never an admin
  const settable = useMemo(() => [user, ...orgRows(profiles).map((r) => r.person).filter((p) => p.id !== user.id && canSetLeaveFor(user, p))].filter(showsLeave), [user, profiles])
  const [whoPick, setWho] = useState('')
  const who = settable.some((p) => p.id === whoPick) ? whoPick : settable.some((p) => p.id === engineer.id) ? engineer.id : (settable[0]?.id ?? user.id)

  function fold() {
    setOpen(false)
    setEditing(null)
    setForm(blank())
    setError(null)
  }

  function startEdit(l: LeaveRequest) {
    setEditing(l)
    setForm({ leave_type: l.leave_type, start_date: l.start_date, end_date: l.end_date, hours_per_day: Number(l.hours_per_day), note: l.note })
    setError(null)
    setOpen(true)
    // the form may be out of sight (Upcoming is under the month)
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    requestAnimationFrame(() => panel.current?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'nearest' }))
  }

  async function submit() {
    try {
      if (editing) await store.updateLeave(editing.id, form)
      else {
        await store.addLeave({ ...form, user_id: who })
        // so what was just put in shows: check that person on the calendar
        if (who !== engineer.id && !shown.includes(who)) setShown([...shown, who])
      }
      fold()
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

  const upcoming = (() => {
    const next = upcomingLeave(ahead.data ?? [], today)
    if (!ahead.data) return ahead.error ? <ErrorNote error={ahead.error} /> : <p className="text-sm text-muted">…</p>
    if (next.length === 0) return <p className="text-sm text-muted">{tr('No upcoming.')}</p>
    return (
      <ul className="grid gap-1.5 lg:grid-cols-2">
        {next.map((l) => (
          <LeaveCard
            key={l.id}
            testId="leave-item"
            leave={l}
            today={today}
            person={l.user_id === user.id ? user.name : nameOf(l.user_id)}
            color={personColor(l.user_id, prefs, order)}
            registrar={l.created_by && l.created_by !== l.user_id ? (l.created_by === user.id ? '나' : nameOf(l.created_by) || '알 수 없음') : undefined}
            onEdit={canDeleteLeave(user, l) ? () => startEdit(l) : undefined}
            onDelete={canDeleteLeave(user, l) ? () => remove(l.id) : undefined}
          />
        ))}
      </ul>
    )
  })()

  // whom the form is for: while editing, the leave's person (fixed)
  const people4form = editing ? [{ id: editing.user_id, name: editing.user_id === user.id ? user.name : nameOf(editing.user_id) }] : settable

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-4">
        <Card title={new Date(`${month}-01T00:00:00Z`).toLocaleString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })}>
          <div className="grid grid-cols-7 gap-1 text-sm" data-testid="month-grid">
            {WEEK.map((d, i) => (
              <div key={d} className={cx('rounded-chip py-1 text-center font-semibold', i === 0 || i === 6 ? 'bg-[#cfd5dc]' : 'bg-sage-light', WEEKEND_TEXT[i])} data-testid="weekday">
                {d}
              </div>
            ))}
            {grid.map((d, i) => {
              const dayLeaves = leaves.filter((l) => d >= l.start_date && d <= l.end_date)
              const weekend = i % 7 === 0 || i % 7 === 6
              const holiday = holidayNames(d).join(' · ')
              return (
                <button
                  key={d}
                  onClick={() => setDate(d)}
                  data-day={d}
                  data-weekend={weekend || undefined}
                  data-holiday={holiday || undefined}
                  className={cx('min-h-20 min-w-0 rounded-chip border border-line p-1 text-left align-top', (weekend || holiday) && 'bg-[#1e293b]/[0.10]', d.slice(0, 7) !== month && 'opacity-40', d === date && 'ring-2 ring-primary')}
                >
                  <div className={cx('flex min-w-0 items-baseline gap-1 text-xs font-semibold', holiday ? WEEKEND_TEXT[0] : WEEKEND_TEXT[i % 7])}>
                    {Number(d.slice(8))}
                    {holiday && (
                      <span className="truncate text-[11px] font-medium" title={holiday} data-testid="holiday-name">
                        {holiday}
                      </span>
                    )}
                  </div>
                  {/* yours first, then the checked people in check order */}
                  {[...dayLeaves.filter(mine), ...shown.flatMap((id) => dayLeaves.filter((l) => l.user_id === id))].map(chip)}
                </button>
              )
            })}
          </div>
        </Card>

        <Card title={tr('Upcoming')}>{upcoming}</Card>
      </div>

      <div className="flex flex-col gap-4">
        <Card
          title={editing ? '일정 수정' : tr('Request calendar')}
          action={
            <button
              type="button"
              className={cx('rounded-control px-3 py-1 text-sm font-semibold', open ? 'text-muted hover:bg-black/5' : 'bg-primary text-white hover:opacity-90')}
              aria-expanded={open}
              aria-controls="request-form"
              data-testid="request-toggle"
              onClick={() => (open ? fold() : setOpen(true))}
            >
              {open ? '접기' : '+ 작성'}
            </button>
          }
        >
          {/* folded: no height (the header's gap too); open: unfolds downwards */}
          <div ref={panel} className={cx('grid transition-[grid-template-rows,margin] duration-300 ease-out motion-reduce:transition-none', open ? 'grid-rows-[1fr]' : '-mt-3 grid-rows-[0fr]')}>
            <div id="request-form" className="min-h-0 overflow-hidden" inert={!open} data-testid="request-form" data-open={open}>
              <div className="space-y-3 pt-0.5">
                <Field label="Person">
                  <select className="field" value={editing ? editing.user_id : who} aria-label="Person" disabled={!!editing} onChange={(e) => setWho(e.target.value)}>
                    {people4form.map((p) => (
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
                {editing ? (
                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <Button onClick={() => void submit()}>수정 저장</Button>
                    <Button variant="neutral" onClick={fold}>
                      취소
                    </Button>
                  </div>
                ) : (
                  <Button className="w-full" onClick={() => void submit()}>
                    Submit
                  </Button>
                )}
                {!editing && who !== user.id && <p className="text-xs font-semibold text-primary">{settable.find((p) => p.id === who)?.name}의 일정으로 바로 들어갑니다 · 카드에 '등록: {user.name}' · 팀의 새로운 소식(업무)에 남습니다</p>}
                {editing && <p className="text-xs font-semibold text-primary">{people4form[0].name}의 일정을 고칩니다 · 사람은 바꿀 수 없습니다(지우고 새로 넣기)</p>}
                <p className="text-xs text-muted">
                  일수는 주말 · 공휴일 포함 모든 날을 셉니다(잔여휴가에서는 주말 · 공휴일을 빼고 셉니다).{GROUP_TIMESHEET && <> Fills “00.Timelog--Leave” on weekdays (company leave / business trip go to their own rows) in the group timesheet.</>} 휴가 종류 · 날짜 · 사유는
                  모두에게 보입니다. 관리자는 팀이 아니라서 목록 · 달력에 나오지 않습니다. 넣은 일정은 Upcoming의 … → 수정 · 삭제(본인 · 넣은 사람 · 관리자).
                </p>
              </div>
            </div>
          </div>
        </Card>

        <Card title="팀원정보">
          <p className="mb-2 text-xs text-muted">
            입사일 · 잔여휴가는 Org Chart에서 관리자 · L3가 넣습니다. 근속 5년부터 <b>5</b>, 10년부터 <b>10</b> 배지 · 입사 기념일 30일 전부터 'n주년'.
          </p>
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
                const hire = balances.data?.saved.get(id)?.hire_date ?? null
                const service = hire ? serviceLength(hire, today) : null
                const badge = service && serviceBadge(service.years)
                const ann = hire ? anniversary(hire, today) : null
                return (
                  <li key={id} className={cx('rounded-control px-2.5 py-1.5 text-sm', ann ? 'bg-[#fffbeb] ring-1 ring-[#fcd34d]' : 'bg-white/70')} data-testid="leave-balance-row" data-person={id}>
                    <div className="flex items-center gap-1.5">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: personColor(id, prefs, order) }} />
                      <span className="min-w-0 truncate font-semibold">{id === user.id ? user.name : nameOf(id)}</span>
                      {badge && (
                        <span
                          className={cx('inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 text-[11px] font-bold', badge >= 10 ? 'bg-[#fde68a] text-[#92400e]' : 'bg-[#e0e7ff] text-[#3730a3]')}
                          title={`근속 ${badge}년 이상`}
                          data-testid="service-badge"
                        >
                          {badge}
                        </span>
                      )}
                      {ann && (
                        <span className={cx('shrink-0 whitespace-nowrap rounded-chip px-1.5 py-0.5 text-[11px] font-bold', ann.years % 5 === 0 ? 'bg-[#f59e0b] text-white' : 'bg-[#fef3c7] text-[#92400e]')} title={`${ann.date} 입사 ${ann.years}주년`} data-testid="anniversary">
                          {ann.daysLeft ? `${ann.years}주년 D-${ann.daysLeft}` : `오늘 ${ann.years}주년`}
                        </span>
                      )}
                      <span className="ml-auto shrink-0 whitespace-nowrap text-xs text-muted">잔여</span>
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
                    <p className="truncate pl-3.5 text-xs" data-testid="service-line">
                      {hire ? (
                        <>
                          입사 <b className="font-semibold">{hire}</b>
                          {service && <> · 근속 <b className="font-semibold">{serviceText(service)}</b></>}
                        </>
                      ) : (
                        <span className="text-muted">입사일 미입력</span>
                      )}
                    </p>
                    {row && <p className="truncate pl-3.5 text-xs text-muted">{balanceDetail(row, false)}</p>}
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <Card title="팀원 휴가">
          <p className="mb-2 text-xs text-muted">체크한 사람의 휴가가 달력에 함께 나옵니다 (Home의 휴가 & 회사업무 캘린더 위젯도 같은 사람) · 끌어서 순서 바꾸기</p>
          {people.length ? <TeamPicker people={people} checked={shown} onChange={setShown} /> : <p className="text-sm text-muted">다른 사람이 없습니다.</p>}
        </Card>
      </div>
    </div>
  )
}
