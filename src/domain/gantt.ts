// Gantt → History (2026-12-06; named Gantt Chart until the same day): a person's Daily Log as bars — one row per project, time along the
// top in buckets of 30 minutes (2026-12-07), 1 · 2 · 4 hours, a day, a week or a month. Pure helpers, tested in tests/gantt.test.ts.
import { isNonworkTask, isTaskSlot } from './kanban'
import { SLOT_HOURS, addDays, isoWeek, makeDate, mondayOf, slotToTime, weekdayIndex } from './time'
import type { TimeSlot } from './types'

export type GanttScale = '30m' | '1h' | '2h' | '4h' | 'day' | 'week' | 'month'

/** `slots`: half hours in a bucket (hour scales); `full`: the hours a bucket holds when it is all worked */
export const GANTT_SCALES: { id: GanttScale; label: string; slots: number | null; full: number }[] = [
  { id: '30m', label: '30분', slots: 1, full: 0.5 },
  { id: '1h', label: '1시간', slots: 2, full: 1 },
  { id: '2h', label: '2시간', slots: 4, full: 2 },
  { id: '4h', label: '4시간', slots: 8, full: 4 },
  { id: 'day', label: '일', slots: null, full: 8 },
  { id: 'week', label: '주', slots: null, full: 40 },
  { id: 'month', label: '월', slots: null, full: 160 },
]
export const isGanttScale = (v: unknown): v is GanttScale => GANTT_SCALES.some((s) => s.id === v)

export const WEEKDAY_KO = ['월', '화', '수', '목', '금', '토', '일']
/** the day's hours an hour scale shows when nothing is logged: 09:00–18:00 */
const DEFAULT_WINDOW = { first: 18, last: 35 }

export interface GanttBucket {
  /** its first day and (week · month) its last day */
  date: string
  end: string
  /** hour scales: the half hours of `date` it covers, [slotFrom, slotTo) */
  slotFrom: number
  slotTo: number
  /** under the header: 09 · :30 · 3 · 11/30 · 12월 */
  label: string
  /** a second small line (the weekday of a day) */
  sub: string
  /** the header above: the day (hour scales), the month (days · weeks), the year (months) */
  group: string
  /** said in full: "12/03 (목) 09:00–10:00", "2026-12-03 (목)", "W49 · 11/30–12/06", "2026년 12월" */
  title: string
  weekend: boolean
}

export interface GanttRow {
  /** the project's id, or '~' + the typed project text (as 내 프로젝트) */
  key: string
  group_project_id: string | null
  label: string
  hours: number
  /** bucket index → hours logged in it */
  cells: Map<number, number>
  /** bucket index → what was done in it (Type · Task) and when it began */
  work: Map<number, GanttCell>
}

/** a Type · Task and its hours */
export interface GanttWork {
  work_type_id: string | null
  task: string
  hours: number
}

export interface GanttCell {
  /** its first half hour, "YYYY-MM-DD HH" (sorts in time order) */
  first: string
  /** most hours first, then the one begun first */
  works: GanttWork[]
}

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`
const dayTitle = (d: string) => `${d} (${WEEKDAY_KO[weekdayIndex(d)]})`
/** the last day of the month `d` is in */
const monthEnd = (d: string) => {
  const y = Number(d.slice(0, 4))
  const m = Number(d.slice(5, 7))
  return addDays(m === 12 ? makeDate(y + 1, 1, 1) : makeDate(y, m + 1, 1), -1)
}

/** the work rows of a Daily Log that belong on the chart (no lunch, breaks or Non-Work-only rows) */
export const ganttSlots = (slots: TimeSlot[], nonwork: readonly string[] = []) => slots.filter((s) => isTaskSlot(s) && !isNonworkTask(s, nonwork))

export const ganttKey = (s: Pick<TimeSlot, 'group_project_id' | 'label'>) => s.group_project_id ?? `~${s.label.trim()}`

/**
 * The buckets of `from`…`to` (both days included). Hour scales show, for every day, the part of the day that has
 * a record somewhere in the period (whole buckets; 09:00–18:00 when there is none); a week starts on Monday and a
 * month on the 1st, so the first one may begin before `from`.
 */
export function ganttBuckets(scale: GanttScale, from: string, to: string, slots: Pick<TimeSlot, 'slot_index'>[] = []): GanttBucket[] {
  const out: GanttBucket[] = []
  if (from > to) return out
  const def = GANTT_SCALES.find((s) => s.id === scale)!
  if (def.slots) {
    const n = def.slots
    const first = slots.length ? Math.min(...slots.map((s) => s.slot_index)) : DEFAULT_WINDOW.first
    const last = slots.length ? Math.max(...slots.map((s) => s.slot_index)) : DEFAULT_WINDOW.last
    const start = Math.floor(first / n) * n
    const stop = Math.ceil((last + 1) / n) * n
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const group = `${md(d)} (${WEEKDAY_KO[weekdayIndex(d)]})`
      for (let s = start; s < stop; s += n) {
        out.push({ date: d, end: d, slotFrom: s, slotTo: s + n, label: s % 2 ? ':30' : slotToTime(s).slice(0, 2), sub: '', group, title: `${group} ${slotToTime(s)}–${s + n >= 48 ? '24:00' : slotToTime(s + n)}`, weekend: weekdayIndex(d) >= 5 })
      }
    }
    return out
  }
  if (scale === 'day') {
    for (let d = from; d <= to; d = addDays(d, 1)) {
      out.push({ date: d, end: d, slotFrom: 0, slotTo: 48, label: String(Number(d.slice(8, 10))), sub: WEEKDAY_KO[weekdayIndex(d)], group: `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월`, title: dayTitle(d), weekend: weekdayIndex(d) >= 5 })
    }
    return out
  }
  if (scale === 'week') {
    for (let d = mondayOf(from); d <= to; d = addDays(d, 7)) {
      const end = addDays(d, 6)
      out.push({ date: d, end, slotFrom: 0, slotTo: 48, label: md(d), sub: `W${isoWeek(d).week}`, group: `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월`, title: `W${isoWeek(d).week} · ${md(d)}–${md(end)}`, weekend: false })
    }
    return out
  }
  for (let d = `${from.slice(0, 8)}01`; d <= to; d = addDays(monthEnd(d), 1)) {
    out.push({ date: d, end: monthEnd(d), slotFrom: 0, slotTo: 48, label: `${Number(d.slice(5, 7))}월`, sub: '', group: `${d.slice(0, 4)}년`, title: `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월`, weekend: false })
  }
  return out
}

/** the first day the buckets cover (a week or month scale may begin before the chosen day) */
export const ganttLoadFrom = (scale: GanttScale, from: string) => (scale === 'week' ? mondayOf(from) : scale === 'month' ? `${from.slice(0, 8)}01` : from)

/** one row per project with the hours of each bucket; rows in the order they first appear in the period */
export function ganttRows(slots: TimeSlot[], buckets: GanttBucket[]): GanttRow[] {
  const at = (s: TimeSlot) => {
    // buckets are in time order: the last one that starts on or before the slot
    let lo = 0
    let hi = buckets.length - 1
    let hit = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      const b = buckets[mid]
      if (b.date < s.work_date || (b.date === s.work_date && b.slotFrom <= s.slot_index)) {
        hit = mid
        lo = mid + 1
      } else hi = mid - 1
    }
    if (hit < 0) return -1
    const b = buckets[hit]
    return s.work_date <= b.end && (s.work_date > b.date || s.slot_index < b.slotTo) ? hit : -1
  }
  const rows = new Map<string, GanttRow & { first: string }>()
  // when each Type · Task of a bucket was begun (the earlier one goes first when the hours are the same)
  const begun = new Map<GanttWork, string>()
  for (const s of [...slots].sort((a, b) => a.work_date.localeCompare(b.work_date) || a.slot_index - b.slot_index)) {
    const i = at(s)
    if (i < 0) continue
    const key = ganttKey(s)
    const when = `${s.work_date} ${String(s.slot_index).padStart(2, '0')}`
    const row = rows.get(key) ?? { key, group_project_id: s.group_project_id, label: s.group_project_id ? '' : s.label.trim(), hours: 0, cells: new Map<number, number>(), work: new Map<number, GanttCell>(), first: when }
    row.cells.set(i, (row.cells.get(i) ?? 0) + SLOT_HOURS)
    row.hours += SLOT_HOURS
    const cell = row.work.get(i) ?? { first: when, works: [] }
    const type = s.work_type_id ?? null
    const task = s.description.trim()
    const w = cell.works.find((x) => x.work_type_id === type && x.task === task)
    if (w) w.hours += SLOT_HOURS
    else {
      const nw = { work_type_id: type, task, hours: SLOT_HOURS }
      begun.set(nw, when)
      cell.works.push(nw)
    }
    row.work.set(i, cell)
    rows.set(key, row)
  }
  for (const row of rows.values()) for (const cell of row.work.values()) cell.works.sort((a, b) => b.hours - a.hours || begun.get(a)!.localeCompare(begun.get(b)!))
  return [...rows.values()].sort((a, b) => a.first.localeCompare(b.first) || a.key.localeCompare(b.key)).map(({ first: _first, ...row }) => row)
}

/** your own order first (the keys you dragged), then the others as they are */
export function orderGanttRows<T extends { key: string }>(rows: T[], order: readonly string[]): T[] {
  const place = new Map(order.map((k, i) => [k, i]))
  return [...rows].sort((a, b) => (place.get(a.key) ?? Infinity) - (place.get(b.key) ?? Infinity))
}

/** the order to keep after a drag: the rows as they are now, then the kept keys that are not on the chart now */
export const keptGanttOrder = (shown: readonly string[], kept: readonly string[]) => [...shown, ...kept.filter((k) => !shown.includes(k))]

/** stretches of buckets next to each other that have hours (a bar), split where the header group changes on hour scales */
export function ganttRuns(row: Pick<GanttRow, 'cells'>, buckets: GanttBucket[], until: number | null = null): { start: number; len: number }[] {
  const runs: { start: number; len: number }[] = []
  const filled = [...row.cells.keys()].filter((i) => until === null || i <= until).sort((a, b) => a - b)
  // hour scales: the last bucket of a day and the first of the next are not next to each other in time
  const joins = (i: number) => buckets[i].slotTo - buckets[i].slotFrom === 48 || buckets[i].date === buckets[i - 1].date
  for (const i of filled) {
    const last = runs[runs.length - 1]
    if (last && last.start + last.len === i && joins(i)) last.len++
    else runs.push({ start: i, len: 1 })
  }
  return runs
}

/** the buckets that have a record, in order: what the animation steps through */
export function ganttSteps(rows: Pick<GanttRow, 'cells'>[]): number[] {
  const all = new Set<number>()
  for (const r of rows) for (const i of r.cells.keys()) all.add(i)
  return [...all].sort((a, b) => a - b)
}

/** a label on the bars: buckets next to each other in one bar whose Type · Task (the one with the most hours) is the same */
export interface GanttLabel {
  start: number
  len: number
  hours: number
  /** what was done, added up over its buckets: most hours first (the first is written, the others are "외 N") */
  works: GanttWork[]
  /** buckets from its start to the next record in the row: the text is cut there; null = nothing after it, all of it shows */
  room: number | null
}

const workKey = (w: Pick<GanttWork, 'work_type_id' | 'task'>) => `${w.work_type_id ?? ''}|${w.task}`

/** the labels of a row (up to the bucket `until` when the animation is on) */
export function ganttLabels(row: Pick<GanttRow, 'cells' | 'work'>, buckets: GanttBucket[], until: number | null = null): GanttLabel[] {
  // while adding up: the Type · Task written (`key`) and the order each one first came in
  type Building = GanttLabel & { key: string; order: Map<string, number> }
  const out: Building[] = []
  const filled = [...row.cells.keys()].filter((i) => until === null || i <= until).sort((a, b) => a - b)
  for (const run of ganttRuns(row, buckets, until)) {
    let label: Building | null = null
    for (let i = run.start; i < run.start + run.len; i++) {
      const cell = row.work.get(i)
      const key = cell?.works[0] ? workKey(cell.works[0]) : ''
      if (!label || label.key !== key) {
        label = { start: i, len: 0, hours: 0, works: [], room: null, key, order: new Map() }
        out.push(label)
      }
      label.len++
      label.hours += row.cells.get(i) ?? 0
      for (const w of cell?.works ?? []) {
        const k = workKey(w)
        const have = label.works.find((x) => workKey(x) === k)
        if (have) have.hours += w.hours
        else {
          label.order.set(k, label.order.size)
          label.works.push({ ...w })
        }
      }
    }
  }
  return out.map(({ key: _key, order, ...l }) => {
    const next = filled.find((i) => i >= l.start + l.len)
    return { ...l, works: l.works.sort((a, b) => b.hours - a.hours || order.get(workKey(a))! - order.get(workKey(b))!), room: next === undefined ? null : next - l.start }
  })
}

/** where the work went next: from a bucket of one row to the next bucket in time that is in another row */
export interface GanttLink {
  from: { key: string; i: number }
  to: { key: string; i: number }
}

/**
 * The flow of the records in time order (by bucket, then by when each row's part of it began; up to `until`):
 * a link each time the next one is in another row. Inside one bucket (a day, a week, a month) the rows follow in
 * the order they were begun.
 */
export function ganttLinks(rows: Pick<GanttRow, 'key' | 'work'>[], until: number | null = null): GanttLink[] {
  const seq: { key: string; i: number; first: string }[] = []
  for (const r of rows) for (const [i, c] of r.work) if (until === null || i <= until) seq.push({ key: r.key, i, first: c.first })
  seq.sort((a, b) => a.i - b.i || a.first.localeCompare(b.first))
  const out: GanttLink[] = []
  for (let k = 1; k < seq.length; k++) {
    const [a, b] = [seq[k - 1], seq[k]]
    if (a.key !== b.key) out.push({ from: { key: a.key, i: a.i }, to: { key: b.key, i: b.i } })
  }
  return out
}
