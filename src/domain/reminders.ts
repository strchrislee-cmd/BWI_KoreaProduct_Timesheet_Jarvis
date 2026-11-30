import { SLOT_MINUTES, slotToTime, timeToMinutes, timeToSlot } from './time.js'
import type { TimeSlot } from './types.js'

/** Milliseconds from `now` to the next :00 or :30 (plus a 1 s margin). */
export function msUntilNextBoundary(now: Date): number {
  const ms = (now.getMinutes() * 60 + now.getSeconds()) * 1000 + now.getMilliseconds()
  const period = SLOT_MINUTES * 60 * 1000
  return period - (ms % period) + 1000
}

/**
 * Reminder for the half hour that just ended, or null when none is needed:
 * weekends, outside the day's working hours, lunch, or already logged.
 */
export function reminderFor(
  now: Date,
  opts: { start: string; end: string; lunch: Set<number>; filled: Set<number> },
): { slot: number; text: string } | null {
  const day = now.getDay()
  if (day === 0 || day === 6) return null
  const slot = Math.floor((now.getHours() * 60 + now.getMinutes()) / SLOT_MINUTES) - 1
  if (slot < 0) return null
  const from = slot * SLOT_MINUTES
  if (from < timeToMinutes(opts.start) || from + SLOT_MINUTES > timeToMinutes(opts.end)) return null
  if (opts.lunch.has(slot) || opts.filled.has(slot)) return null
  return { slot, text: `${slotToTime(slot)}–${slotToTime(slot + 1)} 업무를 기록해 주세요` }
}

/** The 30-minute reminder: off, an input toast (직접 입력), or log the Doing card (Daily Kanban → Log Enable) */
export type ReminderMode = 'off' | 'input' | 'doing'

/** the reminder setting in profiles.preferences (older keys: notifications → input, kanbanLog → doing) */
export function reminderModeOf(preferences: unknown): ReminderMode {
  const p = (preferences ?? {}) as Record<string, unknown>
  if (p.reminder === 'off' || p.reminder === 'input' || p.reminder === 'doing') return p.reminder
  return p.kanbanLog === true ? 'doing' : p.notifications === true ? 'input' : 'off'
}

/** the notification tag of the 30-minute reminder: a newer one replaces the older (in the app and from the server) */
export const REMINDER_TAG = 'timecrumbs-reminder'

/** What the reminder's PC notification says; `key` (date:slot) lets the app and the server not alert twice for one half hour. */
export function reminderNotice(mode: ReminderMode, r: { slot: number; text: string }, date: string) {
  const doing = mode === 'doing'
  return {
    title: doing ? 'TeamEmbedded · Daily Kanban 기록' : 'TeamEmbedded · 30분 기록',
    body: doing ? `${r.text} (Doing 업무로 기록하기)` : r.text,
    tag: REMINDER_TAG,
    url: doing ? `/work/kanban?date=${date}` : `/work?date=${date}`,
    key: `${date}:${r.slot}`,
  }
}

/** The wall clock of the time zone `tz` as a Date whose getHours() … read that zone (the server runs in UTC). */
export function zonedNow(now: Date, tz: string): Date {
  let zone = tz
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
  } catch {
    zone = 'Asia/Seoul'
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  )
  return new Date(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second))
}

/**
 * "이전 업무 계속" (reminder toast): the last half hour logged before `slot` today, and the empty
 * slots after it up to and including `slot` — inside working hours, never lunch, never a logged slot.
 * Null when nothing is logged earlier today (within working hours) or nothing is left to fill.
 */
export function continuePlan(
  slot: number,
  saved: TimeSlot[],
  opts: { start: string; lunch: Set<number> },
): { from: TimeSlot; targets: number[] } | null {
  const first = timeToSlot(opts.start)
  const from = saved.filter((s) => s.slot_index < slot && s.slot_index >= first).sort((a, b) => b.slot_index - a.slot_index)[0]
  if (!from) return null
  const logged = new Set(saved.map((s) => s.slot_index))
  const targets: number[] = []
  for (let i = from.slot_index + 1; i <= slot; i++) if (!logged.has(i) && !opts.lunch.has(i)) targets.push(i)
  return targets.length ? { from, targets } : null
}

