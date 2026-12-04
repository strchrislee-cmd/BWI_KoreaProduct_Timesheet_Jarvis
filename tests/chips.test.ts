import { describe, expect, it } from 'vitest'
import { CHIP_CHARS, CHIP_MAX, CHIP_MIN, clampChipChars } from '../src/domain/chips'

describe('칩 글자 수', () => {
  it('is 8 by default, 5–12 as in org_settings (0034)', () => {
    expect(CHIP_CHARS).toBe(8)
    expect([CHIP_MIN, CHIP_MAX]).toEqual([5, 12])
  })
  it('keeps a whole number within 5–12', () => {
    expect(clampChipChars(9)).toBe(9)
    expect(clampChipChars(4)).toBe(5)
    expect(clampChipChars(13)).toBe(12)
    expect(clampChipChars(7.6)).toBe(8)
    expect(clampChipChars('10')).toBe(10)
  })
  it('falls back to 8 for anything that is not a number', () => {
    expect(clampChipChars(undefined)).toBe(8)
    expect(clampChipChars('abc')).toBe(8)
  })
})
