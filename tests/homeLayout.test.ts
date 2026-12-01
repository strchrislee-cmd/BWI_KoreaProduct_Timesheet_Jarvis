import { describe, expect, it } from 'vitest'
import { DEFAULT_HOME, HOME_COLS, HOME_ROWS_MAX, addWidget, missingWidgets, moveWidget, readHome, removeWidget, resizeWidget } from '../src/domain/homeLayout'

describe('Home widgets (2026-11-29)', () => {
  it('nothing saved: the default five (퀵링크 since 2026-11-30); an emptied page stays empty', () => {
    expect(readHome(undefined).map((x) => x.type)).toEqual(['today', 'team', 'worklog', 'leave', 'quicklinks', 'notices'])
    expect(readHome([])).toEqual([])
  })

  it('reading a saved layout drops unknown and repeated widgets and keeps sizes inside the grid', () => {
    const out = readHome([{ type: 'leave', w: 9, h: 0 }, { type: 'nope' }, { type: 'leave', w: 1, h: 1 }, { type: 'today' }])
    expect(out).toEqual([
      { type: 'leave', w: HOME_COLS, h: 1 },
      { type: 'today', w: 1, h: 2 },
    ])
  })

  it('add (once), remove, and what the + slot offers', () => {
    const one = removeWidget(DEFAULT_HOME, 'team')
    expect(missingWidgets(one)).toEqual(['team'])
    const back = addWidget(one, 'team')
    expect(back.at(-1)).toEqual({ type: 'team', w: 1, h: 2 })
    expect(addWidget(back, 'team')).toBe(back)
  })

  it('resize snaps to whole columns and rows, within the grid', () => {
    expect(resizeWidget(DEFAULT_HOME, 'today', 2.6, 0.2).find((x) => x.type === 'today')).toEqual({ type: 'today', w: 3, h: 1 })
    expect(resizeWidget(DEFAULT_HOME, 'today', 99, 99).find((x) => x.type === 'today')).toEqual({ type: 'today', w: HOME_COLS, h: HOME_ROWS_MAX })
  })

  it('move puts a widget at another place in the order', () => {
    expect(moveWidget(DEFAULT_HOME, 'leave', 0).map((x) => x.type)).toEqual(['leave', 'today', 'team', 'worklog', 'quicklinks', 'notices'])
    expect(moveWidget(DEFAULT_HOME, 'today', 9).map((x) => x.type)).toEqual(['team', 'worklog', 'leave', 'quicklinks', 'notices', 'today'])
  })
})
