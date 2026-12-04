import { describe, expect, it } from 'vitest'
import { canDeleteLeave, canSetLeaveFor, daysText, leaveBalance, leaveLength, leaveRange, leaveWhen, showsLeave, upcomingLeave } from '../src/domain/leave'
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
    expect(r).toEqual({ remaining: 8.5, used: 1, planned: 2.5 })
  })

  it('takes off Company leave (회사 지정일) too', () => {
    // 12/08 (Tue) used, 12/24–12/27 Thu + Fri planned (the weekend is not)
    const r = leaveBalance(b, [l('2026-12-08', '2026-12-08', 'company'), l('2026-12-24', '2026-12-27', 'company')], '2026-12-09')
    expect(r).toEqual({ remaining: 9, used: 1, planned: 2 })
  })

  it('leaves the other types and other people alone', () => {
    const r = leaveBalance(b, [l('2026-12-08', '2026-12-08', 'sick'), l('2026-12-08', '2026-12-08', 'biz_trip'), l('2026-12-08', '2026-12-08', 'parental'), l('2026-12-08', '2026-12-08', 'gemba_walk'), l('2026-12-08', '2026-12-08', 'annual', 8, 'v'), l('2026-12-08', '2026-12-08', 'company', 8, 'v')], '2026-12-09')
    expect(r).toEqual({ remaining: 12, used: 0, planned: 0 })
  })

  it('counts a leave that started before the day from the next day on', () => {
    expect(leaveBalance(b, [l('2026-12-02', '2026-12-08')], '2026-12-04')).toEqual({ remaining: 10, used: 0, planned: 2 })
  })

  it('reads in days', () => {
    expect(daysText(9.5)).toBe('9.5일')
    expect(daysText(-1)).toBe('-1일')
  })
})
