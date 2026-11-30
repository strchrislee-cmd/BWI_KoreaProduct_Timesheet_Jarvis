import { describe, expect, it } from 'vitest'
import { EMPTY_TASK_LABEL, quickTaskFor, quickTaskName } from '../src/domain/quickTasks'
import type { TaskTemplate } from '../src/domain/types'

describe('quick task names', () => {
  it('uses the Task; an empty Task reads (내용 없음), never the project name', () => {
    expect(quickTaskName({ description: '도면 검토' })).toBe('도면 검토')
    expect(quickTaskName({ description: '' })).toBe(EMPTY_TASK_LABEL)
    expect(quickTaskName({ description: '   ' })).toBe('(내용 없음)')
  })
})

describe('quick add preset slots', () => {
  it('reads saved slots defensively; items without a slot are in slot 1', async () => {
    const { readQuickSlots, slotOf, slotLabel, DEFAULT_QUICK_SLOTS } = await import('../src/domain/quickTasks')
    expect(readQuickSlots(undefined)).toEqual(DEFAULT_QUICK_SLOTS)
    const s = readQuickSlots({ active: 2, names: ['2026 Q1', 5, '  '], of: { a: 2, b: 0, c: 9, d: 'x' } })
    expect(s.active).toBe(2)
    expect(s.names).toEqual(['2026 Q1', '', '', ''])
    expect(s.of).toEqual({ a: 2 }) // 0 is the default, 9 and 'x' are not slots
    expect(slotOf(s, 'a')).toBe(2)
    expect(slotOf(s, 'zzz')).toBe(0)
    expect(slotLabel(s, 0)).toBe('2026 Q1')
    expect(slotLabel(s, 3)).toBe('4Q') // default names follow the quarters
    expect(readQuickSlots({ active: 7 }).active).toBe(0)
  })
})

describe('quick-add items in the Daily Log (2026-11-30)', () => {
  const t = (x: Partial<TaskTemplate>): TaskTemplate => ({ id: 'q', user_id: 'u', kind: 'work', group_project_id: 'meet', label: '', description: 'INT | Daily_Scrum', work_type_id: null, sort_order: 1, color: null, created_at: '', ...x })
  const row = (x: Partial<{ kind: 'work' | 'nonwork'; group_project_id: string | null; label: string; description: string }>) => ({ kind: 'work' as const, group_project_id: 'meet', label: '', description: 'INT | Daily_Scrum', ...x })

  it('a row is a quick-add item when its Project and Task are the same (Type does not matter, spaces neither)', () => {
    const list = [t({ id: 'a' }), t({ id: 'b', description: '이메일 및 일반업무', group_project_id: 'general' })]
    expect(quickTaskFor(list, row({}))?.id).toBe('a')
    expect(quickTaskFor(list, row({ description: '  INT |  Daily_Scrum ' }))?.id).toBe('a')
    expect(quickTaskFor(list, row({ group_project_id: 'general', description: '이메일 및 일반업무' }))?.id).toBe('b')
    expect(quickTaskFor(list, row({ group_project_id: 'other' }))).toBeUndefined()
    expect(quickTaskFor(list, row({ description: 'INT | Weekly' }))).toBeUndefined()
  })

  it('no Task, no chip; Non-Work items match by name; the first in the given order wins', () => {
    expect(quickTaskFor([t({ description: '' })], row({ description: '' }))).toBeUndefined()
    expect(quickTaskFor([t({ kind: 'nonwork', group_project_id: null, label: '휴식', description: '산책' })], row({ kind: 'nonwork', group_project_id: null, label: '휴식', description: '산책' }))).toBeDefined()
    expect(quickTaskFor([t({ id: 'first' }), t({ id: 'second' })], row({}))?.id).toBe('first')
  })
})
