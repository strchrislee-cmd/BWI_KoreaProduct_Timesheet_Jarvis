import { describe, expect, it } from 'vitest'
import { MIN_DRAG, arrowHead, bigEnough, markBox, markSizes, stampText, trianglePoints } from '../src/domain/photoMarkup'

describe('moment photo editor (2026-12-14)', () => {
  it('a shape keeps the same box whichever way it was dragged', () => {
    expect(markBox({ x1: 10, y1: 20, x2: 110, y2: 70 })).toEqual({ x: 10, y: 20, w: 100, h: 50 })
    expect(markBox({ x1: 110, y1: 70, x2: 10, y2: 20 })).toEqual({ x: 10, y: 20, w: 100, h: 50 })
  })

  it('a triangle has its point at the top middle and its base along the bottom', () => {
    expect(trianglePoints({ x1: 100, y1: 80, x2: 0, y2: 0 })).toEqual([
      { x: 50, y: 0 },
      { x: 100, y: 80 },
      { x: 0, y: 80 },
    ])
  })

  it('the arrow head sits at the end of the drag and points along it', () => {
    const [tip, a, b] = arrowHead({ x1: 0, y1: 0, x2: 100, y2: 0 }, 20)
    expect(tip).toEqual({ x: 100, y: 0 })
    // both back corners are behind the tip, one on each side of the line, mirror images
    expect(a.x).toBeCloseTo(100 - 20 * Math.cos((25 * Math.PI) / 180))
    expect(b.x).toBeCloseTo(a.x)
    expect(a.y).toBeCloseTo(-b.y)
    expect(Math.abs(a.y)).toBeCloseTo(20 * Math.sin((25 * Math.PI) / 180))
  })

  it('a short drag is a click, not a mark', () => {
    expect(bigEnough({ x1: 0, y1: 0, x2: MIN_DRAG - 1, y2: 0 })).toBe(false)
    expect(bigEnough({ x1: 0, y1: 0, x2: 3, y2: 4 })).toBe(false)
    expect(bigEnough({ x1: 0, y1: 0, x2: MIN_DRAG, y2: 0 })).toBe(true)
  })

  it('lines and text grow with the picture, with a smallest size', () => {
    expect(markSizes(1280, 720)).toEqual({ line: 5, text: 33, stamp: 24 })
    expect(markSizes(200, 120)).toEqual({ line: 3, text: 18, stamp: 14 })
  })

  it('the time stamp reads YYYY-MM-DD HH:MM', () => {
    expect(stampText(new Date(2026, 11, 4, 9, 5))).toBe('2026-12-04 09:05')
  })
})
