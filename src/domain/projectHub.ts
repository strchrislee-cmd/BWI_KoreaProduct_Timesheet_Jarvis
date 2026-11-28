// 1단계 프로젝트 허브 and the Home widgets: hours per person and per week on a project, cards that
// have sat too long, and what someone is doing now (by their Daily Log). Pure, so they are unit-tested.
import { collapseCards, dayCount, isTaskSlot, type KanbanCard, type KanbanGroup } from './kanban'
import { SLOT_HOURS, mondayOf } from './time'
import type { TimeSlot } from './types'

/** a card that has gone more than this many days without reaching DoneCheck / Done is "stuck" */
export const STUCK_DAYS = 7

/** hours per person (most first) */
export function hoursByPerson(slots: TimeSlot[]): { userId: string; hours: number }[] {
  const m = new Map<string, number>()
  for (const s of slots) if (s.kind === 'work') m.set(s.user_id, (m.get(s.user_id) ?? 0) + SLOT_HOURS)
  return [...m].map(([userId, hours]) => ({ userId, hours })).sort((a, b) => b.hours - a.hours || a.userId.localeCompare(b.userId))
}

/** hours per week (the Monday it starts), oldest first */
export function hoursByWeek(slots: TimeSlot[]): { week: string; hours: number }[] {
  const m = new Map<string, number>()
  for (const s of slots) if (s.kind === 'work') m.set(mondayOf(s.work_date), (m.get(mondayOf(s.work_date)) ?? 0) + SLOT_HOURS)
  return [...m].map(([week, hours]) => ({ week, hours })).sort((a, b) => a.week.localeCompare(b.week))
}

/** per project: hours and how many people logged on it */
export function projectTotals(slots: TimeSlot[]): Map<string, { hours: number; people: number }> {
  const acc = new Map<string, { hours: number; people: Set<string> }>()
  for (const s of slots) {
    if (s.kind !== 'work' || !s.group_project_id) continue
    const a = acc.get(s.group_project_id) ?? { hours: 0, people: new Set<string>() }
    a.hours += SLOT_HOURS
    a.people.add(s.user_id)
    acc.set(s.group_project_id, a)
  }
  return new Map([...acc].map(([id, a]) => [id, { hours: a.hours, people: a.people.size }]))
}

/** the day a card (Project · Type) started: its first task row */
export const cardStart = (g: KanbanGroup, rows: KanbanCard[]): string => {
  const byId = new Map(rows.map((r) => [r.id, r]))
  return g.memberIds.map((id) => byId.get(id)?.created_at ?? g.created_at).sort()[0].slice(0, 10)
}

/** cards (one per person and Project · Type) not in DoneCheck / Done for more than STUCK_DAYS, longest first */
export function stuckCards(rows: KanbanCard[], today: string, localDay: (iso: string) => string = (iso) => iso.slice(0, 10)): { card: KanbanGroup; days: number }[] {
  const byId = new Map(rows.map((r) => [r.id, r]))
  return collapseCards(rows)
    .filter((g) => g.status !== 'done' && g.status !== 'donecheck')
    .map((g) => {
      const start = g.memberIds.map((id) => byId.get(id)?.created_at ?? g.created_at).sort()[0]
      return { card: g, days: dayCount(localDay(start), today) }
    })
    .filter((x) => x.days > STUCK_DAYS)
    .sort((a, b) => b.days - a.days)
}

/** what someone is on now by their Daily Log: the latest task half hour up to now, since when, and the last one logged */
export function doingNow(daySlots: TimeSlot[], nowSlot: number): { slot: TimeSlot; since: number; lastEnd: number } | null {
  const tasks = daySlots.filter((s) => isTaskSlot(s) && s.slot_index <= nowSlot).sort((a, b) => a.slot_index - b.slot_index)
  const last = tasks.at(-1)
  if (!last) return null
  const same = (s: TimeSlot) => s.group_project_id === last.group_project_id && s.label === last.label && (s.work_type_id ?? null) === (last.work_type_id ?? null) && s.description === last.description
  let since = last.slot_index
  for (let i = tasks.length - 2; i >= 0 && same(tasks[i]) && tasks[i].slot_index === since - 1; i--) since = tasks[i].slot_index
  return { slot: last, since, lastEnd: last.slot_index + 1 }
}
