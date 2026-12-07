import { describe, expect, it } from 'vitest'
import { GANTT_SCALES, ganttBuckets, ganttKey, ganttLabels, ganttLinks, ganttLoadFrom, ganttRows, ganttRuns, ganttSlots, ganttSteps, isGanttScale, keptGanttOrder, orderGanttRows } from '../src/domain/gantt'
import type { TimeSlot } from '../src/domain/types'

const slot = (date: string, index: number, project: string | null, extra: Partial<TimeSlot> = {}): TimeSlot => ({
  user_id: 'u',
  work_date: date,
  slot_index: index,
  kind: 'work',
  group_project_id: project,
  label: project ? '' : '사내 개선',
  description: '작업',
  details: '',
  focus: null,
  work_type_id: null,
  ...extra,
})

describe('Gantt Chart → History (2026-12-06)', () => {
  it('offers 30 minutes, 1 · 2 · 4 hours, a day, a week and a month', () => {
    expect(GANTT_SCALES.map((s) => s.id)).toEqual(['30m', '1h', '2h', '4h', 'day', 'week', 'month'])
    expect(isGanttScale('week')).toBe(true)
    expect(isGanttScale('year')).toBe(false)
  })

  it('hour scales: every day shows the part of the day that has a record, in whole buckets', () => {
    // 09:30–11:00 and 16:00: 1h → 09…16, 2h → 08…16, 4h → 08…16
    const slots = [slot('2026-12-03', 19, 'a'), slot('2026-12-03', 21, 'a'), slot('2026-12-04', 32, 'b')]
    const h1 = ganttBuckets('1h', '2026-12-03', '2026-12-04', slots)
    expect(h1.length).toBe(16)
    expect(h1.slice(0, 2).map((b) => `${b.group} ${b.label}`)).toEqual(['12/3 (목) 09', '12/3 (목) 10'])
    expect(h1[7].title).toBe('12/3 (목) 16:00–17:00')
    expect(h1[8].group).toBe('12/4 (금)')
    expect(ganttBuckets('2h', '2026-12-03', '2026-12-04', slots).map((b) => b.label).slice(0, 5)).toEqual(['08', '10', '12', '14', '16'])
    expect(ganttBuckets('4h', '2026-12-03', '2026-12-03', slots).map((b) => `${b.slotFrom}-${b.slotTo}`)).toEqual(['16-24', '24-32', '32-40'])
    // nothing logged: 09:00–18:00
    expect(ganttBuckets('1h', '2026-12-03', '2026-12-03').map((b) => b.label)).toEqual(['09', '10', '11', '12', '13', '14', '15', '16', '17'])
    expect(ganttBuckets('1h', '2026-12-04', '2026-12-03')).toEqual([])
  })

  it('30 minutes (2026-12-07): one bucket per half hour, from the first record to the last one', () => {
    const slots = [slot('2026-12-03', 19, 'a'), slot('2026-12-03', 21, 'a')]
    const m = ganttBuckets('30m', '2026-12-03', '2026-12-03', slots)
    expect(m.map((b) => b.label)).toEqual([':30', '10', ':30'])
    expect(m.map((b) => `${b.slotFrom}-${b.slotTo}`)).toEqual(['19-20', '20-21', '21-22'])
    expect(m[0].title).toBe('12/3 (목) 09:30–10:00')
    expect(ganttBuckets('30m', '2026-12-03', '2026-12-03').length).toBe(18)
    // each half hour in its own bucket, half an hour each
    const r = ganttRows(slots, m)
    expect([...r[0].cells]).toEqual([[0, 0.5], [2, 0.5]])
  })

  it('days, weeks (from Monday) and months (from the 1st), with the header above', () => {
    const days = ganttBuckets('day', '2026-11-29', '2026-12-01')
    expect(days.map((b) => `${b.group} ${b.label}${b.sub}${b.weekend ? '*' : ''}`)).toEqual(['2026년 11월 29일*', '2026년 11월 30월', '2026년 12월 1화'])
    const weeks = ganttBuckets('week', '2026-12-03', '2026-12-15')
    expect(weeks.map((b) => `${b.date}~${b.end} ${b.label} ${b.sub}`)).toEqual(['2026-11-30~2026-12-06 11/30 W49', '2026-12-07~2026-12-13 12/7 W50', '2026-12-14~2026-12-20 12/14 W51'])
    expect(weeks[0].title).toBe('W49 · 11/30–12/6')
    const months = ganttBuckets('month', '2026-11-20', '2027-01-05')
    expect(months.map((b) => `${b.date}~${b.end} ${b.group} ${b.label}`)).toEqual(['2026-11-01~2026-11-30 2026년 11월', '2026-12-01~2026-12-31 2026년 12월', '2027-01-01~2027-01-31 2027년 1월'])
    expect(ganttLoadFrom('week', '2026-12-03')).toBe('2026-11-30')
    expect(ganttLoadFrom('month', '2026-11-20')).toBe('2026-11-01')
    expect(ganttLoadFrom('day', '2026-11-20')).toBe('2026-11-20')
  })

  it('one row per project with the hours of each bucket, in the order they first appear', () => {
    const slots = [slot('2026-12-03', 18, 'b'), slot('2026-12-03', 19, 'b'), slot('2026-12-03', 20, 'a'), slot('2026-12-04', 18, 'b'), slot('2026-12-04', 19, null), slot('2026-12-09', 18, 'a')]
    const rows = ganttRows(slots, ganttBuckets('day', '2026-12-03', '2026-12-09'))
    expect(rows.map((r) => `${r.key}:${r.hours}:${[...r.cells].join('|')}`)).toEqual(['b:1.5:0,1|1,0.5', 'a:1:0,0.5|6,0.5', '~사내 개선:0.5:1,0.5'])
    expect(rows[2].label).toBe('사내 개선')
    // by the hour: 09:00 holds two half hours of b; by the week: both weeks
    const hours = ganttRows(slots, ganttBuckets('1h', '2026-12-03', '2026-12-09', slots))
    expect(hours.find((r) => r.key === 'b')!.cells.get(0)).toBe(1)
    const weeks = ganttRows(slots, ganttBuckets('week', '2026-12-03', '2026-12-09'))
    expect([...weeks.find((r) => r.key === 'a')!.cells]).toEqual([[0, 0.5], [1, 0.5]])
    // a record outside the buckets is left out
    expect(ganttRows([slot('2026-12-02', 18, 'a'), slot('2026-12-10', 18, 'a')], ganttBuckets('day', '2026-12-03', '2026-12-09'))).toEqual([])
  })

  it('leaves lunch, breaks and Non-Work-only rows off the chart', () => {
    const slots = [slot('2026-12-03', 18, 'a'), slot('2026-12-03', 24, null, { kind: 'nonwork', label: '점심' }), slot('2026-12-03', 25, null, { label: '', description: '출근' }), slot('2026-12-03', 26, null, { label: '', description: '' })]
    expect(ganttSlots(slots, ['출근']).map((s) => s.slot_index)).toEqual([18])
    expect(ganttKey(slot('2026-12-03', 18, null))).toBe('~사내 개선')
  })

  it('bars: buckets next to each other join — not across the night on hour scales, and only up to the playhead', () => {
    const slots = [slot('2026-12-03', 18, 'a'), slot('2026-12-03', 20, 'a'), slot('2026-12-03', 35, 'a'), slot('2026-12-04', 18, 'a'), slot('2026-12-07', 18, 'a')]
    const h = ganttBuckets('1h', '2026-12-03', '2026-12-07', slots)
    const perDay = h.length / 5
    expect(ganttRuns(ganttRows(slots, h)[0], h)).toEqual([{ start: 0, len: 2 }, { start: perDay - 1, len: 1 }, { start: perDay, len: 1 }, { start: perDay * 4, len: 1 }])
    const d = ganttBuckets('day', '2026-12-03', '2026-12-07')
    const row = ganttRows(slots, d)[0]
    expect(ganttRuns(row, d)).toEqual([{ start: 0, len: 2 }, { start: 4, len: 1 }])
    expect(ganttRuns(row, d, 0)).toEqual([{ start: 0, len: 1 }])
    expect(ganttRuns(row, d, -1)).toEqual([])
  })

  it('the animation steps through the buckets that have a record', () => {
    const slots = [slot('2026-12-03', 18, 'a'), slot('2026-12-07', 18, 'b'), slot('2026-12-07', 19, 'a')]
    expect(ganttSteps(ganttRows(slots, ganttBuckets('day', '2026-12-01', '2026-12-08')))).toEqual([2, 6])
    expect(ganttSteps([])).toEqual([])
  })

  it('your own order first, the others after; a drag keeps the keys that are not on the chart now', () => {
    const rows = [{ key: 'a' }, { key: 'b' }, { key: 'c' }, { key: 'd' }]
    expect(orderGanttRows(rows, ['c', 'x', 'a']).map((r) => r.key)).toEqual(['c', 'a', 'b', 'd'])
    expect(orderGanttRows(rows, []).map((r) => r.key)).toEqual(['a', 'b', 'c', 'd'])
    expect(keptGanttOrder(['b', 'a'], ['a', 'x', 'b', 'y'])).toEqual(['b', 'a', 'x', 'y'])
  })

  // 2026-12-06 (2): Type · Task on the bars, cut where the next record of the row begins; lines in time order
  const w = (date: string, index: number, project: string | null, type: string | null, task: string) => slot(date, index, project, { work_type_id: type, description: task })

  it('each bucket keeps its Type · Task: most hours first, the one begun first on a tie', () => {
    const slots = [w('2026-12-03', 18, 'a', 't1', '검토'), w('2026-12-03', 19, 'a', 't2', '도면'), w('2026-12-03', 20, 'a', 't2', '도면'), w('2026-12-03', 21, 'a', null, '  메일 ')]
    const cell = ganttRows(slots, ganttBuckets('day', '2026-12-03', '2026-12-03'))[0].work.get(0)!
    expect(cell.first).toBe('2026-12-03 18')
    expect(cell.works).toEqual([
      { work_type_id: 't2', task: '도면', hours: 1 },
      { work_type_id: 't1', task: '검토', hours: 0.5 },
      { work_type_id: null, task: '메일', hours: 0.5 },
    ])
  })

  it('labels: buckets in one bar with the same Type · Task make one (hours added up); cut at the next record, or whole', () => {
    const d = ganttBuckets('day', '2026-12-01', '2026-12-08')
    const slots = [
      // 12/1–12/2 도면, 12/3 검토 (+ a little 도면): one bar, two labels; then 12/6 alone; nothing after 12/6
      w('2026-12-01', 18, 'a', 't2', '도면'), w('2026-12-01', 19, 'a', 't2', '도면'),
      w('2026-12-02', 18, 'a', 't2', '도면'),
      w('2026-12-03', 18, 'a', 't1', '검토'), w('2026-12-03', 19, 'a', 't1', '검토'), w('2026-12-03', 20, 'a', 't2', '도면'),
      w('2026-12-06', 18, 'a', null, '메일'),
    ]
    const row = ganttRows(slots, d)[0]
    const labels = ganttLabels(row, d)
    expect(labels.map((l) => `${l.start}+${l.len} ${l.hours}h ${l.works.map((x) => `${x.task}${x.hours}`).join(',')} room ${l.room}`)).toEqual([
      '0+2 1.5h 도면1.5 room 2', // the next record (12/3) is right after: cut at the bar's next label
      '2+1 1.5h 검토1,도면0.5 room 3', // 12/6 is three buckets on
      '5+1 0.5h 메일0.5 room null', // nothing after: the whole text
    ])
    // the animation: only up to the playhead — 12/3's label then has nothing after it
    expect(ganttLabels(row, d, 2).map((l) => `${l.start}+${l.len} room ${l.room}`)).toEqual(['0+2 room 2', '2+1 room null'])
    expect(ganttLabels(row, d, -1)).toEqual([])
  })

  it('labels on hour scales stop at the end of the day (the next morning is not next to it)', () => {
    const slots = [w('2026-12-03', 34, 'a', null, '정리'), w('2026-12-03', 35, 'a', null, '정리'), w('2026-12-04', 18, 'a', null, '정리')]
    const h = ganttBuckets('1h', '2026-12-03', '2026-12-04', slots)
    const perDay = h.length / 2
    expect(ganttLabels(ganttRows(slots, h)[0], h).map((l) => `${l.start}+${l.len} room ${l.room}`)).toEqual([`${perDay - 1}+1 room 1`, `${perDay}+1 room null`])
  })

  it('lines: in time order, each time the next record is in another row (inside a day, in the order begun)', () => {
    const d = ganttBuckets('day', '2026-12-01', '2026-12-04')
    // 12/1: a 09:00, b 10:00 · 12/2: b 09:00 (same row: no line) · 12/3: c 14:00, a 09:00 → a first
    const slots = [w('2026-12-01', 18, 'a', null, 'x'), w('2026-12-01', 20, 'b', null, 'x'), w('2026-12-02', 18, 'b', null, 'x'), w('2026-12-03', 28, 'c', null, 'x'), w('2026-12-03', 18, 'a', null, 'x')]
    const rows = ganttRows(slots, d)
    const text = (l: { from: { key: string; i: number }; to: { key: string; i: number } }) => `${l.from.key}${l.from.i}>${l.to.key}${l.to.i}`
    expect(ganttLinks(rows).map(text)).toEqual(['a0>b0', 'b1>a2', 'a2>c2'])
    // the order of the rows on screen does not change the lines; the animation only goes up to the playhead
    expect(ganttLinks([...rows].reverse()).map(text)).toEqual(['a0>b0', 'b1>a2', 'a2>c2'])
    expect(ganttLinks(rows, 1).map(text)).toEqual(['a0>b0'])
    expect(ganttLinks([])).toEqual([])
  })
})

