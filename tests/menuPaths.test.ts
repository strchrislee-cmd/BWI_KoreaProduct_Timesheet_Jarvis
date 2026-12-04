import { describe, expect, it } from 'vitest'
import { legacyPath } from '../src/lib/menuPaths'

describe('legacyPath: old /timesheets addresses open the same screen in the new menu groups', () => {
  it('maps every old tab', () => {
    expect(legacyPath('/timesheets')).toBe('/work')
    expect(legacyPath('/timesheets/')).toBe('/work')
    expect(legacyPath('/timesheets/kanban')).toBe('/work/kanban')
    expect(legacyPath('/timesheets/weekly')).toBe('/work/weekly')
    expect(legacyPath('/timesheets/org')).toBe('/team/org')
    expect(legacyPath('/timesheets/group')).toBe('/team/group')
    expect(legacyPath('/timesheets/leave/')).toBe('/team/calendar')
    expect(legacyPath('/timesheets/projects')).toBe('/projects/mapping')
  })
  it('sends unknown old tabs to Daily Log', () => {
    expect(legacyPath('/timesheets/nope')).toBe('/work')
  })
})
