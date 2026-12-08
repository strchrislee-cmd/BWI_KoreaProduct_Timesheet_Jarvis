import { describe, expect, it } from 'vitest'
import type { CardMerge } from '../src/domain/cardMerges'
import type { KanbanCard } from '../src/domain/kanban'
import { ALL_PROJECTS, allProjects, myProjects, projectKeyOf } from '../src/domain/myProjects'
import type { TimeSlot } from '../src/domain/types'

const slot = (i: number, p: Partial<TimeSlot>): TimeSlot =>
  ({ user_id: 'u', work_date: '2026-11-30', slot_index: i, kind: 'work', group_project_id: null, label: '', description: '', details: '', focus: null, work_type_id: null, ...p }) as TimeSlot
const card = (id: string, p: Partial<KanbanCard>): KanbanCard => ({
  id,
  user_id: 'u',
  group_project_id: 'p',
  label: '',
  work_type_id: null,
  description: '',
  status: 'wait',
  sort_order: 1,
  created_at: '2026-11-29T01:00:00Z',
  updated_at: '2026-11-29T01:00:00Z',
  done_at: null,
  ...p,
})

describe('내 프로젝트 (2026-12-01)', () => {
  it('one entry per project with cards: count per column, hours, cards with no Daily Log record; latest first', () => {
    const rows = [
      // 센서 보드 개발: a card per Project · Type · Task (2026-12-08)
      card('a1', { work_type_id: 'meet', description: '주간 회의', status: 'wait', updated_at: '2026-11-30T03:00:00Z' }),
      card('a2', { work_type_id: 'meet', description: '', status: 'wait', created_at: '2026-11-28T01:00:00Z' }),
      card('b', { work_type_id: null, description: '', status: 'wait', updated_at: '2026-11-30T01:00:00Z' }),
      card('c', { work_type_id: 'dev', description: '회로 검토', status: 'done', updated_at: '2026-11-30T02:00:00Z' }),
      // typed project text (not mapped)
      card('x', { group_project_id: null, label: ' 사내 교육 ', description: '안전', status: 'doing', updated_at: '2026-11-29T05:00:00Z' }),
    ]
    const slots = [
      slot(18, { group_project_id: 'p', work_type_id: 'meet', description: '주간 회의' }),
      slot(19, { group_project_id: 'p', work_type_id: 'meet', description: '주간 회의' }),
      slot(20, { group_project_id: 'p', work_type_id: 'dev', description: '회로 검토' }),
      slot(21, { group_project_id: null, label: '사내 교육', description: '안전' }),
      slot(24, { kind: 'nonwork', label: '점심' }),
    ]
    const out = myProjects(rows, slots, [])
    expect(out.map((p) => p.key)).toEqual(['p', '~사내 교육'])
    const [p, x] = out
    expect(p.counts).toEqual({ backlog: 0, todo: 0, wait: 3, doing: 0, donecheck: 0, done: 1, repeat: 0 })
    expect(p.hours).toBe(1.5)
    // Project · (no Type) and 회의 with no Task: no half hour anywhere → no record
    expect(p.noRecord).toBe(2)
    expect(p.cards.find((c) => c.g.memberIds.includes('b'))?.hours).toBe(0)
    // 회의 · 주간 회의 and 회의 with no Task are two cards: the same Project · Type, another Task
    const meet = p.cards.find((c) => c.g.memberIds.includes('a1'))!
    expect(meet.g.memberIds).toEqual(['a1'])
    expect(meet.hours).toBe(1)
    expect(meet.first).toBe('2026-11-29')
    expect(p.cards.find((c) => c.g.memberIds.includes('a2'))).toMatchObject({ hours: 0, first: '2026-11-28' })
    expect(x).toMatchObject({ group_project_id: null, label: '사내 교육', noRecord: 0, hours: 0.5, counts: { doing: 1 } })
    expect(projectKeyOf({ group_project_id: null, label: ' 사내 교육 ' })).toBe('~사내 교육')
  })

  it("merged cards count once, inside the card they were merged into, with the merged card's hours", () => {
    const rows = [card('d', { work_type_id: 'dev', description: '보드', status: 'wait' }), card('s', { work_type_id: 'sup', description: '보드', status: 'doing', updated_at: '2026-11-30T03:00:00Z' })]
    const slots = [slot(18, { group_project_id: 'p', work_type_id: 'dev', description: '보드' }), slot(19, { group_project_id: 'p', work_type_id: 'sup', description: '보드' })]
    const merges: CardMerge[] = [{ id: 'm', user_id: 'u', group_project_id: 'p', label: '', from_type: 'dev', to_type: 'sup', merged_at: '2026-11-30T09:00:00Z', undone_at: null }]
    const [p] = myProjects(rows, slots, merges)
    expect(p.cards).toHaveLength(1)
    expect(p.cards[0].hours).toBe(1)
    expect(p.counts.doing).toBe(1)
    expect(p.noRecord).toBe(0)
  })

  it('합계 → 전체 프로젝트 (2026-12-04): every project\'s cards together, counted the same way; its key is no project\'s key', () => {
    const rows = [
      card('a', { work_type_id: 'dev', description: '회로 검토', status: 'wait', updated_at: '2026-11-30T03:00:00Z' }),
      card('b', { group_project_id: 'q', work_type_id: null, description: '', status: 'done', updated_at: '2026-11-30T05:00:00Z' }),
      card('x', { group_project_id: null, label: '사내 교육', description: '안전', status: 'wait' }),
    ]
    const list = myProjects(rows, [slot(20, { group_project_id: 'p', work_type_id: 'dev', description: '회로 검토' })], [])
    const all = allProjects(list)
    expect(all.key).toBe(ALL_PROJECTS)
    expect(list.some((p) => p.key === ALL_PROJECTS)).toBe(false)
    expect(all.counts).toEqual({ backlog: 0, todo: 0, wait: 2, doing: 0, donecheck: 0, done: 1, repeat: 0 })
    expect(all.cards.flatMap((c) => c.g.memberIds).sort()).toEqual(['a', 'b', 'x'])
    expect(all).toMatchObject({ noRecord: 2, hours: 0.5, lastActive: list[0].lastActive })
    expect(allProjects([]).cards).toEqual([])
  })
})
