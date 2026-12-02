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
