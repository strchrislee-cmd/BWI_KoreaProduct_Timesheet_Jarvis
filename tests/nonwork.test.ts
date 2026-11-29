import { describe, expect, it } from 'vitest'
import { resolveLabel } from '../src/domain/labels'
import { DEFAULT_NONWORK, defaultNonworkItems, nonworkColorKey, nonworkNameOf, nonworkNameProblem, sortNonwork } from '../src/domain/nonwork'
import { NONWORK_KEY, categoryColor, defaultCategoryColor, templateColor } from '../src/pages/timesheets/colors'
import type { TaskTemplate } from '../src/domain/types'

const prefs = (categoryColors: Record<string, string> = {}) => ({ categoryColors, palette: [] })

describe('Non-Work items (2026-11-29)', () => {
  it('starts with 점심 · 휴식 · 퇴근 in that order', () => {
    expect(defaultNonworkItems().map((x) => x.name)).toEqual(DEFAULT_NONWORK)
    expect(sortNonwork([{ id: 'b', name: '교육', sort_order: 4 }, ...defaultNonworkItems()]).map((x) => x.name)).toEqual(['점심', '휴식', '퇴근', '교육'])
  })

  it('checks a new name: not blank, not too long, not already there', () => {
    const list = defaultNonworkItems()
    expect(nonworkNameProblem('  ', list)).toMatch(/입력/)
    expect(nonworkNameProblem('가'.repeat(41), list)).toMatch(/40자/)
    expect(nonworkNameProblem(' 휴식 ', list)).toMatch(/이미/)
    expect(nonworkNameProblem('교육', list)).toBeNull()
  })

  it('an added item typed in the Daily Log is Non-Work, not unmapped work', () => {
    expect(resolveLabel('교육', [], [])).toEqual({ kind: 'work', group_project_id: null })
    expect(resolveLabel('교육', [], [], ['점심', '교육'])).toEqual({ kind: 'nonwork', group_project_id: null })
    expect(resolveLabel('점심', [], [])).toEqual({ kind: 'nonwork', group_project_id: null })
  })

  it('each item has its own colour, else the shared Non-Work colour, else gray', () => {
    expect(nonworkNameOf(nonworkColorKey('교육'))).toBe('교육')
    expect(nonworkNameOf('p1')).toBeNull()
    expect(categoryColor('nonwork', undefined, prefs(), '점심')).toBe(defaultCategoryColor('nonwork'))
    expect(categoryColor('nonwork', undefined, prefs({ [NONWORK_KEY]: '#111111' }), '점심')).toBe('#111111')
    const p = prefs({ [NONWORK_KEY]: '#111111', [nonworkColorKey('점심')]: '#222222' })
    expect(categoryColor('nonwork', undefined, p, '점심')).toBe('#222222')
    expect(categoryColor('nonwork', undefined, p, '휴식')).toBe('#111111')
  })

  it('a Non-Work quick task without its own colour follows the item colour', () => {
    const t = { kind: 'nonwork', label: '점심', color: null } as TaskTemplate
    expect(templateColor(t, undefined, prefs({ [nonworkColorKey('점심')]: '#333333' }))).toBe('#333333')
  })
})
