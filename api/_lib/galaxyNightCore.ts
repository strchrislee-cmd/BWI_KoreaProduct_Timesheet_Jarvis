// Galaxy 2단계(B), 2026-12-13: the night job. POST /api/galaxy/nightly from the database schedule (0045, header
// x-cron-secret). While an admin has Galaxy AI on (0044):
//  1. AI 태그: the moments that are new or changed since their last tags get up to 3 tags each (Claude Haiku, text
//     only, the project's tags first) — one request per project, 25 moments at most per request. No new request
//     starts once this month's cost (Korea time) reaches the admin's limit, or when the tagging time is up.
//  2. 위키: every moment's text goes unchanged into its project's wiki (one Anthropic memory store per project), one
//     file per Task and month: /moments/<Task ID>/<YYYY-MM>.md. Only files whose text changed are written; files of
//     deleted moments are removed. Written even when the AI limit is reached (writing costs no tokens).
//     0046: a moment's heading starts with its number (M1), with its Work log 업무내용 when it was written there, and
//     every wiki page (글) goes in as /pages/<page id>.md with its comments.
// The run ends with one 'night' row in galaxy_ai_runs (what it did), next to one 'tags' row per AI request (cost).
import { createHash } from 'node:crypto'
import { AI_MODEL, costUsd } from '../../src/domain/aiCleanup.js'
import { cleanTag, koreaMonthStart, type NightSummary } from '../../src/domain/galaxy.js'
import { taskKey } from '../../src/domain/kanban.js'
import { taskIdText } from '../../src/domain/taskIds.js'
import type { ModelAnswer, ModelRequest } from './aiCleanupCore.js'

export interface NightMoment {
  id: string
  card_id: string
  author_id: string
  title: string
  body: string
  images: string[]
  tags: string[]
  ai_tags: string[]
  ai_tagged_at: string | null
  created_at: string
  edited_at: string | null
  /** M1, M2 … in its project (0046) */
  seq: number
  /** the Work log 업무내용 it was written from (0046) */
  content: string | null
}
export interface NightPage {
  id: string
  group_project_id: string
  parent_id: string | null
  author_id: string
  title: string
  body_text: string
  created_at: string
  updated_at: string
}
export interface NightComment {
  id: string
  page_id: string
  author_id: string
  body: string
  created_at: string
}
export interface NightCard {
  id: string
  group_project_id: string | null
  label: string
  work_type_id: string | null
  description: string
  project_no: number | null
  task_no: number | null
}
export interface NightProject {
  id: string
  name: string
  id_code: string | null
}
export interface NightData {
  moments: NightMoment[]
  /** every card of the projects the moments are in (for the Task IDs) */
  cards: NightCard[]
  projects: NightProject[]
  /** the wiki pages (글) of every project, with their comments (0046) */
  pages: NightPage[]
  comments: NightComment[]
  /** the writers' names */
  people: { id: string; name: string }[]
  wikis: WikiRecord[]
}
export interface WikiRecord {
  group_project_id: string
  store_id: string
  files: Record<string, { id: string; sha: string }>
}
export interface RunRow {
  kind: 'tags' | 'night'
  group_project_id?: string | null
  model?: string
  moments?: number
  input_tokens?: number
  output_tokens?: number
  cost_usd?: number
  summary?: NightSummary
}
export interface WikiApi {
  createStore(project: NightProject): Promise<string>
  /** writes the file (a new one, or over the memory `id` when known) and returns its memory id */
  write(storeId: string, path: string, content: string, id: string | null): Promise<string>
  remove(storeId: string, id: string): Promise<void>
}
export interface NightDeps {
  now: Date
  /** milliseconds since the run started (checked before each AI request and each project's wiki) */
  elapsed(): number
  /** no AI request starts after this; no project's wiki starts after twice this (the rest waits for the next night) */
  budgetMs: number
  secret(): Promise<string | null>
  settings(): Promise<{ enabled: boolean; monthlyUsd: number }>
  apiKey(): Promise<string | null>
  /** the cost of Galaxy AI since this time */
  costSince(iso: string): Promise<number>
  load(): Promise<NightData>
  /** throws an Error with a message for the admin when the call fails */
  callModel(key: string, req: ModelRequest): Promise<ModelAnswer>
  saveTags(momentId: string, tags: string[], at: string): Promise<void>
  saveWiki(w: WikiRecord): Promise<void>
  record(row: RunRow): Promise<void>
  wiki(key: string): WikiApi
}

export const NIGHT_BATCH = 25
export const AI_TAGS_PER_MOMENT = 3

const ms = (iso: string | null) => (iso ? Date.parse(iso) : NaN)
/** new, or changed after its last tags */
export const needsTags = (m: Pick<NightMoment, 'ai_tagged_at' | 'created_at' | 'edited_at'>) =>
  !m.ai_tagged_at || ms(m.ai_tagged_at) < ms(m.edited_at ?? m.created_at)

const seoul = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString()
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

/** a card → its star's Task ID and name: the same task (Project · Type · Task) of anyone, its lowest number first */
export function starOfCards(cards: NightCard[], projects: NightProject[]): Map<string, { taskId: string; name: string }> {
  const byId = new Map(projects.map((p) => [p.id, { id_code: p.id_code ?? '' }]))
  const no = (c: NightCard) => c.project_no ?? c.task_no ?? Infinity
  const first = new Map<string, NightCard>()
  for (const c of cards) {
    const k = taskKey(c)
    const f = first.get(k)
    if (!f || no(c) < no(f)) first.set(k, c)
  }
  const out = new Map<string, { taskId: string; name: string }>()
  for (const c of cards) {
    const f = first.get(taskKey(c))!
    out.set(c.id, { taskId: taskIdText(f, byId) || `card-${f.id.slice(0, 8)}`, name: f.description.trim() || '(내용 없음)' })
  }
  return out
}

const tagLine = (tags: string[]) => tags.map((t) => `#${t}`).join(' ')

/** the wiki files of one project's moments: path → text. A moment's own words are never changed. */
export function wikiFiles(moments: NightMoment[], stars: Map<string, { taskId: string; name: string }>, names: Map<string, string>): Map<string, string> {
  const groups = new Map<string, { star: { taskId: string; name: string }; month: string; list: NightMoment[] }>()
  for (const m of [...moments].sort((a, b) => ms(a.created_at) - ms(b.created_at) || a.id.localeCompare(b.id))) {
    const star = stars.get(m.card_id)
    if (!star) continue
    const month = seoul(m.created_at).slice(0, 7)
    const path = `/moments/${star.taskId}/${month}.md`
    const g = groups.get(path) ?? { star, month, list: [] }
    g.list.push(m)
    groups.set(path, g)
  }
  const files = new Map<string, string>()
  for (const [path, g] of groups) {
    const parts = [`# ${g.star.taskId} ${g.star.name} · ${g.month}`, '', '<!-- TeamEmbedded가 매일 밤 모멘트 원문으로 다시 씁니다. -->']
    for (const m of g.list) {
      const at = seoul(m.created_at)
      parts.push('', `## ${m.seq > 0 ? `M${m.seq} · ` : ''}${at.slice(0, 10)} ${at.slice(11, 16)} · ${m.title.trim()}`)
      parts.push(`- 쓴 사람: ${names.get(m.author_id) ?? '(알 수 없음)'}`)
      if (m.content?.trim()) parts.push(`- 업무내용: ${oneLine(m.content)}`)
      if (m.tags.length) parts.push(`- 태그: ${tagLine(m.tags)}`)
      if (m.ai_tags.length) parts.push(`- AI 태그: ${tagLine(m.ai_tags)}`)
      if (m.images.length) parts.push(`- 사진: ${m.images.length}장`)
      if (m.edited_at) parts.push(`- 고침: ${seoul(m.edited_at).slice(0, 16).replace('T', ' ')}`)
      if (m.body.trim()) parts.push('', m.body.trim())
    }
    files.set(path, parts.join('\n') + '\n')
  }
  return files
}

const when = (iso: string) => seoul(iso).slice(0, 16).replace('T', ' ')

/** the wiki files of one project's pages: /pages/<page id>.md, the words and comments unchanged */
export function pageFiles(pages: NightPage[], comments: NightComment[], names: Map<string, string>): Map<string, string> {
  const title = new Map(pages.map((p) => [p.id, p.title.trim()]))
  const files = new Map<string, string>()
  for (const p of pages) {
    const parts = [`# ${p.title.trim()}`, '', '<!-- TeamEmbedded가 매일 밤 위키 글 원문으로 다시 씁니다. -->', '']
    parts.push(`- 쓴 사람: ${names.get(p.author_id) ?? '(알 수 없음)'}`, `- 쓴 날: ${when(p.created_at)}`)
    if (ms(p.updated_at) > ms(p.created_at)) parts.push(`- 고침: ${when(p.updated_at)}`)
    if (p.parent_id && title.has(p.parent_id)) parts.push(`- 위 글: ${title.get(p.parent_id)} (/pages/${p.parent_id}.md)`)
    if (p.body_text.trim()) parts.push('', p.body_text.trim())
    const list = comments.filter((c) => c.page_id === p.id).sort((a, b) => ms(a.created_at) - ms(b.created_at) || a.id.localeCompare(b.id))
    if (list.length) parts.push('', '## 댓글')
    for (const c of list) parts.push('', `### ${when(c.created_at)} · ${names.get(c.author_id) ?? '(알 수 없음)'}`, '', c.body.trim())
    files.set(`/pages/${p.id}.md`, parts.join('\n') + '\n')
  }
  return files
}

export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')

/** what to write (new or changed text) and what to remove (no moments left) */
export function wikiPlan(want: Map<string, string>, have: WikiRecord['files']) {
  const write = [...want]
    .map(([path, content]) => ({ path, content, sha: sha256(content), id: have[path]?.id ?? null }))
    .filter((f) => have[f.path]?.sha !== f.sha)
  const remove = Object.entries(have)
    .filter(([path]) => !want.has(path))
    .map(([path, f]) => ({ path, id: f.id }))
  return { write, remove }
}

const SYSTEM = `You tag short work notes ("moments") of a Korean hardware engineering team, so that notes about the same thing can be found and linked later.
For each moment give at most ${AI_TAGS_PER_MOMENT} tags:
- Prefer the project's existing tags (listed with how often they are used) when one fits. Make a new tag only when none fits.
- A tag names a topic: a part, a phenomenon, a test or measurement, a problem, a decision. Not a person, a date or a feeling.
- Write a tag like the existing ones: a short noun in the moment's language, 1 to 20 characters, no spaces (use - between words), no # or commas.
- Do not repeat the writer's own tags. Give fewer tags, or none, when the text says little.
Answer with every moment by its id (m1, m2, …).`

const SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    moments: {
      type: 'array',
      items: {
        type: 'object',
        properties: { m: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } },
        required: ['m', 'tags'],
        additionalProperties: false,
      },
    },
  },
  required: ['moments'],
  additionalProperties: false,
}

/** the project's tags (the writers' and the AI's), most used first */
export function projectTags(moments: NightMoment[], max = 60): [string, number][] {
  const n = new Map<string, number>()
  for (const m of moments) for (const t of new Set([...m.tags, ...m.ai_tags])) n.set(t, (n.get(t) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, max)
}

/** one AI request for some moments of a project; short ids (m1, m2) stand for the moments */
export function tagRequest(batch: NightMoment[], stars: Map<string, { taskId: string; name: string }>, vocabulary: [string, number][]): ModelRequest {
  const user = [
    `Existing tags: ${vocabulary.map(([t, n]) => `${t} (${n})`).join(', ') || '-'}`,
    '',
    'Moments (id | task | title | writer tags | text):',
    ...batch.map((m, i) => {
      const s = stars.get(m.card_id)
      return `m${i + 1} | ${s ? `${s.taskId} ${oneLine(s.name)}` : '-'} | ${oneLine(m.title)} | ${m.tags.join(' ') || '-'} | ${oneLine(m.body) || '-'}`
    }),
  ].join('\n')
  return { system: SYSTEM, user, schema: SCHEMA }
}

/** the model's tags by moment id: cleaned, each once, not the writer's own, 3 at most; unknown ids are dropped */
export function readTags(json: unknown, batch: NightMoment[]): Map<string, string[]> {
  const out = new Map<string, string[]>(batch.map((m) => [m.id, []]))
  const list = (json as { moments?: unknown })?.moments
  if (!Array.isArray(list)) return out
  for (const item of list as Record<string, unknown>[]) {
    const i = typeof item?.m === 'string' ? Number(/^m(\d+)$/.exec(item.m)?.[1]) - 1 : NaN
    const m = batch[i]
    if (!m || !Array.isArray(item.tags)) continue
    const own = new Set(m.tags.map((t) => t.toLowerCase()))
    const tags: string[] = []
    for (const raw of item.tags) {
      const t = typeof raw === 'string' ? cleanTag(raw) : ''
      if (t && !own.has(t.toLowerCase()) && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) tags.push(t)
    }
    out.set(m.id, tags.slice(0, AI_TAGS_PER_MOMENT))
  }
  return out
}

type Out = { status: number; body: NightSummary | { skipped: 'off' } | { error: string } }

export async function galaxyNightCore(givenSecret: string, deps: NightDeps): Promise<Out> {
  const secret = await deps.secret()
  if (!givenSecret || !secret || givenSecret !== secret) return { status: 401, body: { error: 'not allowed' } }
  const settings = await deps.settings()
  if (!settings.enabled) return { status: 200, body: { skipped: 'off' } }
  const key = await deps.apiKey()
  if (!key) {
    const summary: NightSummary = { stopped: 'no-key', errors: ['AI 키가 없습니다 (관리 → AI 정리에서 저장).'] }
    await deps.record({ kind: 'night', summary })
    return { status: 200, body: summary }
  }

  const at = deps.now.toISOString()
  const data = await deps.load()
  const stars = starOfCards(data.cards, data.projects)
  const projectOf = new Map(data.cards.map((c) => [c.id, c.group_project_id]))
  const names = new Map(data.people.map((p) => [p.id, p.name]))
  const byProject = new Map<string, NightMoment[]>()
  for (const m of data.moments) {
    const p = projectOf.get(m.card_id)
    if (!p) continue
    const list = byProject.get(p) ?? []
    list.push(m)
    byProject.set(p, list)
  }
  const pagesOf = (id: string) => data.pages.filter((x) => x.group_project_id === id)
  const projects = data.projects.filter((p) => byProject.has(p.id) || pagesOf(p.id).length > 0 || data.wikis.some((w) => w.group_project_id === p.id))
  const errors: string[] = []
  let stopped: string | null = null
  let spent = await deps.costSince(koreaMonthStart(deps.now))
  let tagged = 0

  // 1. AI 태그
  tagging: for (const p of projects) {
    const moments = byProject.get(p.id) ?? []
    const todo = moments.filter(needsTags).sort((a, b) => ms(a.created_at) - ms(b.created_at))
    for (let i = 0; i < todo.length; i += NIGHT_BATCH) {
      if (spent >= settings.monthlyUsd) {
        stopped = 'limit'
        break tagging
      }
      if (deps.elapsed() > deps.budgetMs) {
        stopped = 'time'
        break tagging
      }
      const batch = todo.slice(i, i + NIGHT_BATCH)
      let answer: ModelAnswer
      try {
        answer = await deps.callModel(key, tagRequest(batch, stars, projectTags(moments)))
      } catch (e) {
        errors.push((e as Error).message || 'AI에 연결하지 못했습니다.')
        stopped = 'error'
        break tagging
      }
      const cost = costUsd(answer.input_tokens, answer.output_tokens)
      spent += cost
      await deps.record({ kind: 'tags', group_project_id: p.id, model: AI_MODEL, moments: batch.length, input_tokens: answer.input_tokens, output_tokens: answer.output_tokens, cost_usd: cost })
      if (answer.refused || answer.json === null) {
        errors.push(`${p.name}: AI가 답하지 않았습니다.`)
        continue
      }
      for (const [id, tags] of readTags(answer.json, batch)) {
        await deps.saveTags(id, tags, at)
        const m = batch.find((x) => x.id === id)!
        m.ai_tags = tags
        m.ai_tagged_at = at
        tagged++
      }
    }
  }

  // 2. 위키
  const api = deps.wiki(key)
  let written = 0
  let deleted = 0
  let wikiProjects = 0
  for (const p of projects) {
    const known = data.wikis.find((w) => w.group_project_id === p.id)
    const want = new Map([...wikiFiles(byProject.get(p.id) ?? [], stars, names), ...pageFiles(pagesOf(p.id), data.comments, names)])
    const plan = wikiPlan(want, known?.files ?? {})
    if (!plan.write.length && !plan.remove.length) continue
    if (deps.elapsed() > 2 * deps.budgetMs) {
      stopped ??= 'time'
      break
    }
    wikiProjects++
    const rec: WikiRecord = { group_project_id: p.id, store_id: known?.store_id ?? '', files: { ...(known?.files ?? {}) } }
    try {
      if (!rec.store_id) {
        rec.store_id = await api.createStore(p)
        await deps.saveWiki(rec)
      }
      for (const f of plan.write) {
        rec.files[f.path] = { id: await api.write(rec.store_id, f.path, f.content, f.id), sha: f.sha }
        written++
      }
      for (const f of plan.remove) {
        await api.remove(rec.store_id, f.id)
        delete rec.files[f.path]
        deleted++
      }
    } catch (e) {
      errors.push(`${p.name} 위키: ${(e as Error).message}`)
    }
    if (rec.store_id) await deps.saveWiki(rec)
  }

  const summary: NightSummary = { projects: wikiProjects, tagged, written, deleted, stopped, errors: errors.slice(0, 5), month_usd: Math.round(spent * 1e6) / 1e6 }
  await deps.record({ kind: 'night', summary })
  return { status: 200, body: summary }
}
