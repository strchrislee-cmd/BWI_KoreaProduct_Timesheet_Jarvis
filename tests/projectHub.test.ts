import { describe, expect, it } from 'vitest'
import type { KanbanCard } from '../src/domain/kanban'
import { doingNow, hoursByPerson, hoursByWeek, periodStart, projectTotals, workRecords } from '../src/domain/projectHub'
import type { TimeSlot } from '../src/domain/types'

const slot = (user_id: string, work_date: string, slot_index: number, p: Partial<TimeSlot> = {}): TimeSlot => ({
  user_id,
  work_date,
  slot_index,
  kind: 'work',
  group_project_id: 'p1',
  label: '',
  description: '설계',
  details: '',
  focus: null,
  work_type_id: null,
  ...p,
})

const card = (id: string, p: Partial<KanbanCard> = {}): KanbanCard => ({
  id,
  user_id: 'u1',
  group_project_id: 'p1',
  label: '',
  work_type_id: null,
  description: '설계', // the slots' Task: the same Project · Type · Task is the same card (2026-12-08)
  status: 'wait',
  sort_order: 0,
  created_at: '2026-11-01T09:00:00Z',
  updated_at: '2026-11-20T09:00:00Z',
  done_at: null,
  ...p,
})

describe('project hub sums', () => {
  const slots = [slot('u1', '2026-11-16', 18), slot('u1', '2026-11-16', 19), slot('u2', '2026-11-24', 18), slot('u2', '2026-11-24', 20, { group_project_id: 'p2' }), slot('u1', '2026-11-16', 24, { kind: 'nonwork', group_project_id: null })]
  it('hours per person, most first (non-work left out)', () => {
    expect(hoursByPerson(slots)).toEqual([
      { userId: 'u1', hours: 1 },
      { userId: 'u2', hours: 1 },
    ])
    expect(hoursByPerson(slots.filter((s) => s.group_project_id === 'p1'))).toEqual([
      { userId: 'u1', hours: 1 },
      { userId: 'u2', hours: 0.5 },
    ])
  })
  it('hours per week (by its Monday)', () => {
    expect(hoursByWeek(slots)).toEqual([
      { week: '2026-11-16', hours: 1 },
      { week: '2026-11-23', hours: 1 },
    ])
  })
  it('per project: hours and people', () => {
    const t = projectTotals(slots)
    expect(t.get('p1')).toEqual({ hours: 1.5, people: 2 })
    expect(t.get('p2')).toEqual({ hours: 0.5, people: 1 })
  })
})

describe('workRecords (Home 업무 기록): open in the period, most days first, hours in the period', () => {
  const rows = [
    card('a', { created_at: '2026-11-01T09:00:00Z' }), // p1 · since 11-01, still open
    card('b', { group_project_id: 'p2', created_at: '2026-11-24T09:00:00Z' }), // p2 · since 11-24 (this week)
    card('c', { group_project_id: 'p3', status: 'done', created_at: '2026-11-03T09:00:00Z', done_at: '2026-11-10T09:00:00Z' }), // done 11-10
  ]
  const slots = [slot('u1', '2026-11-25', 18), slot('u1', '2026-11-26', 18), slot('u1', '2026-11-26', 19, { group_project_id: 'p2' }), slot('u1', '2026-11-05', 18, { group_project_id: 'p3' })]
  it('periods start on Monday, the 1st, or never', () => {
    expect(periodStart('week', '2026-11-28')).toBe('2026-11-23')
    expect(periodStart('month', '2026-11-28')).toBe('2026-11-01')
    expect(periodStart('all', '2026-11-28')).toBe('0000-01-01')
    expect(periodStart('done', '2026-11-28')).toBe('0000-01-01')
  })
  it('this week: no 7-day minimum, the oldest open card on top, done before the week left out', () => {
    const out = workRecords(rows, slots, 'week', '2026-11-28')
    expect(out.map((x) => [x.card.group_project_id, x.days, x.hours, x.done])).toEqual([
      ['p1', 28, 1, false],
      ['p2', 5, 0.5, false],
    ])
  })
  it('this month: open cards only; a card done in the month is under 완료 (2026-12-08)', () => {
    const out = workRecords(rows, slots, 'month', '2026-11-28')
    expect(out.map((x) => [x.card.group_project_id, x.days, x.done])).toEqual([
      ['p1', 28, false],
      ['p2', 5, false],
    ])
    expect(workRecords(rows, slots, 'all', '2026-11-28').some((x) => x.done)).toBe(false)
  })
  it('완료: done and DoneCheck cards of all time, the latest done first, with the days they took', () => {
    const more = [
      ...rows,
      card('d', { group_project_id: 'p4', status: 'donecheck', created_at: '2026-11-20T09:00:00Z', done_at: '2026-11-21T09:00:00Z' }), // 2 days, done 11-21
      card('e', { group_project_id: 'p5', status: 'done', created_at: '2026-10-01T09:00:00Z', done_at: '2026-10-30T09:00:00Z' }), // 30 days, done 10-30
    ]
    const out = workRecords(more, slots, 'done', '2026-11-28')
    expect(out.map((x) => [x.card.group_project_id, x.days, x.done])).toEqual([
      ['p4', 2, true],
      ['p3', 8, true],
      ['p5', 30, true],
    ])
    expect(out.find((x) => x.card.group_project_id === 'p3')!.hours).toBe(0.5)
  })
})

describe('workRecords: Repeat cards (0039) are no record', () => {
  it('a weekly meeting in Repeat, or Doing as a Repeat card, is left out; the same card moved out of Repeat counts again', () => {
    const slots = [slot('u1', '2026-11-26', 18, { group_project_id: 'p2' })]
    const repeat = [card('a'), card('r', { group_project_id: 'p2', status: 'repeat', repeat: true })]
    expect(workRecords(repeat, slots, 'month', '2026-11-28').map((x) => x.card.id)).toEqual(['a'])
    expect(workRecords([card('a'), card('r', { group_project_id: 'p2', status: 'doing', repeat: true })], slots, 'month', '2026-11-28').map((x) => x.card.id)).toEqual(['a'])
    expect(workRecords([card('a'), card('r', { group_project_id: 'p2', status: 'wait', repeat: false })], slots, 'month', '2026-11-28').map((x) => x.card.id)).toEqual(['r', 'a']) // r has the hours
    // nor under 완료: a Repeat card marked done is still a weekly meeting (2026-12-08)
    expect(workRecords([card('r', { group_project_id: 'p2', status: 'done', repeat: true, done_at: '2026-11-26T09:00:00Z' })], slots, 'done', '2026-11-28')).toEqual([])
  })
})

describe('doingNow: the latest task half hour up to now', () => {
  const day = [slot('u1', '2026-11-28', 18), slot('u1', '2026-11-28', 19), slot('u1', '2026-11-28', 20, { description: '회의' }), slot('u1', '2026-11-28', 21, { description: '회의' }), slot('u1', '2026-11-28', 30)]
  it('since when, and the last half hour logged', () => {
    expect(doingNow(day, 21)).toMatchObject({ since: 20, lastEnd: 22, slot: { description: '회의' } })
    expect(doingNow(day, 19)).toMatchObject({ since: 18, lastEnd: 20 })
    expect(doingNow(day, 10)).toBeNull()
  })
})
