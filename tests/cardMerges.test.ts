import { describe, expect, it } from 'vitest'
import { mergeRows, mergeSlots, mergeTargets, mergedInto, mergesInto, ownRowId, type CardMerge } from '../src/domain/cardMerges'
import { cardHistory, cardKey, collapseCards, isNonworkTask, isTaskSlot, planKanbanSync, type KanbanCard } from '../src/domain/kanban'
import { isNonworkText } from '../src/domain/labels'
import { workRecords } from '../src/domain/projectHub'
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
const merge = (from: string | null, to: string | null, p: Partial<CardMerge> = {}): CardMerge => ({
  id: `m-${from}-${to}`,
  user_id: 'u',
  group_project_id: 'p',
  label: '',
  from_type: from,
  to_type: to,
  merged_at: '2026-11-30T09:00:00Z',
  undone_at: null,
  ...p,
})

describe('다른 카드와 합치기 (0025)', () => {
  // the same work logged first as 개발-신규 (dev), then as 지원-생산 (sup)
  const rows = [
    card('r7', { work_type_id: 'dev', description: '개발 | 센서 보드', status: 'wait', updated_at: '2026-11-30T03:00:00Z' }),
    card('r4', { work_type_id: 'dev', description: '테스트요청' }),
    card('r8', { work_type_id: 'sup', description: '개발 | 센서 보드', status: 'doing', updated_at: '2026-11-30T08:00:00Z' }),
    card('x', { group_project_id: 'q', work_type_id: 'sup', description: '다른 프로젝트' }),
  ]

  it('the board shows the merged Type as the Type it was merged into: the same Task is one card (2026-12-08: other Tasks stay apart)', () => {
    const before = collapseCards(rows)
    expect(before.filter((g) => g.group_project_id === 'p')).toHaveLength(3)
    const shown = mergeRows(rows, [merge('sup', 'dev')])
    const groups = collapseCards(shown).filter((g) => g.group_project_id === 'p')
    expect(groups.map((g) => [g.work_type_id, g.description, g.status, [...g.memberIds].sort().join(',')])).toEqual([
      ['dev', '개발 | 센서 보드', 'doing', 'r7,r8'], // the row in Doing leads
      ['dev', '테스트요청', 'wait', 'r4'],
    ])
    // the rows remember their own Type; rows of other projects are untouched
    expect(shown.find((r) => r.id === 'r8')).toMatchObject({ work_type_id: 'dev', own_type: 'sup' })
    expect(shown.find((r) => r.id === 'x')).toBe(rows[3])
    // what merging names: a row stored with the card's own Type
    expect(ownRowId(groups[0], shown)).toBe('r7')
  })

  it('undone merges, other people and other projects do not count; chains follow (A → B → C)', () => {
    expect(mergeRows(rows, [merge('sup', 'dev', { undone_at: '2026-11-30T10:00:00Z' })])).toBe(rows)
    expect(mergeRows(rows, [merge('sup', 'dev', { user_id: 'someone' })]).find((r) => r.id === 'r8')?.work_type_id).toBe('sup')
    expect(mergeRows(rows, [merge('sup', 'dev', { group_project_id: 'q' })]).find((r) => r.id === 'r8')?.work_type_id).toBe('sup')
    const chain = mergeRows([card('a', { work_type_id: 'A' }), card('c', { work_type_id: 'C' })], [merge('A', 'B'), merge('B', 'C')])
    expect(chain.map((r) => r.work_type_id)).toEqual(['C', 'C'])
    // a loop (never made by the database) does not hang
    expect(mergeRows([card('a', { work_type_id: 'A' })], [merge('A', 'B'), merge('B', 'A')])[0].work_type_id).toBe('A')
  })

  it("the card detail: the merged card's half hours count, each marked with the Type it was logged with", () => {
    const day = [slot(18, { group_project_id: 'p', work_type_id: 'dev', description: '개발 | 센서 보드' }), slot(24, { group_project_id: 'p', work_type_id: 'sup', description: '개발 | 센서 보드' })]
    const k = cardKey({ group_project_id: 'p', label: '', work_type_id: 'dev', description: '개발 | 센서 보드' })
    expect(cardHistory(day, k)).toHaveLength(1)
    const shown = mergeSlots(day, [merge('sup', 'dev')])
    const h = cardHistory(shown, k)
    expect(h.map((x) => [x.from, x.ownType])).toEqual([
      [24, 'sup'],
      [18, undefined],
    ])
    expect(day[1].work_type_id).toBe('sup') // the Daily Log's rows are not changed
  })

  it('records and targets: what a card shows, and the cards it may be merged into', () => {
    const merges = [merge('sup', 'dev'), merge('old', 'dev', { id: 'undone', undone_at: '2026-11-30T10:00:00Z', merged_at: '2026-11-30T08:00:00Z' })]
    expect(mergesInto(merges, { user_id: 'u', group_project_id: 'p', label: '', work_type_id: 'dev' }).map((m) => m.id)).toEqual(['m-sup-dev', 'undone'])
    expect(mergedInto(merges, { user_id: 'u', group_project_id: 'p', label: '', work_type_id: 'sup' })?.to_type).toBe('dev')
    expect(mergedInto(merges, { user_id: 'u', group_project_id: 'p', label: '', work_type_id: 'old' })).toBeUndefined()
    const groups = collapseCards([...rows, card('t', { work_type_id: 'test', description: '시험' })])
    const sup = groups.find((g) => g.work_type_id === 'sup' && g.group_project_id === 'p')!
    // same project, another Type; one per Type (a merge moves the whole Type): the card with the same Task stands for it
    expect(mergeTargets(sup, groups, []).map((g) => g.id).sort()).toEqual(['r7', 't'])
    expect(mergeTargets({ ...sup, description: '새 일' }, groups, []).map((g) => g.work_type_id).sort()).toEqual(['dev', 'test'])
    expect(mergeTargets(sup, groups, [merge('test', 'dev')]).map((g) => g.id)).toEqual(['r7']) // not a card merged elsewhere
  })
})

describe('Non-Work rows make no card (2026-12-01)', () => {
  it("text that is only a Non-Work name, maybe with a time ('출근 08:55')", () => {
    expect(['출근 08:55', '퇴근 18:10', '점심(12:00~13:00)', '08:50 출근', '휴식', '출근 9시 5분'].map((t) => isNonworkText(t))).toEqual([true, true, true, true, true, true])
    expect(['휴식 공간 설계', '출근부 정리', '2041', ''].map((t) => isNonworkText(t))).toEqual([false, false, false, false])
    expect([isNonworkText('교육 09:00'), isNonworkText('교육 09:00', ['교육'])]).toEqual([false, true]) // the admins' Non-Work items count
  })

  it('a row with no project whose project text and Task are only that is not a task', () => {
    expect(isTaskSlot(slot(1, { description: '출근 08:55' }))).toBe(false)
    expect(isTaskSlot(slot(1, { label: '출근 08:55' }))).toBe(false)
    expect(isTaskSlot(slot(1, { group_project_id: 'p', description: '출근 08:55' }))).toBe(true) // on a project it is work
    expect(isTaskSlot(slot(1, { label: '품질', description: '출근 08:55' }))).toBe(true)
    expect(isNonworkTask({ group_project_id: null, label: '', description: '교육' }, ['교육'])).toBe(true)
  })

  it('the board sync makes no card for it and removes such cards made before', () => {
    const old = card('o', { group_project_id: null, description: '출근 08:55' })
    const plan = planKanbanSync([old, card('k', { description: '도면' })], [slot(17, { description: '출근 08:55' }), slot(18, { group_project_id: 'p', description: '도면' })], 18)
    expect(plan.remove).toEqual(['o'])
    expect(plan.create).toEqual([])
    expect(plan.moves).toEqual([{ id: 'k', to: 'doing' }])
    expect(planKanbanSync([], [slot(17, { description: '교육 9시' })], 17, ['교육']).create).toEqual([])
  })

  it('Home 업무 기록 leaves such cards out', () => {
    const recs = workRecords([card('o', { group_project_id: null, description: '출근 08:55' }), card('k', { description: '도면' })], [], 'week', '2026-11-30')
    expect(recs.map((r) => r.card.id)).toEqual(['k'])
  })
})
