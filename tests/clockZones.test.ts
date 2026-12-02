import { describe, expect, it } from 'vitest'
import { DEFAULT_CLOCK_ZONE, zonedClock } from '../src/lib/clockZones'
import { readPrefs } from '../src/data/preferences'

describe('Home 시계 (2026-12-02)', () => {
  const now = new Date('2026-12-02T05:35:00Z')
  it('the date and time in Melbourne, Korea and North Carolina', () => {
    expect(zonedClock(now, 'Asia/Seoul')).toEqual({ date: '12월 2일 (수)', time: '14:35' })
    expect(zonedClock(now, 'Australia/Melbourne')).toEqual({ date: '12월 2일 (수)', time: '16:35' }) // summer time (+11)
    expect(zonedClock(now, 'America/New_York')).toEqual({ date: '12월 2일 (수)', time: '00:35' })
    expect(zonedClock(new Date('2026-12-02T04:00:00Z'), 'America/New_York')).toEqual({ date: '12월 1일 (화)', time: '23:00' })
  })
  it('Korea unless chosen otherwise (kept in preferences)', () => {
    expect(DEFAULT_CLOCK_ZONE).toBe('Asia/Seoul')
    expect(readPrefs({} as never).homeClockZone).toBe('Asia/Seoul')
    expect(readPrefs({ homeClockZone: 'Australia/Melbourne' } as never).homeClockZone).toBe('Australia/Melbourne')
    expect(readPrefs({ homeClockZone: 'Mars/Base' } as never).homeClockZone).toBe('Asia/Seoul')
  })
})
