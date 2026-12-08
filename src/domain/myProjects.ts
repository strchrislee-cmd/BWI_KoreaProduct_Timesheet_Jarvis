// 내 프로젝트 (2026-12-01): your own Kanban cards by project — how many are in each column, which have no
// Daily Log record at all (e.g. made while a row was being written) — so you can tidy them up in one go.
// Cards are the board's cards (one per Project · Type · Task since 2026-12-08, merged cards inside the card they were merged into).
import { mergeRows, mergeSlots, type CardMerge } from './cardMerges'
import { KANBAN_STATUSES, cardKey, collapseCards, isTaskSlot, slotTask, type KanbanCard, type KanbanGroup, type KanbanStatus } from './kanban'
import { todayLocal } from './time'
import type { TimeSlot } from './types'

export interface MyCard {
  g: KanbanGroup
  /** hours in your Daily Log under this card, on any day (0 = no record) */
  hours: number
  /** the day its first task row was made */
  first: string
}

export interface MyProject {
  /** the mapped project's id, or '~' + the typed project text */
  key: string
  group_project_id: string | null
  label: string
  counts: Record<KanbanStatus, number>
  /** cards with no Daily Log record */
  noRecord: number
  hours: number
  lastActive: string
  cards: MyCard[]
}

export const projectKeyOf = (c: Pick<KanbanCard, 'group_project_id' | 'label'>) => c.group_project_id ?? `~${c.label.trim()}`

const zero = () => Object.fromEntries(KANBAN_STATUSES.map((s) => [s, 0])) as Record<KanbanStatus, number>

/** your cards (rows) and your Daily Log → one entry per project that has a card, the latest worked on first */
export function myProjects(rows: KanbanCard[], slots: TimeSlot[], merges: CardMerge[]): MyProject[] {
  const hoursBy = new Map<string, number>()
  for (const s of mergeSlots(slots, merges)) {
    if (!isTaskSlot(s)) continue
    const k = cardKey(slotTask(s))
    hoursBy.set(k, (hoursBy.get(k) ?? 0) + 0.5)
  }
  const created = new Map(rows.map((r) => [r.id, r.created_at]))
  const out = new Map<string, MyProject>()
  for (const g of collapseCards(mergeRows(rows, merges))) {
    const key = projectKeyOf(g)
    const p = out.get(key) ?? { key, group_project_id: g.group_project_id, label: g.group_project_id ? '' : g.label.trim(), counts: zero(), noRecord: 0, hours: 0, lastActive: '', cards: [] }
    const hours = hoursBy.get(cardKey(g)) ?? 0
    const start = g.memberIds.map((id) => created.get(id) || g.created_at).sort()[0]
    p.cards.push({ g, hours, first: start ? todayLocal(new Date(start)) : '' })
    p.counts[g.status]++
    if (!hours) p.noRecord++
    p.hours += hours
    if (g.lastActive > p.lastActive) p.lastActive = g.lastActive
    out.set(key, p)
  }
  return [...out.values()].sort((a, b) => b.lastActive.localeCompare(a.lastActive))
}

/** the 전체 프로젝트 page (2026-12-04): its address key (project keys are ids or '~' + text, so it never clashes) */
export const ALL_PROJECTS = 'all'

/** the totals row: every project's cards together, counted the same way */
export function allProjects(list: MyProject[]): MyProject {
  const counts = zero()
  for (const p of list) for (const s of KANBAN_STATUSES) counts[s] += p.counts[s]
  return {
    key: ALL_PROJECTS,
    group_project_id: null,
    label: '',
    counts,
    noRecord: list.reduce((n, p) => n + p.noRecord, 0),
    hours: list.reduce((n, p) => n + p.hours, 0),
    lastActive: list.reduce((m, p) => (p.lastActive > m ? p.lastActive : m), ''),
    cards: list.flatMap((p) => p.cards),
  }
}
