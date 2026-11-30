// Server push reminders (2026-11-30): who gets the 30-minute reminder now, and what it says — the same rules
// as the app's reminder (reminders.ts), in each person's own time zone (the server runs in UTC).
import { reminderFor, reminderModeOf, reminderNotice, zonedNow, type ReminderMode } from './reminders.js'
import { timeToSlot, todayLocal } from './time.js'

export interface PushPerson {
  id: string
  timezone: string | null
  work_start: string
  work_end: string
  lunch_start: string
  lunch_end: string
  preferences: unknown
}

export interface RemindCandidate {
  person: PushPerson
  mode: ReminderMode
  /** the person's wall clock */
  local: Date
  /** the person's today */
  date: string
}

export interface PushPayload {
  title: string
  body: string
  tag: string
  url: string
  key?: string
  sticky?: boolean
}

/** the people to check now (reminder on), with their own clock and date */
export function remindCandidates(now: Date, people: PushPerson[]): RemindCandidate[] {
  return people.flatMap((person) => {
    const mode = reminderModeOf(person.preferences)
    if (mode === 'off') return []
    const local = zonedNow(now, person.timezone || 'Asia/Seoul')
    return [{ person, mode, local, date: todayLocal(local) }]
  })
}

/** the push for one person, or null (weekend, outside the day's hours, lunch, or the half hour is logged) */
export function remindPayload(c: RemindCandidate, day: { start_time: string | null; end_time: string | null } | null, filled: number[]): PushPayload | null {
  const lunch = new Set<number>()
  for (let i = timeToSlot(c.person.lunch_start); i < timeToSlot(c.person.lunch_end); i++) lunch.add(i)
  const r = reminderFor(c.local, {
    start: day?.start_time ?? c.person.work_start,
    end: day?.end_time ?? c.person.work_end,
    lunch,
    filled: new Set(filled),
  })
  return r ? { ...reminderNotice(c.mode, r, c.date), sticky: true } : null
}
