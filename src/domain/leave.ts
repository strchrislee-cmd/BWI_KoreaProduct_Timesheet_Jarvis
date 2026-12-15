// How long a leave is (2026-12-02, the Home 휴가 widget): every day from the first to the last, weekends included
// (2026-12-04; it counted weekdays only before); a leave of fewer than 8 hours a day (반차 and the like) reads in hours.
import { addDays, makeDate } from './time'
import { holidayNames } from './holidays'
import type { LeaveRequest, LeaveType, Profile } from './types'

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

export const FULL_DAY_HOURS = 8

export function leaveLength(l: Pick<LeaveRequest, 'start_date' | 'end_date' | 'hours_per_day'>): { days: number; hours: number; text: string } {
  let days = 0
  for (let d = l.start_date; d <= l.end_date && days < 800; d = addDays(d, 1)) days++
  const hours = Math.round(days * l.hours_per_day * 10) / 10
  return { days, hours, text: l.hours_per_day >= FULL_DAY_HOURS ? `${days}일` : `${hours}시간` }
}

const dayNo = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000

/**
 * the card's bold note, from today (2026-12-15: in words — how many days are left, in how many days it starts):
 * 오늘 (one day) · 오늘 시작 · 30일 남음 · 8일째 · 23일 남음 · 31일째 · 마지막 날 · 내일 시작 · 6일 후 시작.
 * Every day counts, weekends too (as the card's length).
 */
export function leaveWhen(l: Pick<LeaveRequest, 'start_date' | 'end_date'>, today: string): string {
  const left = dayNo(l.end_date) - dayNo(today)
  if (l.start_date === today) return left > 0 ? `오늘 시작 · ${left}일 남음` : '오늘'
  if (l.start_date < today) return `${dayNo(today) - dayNo(l.start_date) + 1}일째 · ${left > 0 ? `${left}일 남음` : '마지막 날'}`
  const n = dayNo(l.start_date) - dayNo(today)
  return n === 1 ? '내일 시작' : `${n}일 후 시작`
}

/** "12/08–01/07", or "12/03" for one day */
export function leaveRange(l: Pick<LeaveRequest, 'start_date' | 'end_date'>): string {
  const f = (d: string) => d.slice(5).replace('-', '/')
  return l.start_date === l.end_date ? f(l.start_date) : `${f(l.start_date)}–${f(l.end_date)}`
}

/** Calendar → Upcoming: what has not ended yet, soonest first, the first `n` */
export function upcomingLeave<T extends Pick<LeaveRequest, 'start_date' | 'end_date'>>(list: T[], today: string, n = 5): T[] {
  return list
    .filter((l) => l.end_date >= today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.end_date.localeCompare(b.end_date))
    .slice(0, n)
}

/**
 * 팀원 일정 대신 넣기 (2026-12-02, 0032): whose leave I may put in — mine, anyone of my Org Chart team (any level,
 * above or below), anyone (admin). It applies at once; who put it in is kept.
 */
export function canSetLeaveFor(me: Pick<Profile, 'id' | 'role' | 'team'>, target: Pick<Profile, 'id' | 'team'> | undefined): boolean {
  if (!target) return false
  if (target.id === me.id || me.role === 'admin') return true
  const team = me.team?.trim()
  return !!team && team === target.team?.trim()
}

/**
 * 휴가 (2026-12-04): the team is L1 · L2 · L3; admins provide the service and are not on it, so their leave is not
 * shown on the Calendar or the Home 휴가 widget (it stays in the database). Someone not in the list is shown.
 */
export const showsLeave = (p: Pick<Profile, 'role'> | undefined) => p?.role !== 'admin'

/** what both stores say when a leave is not mine to change (0038) */
export const LEAVE_EDIT_PROBLEM = '이 일정은 본인, 넣은 사람, 관리자만 고칠 수 있습니다.'

/** what both stores say when the person is not mine to set */
export const LEAVE_FOR_OTHERS_PROBLEM = '같은 팀(조직도) 사람의 일정만 넣을 수 있습니다.'

/** who may delete a leave: the person, whoever put it in, an admin — and (0038, 2026-12-07) change it */
export const canDeleteLeave = (me: Pick<Profile, 'id' | 'role'>, l: Pick<LeaveRequest, 'user_id' | 'created_by'>) => l.user_id === me.id || l.created_by === me.id || me.role === 'admin'

/** what an edit changes (0038): the kind, the dates, the hours, the reason — whose leave it is and who put it in stay */
export type LeaveEdit = Pick<LeaveRequest, 'leave_type' | 'start_date' | 'end_date' | 'hours_per_day' | 'note'>


/**
 * 잔여휴가 (2026-12-04, 0036): the remaining days on base_date, set by an admin or an L3 in the Org Chart.
 * (0037) or only the 입사일 (hire date): then the leave of the current leave year is worked out (leaveYear).
 */
export interface LeaveBalance {
  user_id: string
  base_date: string | null
  base_days: number | null
  hire_date?: string | null
  updated_by: string | null
  updated_at: string
}

/** the leave that comes off 잔여휴가: Annual leave, the half days and Company leave (2026-12-04; Sick leave, … do not) */
export const BALANCE_TYPES: readonly LeaveType[] = ['annual', 'half_am', 'half_pm', 'company']

/** a day that 잔여휴가 counts: a weekday that is not a public holiday (holidays since 2026-12-08) */
const isWorkday = (d: string) => {
  const w = new Date(`${d}T00:00:00Z`).getUTCDay()
  return w !== 0 && w !== 6 && holidayNames(d).length === 0
}

/** `d` plus `n` months, the same day or the month's last (02-29 + 12 months → 02-28) */
export function addMonths(d: string, n: number): string {
  const m = Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1 + n
  const y = Math.floor(m / 12)
  const month = (m % 12) + 1
  const last = new Date(Date.UTC(y, month, 0)).getUTCDate()
  return makeDate(y, month, Math.min(Number(d.slice(8, 10)), last))
}

/** whole months from `from` to `to` */
function monthsBetween(from: string, to: string): number {
  let n = (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7))
  if (addMonths(from, n) > to) n--
  return n
}

/** 연차 기간 (2026-12-07): the company's leave year starts on 07-01 and ends on 06-30 (not on the hire date) */
export const LEAVE_YEAR_START_MONTH = 7

/** the 07-01 that starts the leave year `d` is in */
const leaveYearStart = (d: string) => makeDate(Number(d.slice(0, 4)) - (Number(d.slice(5, 7)) < LEAVE_YEAR_START_MONTH ? 1 : 0), LEAVE_YEAR_START_MONTH, 1)

/** the leave year `today` is in: the days whose leave counts (`from`…`to`), the leave it gives, which year it is */
export interface LeaveYear {
  from: string
  to: string
  days: number
  /** leave years since the one the person was hired in: 0 the year of the hire, 1 the next (n+1년차) */
  years: number
  /** years 1: the leave for the part of the year of the hire worked (15 × days / 365), in `days` with the months */
  prorated?: number
}

/**
 * 연차 자동 발생 (2026-12-06; 2026-12-07 the company's 07-01 leave year instead of the hire date): the leave year
 * `today` is in. The year of the hire (hire date … 06-30): a day for each whole month worked. The next (07-01 …):
 * those month days (at most 11) plus 15 × the days worked in the year of the hire / 365, with the leave counted from
 * the hire date (so month days left from the year of the hire carry on). After that 15 days, one more every two
 * years (at most 25), counting the year of the hire as the first (2019-11 hire: 2026-07-01 … 18 days).
 * null before the hire date.
 */
export function leaveYear(hire: string, today: string): LeaveYear | null {
  if (today < hire) return null
  const start = leaveYearStart(today)
  const to = addDays(addMonths(start, 12), -1)
  const n = Number(start.slice(0, 4)) - Number(leaveYearStart(hire).slice(0, 4))
  const months = Math.min(11, monthsBetween(hire, today))
  if (n === 0) return { from: hire, to, days: months, years: 0 }
  if (n === 1) {
    const prorated = Math.round(((15 * (dayNo(start) - dayNo(hire))) / 365) * 100) / 100
    return { from: hire, to, days: Math.round((months + prorated) * 100) / 100, years: 1, prorated }
  }
  return { from: start, to, days: Math.min(25, 15 + Math.floor((n - 1) / 2)), years: n }
}

/** 잔여휴가 now, and where it starts from */
export interface BalanceNow {
  remaining: number
  used: number
  planned: number
  /** the days it starts from: put in by hand (on `date`) or given by the hire date (the leave year) */
  start: { days: number; date: string; manual: boolean }
  /** the leave year from the hire date (null without one) */
  year: LeaveYear | null
}

/**
 * 잔여휴가 now: where it starts — the days put in by hand on base_date, or (0037) with a hire date the days of the
 * current leave year (unless the days put in by hand are dated inside that year) — minus the Annual leave / half
 * days / Company leave put in the Calendar after it (by hand: after base_date; by hire date: in the leave year) —
 * weekdays only and not public holidays, a day of fewer than 8 hours by its hours (반차 0.5). `used`: up to today; `planned`: after today.
 * null: nothing to start from (no remaining leave put in, and before the hire date).
 */
export function leaveBalance(b: Pick<LeaveBalance, 'user_id' | 'base_date' | 'base_days' | 'hire_date'>, leaves: Pick<LeaveRequest, 'user_id' | 'leave_type' | 'start_date' | 'end_date' | 'hours_per_day'>[], today: string): BalanceNow | null {
  const year = b.hire_date ? leaveYear(b.hire_date, today) : null
  const manual = !!b.base_date && b.base_days !== null && (!year || b.base_date >= year.from)
  if (!manual && !year) return null
  // the leave that counts: from `first` up to `last` (null: no end)
  const first = manual ? addDays(b.base_date!, 1) : year!.from
  const last = year?.to ?? null
  let used = 0
  let planned = 0
  for (const l of leaves) {
    if (l.user_id !== b.user_id || !BALANCE_TYPES.includes(l.leave_type)) continue
    const per = Math.min(1, l.hours_per_day / FULL_DAY_HOURS)
    const end = last && l.end_date > last ? last : l.end_date
    for (let d = l.start_date > first ? l.start_date : first, n = 0; d <= end && n < 800; d = addDays(d, 1), n++) {
      if (!isWorkday(d)) continue
      if (d <= today) used += per
      else planned += per
    }
  }
  const r = (x: number) => Math.round(x * 100) / 100
  const start = manual ? { days: Number(b.base_days), date: b.base_date!, manual: true } : { days: year!.days, date: year!.from, manual: false }
  return { remaining: r(start.days - used - planned), used: r(used), planned: r(planned), start, year }
}

/** 12 → "12일", 9.5 → "9.5일" */
export const daysText = (n: number) => `${Math.round(n * 100) / 100}일`

/**
 * 근속 (2026-12-07, Calendar → 팀원정보): from the hire date to `today` — whole years and months, and the days with
 * the hire date as the first. null before the hire date.
 */
export function serviceLength(hire: string, today: string): { years: number; months: number; days: number } | null {
  if (today < hire) return null
  const m = monthsBetween(hire, today)
  return { years: Math.floor(m / 12), months: m % 12, days: dayNo(today) - dayNo(hire) + 1 }
}

/** "9년 11개월 (3,639일)", "10년 (3,653일)", "3개월 (95일)" */
export function serviceText(s: { years: number; months: number; days: number }): string {
  const ym = [s.years && `${s.years}년`, s.months && `${s.months}개월`].filter(Boolean).join(' ') || '0개월'
  return `${ym} (${s.days.toLocaleString('en')}일)`
}

/** the service badge (2026-12-07): 5 from five years on, 10 from ten, 15 from fifteen, … (null before five) */
export const serviceBadge = (years: number): number | null => (years >= 5 ? Math.floor(years / 5) * 5 : null)

/**
 * 입사 기념일 (2026-12-07): the next anniversary of the hire date when it is `within` days away or today — every year;
 * `years` it marks. null when none is that close (or before the hire date).
 */
export function anniversary(hire: string, today: string, within = 30): { years: number; date: string; daysLeft: number } | null {
  const s = serviceLength(hire, today)
  if (!s) return null
  const on = addMonths(hire, 12 * s.years)
  if (s.years > 0 && on === today) return { years: s.years, date: today, daysLeft: 0 }
  const next = addMonths(hire, 12 * (s.years + 1))
  const daysLeft = dayNo(next) - dayNo(today)
  return daysLeft <= within ? { years: s.years + 1, date: next, daysLeft } : null
}
