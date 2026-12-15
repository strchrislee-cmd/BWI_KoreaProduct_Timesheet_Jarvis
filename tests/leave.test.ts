import { describe, expect, it } from 'vitest'
import { addMonths, anniversary, canDeleteLeave, canSetLeaveFor, daysText, leaveBalance, leaveLength, leaveRange, leaveWhen, leaveYear, serviceBadge, serviceLength, serviceText, showsLeave, upcomingLeave } from '../src/domain/leave'
import type { LeaveType } from '../src/domain/types'
import { NEWS_KIND_LABEL, newsTabOf } from '../src/domain/news'
import { DEFAULT_LEAVE_HOURS, LEAVE_TARGET } from '../src/domain/aggregate'

describe('휴가 일수 (2026-12-02; 주말 포함 2026-12-04)', () => {
  it('whole days count every day, weekends included', () => {
    // Tue 12/08 – Thu 01/07: 31 days (23 of them weekdays — what it counted before 2026-12-04)
    expect(leaveLength({ start_date: '2026-12-08', end_date: '2027-01-07', hours_per_day: 8 })).toEqual({ days: 31, hours: 248, text: '31일' })
    expect(leaveLength({ start_date: '2026-12-04', end_date: '2026-12-07', hours_per_day: 8 }).text).toBe('4일') // Fri, Sat, Sun, Mon
    expect(leaveLength({ start_date: '2026-12-05', end_date: '2026-12-05', hours_per_day: 8 }).text).toBe('1일') // a Saturday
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

describe('관리자는 휴가에 안 나옴 (2026-12-04)', () => {
  it('the team is L1 · L2 · L3; an admin is not on it, someone unknown is shown', () => {
    expect(showsLeave({ role: 'admin' })).toBe(false)
    expect((['l1', 'l2', 'l3'] as const).every((role) => showsLeave({ role }))).toBe(true)
    expect(showsLeave(undefined)).toBe(true)
  })
})

describe('Calendar → Upcoming 카드 (2026-12-02)', () => {
  const today = '2026-12-02'
  it('the bold note in words (2026-12-15): days left while it runs, days until it starts', () => {
    expect(leaveWhen({ start_date: '2026-12-02', end_date: '2026-12-02' }, today)).toBe('오늘')
    expect(leaveWhen({ start_date: '2026-12-02', end_date: '2026-12-04' }, today)).toBe('오늘 시작 · 2일 남음')
    expect(leaveWhen({ start_date: '2026-11-30', end_date: '2026-12-03' }, today)).toBe('3일째 · 1일 남음')
    expect(leaveWhen({ start_date: '2026-11-30', end_date: '2026-12-02' }, today)).toBe('3일째 · 마지막 날')
    expect(leaveWhen({ start_date: '2026-12-03', end_date: '2026-12-03' }, today)).toBe('내일 시작')
    expect(leaveWhen({ start_date: '2026-12-08', end_date: '2027-01-07' }, today)).toBe('6일 후 시작')
    expect(leaveWhen({ start_date: '2027-01-01', end_date: '2027-01-01' }, today)).toBe('30일 후 시작')
    // a 31-day leave on its 8th day: 8 + 23 = 31 (weekends count, as the card's length)
    expect(leaveWhen({ start_date: '2026-12-08', end_date: '2027-01-07' }, '2026-12-15')).toBe('8일째 · 23일 남음')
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

describe('팀원 일정 대신 넣기 (2026-12-02, 0032)', () => {
  const me = { id: 'me', role: 'l2' as const, team: '설계팀' }
  it('mine, anyone of my Org Chart team (any level), anyone for an admin', () => {
    expect(canSetLeaveFor(me, { id: 'me', team: '' })).toBe(true)
    expect(canSetLeaveFor(me, { id: 'up', team: '설계팀' })).toBe(true)
    expect(canSetLeaveFor(me, { id: 'down', team: ' 설계팀 ' })).toBe(true)
    expect(canSetLeaveFor(me, { id: 'other', team: '시험팀' })).toBe(false)
    expect(canSetLeaveFor(me, { id: 'none', team: '' })).toBe(false)
    expect(canSetLeaveFor({ ...me, team: '' }, { id: 'none', team: '' })).toBe(false)
    expect(canSetLeaveFor({ ...me, role: 'admin' as const }, { id: 'other', team: '시험팀' })).toBe(true)
    expect(canSetLeaveFor(me, undefined)).toBe(false)
  })
  it('the person, whoever put it in, or an admin may delete it', () => {
    expect(canDeleteLeave(me, { user_id: 'me', created_by: 'x' })).toBe(true)
    expect(canDeleteLeave(me, { user_id: 'x', created_by: 'me' })).toBe(true)
    expect(canDeleteLeave(me, { user_id: 'x', created_by: 'y' })).toBe(false)
    expect(canDeleteLeave(me, { user_id: 'x' })).toBe(false)
    expect(canDeleteLeave({ ...me, role: 'admin' as const }, { user_id: 'x', created_by: 'y' })).toBe(true)
  })
  it('the 새로운 소식 "일정 등록" sits in 업무', () => {
    expect(newsTabOf('leave')).toBe('work')
    expect(NEWS_KIND_LABEL.leave).toBe('일정 등록')
  })
})

describe('잔여휴가 (2026-12-04, 0036)', () => {
  const b = { user_id: 'u', base_date: '2026-12-04', base_days: 12 }
  const l = (start: string, end: string, type: LeaveType = 'annual', hours = 8, user = 'u') => ({ user_id: user, leave_type: type, start_date: start, end_date: end, hours_per_day: hours })

  it('takes off the Annual leave and half days after the day it was set — weekdays only', () => {
    // 12/04 (Fri) itself is in the number already; 12/07 (Mon) used, 12/11–12/14 Fri + Mon (the weekend is not), a half day planned
    const r = leaveBalance(b, [l('2026-12-04', '2026-12-04'), l('2026-12-07', '2026-12-07'), l('2026-12-11', '2026-12-14'), l('2026-12-16', '2026-12-16', 'half_pm', 4)], '2026-12-09')
    expect(r).toMatchObject({ remaining: 8.5, used: 1, planned: 2.5 })
  })

  it('takes off Company leave (회사 지정일) too', () => {
    // 12/08 (Tue) used, 12/22–12/23 Tue + Wed planned
    const r = leaveBalance(b, [l('2026-12-08', '2026-12-08', 'company'), l('2026-12-22', '2026-12-23', 'company')], '2026-12-09')
    expect(r).toMatchObject({ remaining: 9, used: 1, planned: 2 })
  })

  it('does not take off public holidays (2026-12-08), as it does not take off weekends', () => {
    // 12/24–12/28 Thu, Fri 크리스마스, the weekend, Mon → 2 days; 2027-02-05–02-10 Fri, 설날 Sat–Mon, 대체공휴일 Tue, Wed → 2
    const r = leaveBalance(b, [l('2026-12-24', '2026-12-28'), l('2027-02-05', '2027-02-10')], '2026-12-09')
    expect(r).toMatchObject({ remaining: 8, used: 0, planned: 4 })
  })

  it('leaves the other types and other people alone', () => {
    const r = leaveBalance(b, [l('2026-12-08', '2026-12-08', 'sick'), l('2026-12-08', '2026-12-08', 'biz_trip'), l('2026-12-08', '2026-12-08', 'parental'), l('2026-12-08', '2026-12-08', 'gemba_walk'), l('2026-12-08', '2026-12-08', 'annual', 8, 'v'), l('2026-12-08', '2026-12-08', 'company', 8, 'v')], '2026-12-09')
    expect(r).toMatchObject({ remaining: 12, used: 0, planned: 0 })
  })

  it('counts a leave that started before the day from the next day on', () => {
    expect(leaveBalance(b, [l('2026-12-02', '2026-12-08')], '2026-12-04')).toMatchObject({ remaining: 10, used: 0, planned: 2 })
  })

  it('reads in days', () => {
    expect(daysText(9.5)).toBe('9.5일')
    expect(daysText(-1)).toBe('-1일')
  })
})

describe('연차 자동 발생 (2026-12-06, 0037; 2026-12-07: 회사 연차 기간 07-01 ~ 06-30)', () => {
  it('the year of the hire (hire date … 06-30): a day for each whole month worked', () => {
    expect(leaveYear('2026-05-15', '2026-05-14')).toBeNull()
    expect(leaveYear('2026-05-15', '2026-05-15')).toEqual({ from: '2026-05-15', to: '2026-06-30', days: 0, years: 0 })
    expect(leaveYear('2026-05-15', '2026-06-14')?.days).toBe(0)
    expect(leaveYear('2026-05-15', '2026-06-15')?.days).toBe(1)
    expect(leaveYear('2025-07-01', '2026-06-30')).toEqual({ from: '2025-07-01', to: '2026-06-30', days: 11, years: 0 })
  })

  it('the next year (from 07-01): the month days (at most 11) + 15 × days worked in the year of the hire / 365, counted from the hire date', () => {
    // 2026-05-15 … 06-30 = 47 days → 15 × 47 / 365 = 1.93; 6 whole months by 12-06
    expect(leaveYear('2026-05-15', '2026-07-01')).toEqual({ from: '2026-05-15', to: '2027-06-30', days: 2.93, years: 1, prorated: 1.93 })
    expect(leaveYear('2026-05-15', '2026-12-06')).toEqual({ from: '2026-05-15', to: '2027-06-30', days: 7.93, years: 1, prorated: 1.93 })
    expect(leaveYear('2026-05-15', '2027-06-30')?.days).toBe(12.93)
    // hired on 07-01: a whole year worked → 15, and the 11 month days
    expect(leaveYear('2025-07-01', '2026-07-01')).toMatchObject({ days: 26, prorated: 15 })
  })

  it('after that: 15 days, one more every two years counting the year of the hire as the first, at most 25; the year runs 07-01 … 06-30', () => {
    expect(leaveYear('2026-05-15', '2027-07-01')).toEqual({ from: '2027-07-01', to: '2028-06-30', days: 15, years: 2 })
    expect(leaveYear('2019-11-04', '2026-12-07')).toEqual({ from: '2026-07-01', to: '2027-06-30', days: 18, years: 7 })
    expect(leaveYear('2019-11-04', '2026-06-30')).toMatchObject({ from: '2025-07-01', days: 17, years: 6 })
    expect(leaveYear('2024-03-04', '2026-12-07')).toMatchObject({ days: 16, years: 3 })
    expect(leaveYear('2021-08-01', '2026-12-07')).toMatchObject({ days: 17, years: 5 })
    expect(leaveYear('2000-01-02', '2026-12-07')?.days).toBe(25) // the cap
  })

  it('a hire date on a month end or 02-29 keeps to the last day of shorter months', () => {
    expect(addMonths('2024-02-29', 12)).toBe('2025-02-28')
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(leaveYear('2026-01-31', '2026-02-28')?.days).toBe(1)
    expect(leaveYear('2024-02-29', '2025-02-28')).toMatchObject({ from: '2024-02-29', days: 16.05, prorated: 5.05 }) // 123 days
  })

  const l = (start: string, end: string, hours = 8) => ({ user_id: 'u', leave_type: 'annual' as LeaveType, start_date: start, end_date: end, hours_per_day: hours })

  it('with a hire date: the leave year’s days minus the leave in that year (not the year before or after)', () => {
    const b = { user_id: 'u', base_date: null, base_days: null, hire_date: '2024-03-04' }
    // 2026-06-30 (Tue) is last leave year; 12/07 used, 12/09 half planned; 2027-07-01 (Thu) is next leave year
    const r = leaveBalance(b, [l('2026-06-30', '2026-06-30'), l('2026-12-07', '2026-12-07'), l('2026-12-09', '2026-12-09', 4), l('2027-07-01', '2027-07-01')], '2026-12-08')
    expect(r).toMatchObject({ remaining: 14.5, used: 1, planned: 0.5, start: { days: 16, date: '2026-07-01', manual: false } })
    expect(r?.year?.years).toBe(3)
  })

  it('the year after the hire counts the leave from the hire date (month days left from the year of the hire carry on)', () => {
    const b = { user_id: 'u', base_date: null, base_days: null, hire_date: '2026-05-15' }
    // 06-15 (Mon) a day in the year of the hire, 12-07 a half day: 7.93 − 1.5
    expect(leaveBalance(b, [l('2026-06-15', '2026-06-15'), l('2026-12-07', '2026-12-07', 4)], '2026-12-08')).toMatchObject({ remaining: 6.43, used: 1.5, start: { days: 7.93, date: '2026-05-15', manual: false } })
  })

  it('a remaining leave put in by hand inside the current leave year counts instead; one from an earlier year does not', () => {
    const inside = { user_id: 'u', base_date: '2026-12-04', base_days: 10, hire_date: '2024-03-04' }
    expect(leaveBalance(inside, [l('2026-12-07', '2026-12-07')], '2026-12-08')).toMatchObject({ remaining: 9, start: { manual: true, days: 10 } })
    const earlier = { user_id: 'u', base_date: '2026-06-30', base_days: 3, hire_date: '2024-03-04' }
    expect(leaveBalance(earlier, [], '2026-12-08')).toMatchObject({ remaining: 16, start: { manual: false } })
  })

  it('nothing to start from before the hire date (with no remaining leave by hand)', () => {
    expect(leaveBalance({ user_id: 'u', base_date: null, base_days: null, hire_date: '2027-01-04' }, [], '2026-12-08')).toBeNull()
  })
})

describe('팀원정보: 근속 · 배지 · 입사 기념일 (2026-12-07)', () => {
  it('근속: whole years and months, and the days with the hire date as the first', () => {
    expect(serviceLength('2016-12-20', '2026-12-07')).toEqual({ years: 9, months: 11, days: 3640 })
    expect(serviceLength('2026-12-07', '2026-12-07')).toEqual({ years: 0, months: 0, days: 1 })
    expect(serviceLength('2016-12-07', '2026-12-07')).toEqual({ years: 10, months: 0, days: 3653 })
    expect(serviceLength('2026-12-08', '2026-12-07')).toBeNull()
  })
  it('근속 글자', () => {
    expect(serviceText({ years: 9, months: 11, days: 3640 })).toBe('9년 11개월 (3,640일)')
    expect(serviceText({ years: 10, months: 0, days: 3653 })).toBe('10년 (3,653일)')
    expect(serviceText({ years: 0, months: 3, days: 95 })).toBe('3개월 (95일)')
    expect(serviceText({ years: 0, months: 0, days: 1 })).toBe('0개월 (1일)')
  })
  it('배지: 5 from five years, 10 from ten, 15 from fifteen', () => {
    expect([0, 4, 5, 9, 10, 14, 15, 23].map(serviceBadge)).toEqual([null, null, 5, 5, 10, 10, 15, 20])
  })
  it('기념일: every year, from 30 days before to the day itself', () => {
    expect(anniversary('2016-12-20', '2026-12-07')).toEqual({ years: 10, date: '2026-12-20', daysLeft: 13 })
    expect(anniversary('2016-12-07', '2026-12-07')).toEqual({ years: 10, date: '2026-12-07', daysLeft: 0 })
    expect(anniversary('2025-01-06', '2026-12-07')).toEqual({ years: 2, date: '2027-01-06', daysLeft: 30 })
    expect(anniversary('2025-01-07', '2026-12-07')).toBeNull() // 31 days away
    expect(anniversary('2016-12-06', '2026-12-07')).toBeNull() // yesterday: next is a year away
    expect(anniversary('2026-11-20', '2026-12-07')).toBeNull() // the first one is a year away
    expect(anniversary('2024-02-29', '2026-02-20')).toEqual({ years: 2, date: '2026-02-28', daysLeft: 8 }) // 02-29 → 02-28
    expect(anniversary('2027-01-01', '2026-12-07')).toBeNull() // before the hire date
  })
})
