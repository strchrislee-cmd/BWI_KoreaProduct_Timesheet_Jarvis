// Applies what the Daily Log of a day means for the Daily Kanban (see domain/kanban.ts → planKanbanSync).
// Runs one at a time, so quick successive saves (a paste over many rows) never create a card twice.
// A failure here never breaks the Daily Log: it is reported to the console and the board catches up
// the next time it syncs (e.g. before migration 0012 has been run on the database).
import { nextSortOrder, planKanbanSync, type KanbanCard } from '../domain/kanban'
import type { TimeSlot } from '../domain/types'
import type { DataStore } from './store'

let queue: Promise<unknown> = Promise.resolve()

/**
 * Bring the board in line with one day of the log; resolves to true when something changed.
 * `nonwork`: the admins' Non-Work items — rows that are only one of them (or a built-in word) make no card,
 * and such cards made before 2026-12-01 are removed.
 */
export function syncKanban(store: DataStore, userId: string, daySlots: TimeSlot[], nowSlot: number | null, nonwork: readonly string[] = []): Promise<boolean> {
  const run = queue.then(async () => {
    const all = await store.listKanban(userId)
    const plan = planKanbanSync(all, daySlots, nowSlot, nonwork)
    if (!plan.create.length && !plan.moves.length && !plan.remove.length) return false
    for (const id of plan.remove) await store.deleteKanbanCard(id)
    let pool: KanbanCard[] = all.filter((c) => !plan.remove.includes(c.id))
    for (const m of plan.moves) {
      const card = pool.find((c) => c.id === m.id)
      if (!card) continue
      const sortOrder = nextSortOrder(pool, m.to)
      await store.moveKanbanCard(card, m.to, sortOrder, 'log')
      pool = pool.map((c) => (c.id === card.id ? { ...c, status: m.to, sort_order: sortOrder } : c))
    }
    for (const n of plan.create) {
      const sortOrder = nextSortOrder(pool, n.status)
      const id = await store.addKanbanCard({ ...n.task, user_id: userId, status: n.status, sort_order: sortOrder }, 'log')
      pool = [...pool, { ...n.task, id, user_id: userId, status: n.status, sort_order: sortOrder, created_at: '', updated_at: '', done_at: null }]
    }
    return true
  })
  queue = run.catch((e) => console.warn('Daily Kanban sync failed', e))
  return run
}
