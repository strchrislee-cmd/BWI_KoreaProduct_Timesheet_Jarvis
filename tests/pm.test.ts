import { describe, expect, it } from 'vitest'
import type { KanbanCard } from '../src/domain/kanban'
import { acceptPlan, actualHours, requestProblem, taskIdLabel, type WorkRequest } from '../src/domain/requests'
import { teamsMessage } from '../src/domain/teams'
import type { TimeSlot } from '../src/domain/types'

const req = (p: Partial<WorkRequest> = {}): WorkRequest => ({
  id: 'r1',
  from_id: 'pm',
  to_id: 'u1',
  group_project_id: 'p1',
  label: '',
  work_type_id: null,
  task: '긴급 견적',
  reason: '고객사 요청',
  priority: 'urgent',
  due_date: '2026-12-01',
  budget_hours: 4,
  status: 'accepted',
  answer: '',
  answered_at: '2026-11-27T01:00:00Z',
  card_id: 'c2',
  created_at: '2026-11-27T00:30:00Z',
  ...p,
})
const slot = (work_date: string, slot_index: number, p: Partial<TimeSlot> = {}): TimeSlot => ({
  user_id: 'u1',
  work_date,
  slot_index,
  kind: 'work',
  group_project_id: 'p1',
  label: '',
  description: '긴급 견적',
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
  description: '설계',
  status: 'doing',
  sort_order: 0,
  created_at: '2026-11-20T00:00:00Z',
  updated_at: '2026-11-27T00:00:00Z',
  done_at: null,
  ...p,
})

describe('requests', () => {
  it('Task IDs read T-0012', () => {
    expect(taskIdLabel(12)).toBe('T-0012')
    expect(taskIdLabel(null)).toBe('')
  })
  it('checks a new request', () => {
    expect(requestProblem({ to_id: 'u1', task: ' ' }, 'pm')).toMatch(/Task/)
    expect(requestProblem({ to_id: 'pm', task: 'x' }, 'pm')).toMatch(/자기 자신/)
    expect(requestProblem({ to_id: 'u1', task: 'x', budget_hours: 0 }, 'pm')).toMatch(/예산/)
    expect(requestProblem({ to_id: 'u1', task: 'x', budget_hours: 2.5 }, 'pm')).toBeNull()
  })
  it('actual hours: the person’s half hours on that task since it was asked', () => {
    const slots = [slot('2026-11-27', 20), slot('2026-11-27', 21), slot('2026-11-26', 20), slot('2026-11-27', 22, { description: '다른 일' }), slot('2026-11-27', 23, { user_id: 'u2' })]
    expect(actualHours(req(), slots)).toBe(1)
  })
  it('accept now: reuse the same task row, put what was Doing on Paused', () => {
    const cards = [card('c1'), card('c2', { description: '긴급 견적', status: 'todo' }), card('c3', { user_id: 'u2' })]
    const now = acceptPlan(req(), cards, true)
    expect([now.existing?.id, now.to, now.hold.map((c) => c.id)]).toEqual(['c2', 'doing', ['c1']])
    const later = acceptPlan(req({ task: '새 일' }), cards, false)
    expect([later.existing, later.to, later.hold]).toEqual([null, 'todo', []])
  })
})

describe('Teams message', () => {
  it('a new request: priority, who to whom, Task, reason, due and budget, a link', () => {
    const m = teamsMessage('created', req(), (id) => ({ pm: '김PM', u1: '이팀원' })[id] ?? id, 'https://app.example/team/requests')
    const c = m.attachments[0].content as { body: { text: string }[]; actions: { url: string }[] }
    expect(c.body.map((b) => b.text)).toEqual(['[긴급] 김PM → @이팀원: 업무 요청', 'Task: 긴급 견적', '이유: 고객사 요청', '마감 2026-12-01 · 예산 4h'])
    expect(c.actions[0].url).toBe('https://app.example/team/requests')
  })
})
