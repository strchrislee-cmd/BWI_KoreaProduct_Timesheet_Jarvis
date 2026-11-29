import { describe, expect, it } from 'vitest'
import type { KanbanCard, KanbanMove } from '../src/domain/kanban'
import { acceptPlan, actualHours, requestProblem, taskIdLabel, type WorkRequest } from '../src/domain/requests'
import { teamsMessage } from '../src/domain/teams'
import type { TimeSlot } from '../src/domain/types'
import { weeklyReport } from '../src/domain/weeklyReport'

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
  it('accept now: reuse the same task row, put what was Doing on Hold', () => {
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

describe('weekly report draft', () => {
  it('hours by project with tasks, finished work, requests with budget vs actual, stuck cards', () => {
    const slots = [slot('2026-11-24', 18, { description: '설계' }), slot('2026-11-24', 19, { description: '설계' }), slot('2026-11-27', 20), slot('2026-11-27', 21), slot('2026-11-20', 18)]
    const cards = [card('c1', { status: 'done', description: '도면' , task_no: 7 }), card('c2', { description: '긴급 견적', task_no: 12, created_at: '2026-11-27T00:00:00Z' }), card('c3', { description: '견적 요청', status: 'wait', created_at: '2026-10-15T00:00:00Z' })]
    const moves: KanbanMove[] = [{ id: 1, card_id: 'c1', user_id: 'u1', from_status: 'doing', to_status: 'done', reason: 'manual', moved_at: '2026-11-26T05:00:00Z' }]
    const text = weeklyReport({
      monday: '2026-11-23',
      today: '2026-11-28',
      people: [{ id: 'u1', name: '이팀원' }],
      slots,
      cards,
      moves,
      requests: [req()],
      projectName: (id) => (id === 'p1' ? '프로젝트 A' : ''),
    })
    expect(text).toBe(
      [
        '# 주간 보고 초안 · 2026-11-23 ~ 2026-11-29',
        '',
        '## 이팀원 · 2h',
        '### 한 일',
        '- 프로젝트 A 2h: 설계(1h), 긴급 견적(1h)',
        '### 끝낸 일',
        '- 도면 (T-0007) · 11/26',
        '### 요청 받은 일',
        '- [긴급] T-0012 긴급 견적 · 예산 4h · 실제 1h · 진행 중',
        '### 오래 머문 일',
        '- 긴급 견적 · 45일째', // one card per Project · Type: titled by the Doing task, counted from 10/15
        '',
      ].join('\n'),
    )
  })
})
