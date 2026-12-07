// Date/slot helpers. Dates are plain 'YYYY-MM-DD' strings computed in UTC so that
// results never shift with the browser's time zone.

export const SLOT_MINUTES = 30
export const SLOTS_PER_DAY = 48
export const SLOT_HOURS = SLOT_MINUTES / 60

const pad = (n: number) => String(n).padStart(2, '0')

export function slotToTime(index: number): string {
  const minutes = index * SLOT_MINUTES
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
}

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

export function minutesToTime(minutes: number): string {
  const m = Math.max(0, Math.min(24 * 60, minutes))
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
}

/** "00:00" … "24:00" in 30-minute steps. */
export function timeOptions(fromMinutes = 0, toMinutes = 24 * 60): string[] {
  const out: string[] = []
  for (let m = fromMinutes; m <= toMinutes; m += SLOT_MINUTES) out.push(minutesToTime(m))
  return out
}

/** Allowed start times: 07:00 … 10:00 in 30-min steps (a saved value outside is kept). */
export const START_EARLIEST = '07:00'
export const START_LATEST = '10:00'
export function startTimeOptions(current?: string): string[] {
  const opts = timeOptions(timeToMinutes(START_EARLIEST), timeToMinutes(START_LATEST))
  return current && !opts.includes(current) ? [current, ...opts].sort() : opts
}

/**
 * Default end of the working day: start + target work hours, plus the lunch break
 * when it falls inside that span (07:30 + 8h + 1h lunch → 16:30). Capped at 24:00.
 */
export function defaultEndTime(start: string, targetHours: number, lunchStart: string, lunchEnd: string): string {
  const s = timeToMinutes(start)
  let end = s + Math.round(targetHours * 60)
  const ls = timeToMinutes(lunchStart)
  const le = timeToMinutes(lunchEnd)
  if (le > ls && ls >= s && ls < end) end += le - ls
  return minutesToTime(end)
}

/** 'HH:MM' → slot index (rounded down to the 30-min slot). */
/** Where a moment falls in the 30-min grid: slot index, how far into it (0–1) and "HH:MM". */
export function currentSlot(now: Date): { slot: number; frac: number; time: string } {
  const m = now.getHours() * 60 + now.getMinutes()
  return { slot: Math.floor(m / SLOT_MINUTES), frac: (m % SLOT_MINUTES) / SLOT_MINUTES, time: minutesToTime(m) }
}

export function timeToSlot(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return Math.floor((h * 60 + m) / SLOT_MINUTES)
}

/** The half hours a day sheet shows by default: from 30 minutes before work starts to 30 minutes after it ends. */
export function shownWorkSlots(start: string, end: string): { first: number; last: number } {
  const first = Math.max(0, timeToSlot(start) - 1)
  return { first, last: Math.min(SLOTS_PER_DAY - 1, Math.max(first, timeToSlot(end))) }
}

function toUtc(date: string): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

function fromUtc(d: Date): string {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

export function makeDate(year: number, month: number, day: number): string {
  return fromUtc(new Date(Date.UTC(year, month - 1, day)))
}

export function addDays(date: string, days: number): string {
  const d = toUtc(date)
  d.setUTCDate(d.getUTCDate() + days)
  return fromUtc(d)
}

/** 0 = Monday … 6 = Sunday */
export function weekdayIndex(date: string): number {
  return (toUtc(date).getUTCDay() + 6) % 7
}

export function isWeekend(date: string): boolean {
  return weekdayIndex(date) >= 5
}

export function mondayOf(date: string): string {
  return addDays(date, -weekdayIndex(date))
}

/** Monday..Sunday of the week containing `date`. */
export function weekDates(date: string): string[] {
  const monday = mondayOf(date)
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

/** ISO-8601 week number (weeks start Monday; week 1 contains the first Thursday). */
export function isoWeek(date: string): { year: number; week: number } {
  const thursday = toUtc(addDays(mondayOf(date), 3))
  const year = thursday.getUTCFullYear()
  const jan1 = Date.UTC(year, 0, 1)
  const week = Math.floor((thursday.getTime() - jan1) / 86_400_000 / 7) + 1
  return { year, week }
}

export function monthGrid(date: string): string[] {
  // 6 weeks × 7 days starting on the Sunday on/before the 1st of the month (the Calendar, 2026-12-07: 일월화수목금토)
  const first = date.slice(0, 8) + '01'
  const start = addDays(first, -toUtc(first).getUTCDay())
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function shortLabel(date: string): string {
  return `${WEEKDAY_SHORT[weekdayIndex(date)]} ${date.slice(5)}`
}

/** Today in the browser's local time zone. */
export function todayLocal(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
