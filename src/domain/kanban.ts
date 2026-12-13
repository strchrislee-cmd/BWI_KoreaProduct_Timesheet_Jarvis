// Daily Kanban: a personal board. The database keeps one card row per task (Project · Type · Task) and
// the Daily Log moves them: the task logged in the latest half hour that has started today is Doing, the
// card that was Doing before it goes to Paused (stored as 'wait'), and tasks seen in the log for the first time get a card.
// The board shows one card per task (collapseCards; 2026-12-08 — before, one per Project · Type): rows are one
// card only when Project, Type and Task are all the same (or a card merge shows them as one), and the task's
// contents over time are its history (cardHistory). Pure helpers, tested in tests/kanban.test.ts.
// Repeat (0039, 2026-12-07): work that comes back every time (a weekly meeting). Logged, it is Doing like any
// task; when another task becomes Doing it goes back to Repeat instead of Paused. It counts no days (n일째).
import { isNonworkText } from './labels.js'
import { addDays, todayLocal } from './time.js'
import type { TimeSlot } from './types'

export const KANBAN_STATUSES = ['backlog', 'todo', 'wait', 'doing', 'donecheck', 'done', 'repeat'] as const
export type KanbanStatus = (typeof KANBAN_STATUSES)[number]
export const KANBAN_LABEL: Record<KanbanStatus, string> = {
  backlog: 'Backlog',
  todo: 'ToDo',
  // shown as Paused since 2026-12-08 (Hold 2026-11-28~; the stored value stays 'wait')
  wait: 'Paused',
  doing: 'Doing',
  donecheck: 'DoneCheck',
  done: 'Done',
  repeat: 'Repeat',
}
export interface KanbanCard {
  id: string
  user_id: string
  group_project_id: string | null
  /** project text as typed when it is not mapped to a group project */
  label: string
  work_type_id: string | null
  /** the Task */
  description: string
  status: KanbanStatus
  sort_order: number
  created_at: string
  updated_at: string
  done_at: string | null
  /** the Task ID number (0017; shown as T-0001 until 0019) */
  task_no?: number | null
  /** the number within its project (0019): the Task ID is the project code + this, e.g. NOVA-0003 */
  project_no?: number | null
  /** 카드 삭제 (0030): gone from your own screens, kept on the project page as 삭제됨 */
  deleted_at?: string | null
  /** a Repeat card (0039): set by moving it to Repeat, kept while it is Doing, cleared by moving it anywhere else */
  repeat?: boolean
}

/** a Repeat card: in the Repeat column, or Doing for now and going back there */
export const isRepeat = (c: Pick<KanbanCard, 'status' | 'repeat'>) => c.status === 'repeat' || !!c.repeat
/** where a Doing card goes when something else becomes Doing: a Repeat card back to Repeat, the others to Paused */
export const offDoing = (c: Pick<KanbanCard, 'status' | 'repeat'>): KanbanStatus => (isRepeat(c) ? 'repeat' : 'wait')
/** a Repeat card that is Doing for now: it shows "Repeat" where other cards show n일째 (in the Repeat column it shows nothing there) */
export const showsRepeatMark = (c: Pick<KanbanCard, 'status' | 'repeat'>) => isRepeat(c) && c.status !== 'repeat'
/** the card's repeat mark after moving to `to` */
export const repeatAfter = (c: Pick<KanbanCard, 'status' | 'repeat'>, to: KanbanStatus) => to === 'repeat' || (to === 'doing' && isRepeat(c))

export type KanbanTask = Pick<KanbanCard, 'group_project_id' | 'label' | 'work_type_id' | 'description'>
/** manual = moved on the board, log = moved by the Daily Log */
export type MoveReason = 'manual' | 'log'

/** Same task = same project (or the same unmapped text), Type and Task — the database's unique key. */
export const taskKey = (t: KanbanTask) =>
  [t.group_project_id ?? '', t.group_project_id ? '' : t.label.trim(), t.work_type_id ?? '', t.description.trim()].join('|')

/**
 * The board's card: one per task — the same project (or unmapped text), Type and Task (2026-12-08: "Project - Type -
 * Task 이 3가지가 모두 같았을때의 카드들이 합쳐져야 합니다"). Several rows make one card only through a card merge.
 */
export const cardKey = taskKey

/** The same project (or unmapped text) and Type, any Task: the Daily Log's earlier-Task suggestions. */
const projectTypeKey = (t: Pick<KanbanTask, 'group_project_id' | 'label' | 'work_type_id'>) =>
  [t.group_project_id ?? '', t.group_project_id ? '' : t.label.trim(), t.work_type_id ?? ''].join('|')

/** A card on the board: one person's task, standing for every row shown as it (a merged card has several). */
export interface KanbanGroup extends KanbanCard {
  /** every card row of this card (moving or deleting the card does it to all of them) */
  memberIds: string[]
  /** the latest change of any of them */
  lastActive: string
}

/**
 * One card per person and Project · Type · Task (a merged card, 0025: the rows shown as it). It takes the column
 * and title of the row worked on last: the one in Doing if any, otherwise the one changed most recently.
 */
export function collapseCards(cards: KanbanCard[]): KanbanGroup[] {
  const groups = new Map<string, KanbanCard[]>()
  for (const c of cards) {
    const k = `${c.user_id}#${cardKey(c)}`
    groups.set(k, [...(groups.get(k) ?? []), c])
  }
  return [...groups.values()].map((list) => {
    const recent = [...list].sort((a, b) => b.updated_at.localeCompare(a.updated_at) || b.created_at.localeCompare(a.created_at))
    const lead = recent.find((c) => c.status === 'doing') ?? recent[0]
    return { ...lead, memberIds: [lead.id, ...recent.filter((c) => c.id !== lead.id).map((c) => c.id)], lastActive: recent[0].updated_at }
  })
}

/**
 * A row with no project whose project text and Task are only Non-Work names, maybe with a time ('출근 08:55'):
 * not a task (2026-12-01). `nonwork`: the admins' Non-Work items (the built-in words always count).
 */
export const isNonworkTask = (t: Pick<KanbanTask, 'group_project_id' | 'label' | 'description'>, nonwork: readonly string[] = []) => {
  if (t.group_project_id) return false
  const label = t.label.trim()
  const task = t.description.trim()
  return (!!label || !!task) && (!label || isNonworkText(label, nonwork)) && (!task || isNonworkText(task, nonwork))
}

/** A work slot that names a task (lunch, breaks, empty rows and Non-Work-only rows like '출근 08:55' do not). */
export const isTaskSlot = (s: TimeSlot) => s.kind === 'work' && (!!s.group_project_id || !!s.label.trim() || !!s.description.trim()) && !isNonworkTask(s)

export const slotTask = (s: TimeSlot): KanbanTask => ({
  group_project_id: s.group_project_id,
  label: s.group_project_id ? '' : s.label.trim(),
  work_type_id: s.work_type_id ?? null,
  description: s.description.trim(),
})

export interface KanbanPlan {
  /** new cards for tasks the board has not seen yet */
  create: { task: KanbanTask; status: KanbanStatus }[]
  /** existing cards that change column */
  moves: { id: string; to: KanbanStatus }[]
  /** cards that are not tasks (Non-Work-only, e.g. '출근 08:55', made before 2026-12-01), and drafts nothing took over: removed */
  remove: string[]
  /** a draft card that becomes a new task of the same project: it keeps its Task ID (2026-12-01) */
  retarget: { id: string; task: KanbanTask; status: KanbanStatus }[]
}

/**
 * What the Daily Log of one day does to the board.
 * `nowSlot`: the current half hour when the day is today, else null (a past or future day only adds
 * cards for new tasks; it does not change what is Doing).
 * `drafts`: cards made while a row was being written (see draftCandidates) — Project chosen, then Type, then
 * Task each saved the row and made a card. A new task takes over a draft of the same project instead of
 * getting a card (and a Task ID) of its own; drafts nothing takes over are removed.
 */
export function planKanbanSync(cards: KanbanCard[], daySlots: TimeSlot[], nowSlot: number | null, nonwork: readonly string[] = [], drafts: readonly string[] = []): KanbanPlan {
  const remove = cards.filter((c) => isNonworkTask(c, nonwork)).map((c) => c.id)
  cards = cards.filter((c) => !remove.includes(c.id))
  // the oldest draft first: its Task ID is the one kept
  const spare = cards.filter((c) => drafts.includes(c.id)).sort((a, b) => a.created_at.localeCompare(b.created_at) || (a.task_no ?? 0) - (b.task_no ?? 0))
  cards = cards.filter((c) => !drafts.includes(c.id))
  // a deleted card (0030) still owns its task: logging it again makes no new card and moves nothing
  const byKey = new Map(cards.map((c) => [taskKey(c), c]))
  const live = cards.filter((c) => !c.deleted_at)
  const tasks = daySlots.filter((s) => isTaskSlot(s) && !isNonworkTask(s, nonwork)).sort((a, b) => a.slot_index - b.slot_index)
  // the task being done now: the latest logged half hour that has started
  const started = nowSlot === null ? [] : tasks.filter((s) => s.slot_index <= nowSlot)
  const current = started.length ? taskKey(slotTask(started[started.length - 1])) : null

  const plan: KanbanPlan = { create: [], moves: [], remove, retarget: [] }
  const seen = new Set<string>()
  for (const s of tasks) {
    const task = slotTask(s)
    const key = taskKey(task)
    if (seen.has(key) || byKey.has(key)) continue
    seen.add(key)
    // a new task is a card of its own (2026-12-08: no longer a Repeat card because another Task of its Project · Type is one)
    const status: KanbanStatus = key === current ? 'doing' : 'wait'
    const i = spare.findIndex((d) => (d.group_project_id ?? null) === (task.group_project_id ?? null))
    if (i >= 0) plan.retarget.push({ id: spare.splice(i, 1)[0].id, task, status })
    else plan.create.push({ task, status })
  }
  remove.push(...spare.map((d) => d.id))
  if (current) {
    const card = byKey.get(current)
    const becomesDoing = card ? !!card.deleted_at || card.status !== 'doing' : true
    if (card && !card.deleted_at && becomesDoing) plan.moves.push({ id: card.id, to: 'doing' })
    // only when Doing changes: whatever was Doing before waits now (a Repeat card goes back to Repeat)
    if (becomesDoing) for (const c of live) if (c.status === 'doing' && taskKey(c) !== current) plan.moves.push({ id: c.id, to: offDoing(c) })
  }
  return plan
}

/**
 * Cards that may be drafts (2026-12-01): made by the Daily Log today, never moved or made by hand, and not
 * in this day's log. The caller also checks that no other day of the log has them before passing them on as drafts.
 */
export function draftCandidates(cards: KanbanCard[], moves: KanbanMove[], daySlots: TimeSlot[], now: Date): KanbanCard[] {
  const today = todayLocal(now)
  const inDay = new Set(daySlots.filter(isTaskSlot).map((s) => taskKey(slotTask(s))))
  const byLog = new Set(moves.filter((m) => m.from_status === null && m.reason === 'log').map((m) => m.card_id))
  const byHand = new Set(moves.filter((m) => m.reason === 'manual').map((m) => m.card_id))
  return cards.filter((c) => !c.deleted_at && !!c.created_at && todayLocal(new Date(c.created_at)) === today && byLog.has(c.id) && !byHand.has(c.id) && !inDay.has(taskKey(c)))
}

/** one recorded column change (kanban_moves) */
export interface KanbanMove {
  id: number
  card_id: string
  user_id: string
  from_status: KanbanStatus | null
  to_status: KanbanStatus
  reason: MoveReason
  moved_at: string
  /** the reason written when moving it by hand (0015); empty when none was given */
  note?: string
}

/** a card as it stood at the end of a half hour; `moved` = it changed column in that half hour */
export interface ReplayCard {
  card: KanbanCard
  status: KanbanStatus
  moved: boolean
}
export interface DayReplay {
  /** the board at the end of each half hour 0..47 of the day */
  at: ReplayCard[][]
  /** the cards that belong to the day (logged in its Daily Log, or made or moved by hand during it) → the half hour they first did */
  since: Map<string, number>
}

const HALF_HOUR = 30 * 60_000

/**
 * One person's board through a day, half hour by half hour, following the Daily Log (the task logged
 * in a half hour is Doing then, the one Doing before it waits), so a day logged later still replays at
 * the right times. Moves made by hand (DoneCheck, Done, …) count in the half hour they were made.
 * The day starts from each card's column before its first move since `dayStart`, with nothing in Doing:
 * a card left Doing from an earlier day waits until it is logged or moved again that day.
 */
export function replayDay(
  cards: KanbanCard[],
  moves: KanbanMove[],
  daySlots: TimeSlot[],
  dayStart: Date,
  userId: string,
  /** what makes two rows the same card (the task, on the board and in Kanban Flow alike since 2026-12-08) */
  key: (t: KanbanTask) => string = taskKey,
): DayReplay {
  const start = dayStart.getTime()
  const end = start + 48 * HALF_HOUR
  const sorted = [...moves].sort((a, b) => a.moved_at.localeCompare(b.moved_at))
  // rep: a Repeat card then (back to Repeat, not Paused, when something else is logged)
  const state = new Map<string, { card: KanbanCard; status: KanbanStatus | null; rep: boolean }>()
  for (const c of cards) {
    const first = sorted.find((m) => m.card_id === c.id && Date.parse(m.moved_at) >= start)
    const start0 = first ? first.from_status : c.status
    const rep = start0 === 'repeat' || (start0 === 'doing' && isRepeat(c))
    state.set(c.id, { card: c, status: start0 === 'doing' ? (rep ? 'repeat' : 'wait') : start0, rep })
  }
  const byKey = new Map(cards.map((c) => [key(c), c.id]))
  const manual = new Map<number, KanbanMove[]>()
  for (const m of sorted) {
    const t = Date.parse(m.moved_at)
    if (m.reason !== 'manual' || t < start || t >= end) continue
    const i = Math.floor((t - start) / HALF_HOUR)
    manual.set(i, [...(manual.get(i) ?? []), m])
  }
  const logged = new Map(daySlots.filter(isTaskSlot).map((s) => [s.slot_index, s]))
  const since = new Map<string, number>()
  const touch = (id: string, i: number) => !since.has(id) && since.set(id, i)
  const at: ReplayCard[][] = []
  let before = new Map([...state].map(([id, v]) => [id, v.status]))
  for (let i = 0; i < 48; i++) {
    const s = logged.get(i)
    if (s) {
      const task = slotTask(s)
      const k = key(task)
      let id = byKey.get(k)
      if (!id) {
        // a task whose card was deleted since: it is still part of that day
        id = `day:${k}`
        byKey.set(k, id)
        state.set(id, { card: { ...task, id, user_id: userId, status: 'wait', sort_order: 1e6 + i, created_at: '', updated_at: '', done_at: null }, status: null, rep: false })
      }
      for (const v of state.values()) if (v.status === 'doing') v.status = v.rep ? 'repeat' : 'wait'
      const v = state.get(id)!
      v.status = 'doing'
      // the card's title then: the task logged in that half hour (a merged card has several)
      if (v.card.description !== task.description) v.card = { ...v.card, description: task.description }
      touch(id, i)
    }
    for (const m of manual.get(i) ?? []) {
      const v = state.get(m.card_id)
      if (!v) continue
      v.rep = m.to_status === 'repeat' || (m.to_status === 'doing' && v.rep)
      v.status = m.to_status
      touch(m.card_id, i)
    }
    const snap: ReplayCard[] = []
    for (const [id, v] of state) if (v.status) snap.push({ card: v.card, status: v.status, moved: before.get(id) !== v.status })
    at.push(snap)
    before = new Map([...state].map(([id, v]) => [id, v.status]))
  }
  return { at, since }
}

/**
 * What the Daily Kanban shows at half hour `slot`: only that day's cards, from the half hour they first
 * belonged to it (never another day's). By default just the card in Doing and the cards that changed
 * (when Doing switches: the new one and the one that went to Wait); with `earlier`, also the day's
 * cards from before. A change counts from half hour `changedFrom` (the live board: the last one logged).
 */
export function dayBoard(r: DayReplay | undefined, slot: number, earlier: boolean, changedFrom = slot): ReplayCard[] {
  if (!r) return []
  const changed = new Set<string>()
  for (let i = Math.max(0, changedFrom); i <= slot; i++) for (const x of r.at[i]) if (x.moved) changed.add(x.card.id)
  return r.at[slot].filter((x) => {
    const from = r.since.get(x.card.id)
    return from !== undefined && from <= slot && (earlier || x.status === 'doing' || changed.has(x.card.id))
  })
}

/**
 * Columns of a board that can hold several people's cards: in each column the people come in `people`
 * order (the board's owner first), each person's cards by their place. `show` filters (e.g. by colour).
 */
export function boardColumns<C extends KanbanCard>(cards: C[], people: string[], show: (c: C) => boolean = () => true): Map<KanbanStatus, C[]> {
  const rank = new Map(people.map((id, i) => [id, i]))
  const m = new Map<KanbanStatus, C[]>(KANBAN_STATUSES.map((s) => [s, []]))
  const sorted = cards
    .filter(show)
    .sort((a, b) => (rank.get(a.user_id) ?? 1e9) - (rank.get(b.user_id) ?? 1e9) || a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
  for (const c of sorted) m.get(c.status)!.push(c)
  return m
}

/** a block on the board: one of the owner's cards, or a task teammates are Doing */
export type BoardBlock<C extends KanbanCard = KanbanCard> = C & {
  /** the people this block stands for (the owner, and/or the teammates Doing the same thing), in `people` order */
  people: string[]
  /** the cards merged into it */
  cardIds: string[]
}

/**
 * The board with teammates: the owner's cards in every column; teammates' cards only while Doing, and
 * one block per task — several people Doing the same one share a block.
 * People not in `people` (e.g. filtered out by colour) are left out.
 */
export function teamBlocks<C extends KanbanCard>(cards: C[], owner: string, people: string[]): BoardBlock<C>[] {
  const rank = new Map(people.map((id, i) => [id, i]))
  const out: BoardBlock<C>[] = []
  const doing = new Map<string, BoardBlock<C>>()
  if (rank.has(owner))
    for (const c of cards.filter((x) => x.user_id === owner)) {
      const b: BoardBlock<C> = { ...c, people: [owner], cardIds: [c.id] }
      out.push(b)
      if (c.status === 'doing') doing.set(cardKey(c), b)
    }
  const theirs = cards.filter((x) => x.user_id !== owner && x.status === 'doing' && rank.has(x.user_id)).sort((a, b) => rank.get(a.user_id)! - rank.get(b.user_id)!)
  for (const c of theirs) {
    const b = doing.get(cardKey(c))
    if (b) {
      b.people.push(c.user_id)
      b.cardIds.push(c.id)
      continue
    }
    const nb: BoardBlock<C> = { ...c, people: [c.user_id], cardIds: [c.id] }
    out.push(nb)
    doing.set(cardKey(c), nb)
  }
  return out
}

/** one stretch of a card's history: the half hours from `from` up to (not including) `to` on `date` */
export interface HistoryEntry {
  date: string
  from: number
  to: number
  task: string
  content: string
  /** on a merged card (0025): the Type this stretch was logged with, when it differs from the card's */
  ownType?: string | null
}

/**
 * A card's history from the Daily Log: every stretch of half hours of its task (a merged card: of its tasks), with the
 * Task and Content written then (back-to-back half hours with the same Task and Content are one stretch).
 * Latest first.
 */
export function cardHistory(slots: (TimeSlot & { own_type?: string | null })[], key: string): HistoryEntry[] {
  const mine = slots
    .filter((s) => isTaskSlot(s) && cardKey(slotTask(s)) === key)
    .sort((a, b) => a.work_date.localeCompare(b.work_date) || a.slot_index - b.slot_index)
  const out: HistoryEntry[] = []
  for (const s of mine) {
    const task = s.description.trim()
    const content = s.details.trim()
    const last = out[out.length - 1]
    if (last && last.date === s.work_date && last.to === s.slot_index && last.task === task && last.content === content && last.ownType === s.own_type) last.to++
    else out.push({ date: s.work_date, from: s.slot_index, to: s.slot_index + 1, task, content, ...(s.own_type !== undefined ? { ownType: s.own_type } : {}) })
  }
  return out.reverse()
}

/**
 * Since when someone has been on a card's task today: the first half hour of the stretch that ends at
 * their latest half hour with it (other tasks in between end the stretch; empty half hours and lunch do not).
 */
export function doingSince(daySlots: TimeSlot[], key: string): number | null {
  const tasks = daySlots.filter(isTaskSlot).sort((a, b) => a.slot_index - b.slot_index)
  let i = tasks.map((s) => cardKey(slotTask(s))).lastIndexOf(key)
  if (i < 0) return null
  while (i > 0 && cardKey(slotTask(tasks[i - 1])) === key) i--
  return tasks[i].slot_index
}

/** The end of the latest half hour someone logged that day (a slot index), or null. */
export function lastLoggedEnd(daySlots: TimeSlot[]): number | null {
  const ends = daySlots.filter(isTaskSlot).map((s) => s.slot_index + 1)
  return ends.length ? Math.max(...ends) : null
}

/**
 * The cards with something happening between `from` and `to` (dates): logged in the Daily Log, or made or
 * moved by hand. Each with the first day it did in that period.
 */
export function periodActivity(groups: KanbanGroup[], slots: TimeSlot[], moves: KanbanMove[], from: string, to: string, dateOf: (iso: string) => string): Map<string, string> {
  const byKey = new Map(groups.map((g) => [`${g.user_id}#${cardKey(g)}`, g.id]))
  const groupOf = new Map(groups.flatMap((g) => g.memberIds.map((id) => [id, g.id] as const)))
  const first = new Map<string, string>()
  const seen = (id: string | undefined, date: string) => {
    if (!id || date < from || date > to) return
    const d = first.get(id)
    if (!d || date < d) first.set(id, date)
  }
  for (const s of slots) if (isTaskSlot(s)) seen(byKey.get(`${s.user_id}#${cardKey(slotTask(s))}`), s.work_date)
  for (const m of moves) if (m.reason === 'manual') seen(groupOf.get(m.card_id), dateOf(m.moved_at))
  return first
}

/** "n일째": the days from `first` to `today`, both counted. */
export function dayCount(first: string, today: string): number {
  let n = 1
  for (let d = first; d < today && n < 10000; d = addDays(d, 1)) n++
  return n
}

/** Next sort position at the end of a column. */
export const nextSortOrder = (cards: KanbanCard[], status: KanbanStatus) => Math.max(0, ...cards.filter((c) => c.status === status).map((c) => c.sort_order)) + 1

/**
 * The Daily Log's Task suggestions (2026-12-01): my earlier Tasks of the same Project · Type (my live cards),
 * the latest worked on first, matching what is typed — picking one keeps the work on its card instead of a
 * look-alike new one.
 */
export function pastTaskNames(cards: KanbanCard[], row: Pick<KanbanTask, 'group_project_id' | 'label' | 'work_type_id'>, query: string, limit = 8): string[] {
  const key = projectTypeKey(row)
  const q = query.trim().toLowerCase()
  const out: string[] = []
  for (const c of [...cards].sort((a, b) => b.updated_at.localeCompare(a.updated_at))) {
    const name = c.description.trim()
    if (!name || c.deleted_at || projectTypeKey(c) !== key || out.includes(name)) continue
    if (q && !name.toLowerCase().includes(q)) continue
    out.push(name)
    if (out.length >= limit) break
  }
  return out
}

