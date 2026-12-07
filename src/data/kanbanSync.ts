// Applies what the Daily Log of a day means for the Daily Kanban (see domain/kanban.ts → planKanbanSync).
// Runs one at a time, so quick successive saves (a paste over many rows) never create a card twice.
// A failure here never breaks the Daily Log: it is reported to the console and the board catches up
// the next time it syncs (e.g. before migration 0012 has been run on the database).
import { draftCandidates, isTaskSlot, nextSortOrder, planKanbanSync, repeatAfter, slotTask, taskKey, type KanbanCard } from '../domain/kanban'
import { todayLocal } from '../domain/time'
import type { TimeSlot } from '../domain/types'
import type { DataStore } from './store'

let queue: Promise<unknown> = Promise.resolve()

/**
 * Bring the board in line with one day of the log; resolves to true when something changed.
 * `nonwork`: the admins' Non-Work items — rows that are only one of them (or a built-in word) make no card,
 * and such cards made before 2026-12-01 are removed.
 * Drafts (2026-12-01): choosing Project, then Type, then writing the Task saves the row three times; the cards
 * made on the way are taken over by the finished task (one card, one Task ID) — see draftsOf.
 */
export function syncKanban(store: DataStore, userId: string, daySlots: TimeSlot[], nowSlot: number | null, nonwork: readonly string[] = []): Promise<boolean> {
  const run = queue.then(async () => {
    // deleted cards (0030) too: their task stays deleted when logged again, never a new card
    const all = await store.listKanban(userId, true)
    // the draft check never stops the sync: without it the board just keeps the extra cards
    const drafts = await draftsOf(store, userId, all, daySlots).catch((e) => (console.warn('Daily Kanban draft check failed', e), [] as string[]))
    const plan = planKanbanSync(all, daySlots, nowSlot, nonwork, drafts)
    if (!plan.create.length && !plan.moves.length && !plan.remove.length && !plan.retarget.length) return false
    for (const id of plan.remove) await store.deleteKanbanCard(id)
    let pool: KanbanCard[] = all.filter((c) => !plan.remove.includes(c.id))
    for (const m of plan.moves) {
      const card = pool.find((c) => c.id === m.id)
      if (!card) continue
      const sortOrder = nextSortOrder(pool, m.to)
      await store.moveKanbanCard(card, m.to, sortOrder, 'log')
      pool = pool.map((c) => (c.id === card.id ? { ...c, status: m.to, sort_order: sortOrder, repeat: repeatAfter(c, m.to) } : c))
    }
    for (const r of plan.retarget) {
      const card = pool.find((c) => c.id === r.id)
      if (!card) continue
      // a draft taken over into a Repeat card's Project · Type becomes part of it (or stops being one)
      const repeat = !!r.repeat
      await store.updateKanbanTask(r.id, repeat !== !!card.repeat ? { ...r.task, repeat } : r.task)
      const moved = { ...card, ...r.task, group_project_id: card.group_project_id, repeat }
      if (card.status !== r.status) {
        const sortOrder = nextSortOrder(pool, r.status)
        await store.moveKanbanCard(moved, r.status, sortOrder, 'log')
        pool = pool.map((c) => (c.id === card.id ? { ...moved, status: r.status, sort_order: sortOrder } : c))
      } else pool = pool.map((c) => (c.id === card.id ? moved : c))
    }
    for (const n of plan.create) {
      const sortOrder = nextSortOrder(pool, n.status)
      const id = await store.addKanbanCard({ ...n.task, user_id: userId, status: n.status, sort_order: sortOrder, ...(n.repeat ? { repeat: true } : {}) }, 'log')
      pool = [...pool, { ...n.task, id, user_id: userId, status: n.status, sort_order: sortOrder, created_at: '', updated_at: '', done_at: null, repeat: !!n.repeat }]
    }
    return true
  })
  queue = run.catch((e) => console.warn('Daily Kanban sync failed', e))
  return run
}

/**
 * The cards made today by the Daily Log, never touched by hand, that no row of the log names any more (on any
 * day): drafts left by a row being written. Cheap checks first; the log is asked only about what is left.
 */
async function draftsOf(store: DataStore, userId: string, cards: KanbanCard[], daySlots: TimeSlot[]): Promise<string[]> {
  const now = new Date()
  const today = todayLocal(now)
  const madeToday = cards.filter((c) => !!c.created_at && todayLocal(new Date(c.created_at)) === today)
  if (!madeToday.length) return []
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  let left = draftCandidates(madeToday, await store.listKanbanMoves(userId, start.toISOString()), daySlots, now)
  if (left.length && !daySlots.some((s) => s.work_date === today)) {
    const todays = new Set((await store.listSlots(userId, today, today)).filter(isTaskSlot).map((s) => taskKey(slotTask(s))))
    left = left.filter((c) => !todays.has(taskKey(c)))
  }
  const out: string[] = []
  for (const c of left) if (!(await store.taskHasSlots(userId, c))) out.push(c.id)
  return out
}

