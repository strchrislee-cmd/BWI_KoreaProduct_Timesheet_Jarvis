// 다른 카드와 합치기 (2026-12-01, DB 0025): one person's Type of a project shown as another Type of the same
// project (since 2026-12-08 the board has a card per Task, so a merged Type's cards join the same Task's card). Only the board's view changes — the board, the card detail and Home 업무 기록 read the
// rows and half hours of a merged card under the Type of the card it was merged into. The Daily Log and
// the card rows keep their own Type, so the project's history still shows the card of each Type.
// Pure helpers, tested in tests/cardMerges.test.ts.
import type { KanbanCard } from './kanban'
import type { TimeSlot } from './types'

export interface CardMerge {
  id: string
  user_id: string
  group_project_id: string | null
  /** project text when the cards have no mapped project */
  label: string
  /** the merged card's Type → the Type it is shown under (null = no Type) */
  from_type: string | null
  to_type: string | null
  merged_at: string
  /** undone (the record stays) */
  undone_at: string | null
}

type Keyed = { user_id: string; group_project_id: string | null; label: string; work_type_id?: string | null }

const projectOf = (x: { user_id: string; group_project_id: string | null; label: string }) =>
  `${x.user_id}#${x.group_project_id ?? ''}|${x.group_project_id ? '' : x.label.trim()}`

/** the active merges of one person and project, by the Type merged */
function index(merges: CardMerge[]): Map<string, Map<string, string | null>> {
  const m = new Map<string, Map<string, string | null>>()
  for (const x of merges) {
    if (x.undone_at) continue
    const k = projectOf(x)
    if (!m.has(k)) m.set(k, new Map())
    m.get(k)!.set(x.from_type ?? '', x.to_type)
  }
  return m
}

/** the Type a row is shown under on the board: its own, or the card it was merged into (A → B → C) */
function resolver(merges: CardMerge[]) {
  const idx = index(merges)
  return (x: Keyed): string | null => {
    const own = x.work_type_id ?? null
    const byType = idx.get(projectOf(x))
    if (!byType) return own
    let type = own
    const seen = new Set<string>()
    while (byType.has(type ?? '') && !seen.has(type ?? '')) {
      seen.add(type ?? '')
      type = byType.get(type ?? '') ?? null
    }
    return type
  }
}

/** a row of a merged card, as the board shows it; `own_type` = the Type it was stored with */
export type MergedRow<T> = T & { own_type?: string | null }

/** card rows as the board shows them: a merged card's rows take the Type of the card it was merged into */
export function mergeRows<T extends KanbanCard>(rows: T[], merges: CardMerge[]): MergedRow<T>[] {
  if (!merges.some((m) => !m.undone_at)) return rows
  const typeOf = resolver(merges)
  return rows.map((r) => {
    const t = typeOf(r)
    return t === (r.work_type_id ?? null) ? r : { ...r, work_type_id: t, own_type: r.work_type_id ?? null }
  })
}

/** half hours as the board shows them (the same rule). For the board's view only — never saved. */
export function mergeSlots<T extends TimeSlot>(slots: T[], merges: CardMerge[]): MergedRow<T>[] {
  if (!merges.some((m) => !m.undone_at)) return slots
  const typeOf = resolver(merges)
  return slots.map((s) => {
    if (s.kind !== 'work') return s
    const t = typeOf(s)
    return t === (s.work_type_id ?? null) ? s : { ...s, work_type_id: t, own_type: s.work_type_id ?? null }
  })
}

/** the merges shown on a card: the cards merged into it (active, and undone ones as records), latest first */
export function mergesInto(merges: CardMerge[], card: Keyed): CardMerge[] {
  const typeOf = resolver(merges)
  const target = card.work_type_id ?? null
  return merges
    .filter((m) => projectOf(m) === projectOf(card) && (m.undone_at ? m.to_type === target : typeOf({ ...m, work_type_id: m.from_type }) === target))
    .sort((a, b) => b.merged_at.localeCompare(a.merged_at))
}

/** the active merge of a card into another card, if any (for the project's history) */
export function mergedInto(merges: CardMerge[], card: Keyed): CardMerge | undefined {
  return merges.find((m) => !m.undone_at && projectOf(m) === projectOf(card) && (m.from_type ?? null) === (card.work_type_id ?? null))
}

/** a task row of a board card stored with the card's own Type (not a row of a card merged into it): what merging names */
export function ownRowId(card: { memberIds: string[] }, rows: MergedRow<KanbanCard>[]): string | undefined {
  const byId = new Map(rows.map((r) => [r.id, r]))
  return card.memberIds.find((id) => byId.has(id) && byId.get(id)!.own_type === undefined)
}

/**
 * the cards a card may be merged into: my other cards of the same project not merged into another, one per Type —
 * a merge moves the card's whole Type (2026-12-08: cards are per Task now), so the card with the same Task stands for it
 */
export function mergeTargets<T extends Keyed & { id: string; description: string }>(card: T, cards: T[], merges: CardMerge[]): T[] {
  const task = card.description.trim()
  const byType = new Map<string, T>()
  for (const c of cards) {
    if (c.id === card.id || projectOf(c) !== projectOf(card) || (c.work_type_id ?? null) === (card.work_type_id ?? null) || mergedInto(merges, c)) continue
    const k = c.work_type_id ?? ''
    const had = byType.get(k)
    if (!had || (had.description.trim() !== task && c.description.trim() === task)) byType.set(k, c)
  }
  return [...byType.values()]
}
