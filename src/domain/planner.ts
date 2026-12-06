// Gantt Planner (2026-12-06, DB 0037): the team's plan events — a bar from a day to a day, or a one-day milestone —
// such as the big milestones of the head office's Wrike schedule. Everyone adds them and sees them; the one who
// added it, admins and L3s change or delete it. An event is for the people chosen, or (nobody chosen) the whole
// team. The Daily Log shows the ones for you quietly at its right edge; Home shows the important ones and the
// milestones of the next two weeks. Pure helpers, tested in tests/planner.test.ts.
import { addDays } from './time'
import type { Role } from './types'

export type PlanKind = 'bar' | 'milestone'

export interface PlanEvent {
  id: string
  title: string
  kind: PlanKind
  start_date: string
  /** a milestone: the same day as start_date */
  end_date: string
  /** 중요: shown on Home (다가오는 일정) */
  important: boolean
  /** the people it is for; empty = the whole team */
  assignees: string[]
  group_project_id: string | null
  note: string
  created_by: string | null
  created_at: string
  updated_at: string
}

/** what the Planner's form saves (no id: a new event) */
export type PlanEventInput = Pick<PlanEvent, 'title' | 'kind' | 'start_date' | 'end_date' | 'important' | 'assignees' | 'group_project_id' | 'note'> & { id?: string }

export const PLAN_TITLE_MAX = 200
export const PLAN_NOTE_MAX = 2000
/** the Daily Log hint: deadlines and milestones this many days ahead */
export const HINT_DAYS = 7
/** Home 다가오는 일정: this many days, today included */
export const UPCOMING_DAYS = 14

const isDay = (d: string) => /^\d{4}-\d\d-\d\d$/.test(d)
const dayNo = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000
/** days from `from` to `to` */
export const daysBetween = (from: string, to: string) => Math.round(dayNo(to) - dayNo(from))

/** the event as it is saved: a milestone ends on its start day, the text trimmed */
export function cleanPlan(e: PlanEventInput): PlanEventInput {
  return { ...e, title: e.title.trim(), note: e.note.trim(), end_date: e.kind === 'milestone' ? e.start_date : e.end_date, assignees: [...new Set(e.assignees)] }
}

/** problems with an event before it is saved (null = fine) */
export function planProblem(e: PlanEventInput): string | null {
  const c = cleanPlan(e)
  if (!c.title) return '이름을 입력하세요.'
  if (c.title.length > PLAN_TITLE_MAX) return `이름은 ${PLAN_TITLE_MAX}자까지입니다.`
  if (!isDay(c.start_date) || !isDay(c.end_date)) return '날짜를 넣어 주세요.'
  if (c.end_date < c.start_date) return '종료일이 시작일보다 빠릅니다.'
  if (daysBetween(c.start_date, c.end_date) > 3660) return '기간은 10년까지입니다.'
  if (c.note.length > PLAN_NOTE_MAX) return `메모는 ${PLAN_NOTE_MAX}자까지입니다.`
  return null
}

/** change or delete: the one who added it, admins, L3s */
export const canEditPlan = (e: Pick<PlanEvent, 'created_by'>, me: { id: string; role: Role }) => e.created_by === me.id || me.role === 'admin' || me.role === 'l3'

/** for this person: it names them, or names nobody (the whole team) */
export const isForMe = (e: Pick<PlanEvent, 'assignees'>, me: string) => e.assignees.length === 0 || e.assignees.includes(me)

/** the events whose author can be seen (test accounts' events stay out of sight like the accounts); no author = shown */
export const visiblePlans = <T extends Pick<PlanEvent, 'created_by'>>(events: T[], visible: ReadonlySet<string>) => events.filter((e) => !e.created_by || visible.has(e.created_by))

/** in the board's order: by start, then end, then name */
export const sortPlans = <T extends Pick<PlanEvent, 'start_date' | 'end_date' | 'title'>>(events: T[]): T[] =>
  [...events].sort((a, b) => a.start_date.localeCompare(b.start_date) || a.end_date.localeCompare(b.end_date) || a.title.localeCompare(b.title, 'ko'))

/** the events that touch `from`…`to` */
export const plansIn = <T extends Pick<PlanEvent, 'start_date' | 'end_date'>>(events: T[], from: string, to: string) => events.filter((e) => e.start_date <= to && e.end_date >= from)

/** 오늘 · 내일 · D-n · (past) n일 지남 */
export function dLabel(day: string, today: string): string {
  const n = daysBetween(today, day)
  return n === 0 ? '오늘' : n === 1 ? '내일' : n > 0 ? `D-${n}` : `${-n}일 지남`
}

/** what to say beside an event, seen from `today`: a milestone's day, or where a bar is (시작 D-n · 진행 중 · 마감 D-n) */
export function planWhen(e: Pick<PlanEvent, 'kind' | 'start_date' | 'end_date'>, today: string): string {
  if (e.kind === 'milestone') return dLabel(e.start_date, today)
  if (today < e.start_date) return `시작 ${dLabel(e.start_date, today)}`
  if (today > e.end_date) return '끝남'
  return `마감 ${dLabel(e.end_date, today)}`
}

/** "12/18" or "12/07–12/12" */
export const planRange = (e: Pick<PlanEvent, 'start_date' | 'end_date'>) => {
  const f = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`
  return e.start_date === e.end_date ? f(e.start_date) : `${f(e.start_date)}–${f(e.end_date)}`
}

/**
 * The Daily Log hint for `day`: the events for `me` going on that day, and the ones that end (a deadline or a
 * milestone) within HINT_DAYS after it — soonest end first.
 */
export function dayHints<T extends PlanEvent>(events: T[], me: string, day: string): T[] {
  const until = addDays(day, HINT_DAYS)
  return events
    .filter((e) => isForMe(e, me) && ((e.start_date <= day && e.end_date >= day) || (e.end_date > day && e.end_date <= until)))
    .sort((a, b) => a.end_date.localeCompare(b.end_date) || a.start_date.localeCompare(b.start_date))
}

/**
 * Home 다가오는 일정: the events for `me` that are important or milestones and end from today to UPCOMING_DAYS
 * ahead — soonest end first.
 */
export function upcomingPlans<T extends PlanEvent>(events: T[], me: string, today: string): T[] {
  const until = addDays(today, UPCOMING_DAYS - 1)
  return events
    .filter((e) => isForMe(e, me) && (e.important || e.kind === 'milestone') && e.end_date >= today && e.end_date <= until)
    .sort((a, b) => a.end_date.localeCompare(b.end_date) || a.start_date.localeCompare(b.start_date))
}

/**
 * Where a day falls on the chart, in px from the left: `edge` 'start' = the beginning of the day, 'end' = its end.
 * A week or month bucket is split evenly by its days. Days before or after the buckets are held at the edges.
 */
export function dayX(buckets: { date: string; end: string }[], colW: number, day: string, edge: 'start' | 'end'): number {
  if (!buckets.length) return 0
  if (day < buckets[0].date) return 0
  const last = buckets[buckets.length - 1]
  if (day > last.end) return buckets.length * colW
  const i = buckets.findIndex((b) => b.date <= day && day <= b.end)
  if (i < 0) return 0
  const b = buckets[i]
  const len = daysBetween(b.date, b.end) + 1
  return i * colW + ((daysBetween(b.date, day) + (edge === 'end' ? 1 : 0)) / len) * colW
}
