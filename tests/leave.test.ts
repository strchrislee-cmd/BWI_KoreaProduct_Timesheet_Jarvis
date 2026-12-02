import { describe, expect, it } from 'vitest'
import { leaveLength } from '../src/domain/leave'
import { DEFAULT_LEAVE_HOURS, LEAVE_TARGET } from '../src/domain/aggregate'

describe('휴가 일수 (2026-12-02)', () => {
  it('whole days count weekdays only', () => {
    // Tue 12/08 – Thu 01/07: 23 weekdays (31 calendar days)
    expect(leaveLength({ start_date: '2026-12-08', end_date: '2027-01-07', hours_per_day: 8 })).toEqual({ days: 23, hours: 184, text: '23일' })
    expect(leaveLength({ start_date: '2026-12-04', end_date: '2026-12-07', hours_per_day: 8 }).text).toBe('2일') // Fri + Mon
  })
  it('fewer than 8 hours a day reads in hours (반차)', () => {
    expect(leaveLength({ start_date: '2026-12-02', end_date: '2026-12-02', hours_per_day: 4 }).text).toBe('4시간')
    expect(leaveLength({ start_date: '2026-12-02', end_date: '2026-12-03', hours_per_day: 2.5 }).text).toBe('5시간')
  })
  it('Parental leave and Gemba walk are leave kinds with a full day by default', () => {
    expect(DEFAULT_LEAVE_HOURS.parental).toBe(8)
    expect(DEFAULT_LEAVE_HOURS.gemba_walk).toBe(8)
    expect(LEAVE_TARGET.parental).toBe('leave')
    expect(LEAVE_TARGET.gemba_walk).toBe('biz_trip')
  })
})
