import { describe, expect, it } from 'vitest'
import { holidayNames } from '../src/domain/holidays'

describe('대한민국 공휴일 (2026-12-08)', () => {
  it('names the holidays on a date, with everyday names for 1월 1일 and 기독탄신일', () => {
    expect(holidayNames('2026-12-25')).toEqual(['크리스마스'])
    expect(holidayNames('2027-01-01')).toEqual(['신정'])
    expect(holidayNames('2026-09-25')).toEqual(['추석'])
  })
  it('includes substitute holidays and election days', () => {
    expect(holidayNames('2027-02-09')).toEqual(['대체공휴일(설날)'])
    expect(holidayNames('2027-12-27')).toEqual(['대체공휴일(크리스마스)'])
    expect(holidayNames('2026-06-03')).toEqual(['전국동시지방선거'])
  })
  it('has nothing on ordinary days or years not in the list', () => {
    expect(holidayNames('2026-12-24')).toEqual([])
    expect(holidayNames('2026-12-26')).toEqual([])
    expect(holidayNames('2030-12-25')).toEqual([])
  })
})
