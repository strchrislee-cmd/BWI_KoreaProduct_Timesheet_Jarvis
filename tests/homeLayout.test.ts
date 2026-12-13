import { describe, expect, it } from 'vitest'
import { DEFAULT_HOME, HOME_COLS, HOME_ROWS_MAX, WIDGET_TYPES, addWidget, missingWidgets, moveWidget, readHome, removeWidget, resizeWidget } from '../src/domain/homeLayout'
import { readPrefs } from '../src/data/preferences'

describe('Home widgets (2026-11-29)', () => {
  it('nothing saved: the default five (퀵링크 since 2026-11-30); an emptied page stays empty', () => {
    expect(readHome(undefined).map((x) => x.type)).toEqual(['today', 'team', 'worklog', 'leave', 'plans', 'quicklinks', 'notices', 'news'])
    expect(readHome([], WIDGET_TYPES)).toEqual([])
  })

  it('reading a saved layout drops unknown and repeated widgets and keeps sizes inside the grid', () => {
    const out = readHome([{ type: 'leave', w: 9, h: 0 }, { type: 'nope' }, { type: 'leave', w: 1, h: 1 }, { type: 'today' }], WIDGET_TYPES)
    expect(out).toEqual([
      { type: 'leave', w: HOME_COLS, h: 1 },
      { type: 'today', w: 2, h: 2 },
    ])
  })

  it('add (once), remove, and what the + slot offers', () => {
    const one = removeWidget(DEFAULT_HOME, 'team')
    expect(missingWidgets(one)).toEqual(['team'])
    const back = addWidget(one, 'team')
    expect(back.at(-1)).toEqual({ type: 'team', w: 2, h: 2 })
    expect(addWidget(back, 'team')).toBe(back)
  })

  it('resize snaps to whole columns and rows, within the grid', () => {
    expect(resizeWidget(DEFAULT_HOME, 'today', 2.6, 0.2).find((x) => x.type === 'today')).toEqual({ type: 'today', w: 3, h: 1 })
    expect(resizeWidget(DEFAULT_HOME, 'today', 99, 99).find((x) => x.type === 'today')).toEqual({ type: 'today', w: HOME_COLS, h: HOME_ROWS_MAX })
  })

  it('move puts a widget at another place in the order', () => {
    expect(moveWidget(DEFAULT_HOME, 'leave', 0).map((x) => x.type)).toEqual(['leave', 'today', 'team', 'worklog', 'plans', 'quicklinks', 'notices', 'news'])
    expect(moveWidget(DEFAULT_HOME, 'today', 9).map((x) => x.type)).toEqual(['team', 'worklog', 'leave', 'plans', 'quicklinks', 'notices', 'news', 'today'])
  })

  it('widgets added to Home after a layout was saved go at the end; removed ones stay removed (2026-12-01)', () => {
    // saved before 퀵링크 (2026-11-30) and 최근 공지 (2026-12-01): those two join at the end, with their default size
    const legacy = [{ type: 'worklog', w: 4, h: 2 }, { type: 'today', w: 2, h: 2 }]
    expect(readHome(legacy, undefined, HOME_COLS)).toEqual([
      { type: 'worklog', w: 4, h: 2 },
      { type: 'today', w: 2, h: 2 },
      { type: 'plans', w: 4, h: 1 },
      { type: 'quicklinks', w: 4, h: 2 },
      { type: 'notices', w: 4, h: 1 },
      { type: 'news', w: 4, h: 2 },
    ])
    // the first four were there already: one removed back then stays removed (team, leave)
    expect(readHome(legacy).map((x) => x.type)).not.toContain('team')
    // saved with what Home had then (퀵링크 removed by the person): only the newer widget joins
    expect(readHome(legacy, ['today', 'team', 'worklog', 'leave', 'quicklinks']).map((x) => x.type)).toEqual(['worklog', 'today', 'plans', 'notices', 'news'])
    // saved with the seven widgets there were before 다가오는 일정 (2026-12-06): it joins at the end
    expect(readHome(legacy, ['today', 'team', 'worklog', 'leave', 'quicklinks', 'notices', 'news']).map((x) => x.type)).toEqual(['worklog', 'today', 'plans'])
    // saved with everything: exactly as saved
    expect(readHome(legacy, WIDGET_TYPES, HOME_COLS)).toEqual(legacy)
  })

  it('a layout saved on the 4-column Home keeps its look on the 8-column Home: each width doubles (2026-12-14)', () => {
    expect(HOME_COLS).toBe(8)
    const old = [{ type: 'worklog', w: 2, h: 2 }, { type: 'today', w: 1, h: 2 }, { type: 'leave', w: 4, h: 1 }]
    expect(readHome(old, WIDGET_TYPES)).toEqual([
      { type: 'worklog', w: 4, h: 2 },
      { type: 'today', w: 2, h: 2 },
      { type: 'leave', w: 8, h: 1 },
    ])
    // saved on the 8-column Home: one column (the old half column) stays one column
    expect(readHome([{ type: 'today', w: 1, h: 2 }], WIDGET_TYPES, 8)).toEqual([{ type: 'today', w: 1, h: 2 }])
  })

  it('preferences write the widgets Home has with the layout, so a widget removed and saved stays removed', () => {
    const before = readPrefs({ home: [{ type: 'today', w: 1, h: 2 }] } as never)
    expect(before.home.map((x) => x.type)).toEqual(['today', 'plans', 'quicklinks', 'notices', 'news'])
    expect(before.homeKnown).toEqual(WIDGET_TYPES)
    // the person removes 최근 공지 and saves: the stored preferences carry homeKnown with the layout
    const saved = { ...before, home: removeWidget(before.home, 'notices') }
    expect(readPrefs(saved as never).home.map((x) => x.type)).toEqual(['today', 'plans', 'quicklinks', 'news'])
    // the 4-column width (1) became 2 once; saved with homeCols it stays 2, not doubled again
    expect(before.homeCols).toBe(HOME_COLS)
    expect(readPrefs(saved as never).home[0]).toEqual({ type: 'today', w: 2, h: 2 })
  })
})
