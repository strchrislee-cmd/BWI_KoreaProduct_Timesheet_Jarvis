import { describe, expect, it } from 'vitest'
import { canDeleteLeave, canSetLeaveFor, leaveLength, leaveRange, leaveWhen, upcomingLeave } from '../src/domain/leave'
import { NEWS_KIND_LABEL, newsTabOf } from '../src/domain/news'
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

describe('Calendar → Upcoming 카드 (2026-12-02)', () => {
  const today = '2026-12-02'
  it('the bold note: 오늘 · 진행 중 · 내일 · D-n', () => {
    expect(leaveWhen({ start_date: '2026-12-02', end_date: '2026-12-04' }, today)).toBe('오늘')
    expect(leaveWhen({ start_date: '2026-11-30', end_date: '2026-12-03' }, today)).toBe('진행 중')
    expect(leaveWhen({ start_date: '2026-12-03', end_date: '2026-12-03' }, today)).toBe('내일')
    expect(leaveWhen({ start_date: '2026-12-08', end_date: '2027-01-07' }, today)).toBe('D-6')
    expect(leaveWhen({ start_date: '2027-01-01', end_date: '2027-01-01' }, today)).toBe('D-30')
  })
  it('the dates: one day or from–to', () => {
    expect(leaveRange({ start_date: '2026-12-03', end_date: '2026-12-03' })).toBe('12/03')
    expect(leaveRange({ start_date: '2026-12-08', end_date: '2027-01-07' })).toBe('12/08–01/07')
  })
  it('not ended yet, soonest first, five at most', () => {
    const l = (id: string, start_date: string, end_date: string) => ({ id, start_date, end_date })
    const list = [l('later', '2027-02-01', '2027-02-01'), l('past', '2026-11-20', '2026-12-01'), l('now', '2026-11-30', '2026-12-02'), l('a', '2026-12-05', '2026-12-05'), l('b', '2026-12-05', '2026-12-09'), l('c', '2026-12-20', '2026-12-20'), l('d', '2027-01-10', '2027-01-10')]
    expect(upcomingLeave(list, today).map((x) => x.id)).toEqual(['now', 'a', 'b', 'c', 'd'])
    expect(upcomingLeave(list, today, 2).map((x) => x.id)).toEqual(['now', 'a'])
  })
})
