// Moment photo editor (2026-12-14): marks drawn on a pasted picture before it is kept — arrow, box, triangle, circle
// (solid or dashed), text, and a time stamp that can be turned off. Pure geometry here (tested in
// tests/photoMarkup.test.ts); the drawing is in src/pages/timesheets/PhotoMarkup.tsx.

export type MarkTool = 'arrow' | 'rect' | 'triangle' | 'circle' | 'text'

export type Mark =
  | { kind: 'arrow' | 'rect' | 'triangle' | 'circle'; x1: number; y1: number; x2: number; y2: number; dashed: boolean }
  | { kind: 'text'; x: number; y: number; text: string }

type P = { x: number; y: number }

/** the box between two corners, whichever way it was dragged */
export function markBox(m: { x1: number; y1: number; x2: number; y2: number }) {
  return { x: Math.min(m.x1, m.x2), y: Math.min(m.y1, m.y2), w: Math.abs(m.x2 - m.x1), h: Math.abs(m.y2 - m.y1) }
}

/** a triangle standing in the box: the point at the top middle, the base along the bottom */
export function trianglePoints(m: { x1: number; y1: number; x2: number; y2: number }): [P, P, P] {
  const b = markBox(m)
  return [
    { x: b.x + b.w / 2, y: b.y },
    { x: b.x + b.w, y: b.y + b.h },
    { x: b.x, y: b.y + b.h },
  ]
}

/** the arrow head at (x2, y2): its tip and the two back corners, `size` long, 25° each side of the line */
export function arrowHead(m: { x1: number; y1: number; x2: number; y2: number }, size: number): [P, P, P] {
  const a = Math.atan2(m.y2 - m.y1, m.x2 - m.x1)
  const side = (d: number) => ({ x: m.x2 - size * Math.cos(a + d), y: m.y2 - size * Math.sin(a + d) })
  const spread = (25 * Math.PI) / 180
  return [{ x: m.x2, y: m.y2 }, side(spread), side(-spread)]
}

/** a drag shorter than this (px on the picture) is a click, not a mark */
export const MIN_DRAG = 6

/** whether a drag is long enough to be a mark */
export const bigEnough = (m: { x1: number; y1: number; x2: number; y2: number }) => Math.hypot(m.x2 - m.x1, m.y2 - m.y1) >= MIN_DRAG

/** line width and text size for a picture of this size (a 1280×720 picture: 5px lines, 33px text) */
export function markSizes(w: number, h: number) {
  const short = Math.min(w, h)
  return { line: Math.max(3, Math.round(short / 150)), text: Math.max(18, Math.round(short / 22)), stamp: Math.max(14, Math.round(short / 30)) }
}

/** the time stamp's text: YYYY-MM-DD HH:MM on this computer's clock */
export function stampText(d: Date): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}
