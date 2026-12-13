// Galaxy (2026-12-13, DB 0042): one galaxy per project, one star per task (Project · Type · Task, of anyone).
// Solid lines come straight from the records (이어짐 · 요청 · 모멘트 링크); dashed ones are AI suggestions.
import { isRepeat, slotTask, taskKey, type KanbanCard, type KanbanStatus } from './kanban.js'
import type { WorkRequest } from './requests.js'
import { taskIdText } from './taskIds.js'
import { SLOT_HOURS, addDays } from './time.js'
import type { GroupProject, TimeSlot } from './types.js'

// ── 모멘트 ──

export interface TaskMoment {
  id: string
  card_id: string
  author_id: string
  title: string
  /** plain text; [[NOVA-0004 회로도 1차]] points at another Task */
  body: string
  /** storage paths (<writer id>/<file>.webp), up to 4 */
  images: string[]
  /** the writer's tags, without '#' */
  tags: string[]
  /** tags the server added at night (the writer and admins may take them off) */
  ai_tags: string[]
  ai_tagged_at: string | null
  created_at: string
  edited_at: string | null
  /** (0046) its number in the project, given by the database when it is written: M1, M2, … (kept when the card moves) */
  seq: number
  /** (0046) the Work log row's Content it was written from (null: written in Galaxy or the wiki); kept as written */
  content: string | null
}

/** what a writer sends; `content` only counts for a new moment (the database keeps it after that) */
export type MomentInput = Pick<TaskMoment, 'title' | 'body' | 'images' | 'tags'> & { content?: string | null }

export const MOMENT_LIMITS = { title: 80, body: 2000, images: 4, tags: 8, tag: 20 } as const

/** a tag as stored: no '#', spaces or commas, 20 characters at most ('' = not a tag) */
export const cleanTag = (t: string) => t.replace(/[#\s,]/g, '').slice(0, MOMENT_LIMITS.tag)

/** '#결정 보정, #EMC' → ['결정', '보정', 'EMC'] (each once, in order) */
export function parseTags(text: string): string[] {
  const out: string[] = []
  for (const part of text.split(/[\s,#]+/)) {
    const t = cleanTag(part)
    if (t && !out.includes(t)) out.push(t)
  }
  return out
}

/** what is wrong with a moment (null = fine); the same limits as the database */
export function momentProblem(m: MomentInput): string | null {
  if (!m.title.trim()) return '제목을 써 주세요.'
  if (m.title.trim().length > MOMENT_LIMITS.title) return `제목은 ${MOMENT_LIMITS.title}자까지입니다.`
  if (m.body.length > MOMENT_LIMITS.body) return `내용은 ${MOMENT_LIMITS.body}자까지입니다.`
  if (m.images.length > MOMENT_LIMITS.images) return `사진은 ${MOMENT_LIMITS.images}장까지입니다.`
  if (m.tags.length > MOMENT_LIMITS.tags) return `태그는 ${MOMENT_LIMITS.tags}개까지입니다.`
  if (m.tags.some((t) => !t || t !== cleanTag(t))) return '태그에는 # · 띄어쓰기 · 쉼표를 쓸 수 없습니다.'
  return null
}

/** a moment's short name: M1, M2, … (one numbering per project, 0046) */
export const momentLabel = (m: Pick<TaskMoment, 'seq'>) => `M${m.seq}`

/** the Content as kept with a moment ('' or spaces = none) */
export const momentContent = (text: string | null | undefined) => (text ?? '').trim().slice(0, MOMENT_LIMITS.body) || null

/**
 * the moments a Work log row shows (0046): on the row's card (its merged cards too) and written from a row with the
 * same Content, by number. A new Content shows none of them: the project's wiki holds them all.
 */
export function rowMoments(moments: TaskMoment[], cardIds: Iterable<string>, content: string): TaskMoment[] {
  const cards = new Set(cardIds)
  const want = momentContent(content)
  if (!want || !cards.size) return []
  return moments.filter((m) => cards.has(m.card_id) && m.content === want).sort((a, b) => a.seq - b.seq)
}

/** the wiki's 모멘트 (0046): a project's moments under their star (Task ID), stars by their first moment, moments by number */
export function momentsByStar(moments: TaskMoment[], stars: GalaxyStar[]): { star: GalaxyStar | null; moments: TaskMoment[] }[] {
  const starOf = new Map<string, GalaxyStar>()
  for (const s of stars) for (const c of s.cardIds) starOf.set(c, s)
  const groups = new Map<GalaxyStar | null, TaskMoment[]>()
  for (const m of [...moments].sort((a, b) => a.seq - b.seq)) {
    const star = starOf.get(m.card_id) ?? null
    groups.set(star, [...(groups.get(star) ?? []), m])
  }
  return [...groups].map(([star, list]) => ({ star, moments: list })).sort((a, b) => (a.star ? 0 : 1) - (b.star ? 0 : 1) || a.moments[0].seq - b.moments[0].seq)
}

const LINK = /\[\[([A-Z0-9]{2,6}-\d{4})([^\]]*)\]\]/g

/** the Task IDs a moment points at, each once */
export const momentLinkIds = (body: string) => [...new Set([...body.matchAll(LINK)].map((m) => m[1]))]

/** a moment's text in pieces, for showing: links as their own pieces */
export function momentParts(body: string): { text: string; link: string | null }[] {
  const out: { text: string; link: string | null }[] = []
  let at = 0
  for (const m of body.matchAll(LINK)) {
    if (m.index! > at) out.push({ text: body.slice(at, m.index), link: null })
    out.push({ text: m[0], link: m[1] })
    at = m.index! + m[0].length
  }
  if (at < body.length) out.push({ text: body.slice(at), link: null })
  return out
}

/** while typing: the Task ID being written after an open '[[' just before the caret (null = none) */
export function linkQueryAt(body: string, caret: number): { start: number; query: string } | null {
  const before = body.slice(0, caret)
  const open = before.lastIndexOf('[[')
  if (open < 0 || before.indexOf(']]', open) >= 0) return null
  const query = before.slice(open + 2)
  return /^[^\n\]]{0,30}$/.test(query) ? { start: open, query } : null
}

/** a moment's picture after shrinking: 720p (long side 1280, short side 720), WebP at a low quality */
export const MOMENT_IMAGE = { long: 1280, short: 720, quality: 0.75 } as const

// ── 밤 작업 (2단계, DB 0044) ──

/** what one night did (galaxy_ai_runs.summary of kind 'night') */
export interface NightSummary {
  /** projects whose wiki files changed */
  projects?: number
  /** moments given AI tags */
  tagged?: number
  /** wiki files written and removed */
  written?: number
  deleted?: number
  /** why it stopped early: 'limit' (this month's cost) · 'time' · 'error' · 'no-key' */
  stopped?: string | null
  errors?: string[]
  /** this month's Galaxy AI cost after the night */
  month_usd?: number
}

export interface GalaxyAiRun {
  id: number
  /** 'tags': one AI request (its cost) · 'night': one night (what it did) */
  kind: 'tags' | 'night'
  group_project_id: string | null
  model: string | null
  moments: number
  input_tokens: number
  output_tokens: number
  cost_usd: number
  summary: NightSummary
  created_at: string
}

/** the first moment of this month in Korea, as UTC ISO ("2026-11-30T15:00:00.000Z" on 2026-12-13) */
export const koreaMonthStart = (now: Date) => new Date(`${new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 7)}-01T00:00:00+09:00`).toISOString()

/** the admin's numbers: this month's cost and requests, and the last night */
export function galaxyAiMonth(runs: GalaxyAiRun[], now: Date) {
  const start = koreaMonthStart(now)
  const month = runs.filter((r) => r.kind === 'tags' && Date.parse(r.created_at) >= Date.parse(start))
  const nights = runs.filter((r) => r.kind === 'night').sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  return { cost: month.reduce((n, r) => n + r.cost_usd, 0), requests: month.length, moments: month.reduce((n, r) => n + r.moments, 0), lastNight: nights[0] ?? null }
}

const STOPPED: Record<string, string> = { limit: '이번 달 한도에 닿아 AI 태그를 멈춤', time: '시간이 다 되어 나머지는 다음 밤에', error: 'AI 오류로 태그를 멈춤', 'no-key': 'AI 키가 없음' }

/** one night in words: "모멘트 6개 태그 · 위키 파일 3개 씀 · 1개 지움" (+ why it stopped) */
export function nightText(s: NightSummary): string {
  const parts = [`모멘트 ${s.tagged ?? 0}개 태그`, `위키 파일 ${s.written ?? 0}개 씀`]
  if (s.deleted) parts.push(`${s.deleted}개 지움`)
  if (s.stopped) parts.push(STOPPED[s.stopped] ?? s.stopped)
  return parts.join(' · ')
}

// ── AI 제안선 ──

export type SuggestionStatus = 'suggested' | 'confirmed' | 'dismissed'

export interface GalaxySuggestion {
  id: string
  group_project_id: string
  /** card_a < card_b */
  card_a: string
  card_b: string
  reason: string
  /** the tags both sides share */
  tags: string[]
  sources: { source: string; as_of: string }[]
  status: SuggestionStatus
  decided_by: string | null
  decided_at: string | null
  created_at: string
}

// ── 별 ──

export interface GalaxyStar {
  /** taskKey: one star per Project · Type · Task, whoever logged it */
  key: string
  /** the card rows of this task (one per person): their moments and suggestions belong to the star */
  cardIds: string[]
  /** the Task ID of the first card (NOVA-0007) */
  taskId: string
  name: string
  typeId: string | null
  /** first and last day logged (a card with no log yet: the day it was made) */
  first: string
  last: string
  hours: number
  /** hours by day, oldest first (for the replay) */
  days: { date: string; hours: number }[]
  /** who logged it, most hours first */
  people: { userId: string; hours: number }[]
  /** the column of the card changed last */
  status: KanbanStatus | null
  /** a Repeat card (weekly meeting): never the start of an 이어짐 line */
  repeat: boolean
}

const seoulDate = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 10)
/** (date, half hour) in Korea of a time, to compare with Daily Log slots */
function seoulSlot(iso: string): { date: string; slot: number } {
  const d = new Date(Date.parse(iso) + 9 * 3600_000)
  return { date: d.toISOString().slice(0, 10), slot: Math.floor((d.getUTCHours() * 60 + d.getUTCMinutes()) / 30) }
}
const bySlot = (a: TimeSlot, b: TimeSlot) => a.work_date.localeCompare(b.work_date) || a.slot_index - b.slot_index

/**
 * The stars of one project: every task with half hours logged on it, and every card still on someone's board.
 * `slots`: the project's task half hours (see ganttSlots); `cards`: the project's cards (deleted ones count only
 * through their half hours).
 */
export function galaxyStars(slots: TimeSlot[], cards: KanbanCard[], projectsById: Map<string, Pick<GroupProject, 'id_code'>>): GalaxyStar[] {
  type Building = GalaxyStar & { byDay: Map<string, number>; byUser: Map<string, number>; changed: string; firstCard: KanbanCard | null }
  const stars = new Map<string, Building>()
  const star = (key: string, name: string, typeId: string | null, date: string) => {
    let s = stars.get(key)
    if (!s) {
      s = { key, cardIds: [], taskId: '', name, typeId, first: date, last: date, hours: 0, days: [], people: [], status: null, repeat: false, byDay: new Map(), byUser: new Map(), changed: '', firstCard: null }
      stars.set(key, s)
    }
    return s
  }
  for (const sl of slots) {
    const s = star(taskKey(slotTask(sl)), sl.description.trim(), sl.work_type_id ?? null, sl.work_date)
    if (sl.work_date < s.first) s.first = sl.work_date
    if (sl.work_date > s.last) s.last = sl.work_date
    s.hours += SLOT_HOURS
    s.byDay.set(sl.work_date, (s.byDay.get(sl.work_date) ?? 0) + SLOT_HOURS)
    s.byUser.set(sl.user_id, (s.byUser.get(sl.user_id) ?? 0) + SLOT_HOURS)
  }
  for (const c of cards) {
    const key = taskKey(c)
    if (c.deleted_at && !stars.has(key)) continue
    const s = star(key, c.description.trim(), c.work_type_id, seoulDate(c.created_at))
    s.cardIds.push(c.id)
    const no = (x: KanbanCard) => x.project_no ?? x.task_no ?? Infinity
    if (!s.firstCard || no(c) < no(s.firstCard)) s.firstCard = c
    if (!c.deleted_at && c.updated_at >= s.changed) {
      s.changed = c.updated_at
      s.status = c.status
    }
    if (isRepeat(c)) s.repeat = true
  }
  return [...stars.values()]
    .map(({ byDay, byUser, changed: _c, firstCard, ...s }) => ({
      ...s,
      taskId: firstCard ? taskIdText(firstCard, projectsById) : '',
      name: s.name || '(내용 없음)',
      days: [...byDay].sort(([a], [b]) => a.localeCompare(b)).map(([date, hours]) => ({ date, hours })),
      people: [...byUser].sort((a, b) => b[1] - a[1]).map(([userId, hours]) => ({ userId, hours })),
    }))
    .sort((a, b) => a.first.localeCompare(b.first) || a.key.localeCompare(b.key))
}

/** a star's hours up to a day (the replay) */
export const hoursUntil = (s: Pick<GalaxyStar, 'days'>, date: string) => s.days.reduce((n, d) => (d.date <= date ? n + d.hours : n), 0)

/** 8 hours = 1 day; anything logged is at least 1 day */
export const starDays = (hours: number) => (hours > 0 ? Math.max(1, Math.ceil(hours / 8 - 1e-9)) : 0)

// ── 선 ──

export type LineKind = 'flow' | 'request' | 'moment' | 'ai'

export interface GalaxyLine {
  kind: LineKind
  /** star keys */
  from: string
  to: string
  /** who made it (the person, the sender, the writer) */
  who: string | null
  date: string
  /** the record behind it: a request, a moment or a suggestion id */
  ref: string | null
}

/**
 * 이어짐: a person starts a task right after another one of the same project — from the task of their half hour
 * before the first half hour of the new one. Repeat tasks such as the weekly meeting draw no 이어짐 (neither end).
 * One line per pair of tasks (the first time).
 */
export function flowLines(slots: TimeSlot[], repeatKeys: ReadonlySet<string> = new Set()): GalaxyLine[] {
  const byUser = new Map<string, TimeSlot[]>()
  for (const s of slots) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s])
  const out = new Map<string, GalaxyLine>()
  for (const [user, list] of byUser) {
    list.sort(bySlot)
    const seen = new Set<string>()
    let prev: string | null = null
    for (const s of list) {
      const key = taskKey(slotTask(s))
      if (!seen.has(key)) {
        seen.add(key)
        const pair = prev && prev !== key && !repeatKeys.has(key) ? [prev, key].sort().join('>') : null
        if (pair && !out.has(pair)) out.set(pair, { kind: 'flow', from: prev!, to: key, who: user, date: s.work_date, ref: null })
      }
      if (!repeatKeys.has(key)) prev = key
    }
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date))
}

/**
 * 요청: from the task the sender logged last (in the project, before sending) to the card the request became.
 * Requests with no card, or whose sender logged nothing on the project before, draw no line.
 */
export function requestLines(requests: WorkRequest[], slots: TimeSlot[], cards: KanbanCard[]): GalaxyLine[] {
  const cardById = new Map(cards.map((c) => [c.id, c]))
  const out: GalaxyLine[] = []
  for (const r of requests) {
    const card = r.card_id ? cardById.get(r.card_id) : undefined
    if (!card) continue
    const at = seoulSlot(r.created_at)
    const before = slots
      .filter((s) => s.user_id === r.from_id && (s.work_date < at.date || (s.work_date === at.date && s.slot_index < at.slot)))
      .sort(bySlot)
      .pop()
    if (!before) continue
    const from = taskKey(slotTask(before))
    const to = taskKey(card)
    if (from !== to) out.push({ kind: 'request', from, to, who: r.from_id, date: at.date, ref: r.id })
  }
  return out
}

/** 모멘트 링크: from the moment's task to each task its text points at (Task IDs of this project only) */
export function momentLines(moments: TaskMoment[], stars: GalaxyStar[]): GalaxyLine[] {
  const byCard = new Map<string, string>()
  const byId = new Map<string, string>()
  for (const s of stars) {
    for (const c of s.cardIds) byCard.set(c, s.key)
    if (s.taskId) byId.set(s.taskId, s.key)
  }
  const out = new Map<string, GalaxyLine>()
  for (const m of [...moments].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const from = byCard.get(m.card_id)
    if (!from) continue
    for (const id of momentLinkIds(m.body)) {
      const to = byId.get(id)
      const pair = to && to !== from ? [from, to].sort().join('>') : null
      if (pair && !out.has(pair)) out.set(pair, { kind: 'moment', from, to: to!, who: m.author_id, date: seoulDate(m.created_at), ref: m.id })
    }
  }
  return [...out.values()]
}

/** AI 제안선 still open or confirmed (dismissed ones draw nothing) */
export function suggestionLines(suggestions: GalaxySuggestion[], stars: GalaxyStar[]): GalaxyLine[] {
  const byCard = new Map<string, string>()
  for (const s of stars) for (const c of s.cardIds) byCard.set(c, s.key)
  return suggestions.flatMap((g) => {
    const from = byCard.get(g.card_a)
    const to = byCard.get(g.card_b)
    if (!from || !to || from === to || g.status === 'dismissed') return []
    return [{ kind: 'ai' as const, from, to, who: g.decided_by, date: seoulDate(g.created_at), ref: g.id }]
  })
}

// ── 배치 ──

export const GALAXY_TWIST = 150
/** where the arms start (2026-12-14: a ring round the bright core, as in the design picture) */
export const GALAXY_INNER = 0.16
/** the least room between two stars of one arm, along the arm (circle of radius 1: about 18px on the stage) */
export const STAR_GAP = 0.056

/** days from a to b (b later) */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

/** the angle (degrees) of each Type's arm: evenly round, the first at the top; no Type is an arm of its own */
export function armAngles(typeIds: (string | null)[]): Map<string | null, number> {
  const uniq = [...new Set(typeIds)]
  return new Map(uniq.map((t, i) => [t, -90 + (i * 360) / Math.max(1, uniq.length)]))
}

/**
 * A point of an arm, in a circle of radius 1 around (0, 0): `f` is the share of the way from the project's first day
 * (0, on the inner ring) to the end (1, the edge); later points sit further out and further round (a spiral).
 */
export function armPoint(angle: number, f: number): { x: number; y: number } {
  const t = Math.min(1, Math.max(0, f))
  const r = GALAXY_INNER + t * (1 - GALAXY_INNER)
  const th = ((angle + GALAXY_TWIST * t) * Math.PI) / 180
  return { x: r * Math.cos(th), y: r * Math.sin(th) }
}

/** the point of an arm on a day (days from the project's first day, of `total`) */
export const spiralPoint = (angle: number, day: number, total: number) => armPoint(angle, total > 0 ? day / total : 0)

/** the ring of a day: its radius in the circle of radius 1 (every arm crosses it there) */
export const ringRadius = (f: number) => GALAXY_INNER + Math.min(1, Math.max(0, f)) * (1 - GALAXY_INNER)

/** the length along an arm from its start, at 400 steps (the same for every arm) */
const ARM_STEPS = 400
const ARM_LENGTH = (() => {
  const out = [0]
  for (let i = 1; i <= ARM_STEPS; i++) {
    const a = armPoint(0, (i - 1) / ARM_STEPS)
    const b = armPoint(0, i / ARM_STEPS)
    out.push(out[i - 1] + Math.hypot(b.x - a.x, b.y - a.y))
  }
  return out
})()
const lengthAt = (f: number) => {
  const x = Math.min(1, Math.max(0, f)) * ARM_STEPS
  const i = Math.min(ARM_STEPS - 1, Math.floor(x))
  return ARM_LENGTH[i] + (ARM_LENGTH[i + 1] - ARM_LENGTH[i]) * (x - i)
}
const shareAt = (len: number) => {
  let lo = 0
  let hi = ARM_STEPS
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (ARM_LENGTH[mid] <= len) lo = mid
    else hi = mid
  }
  const part = ARM_LENGTH[hi] - ARM_LENGTH[lo]
  return Math.min(1, (lo + (part > 0 ? (len - ARM_LENGTH[lo]) / part : 0)) / ARM_STEPS)
}

/**
 * Each star's place (2026-12-14): ON its Type's arm (no sideways turn), at its first day; stars of one arm that would
 * touch move a little further along the arm (STAR_GAP), and back from the edge when the arm is full. `f`: how far
 * along the arm (0 … 1), for drawing the arm through its stars.
 */
export function starPlaces(stars: GalaxyStar[], start: string, end: string, angles: Map<string | null, number>): Map<string, { x: number; y: number; f: number }> {
  const total = Math.max(1, daysBetween(start, end))
  const out = new Map<string, { x: number; y: number; f: number }>()
  const byArm = new Map<string | null, GalaxyStar[]>()
  for (const s of stars) byArm.set(s.typeId, [...(byArm.get(s.typeId) ?? []), s])
  for (const [typeId, list] of byArm) {
    const angle = angles.get(typeId) ?? -90
    const sorted = [...list].sort((a, b) => a.first.localeCompare(b.first) || a.key.localeCompare(b.key))
    const full = ARM_LENGTH[ARM_STEPS]
    const gap = Math.min(STAR_GAP, full / Math.max(1, sorted.length))
    const len = sorted.map((s) => lengthAt(daysBetween(start, s.first) / total))
    for (let i = 1; i < len.length; i++) len[i] = Math.max(len[i], len[i - 1] + gap)
    for (let i = len.length - 1; i >= 0; i--) len[i] = Math.min(len[i], i === len.length - 1 ? full : len[i + 1] - gap)
    sorted.forEach((s, i) => {
      const f = shareAt(Math.max(0, len[i]))
      out.set(s.key, { ...armPoint(angle, f), f })
    })
  }
  return out
}

/**
 * The rings of the galaxy (2026-12-14): the start of each month between the first day and the end, or each Monday
 * when the galaxy covers 6 weeks or less. `f`: the ring's share of the way out (see armPoint).
 */
export function galaxyRings(start: string, end: string): { date: string; f: number; kind: 'month' | 'week' }[] {
  const total = Math.max(1, daysBetween(start, end))
  const out: { date: string; f: number; kind: 'month' | 'week' }[] = []
  if (total <= 42) {
    const dow = new Date(`${start}T00:00:00Z`).getUTCDay()
    for (let d = addDays(start, (8 - dow) % 7 || 7); d < end; d = addDays(d, 7)) out.push({ date: d, f: daysBetween(start, d) / total, kind: 'week' })
    return out
  }
  for (let d = addDays(start.slice(0, 8) + '01', 32).slice(0, 8) + '01'; d < end; d = addDays(d, 32).slice(0, 8) + '01') out.push({ date: d, f: daysBetween(start, d) / total, kind: 'month' })
  return out
}

/** a card's task only (every project's cards, for the counts) */
export type CardTask = Pick<KanbanCard, 'id' | 'group_project_id' | 'label' | 'work_type_id' | 'description' | 'deleted_at'>

/**
 * How many stars each project has (2026-12-14, the Galaxy project list): its tasks with half hours (`slots`, see
 * ganttSlots) and its live cards; a deleted card counts only through its half hours — as galaxyStars.
 */
export function starCounts(slots: TimeSlot[], cards: CardTask[]): Map<string, number> {
  const keys = new Map<string, Set<string>>()
  const add = (project: string | null, key: string) => {
    if (!project) return
    const set = keys.get(project) ?? new Set<string>()
    set.add(key)
    keys.set(project, set)
  }
  for (const s of slots) add(s.group_project_id, taskKey(slotTask(s)))
  for (const c of cards) if (!c.deleted_at) add(c.group_project_id, taskKey(c))
  return new Map([...keys].map(([p, set]) => [p, set.size]))
}

/** the days the galaxy covers: from the first record to `today` (at least a week) */
export function galaxySpan(stars: GalaxyStar[], today: string): { start: string; end: string } {
  const first = stars.reduce((m, s) => (s.first < m ? s.first : m), today)
  return { start: first, end: daysBetween(first, today) < 7 ? addDays(first, 7) : today }
}
