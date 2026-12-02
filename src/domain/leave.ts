// How long a leave is (2026-12-02, the Home 휴가 widget): leave counts weekdays only, so whole days are weekdays;
// a leave of fewer than 8 hours a day (반차 and the like) reads in hours.
import { addDays, isWeekend } from './time'
import type { LeaveRequest } from './types'

export const FULL_DAY_HOURS = 8

export function leaveLength(l: Pick<LeaveRequest, 'start_date' | 'end_date' | 'hours_per_day'>): { days: number; hours: number; text: string } {
  let days = 0
  for (let d = l.start_date, n = 0; d <= l.end_date && n < 800; d = addDays(d, 1), n++) if (!isWeekend(d)) days++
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
