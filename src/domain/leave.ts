// How long a leave is (2026-12-02, the Home 휴가 widget): every day from the first to the last, weekends included
// (2026-12-04; it counted weekdays only before); a leave of fewer than 8 hours a day (반차 and the like) reads in hours.
import { addDays } from './time'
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

/** the card's bold note (2026-12-02): 오늘 · 진행 중 · 내일 · D-n, from today */
export function leaveWhen(l: Pick<LeaveRequest, 'start_date' | 'end_date'>, today: string): string {
  if (l.start_date === today) return '오늘'
  if (l.start_date < today) return '진행 중'
  const n = dayNo(l.start_date) - dayNo(today)
  return n === 1 ? '내일' : `D-${n}`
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

/** what both stores say when the person is not mine to set */
export const LEAVE_FOR_OTHERS_PROBLEM = '같은 팀(조직도) 사람의 일정만 넣을 수 있습니다.'

/** who may delete a leave: the person, whoever put it in, an admin */
export const canDeleteLeave = (me: Pick<Profile, 'id' | 'role'>, l: Pick<LeaveRequest, 'user_id' | 'created_by'>) => l.user_id === me.id || l.created_by === me.id || me.role === 'admin'


/** 잔여휴가 (2026-12-04, 0036): the remaining days on base_date, set by an admin or an L3 in the Org Chart */
export interface LeaveBalance {
  user_id: string
  base_date: string
  base_days: number
  updated_by: string | null
  updated_at: string
}

/** the leave that comes off 잔여휴가: Annual leave, the half days and Company leave (2026-12-04; Sick leave, … do not) */
export const BALANCE_TYPES: readonly LeaveType[] = ['annual', 'half_am', 'half_pm', 'company']

const isWeekday = (d: string) => {
  const w = new Date(`${d}T00:00:00Z`).getUTCDay()
  return w !== 0 && w !== 6
}

/**
 * 잔여휴가 now: the days on base_date minus the Annual leave / half days / Company leave put in the Calendar after that day —
 * weekdays only, a day of fewer than 8 hours by its hours (반차 0.5). `used`: up to today; `planned`: after today.
 */
export function leaveBalance(b: Pick<LeaveBalance, 'user_id' | 'base_date' | 'base_days'>, leaves: Pick<LeaveRequest, 'user_id' | 'leave_type' | 'start_date' | 'end_date' | 'hours_per_day'>[], today: string): { remaining: number; used: number; planned: number } {
  let used = 0
  let planned = 0
  for (const l of leaves) {
    if (l.user_id !== b.user_id || !BALANCE_TYPES.includes(l.leave_type)) continue
    const per = Math.min(1, l.hours_per_day / FULL_DAY_HOURS)
    for (let d = l.start_date > b.base_date ? l.start_date : addDays(b.base_date, 1), n = 0; d <= l.end_date && n < 800; d = addDays(d, 1), n++) {
      if (!isWeekday(d)) continue
      if (d <= today) used += per
      else planned += per
    }
  }
  const r = (x: number) => Math.round(x * 100) / 100
  return { remaining: r(Number(b.base_days) - used - planned), used: r(used), planned: r(planned) }
}

/** 12 → "12일", 9.5 → "9.5일" */
export const daysText = (n: number) => `${Math.round(n * 100) / 100}일`
