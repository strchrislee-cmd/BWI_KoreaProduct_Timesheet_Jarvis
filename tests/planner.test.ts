import { describe, expect, it } from 'vitest'
import {
  canEditPlan,
  cleanPlan,
  dLabel,
  dayHints,
  dayX,
  isForMe,
  planProblem,
  planRange,
  planWhen,
  plansIn,
  sortPlans,
  upcomingPlans,
  visiblePlans,
  type PlanEvent,
  type PlanEventInput,
} from '../src/domain/planner'

// Gantt Planner (2026-12-06, 0037): team plan events — bars and one-day milestones — and where they show up.

const input = (over: Partial<PlanEventInput> = {}): PlanEventInput => ({ title: '시제품 검토', kind: 'bar', start_date: '2026-12-07', end_date: '2026-12-11', important: false, assignees: [], group_project_id: null, note: '', ...over })
let n = 0
const ev = (over: Partial<PlanEvent> = {}): PlanEvent => ({ id: `e${++n}`, created_by: 'w', created_at: '', updated_at: '', ...input(), ...over })

describe('Planner form', () => {
  it('trims, keeps a milestone to one day, and drops repeated people', () => {
    expect(cleanPlan(input({ title: '  출시  ', note: ' 메모 ', kind: 'milestone', start_date: '2026-12-18', end_date: '2026-12-30', assignees: ['a', 'b', 'a'] }))).toMatchObject({ title: '출시', note: '메모', start_date: '2026-12-18', end_date: '2026-12-18', assignees: ['a', 'b'] })
  })

  it('says what is wrong before saving', () => {
    expect(planProblem(input())).toBeNull()
    expect(planProblem(input({ title: '   ' }))).toBe('이름을 입력하세요.')
    expect(planProblem(input({ title: 'x'.repeat(201) }))).toMatch(/200자/)
    expect(planProblem(input({ end_date: '' }))).toBe('날짜를 넣어 주세요.')
    expect(planProblem(input({ end_date: '2026-12-06' }))).toBe('종료일이 시작일보다 빠릅니다.')
    expect(planProblem(input({ kind: 'milestone', end_date: '2026-12-06' }))).toBeNull() // a milestone's end follows its start
    expect(planProblem(input({ end_date: '2037-01-01' }))).toMatch(/10년/)
    expect(planProblem(input({ note: 'x'.repeat(2001) }))).toMatch(/2000자/)
  })

  it('changes and deletes: the one who added it, admins, L3s', () => {
    expect(canEditPlan({ created_by: 'w' }, { id: 'w', role: 'l1' })).toBe(true)
    expect(canEditPlan({ created_by: 'w' }, { id: 'x', role: 'l2' })).toBe(false)
    expect(canEditPlan({ created_by: 'w' }, { id: 'x', role: 'l3' })).toBe(true)
    expect(canEditPlan({ created_by: null }, { id: 'x', role: 'admin' })).toBe(true)
    expect(canEditPlan({ created_by: null }, { id: 'x', role: 'l1' })).toBe(false)
  })
})

describe('Planner lists', () => {
  it('for me: named, or nobody named (the whole team)', () => {
    expect(isForMe({ assignees: [] }, 'a')).toBe(true)
    expect(isForMe({ assignees: ['a', 'b'] }, 'a')).toBe(true)
    expect(isForMe({ assignees: ['b'] }, 'a')).toBe(false)
  })

  it('hides the events of authors out of sight (test accounts); an author gone = shown', () => {
    const list = [ev({ id: 'seen', created_by: 'w' }), ev({ id: 'test', created_by: 't' }), ev({ id: 'gone', created_by: null })]
    expect(visiblePlans(list, new Set(['w'])).map((e) => e.id)).toEqual(['seen', 'gone'])
  })

  it('in order by start, end, then name; the ones touching a range', () => {
    const list = [ev({ id: 'b', title: '나', start_date: '2026-12-07', end_date: '2026-12-09' }), ev({ id: 'a', title: '가', start_date: '2026-12-07', end_date: '2026-12-09' }), ev({ id: 'c', start_date: '2026-12-01', end_date: '2026-12-20' }), ev({ id: 'd', start_date: '2026-12-21', end_date: '2026-12-21' })]
    expect(sortPlans(list).map((e) => e.id)).toEqual(['c', 'a', 'b', 'd'])
    expect(plansIn(list, '2026-12-10', '2026-12-20').map((e) => e.id)).toEqual(['c'])
    expect(plansIn(list, '2026-12-21', '2026-12-31').map((e) => e.id)).toEqual(['d'])
  })
})

describe('Planner words', () => {
  it('D-day words', () => {
    expect(dLabel('2026-12-06', '2026-12-06')).toBe('오늘')
    expect(dLabel('2026-12-07', '2026-12-06')).toBe('내일')
    expect(dLabel('2026-12-18', '2026-12-06')).toBe('D-12')
    expect(dLabel('2026-12-03', '2026-12-06')).toBe('3일 지남')
    expect(dLabel('2027-01-01', '2026-12-31')).toBe('내일')
  })

  it('beside an event: a milestone’s day, or where a bar is', () => {
    const bar = { kind: 'bar' as const, start_date: '2026-12-07', end_date: '2026-12-11' }
    expect(planWhen(bar, '2026-12-05')).toBe('시작 D-2')
    expect(planWhen(bar, '2026-12-07')).toBe('마감 D-4')
    expect(planWhen(bar, '2026-12-11')).toBe('마감 오늘')
    expect(planWhen(bar, '2026-12-12')).toBe('끝남')
    expect(planWhen({ kind: 'milestone', start_date: '2026-12-18', end_date: '2026-12-18' }, '2026-12-06')).toBe('D-12')
  })

  it('the dates, short', () => {
    expect(planRange({ start_date: '2026-12-18', end_date: '2026-12-18' })).toBe('12/18')
    expect(planRange({ start_date: '2026-12-07', end_date: '2027-01-02' })).toBe('12/7–1/2')
  })
})

describe('Daily Log hint and Home 다가오는 일정', () => {
  const day = '2026-12-07'
  const list = [
    ev({ id: 'going', start_date: '2026-12-01', end_date: '2026-12-20' }),
    ev({ id: 'due', start_date: '2026-12-08', end_date: '2026-12-10' }),
    ev({ id: 'm7', kind: 'milestone', start_date: '2026-12-14', end_date: '2026-12-14' }),
    ev({ id: 'm8', kind: 'milestone', start_date: '2026-12-15', end_date: '2026-12-15' }),
    ev({ id: 'past', start_date: '2026-12-01', end_date: '2026-12-06' }),
    ev({ id: 'other', start_date: '2026-12-07', end_date: '2026-12-07', assignees: ['b'] }),
    ev({ id: 'mine', start_date: '2026-12-07', end_date: '2026-12-07', assignees: ['a', 'b'], important: true }),
  ]

  it('hint: going on that day, or ending within 7 days after it — for me — soonest end first', () => {
    expect(dayHints(list, 'a', day).map((e) => e.id)).toEqual(['mine', 'due', 'm7', 'going'])
    expect(dayHints(list, 'b', day).map((e) => e.id)).toContain('other')
    expect(dayHints([], 'a', day)).toEqual([])
  })

  it('Home: important or a milestone, ending today to 13 days ahead, for me', () => {
    const home = [...list, ev({ id: 'imp', important: true, start_date: '2026-11-30', end_date: '2026-12-19' }), ev({ id: 'far', important: true, start_date: '2026-12-21', end_date: '2026-12-21' }), ev({ id: 'm20', kind: 'milestone', start_date: '2026-12-20', end_date: '2026-12-20' })]
    expect(upcomingPlans(home, 'a', day).map((e) => e.id)).toEqual(['mine', 'm7', 'm8', 'imp', 'm20']) // 12/20 = the 14th day
    expect(upcomingPlans(home, 'a', '2026-12-08').map((e) => e.id)).toEqual(['m7', 'm8', 'imp', 'm20', 'far'])
  })
})

describe('Planner chart position', () => {
  const days = [
    { date: '2026-12-07', end: '2026-12-07' },
    { date: '2026-12-08', end: '2026-12-08' },
  ]
  const weeks = [
    { date: '2026-12-07', end: '2026-12-13' },
    { date: '2026-12-14', end: '2026-12-20' },
  ]

  it('a day’s start and end across day and week columns; outside the range held at the edges', () => {
    expect(dayX(days, 40, '2026-12-08', 'start')).toBe(40)
    expect(dayX(days, 40, '2026-12-08', 'end')).toBe(80)
    expect(dayX(weeks, 70, '2026-12-14', 'start')).toBe(70)
    expect(dayX(weeks, 70, '2026-12-09', 'end')).toBe(30)
    expect(dayX(weeks, 70, '2026-12-01', 'start')).toBe(0)
    expect(dayX(weeks, 70, '2026-12-31', 'end')).toBe(140)
    expect(dayX([], 70, '2026-12-09', 'end')).toBe(0)
  })
})
