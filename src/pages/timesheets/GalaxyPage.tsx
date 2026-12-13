import { Pause, PenLine, Play, Sparkles, Star, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { confirmThen } from '../../components/confirm'
import { Button, Card, ErrorNote, Loading, cx } from '../../components/ui'
import { LocalStore } from '../../data/localStore'
import { useStore, useUser } from '../../data/StoreContext'
import { ganttSlots } from '../../domain/gantt'
import { KANBAN_LABEL } from '../../domain/kanban'
import {
  armAngles,
  daysBetween,
  flowLines,
  galaxySpan,
  galaxyStars,
  hoursUntil,
  momentLines,
  momentParts,
  requestLines,
  spiralPoint,
  starDays,
  starPlaces,
  suggestionLines,
  type GalaxyLine,
  type GalaxyStar,
  type GalaxySuggestion,
  type LineKind,
  type TaskMoment,
} from '../../domain/galaxy'
import { addDays, todayLocal } from '../../domain/time'
import { useAsync } from '../../lib/hooks'
import { MomentEditor } from './MomentEditor'
import { useTimesheets } from './TimesheetsLayout'

// Projects › Galaxy (2026-12-13, DB 0042): one project as a spiral galaxy — a star per task (Project · Type · Task, of
// anyone), an arm per Type, days from the project's first record push a star out. Solid lines come from the records
// (이어짐 · 요청 · 모멘트 링크), dashed blue ones are AI suggestions people answer with 맞아요 / 아니에요.

const SIZE = 720
const C = SIZE / 2
const RMAX = 318
const KINDS: Record<LineKind, { label: string; stroke: string; width: number; dash?: string; glow: string; swatch: string }> = {
  flow: { label: '이어짐', stroke: 'rgba(255,255,255,.55)', width: 1.2, glow: 'none', swatch: '#C9D3EA' },
  request: { label: '요청', stroke: '#FF8A5B', width: 1.8, glow: 'drop-shadow(0 0 4px rgba(255,138,91,.8))', swatch: '#FF8A5B' },
  moment: { label: '모멘트 링크', stroke: '#C9A7FF', width: 2, dash: '1 5', glow: 'drop-shadow(0 0 4px rgba(201,167,255,.8))', swatch: '#C9A7FF' },
  ai: { label: 'AI 제안', stroke: '#7FA6FF', width: 1.6, dash: '5 5', glow: 'drop-shadow(0 0 5px rgba(127,166,255,.9))', swatch: '#7FA6FF' },
}
const KIND_ORDER: LineKind[] = ['flow', 'request', 'moment', 'ai']
const GRAY = '#94A3B8'

/** a fixed sprinkle of dust: the same every time */
const DUST = Array.from({ length: 80 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1
  return { x: r(1) * SIZE, y: r(2) * SIZE, d: 0.6 + r(3) * 1.4, dur: 2 + r(4) * 4, delay: -r(5) * 6 }
})

const toXY = (p: { x: number; y: number }) => ({ x: C + p.x * RMAX, y: C + p.y * RMAX })
const f1 = (n: number) => Math.round(n * 10) / 10
/** a line between two stars, bent a little towards the centre */
function curve(a: { x: number; y: number }, b: { x: number; y: number }) {
  const mx = (a.x + b.x) / 2
  const my = (a.y + b.y) / 2
  return `M${f1(a.x)} ${f1(a.y)} Q${f1(mx + (C - mx) * 0.22)} ${f1(my + (C - my) * 0.22)} ${f1(b.x)} ${f1(b.y)}`
}
const hoursText = (h: number) => `${Math.round(h * 10) / 10}h`
const monthLabel = (date: string) => `${Number(date.slice(5, 7))}월`
/** the day of a time, on this computer's calendar */
const dayOf = (iso: string) => todayLocal(new Date(iso))

/** one project's galaxy, worked out from its records */
interface Galaxy {
  stars: GalaxyStar[]
  lines: GalaxyLine[]
  span: { start: string; end: string }
  /** each Type's arm angle, in the Types' order */
  angles: Map<string | null, number>
  /** each star's place on the stage (px) */
  places: Map<string, { x: number; y: number }>
  /** days from the first record to the end */
  total: number
  momentsByStar: Map<string, TaskMoment[]>
  starOfCard: Map<string, GalaxyStar>
  /** the project's tags, most used first */
  knownTags: string[]
}

export function GalaxyPage() {
  const { store } = useStore()
  const user = useUser()
  const { date: end, projects, workTypes, profiles, nonwork, reloadMaster } = useTimesheets()
  const [params, setParams] = useSearchParams()
  const choices = useMemo(() => projects.filter((p) => !p.hidden && p.kind !== 'local_section'), [projects])
  const projectId = params.get('project') ?? choices.find((p) => p.kind === 'project')?.id ?? choices[0]?.id ?? ''
  const project = projects.find((p) => p.id === projectId)
  const setProject = (id: string) => setParams((p) => (p.set('project', id), p))
  const [tick, setTick] = useState(0)
  const reload = () => setTick((t) => t + 1)

  const q = useAsync(async () => {
    if (!projectId) return null
    const [slots, cards, requests, moments, suggestions] = await Promise.all([
      store.listProjectSlots('2000-01-01', end, projectId),
      store.listProjectKanban(projectId),
      store.listRequests(),
      store.listMoments(projectId),
      store.listGalaxySuggestions(projectId),
    ])
    return { slots, cards, requests: requests.filter((r) => r.group_project_id === projectId), moments, suggestions }
  }, [store, projectId, end, tick])

  const typeById = useMemo(() => new Map(workTypes.map((w, i) => [w.id, { ...w, order: i }])), [workTypes])
  const nonworkNames = useMemo(() => nonwork.map((n) => n.name), [nonwork])
  const g = useMemo((): Galaxy | null => {
    if (!q.data) return null
    const projectsById = new Map(projects.map((p) => [p.id, p]))
    const slots = ganttSlots(q.data.slots, nonworkNames)
    const stars = galaxyStars(slots, q.data.cards, projectsById)
    const repeatKeys = new Set(stars.filter((s) => s.repeat).map((s) => s.key))
    const lines = [...flowLines(slots, repeatKeys), ...requestLines(q.data.requests, slots, q.data.cards), ...momentLines(q.data.moments, stars), ...suggestionLines(q.data.suggestions, stars)]
    const span = galaxySpan(stars, end)
    const order = (t: string | null) => (t ? (typeById.get(t)?.order ?? 999) : 1000)
    const angles = armAngles([...new Set(stars.map((s) => s.typeId))].sort((a, b) => order(a) - order(b)))
    const places = new Map([...starPlaces(stars, span.start, span.end, angles)].map(([k, p]) => [k, toXY(p)]))
    const starOfCard = new Map(stars.flatMap((s) => s.cardIds.map((c) => [c, s] as const)))
    const momentsByStar = new Map<string, TaskMoment[]>()
    for (const m of q.data.moments) {
      const s = starOfCard.get(m.card_id)
      if (s) momentsByStar.set(s.key, [...(momentsByStar.get(s.key) ?? []), m])
    }
    const tagCount = new Map<string, number>()
    for (const m of q.data.moments) for (const t of [...m.tags, ...m.ai_tags]) tagCount.set(t, (tagCount.get(t) ?? 0) + 1)
    const knownTags = [...tagCount].sort((a, b) => b[1] - a[1]).map(([t]) => t)
    return { stars, lines, span, angles, places, total: Math.max(1, daysBetween(span.start, span.end)), momentsByStar, starOfCard, knownTags }
  }, [q.data, projects, nonworkNames, end, typeById])

  // the replay: a day from the first record to the date above (the end = now)
  const [day, setDay] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const total = g?.total ?? 1
  const shownDay = day ?? total
  useEffect(() => setDay(null), [projectId])
  useEffect(() => {
    if (!playing) return
    const step = Math.max(1, Math.round(total / 120))
    const t = window.setInterval(() => {
      setDay((d) => {
        const next = Math.min(total, (d ?? 0) + step)
        if (next >= total) setPlaying(false)
        return next
      })
    }, 60)
    return () => window.clearInterval(t)
  }, [playing, total])
  const at = g ? addDays(g.span.start, shownDay) : end

  const [on, setOn] = useState<Record<LineKind, boolean>>({ flow: true, request: true, moment: true, ai: true })
  const [sel, setSel] = useState<string | null>(null)
  useEffect(() => setSel(null), [projectId])
  const [editing, setEditing] = useState<{ star: GalaxyStar; moment?: TaskMoment } | null>(null)
  const [error, setError] = useState<string | null>(null)

  // short-lived links for the pictures of the moments
  const paths = useMemo(() => (q.data?.moments ?? []).flatMap((m) => m.images), [q.data])
  const urls = useAsync(() => store.momentImageUrls(paths), [store, paths.join('\n')])

  const demo = store instanceof LocalStore ? store : null
  const [seeding, setSeeding] = useState(false)
  async function seedExample() {
    if (!demo) return
    setSeeding(true)
    try {
      const id = await demo.seedDemoGalaxy(end)
      reloadMaster()
      setProject(id)
      reload()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSeeding(false)
    }
  }
  const hasExample = projects.some((p) => p.id_code === 'NOVA')

  const run = (fn: () => Promise<unknown>) => {
    setError(null)
    fn().then(reload, (e: Error) => setError(e.message))
  }
  const canEdit = (m: TaskMoment) => m.author_id === user.id || user.role === 'admin'
  const nameOf = (id: string | null) => profiles.find((p) => p.id === id)?.name ?? '—'
  const colorOf = (typeId: string | null) => (typeId ? typeById.get(typeId)?.color : null) ?? GRAY
  const typeName = (typeId: string | null) => (typeId ? typeById.get(typeId)?.name : null) ?? 'Type 없음'

  const selected = g?.stars.find((s) => s.key === sel) ?? null
  const byTaskId = (id: string) => g?.stars.find((s) => s.taskId === id)

  return (
    <div className="space-y-3">
      <Card
        title={
          <span className="flex items-center gap-2">
            <Sparkles size={18} /> Galaxy
          </span>
        }
        action={
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <label className="flex min-w-0 max-w-full items-center gap-2 text-sm">
              <span className="shrink-0 font-semibold text-muted">프로젝트</span>
              {/* long project names: the field stays inside the screen (phones) */}
              <select aria-label="Galaxy 프로젝트" className="min-w-0 max-w-full truncate rounded-control border border-black/10 bg-white px-2 py-1 sm:max-w-[24rem]" value={projectId} onChange={(e) => setProject(e.target.value)}>
                {choices.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id_code ? `${p.id_code} · ` : ''}
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {demo && !hasExample && (
              <Button variant="outline" size="sm" onClick={() => void seedExample()} disabled={seeding}>
                예시 은하 만들기
              </Button>
            )}
          </div>
        }
      >
        <p className="text-sm text-muted">
          별 하나가 업무(Project · Type · Task) 하나입니다. 팔은 Type, 바깥일수록 나중에 시작한 업무이고, 별 크기는 투입 일수(8시간 = 1일)입니다. 실선은 기록에서 바로 나오고(이어짐 · 요청 · 모멘트 링크), 파란 점선은 AI 제안입니다.
        </p>
      </Card>
      <ErrorNote error={error ?? q.error} />
      {q.loading && !g && <Loading />}
      {g && project && (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
          <section className="galaxy-stage min-w-0 rounded-card p-3 text-[#E6ECFF] md:p-4" aria-label={`${project.name} 은하`}>
            <div className="mb-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="선 종류">
              {KIND_ORDER.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={on[k]}
                  onClick={() => setOn((o) => ({ ...o, [k]: !o[k] }))}
                  className={cx('flex items-center gap-1.5 rounded-chip border px-2.5 py-1 text-xs font-semibold', on[k] ? 'border-white/30 bg-white/10' : 'border-white/10 text-white/40')}
                >
                  <svg width="18" height="6" aria-hidden="true">
                    <line x1="1" y1="3" x2="17" y2="3" stroke={KINDS[k].swatch} strokeWidth="2" strokeDasharray={KINDS[k].dash} strokeLinecap="round" />
                  </svg>
                  {KINDS[k].label} {g.lines.filter((l) => l.kind === k).length}
                </button>
              ))}
            </div>
            <GalaxySvg g={g} at={at} day={shownDay} on={on} sel={sel} onPick={setSel} colorOf={colorOf} />
            <div className="mt-2 flex items-center gap-3 rounded-control border border-white/10 bg-white/5 px-3 py-2">
              <button
                type="button"
                aria-label={playing ? '멈춤' : '처음부터 재생'}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/35 bg-white/10 hover:bg-white/20"
                onClick={() => {
                  if (!playing && shownDay >= total) setDay(0)
                  setPlaying(!playing)
                }}
              >
                {playing ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <input
                type="range"
                min={0}
                max={total}
                value={shownDay}
                aria-label="은하 되감기 날짜"
                className="min-w-0 flex-1 accent-[#5B8CFF]"
                onChange={(e) => {
                  setPlaying(false)
                  const v = Number(e.target.value)
                  setDay(v >= total ? null : v)
                }}
              />
              <span className="shrink-0 font-mono text-xs" aria-live="polite">
                {at}
              </span>
            </div>
            <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-white/70" aria-label="Type 팔">
              {[...g.angles.keys()].map((t) => (
                <li key={t ?? 'none'} className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: colorOf(t), boxShadow: `0 0 6px ${colorOf(t)}` }} />
                  {typeName(t)}
                </li>
              ))}
            </ul>
          </section>
          <Card className="min-w-0 self-start">
            {selected ? (
              <StarPanel
                star={selected}
                moments={g.momentsByStar.get(selected.key) ?? []}
                lines={g.lines.filter((l) => l.from === selected.key || l.to === selected.key)}
                suggestions={(q.data?.suggestions ?? []).filter((s) => selected.cardIds.includes(s.card_a) || selected.cardIds.includes(s.card_b))}
                starOfCard={g.starOfCard}
                stars={g.stars}
                urls={urls.data ?? {}}
                typeName={typeName(selected.typeId)}
                color={colorOf(selected.typeId)}
                nameOf={nameOf}
                canEdit={canEdit}
                onPick={setSel}
                onPickTaskId={(id) => {
                  const s = byTaskId(id)
                  if (s) setSel(s.key)
                }}
                onClose={() => setSel(null)}
                onWrite={(moment) => setEditing({ star: selected, moment })}
                onDelete={(m) => confirmThen({ title: '모멘트를 지울까요?', message: m.title, confirm: '지우기' }, () => run(() => store.deleteMoment(m.id)))}
                onRemoveAiTag={(m, t) => run(() => store.removeMomentAiTag(m.id, t))}
                onDecide={(id, status) => run(() => store.decideGalaxySuggestion(id, status))}
              />
            ) : (
              <Summary g={g} at={at} onPick={setSel} nameCount={new Set(g.stars.flatMap((s) => s.people.map((p) => p.userId))).size} />
            )}
          </Card>
        </div>
      )}
      {g && !project && <p className="text-sm text-muted">프로젝트를 골라 주세요.</p>}
      {editing && g && q.data && (
        <MomentEditor
          star={editing.star}
          cardId={editing.moment?.card_id ?? writeCard(editing.star, q.data.cards, user.id)}
          moment={editing.moment}
          imageUrls={urls.data ?? {}}
          stars={g.stars}
          knownTags={g.knownTags}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            reload()
          }}
        />
      )}
    </div>
  )
}

/** the card a new moment goes on: mine in this task, else the first one (its Task ID) */
function writeCard(star: GalaxyStar, cards: { id: string; user_id: string; deleted_at?: string | null; project_no?: number | null }[], me: string): string {
  const own = cards.filter((c) => star.cardIds.includes(c.id))
  const live = own.filter((c) => !c.deleted_at)
  return (live.find((c) => c.user_id === me) ?? [...(live.length ? live : own)].sort((a, b) => (a.project_no ?? 1e9) - (b.project_no ?? 1e9))[0]).id
}


function GalaxySvg({ g, at, day, on, sel, onPick, colorOf }: { g: Galaxy; at: string; day: number; on: Record<LineKind, boolean>; sel: string | null; onPick: (k: string | null) => void; colorOf: (t: string | null) => string }) {
  const shown = g.stars.filter((s) => s.first <= at)
  const shownKeys = new Set(shown.map((s) => s.key))
  const top = [...shown].sort((a, b) => hoursUntil(b, at) - hoursUntil(a, at)).slice(0, 3).map((s) => s.key)
  // the arms: each Type's spiral out to its last star shown
  const arms = [...g.angles].flatMap(([t, angle]) => {
    const mine = shown.filter((s) => s.typeId === t)
    if (!mine.length) return []
    const last = Math.max(2, ...mine.map((s) => daysBetween(g.span.start, s.first)))
    const pts = Array.from({ length: 41 }, (_, i) => toXY(spiralPoint(angle, (last * i) / 40, g.total)))
    return [{ t, d: `M${pts.map((p) => `${f1(p.x)} ${f1(p.y)}`).join(' L')}` }]
  })
  // a ring at the start of each month, the replay day as a dashed one
  const rings: { r: number; label: string }[] = []
  for (let d = g.span.start.slice(0, 8) + '01'; d <= at; d = addDays(d, 32).slice(0, 8) + '01') {
    const n = daysBetween(g.span.start, d)
    if (n > 0) rings.push({ r: Math.hypot(spiralPoint(0, n, g.total).x, spiralPoint(0, n, g.total).y) * RMAX, label: monthLabel(d) })
  }
  const now = Math.hypot(spiralPoint(0, day, g.total).x, spiralPoint(0, day, g.total).y) * RMAX
  const lines = g.lines.filter((l) => on[l.kind] && l.date <= at && shownKeys.has(l.from) && shownKeys.has(l.to))

  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="mx-auto block aspect-square w-full max-w-[720px]" role="group" aria-label="별 지도">
      <defs>
        <radialGradient id="galaxy-core">
          <stop offset="0%" stopColor="rgba(255,244,220,.55)" />
          <stop offset="22%" stopColor="rgba(255,214,160,.18)" />
          <stop offset="45%" stopColor="rgba(91,140,255,.10)" />
          <stop offset="70%" stopColor="rgba(91,140,255,0)" />
        </radialGradient>
        {[...g.angles.keys()].map((t) => (
          <radialGradient key={t ?? 'none'} id={`galaxy-star-${t ?? 'none'}`} cx="35%" cy="35%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="44%" stopColor={colorOf(t)} />
            <stop offset="100%" stopColor={colorOf(t)} stopOpacity="0.8" />
          </radialGradient>
        ))}
        {[...[...g.angles.keys()].map((t) => [`galaxy-halo-${t ?? 'none'}`, colorOf(t)]), ['galaxy-halo-sel', '#5B8CFF']].map(([id, c]) => (
          <radialGradient key={id} id={id}>
            <stop offset="0%" stopColor={c} stopOpacity="0.75" />
            <stop offset="66%" stopColor={c} stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>
      {DUST.map((p, i) => (
        <circle key={i} className="galaxy-dust" cx={f1(p.x)} cy={f1(p.y)} r={f1(p.d / 2)} fill="#fff" style={{ animationDuration: `${f1(p.dur)}s`, animationDelay: `${f1(p.delay)}s` }} />
      ))}
      {rings.map((r) => (
        <g key={r.label + r.r} aria-hidden="true">
          <circle cx={C} cy={C} r={f1(r.r)} fill="none" stroke="rgba(255,255,255,.07)" />
          <text x={f1(C - r.r - 4)} y={C + 4} textAnchor="end" fontSize="11" fill="rgba(230,236,255,.4)">
            {r.label}
          </text>
        </g>
      ))}
      <circle cx={C} cy={C} r={f1(now)} fill="none" stroke="rgba(91,140,255,.35)" strokeDasharray="4 4" aria-hidden="true" />
      <circle className="galaxy-core" cx={C} cy={C} r={80} fill="url(#galaxy-core)" aria-hidden="true" />
      {arms.map((a) => (
        <g key={a.t ?? 'none'} aria-hidden="true" style={{ filter: `drop-shadow(0 0 6px ${colorOf(a.t)})` }}>
          <path d={a.d} fill="none" stroke={colorOf(a.t)} strokeOpacity={0.18} strokeWidth={9} strokeLinecap="round" />
          <path d={a.d} fill="none" stroke={colorOf(a.t)} strokeOpacity={0.9} strokeWidth={2} strokeLinecap="round" />
        </g>
      ))}
      {lines.map((l) => {
        const k = KINDS[l.kind]
        return (
          <path
            key={`${l.kind}|${l.from}|${l.to}|${l.ref ?? ''}`}
            data-kind={l.kind}
            className={l.kind === 'ai' ? 'galaxy-aiflow' : undefined}
            d={curve(g.places.get(l.from)!, g.places.get(l.to)!)}
            fill="none"
            stroke={k.stroke}
            strokeWidth={sel && (l.from === sel || l.to === sel) ? k.width + 1 : k.width}
            strokeDasharray={k.dash}
            strokeLinecap="round"
            style={{ filter: k.glow }}
          />
        )
      })}
      {shown.map((s, i) => {
        const p = g.places.get(s.key)!
        const days = starDays(hoursUntil(s, at))
        const picked = s.key === sel
        const r = (picked ? Math.max(13, 4.5 + 2.5 * Math.sqrt(days)) : 4.5 + 2.5 * Math.sqrt(days)) * (days ? 1 : 0.7)
        const doing = s.status === 'doing' && at >= g.span.end
        const c = colorOf(s.typeId)
        const moons = g.momentsByStar.get(s.key)?.filter((m) => dayOf(m.created_at) <= at).length ?? 0
        return (
          <g
            key={s.key}
            role="button"
            tabIndex={0}
            aria-label={`${s.taskId || '번호 없음'} ${s.name}, 투입 ${days}일`}
            aria-pressed={picked}
            className="cursor-pointer outline-none [&:focus-visible>.galaxy-ring]:opacity-100"
            onClick={() => onPick(picked ? null : s.key)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onPick(picked ? null : s.key)
              }
            }}
          >
            <circle
              className="galaxy-tw"
              cx={f1(p.x)}
              cy={f1(p.y)}
              r={f1(r * 3.2)}
              fill={`url(#galaxy-halo-${picked ? 'sel' : (s.typeId ?? 'none')})`}
              opacity={picked ? 0.95 : doing ? 0.9 : 0.6}
              pointerEvents="none"
              style={{ animationDuration: `${doing ? 2.4 : 3.4 + (i % 5) * 0.55}s`, animationDelay: `${-i * 0.7}s` }}
            />
            {days >= 5 && !picked && <circle cx={f1(p.x)} cy={f1(p.y)} r={f1(r * 1.9)} fill="none" stroke="rgba(255,255,255,.13)" pointerEvents="none" />}
            {/* where a click lands: a still circle a little bigger than the star (the halo twinkles) */}
            <circle cx={f1(p.x)} cy={f1(p.y)} r={f1(r + 8)} fill="transparent" />
            <circle
              cx={f1(p.x)}
              cy={f1(p.y)}
              r={f1(r)}
              fill={picked ? '#3D7BFF' : s.repeat ? 'rgba(255,255,255,.08)' : `url(#galaxy-star-${s.typeId ?? 'none'})`}
              stroke={s.repeat || s.status === 'wait' ? c : 'none'}
              strokeWidth={s.repeat ? 2 : 1.5}
              strokeDasharray={s.status === 'wait' ? '3 2' : undefined}
              style={{ filter: `drop-shadow(0 0 ${doing ? 7 : 4}px ${picked ? '#5B8CFF' : c})` }}
            />
            <circle className="galaxy-ring opacity-0" cx={f1(p.x)} cy={f1(p.y)} r={f1(r + 6)} fill="none" stroke="#fff" strokeWidth={1.5} pointerEvents="none" />
            {Array.from({ length: Math.min(moons, 6) }, (_, j) => {
              const a = -Math.PI / 3 + (j * 2 * Math.PI) / Math.max(moons, 3)
              return <circle key={j} cx={f1(p.x + (r + 7) * Math.cos(a))} cy={f1(p.y + (r + 7) * Math.sin(a))} r={1.6} fill="rgba(255,255,255,.85)" pointerEvents="none" />
            })}
            {picked && (
              <g pointerEvents="none">
                <circle className="galaxy-sel" cx={f1(p.x)} cy={f1(p.y)} r={f1(r + 7)} fill="none" stroke="#5B8CFF" strokeWidth={2} />
                <text x={f1(p.x + r + 14)} y={f1(p.y + 4)} fontSize="12" fontFamily="ui-monospace, monospace" fill="#fff" paintOrder="stroke" stroke="rgba(10,17,40,.85)" strokeWidth={4}>
                  {s.taskId || s.name}
                </text>
              </g>
            )}
            {!picked && top.includes(s.key) && (
              <text pointerEvents="none" x={f1(p.x)} y={f1(p.y + r + 14)} textAnchor="middle" fontSize="11" fill="rgba(230,236,255,.7)" paintOrder="stroke" stroke="rgba(10,17,40,.8)" strokeWidth={3}>
                {s.name}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

function Summary({ g, at, onPick, nameCount }: { g: Galaxy; at: string; onPick: (k: string) => void; nameCount: number }) {
  const hours = g.stars.reduce((n, s) => n + hoursUntil(s, at), 0)
  const top = [...g.stars].sort((a, b) => b.hours - a.hours).slice(0, 5)
  const stat = (label: string, value: string) => (
    <div className="rounded-control bg-black/[0.035] px-2 py-1.5">
      <div className="text-[11px] text-muted">{label}</div>
      <div className="font-display text-lg font-bold">{value}</div>
    </div>
  )
  return (
    <div className="space-y-3">
      <h2 className="font-display text-lg font-bold">은하 한눈에</h2>
      <div className="grid grid-cols-4 gap-1.5">
        {stat('별', String(g.stars.filter((s) => s.first <= at).length))}
        {stat('투입', hoursText(hours))}
        {stat('사람', String(nameCount))}
        {stat('선', String(g.lines.length))}
      </div>
      <p className="text-xs text-muted">
        {g.span.start} ~ {g.span.end} · 별을 누르면 그 업무의 모멘트와 연결이 이 칸에 나옵니다.
      </p>
      <div>
        <h3 className="mb-1 text-sm font-semibold text-muted">큰 별</h3>
        <ul className="space-y-1">
          {top.map((s) => (
            <li key={s.key}>
              <button type="button" className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm hover:bg-black/5" onClick={() => onPick(s.key)}>
                <Star size={14} className="shrink-0 text-[#5B8CFF]" />
                <span className="font-mono text-xs font-semibold">{s.taskId}</span>
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
                <span className="text-xs text-muted">{hoursText(s.hours)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function StarPanel({
  star,
  moments,
  lines,
  suggestions,
  starOfCard,
  stars,
  urls,
  typeName,
  color,
  nameOf,
  canEdit,
  onPick,
  onPickTaskId,
  onClose,
  onWrite,
  onDelete,
  onRemoveAiTag,
  onDecide,
}: {
  star: GalaxyStar
  moments: TaskMoment[]
  lines: GalaxyLine[]
  suggestions: GalaxySuggestion[]
  starOfCard: Map<string, GalaxyStar>
  stars: GalaxyStar[]
  urls: Record<string, string>
  typeName: string
  color: string
  nameOf: (id: string | null) => string
  canEdit: (m: TaskMoment) => boolean
  onPick: (k: string) => void
  onPickTaskId: (id: string) => void
  onClose: () => void
  onWrite: (m?: TaskMoment) => void
  onDelete: (m: TaskMoment) => void
  onRemoveAiTag: (m: TaskMoment, tag: string) => void
  onDecide: (id: string, status: GalaxySuggestion['status']) => void
}) {
  const starOf = (key: string) => stars.find((s) => s.key === key)
  const stat = (label: string, value: string) => (
    <div className="rounded-control bg-black/[0.035] px-2 py-1.5">
      <div className="text-[11px] text-muted">{label}</div>
      <div className="font-display text-lg font-bold">{value}</div>
    </div>
  )
  const plain = lines.filter((l) => l.kind !== 'ai')
  return (
    <div className="space-y-3" aria-label="별 자세히">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="font-mono text-xs font-semibold text-primary">{star.taskId || '번호 없음'}</div>
          <h2 className="font-display text-lg font-bold leading-tight">{star.name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-chip px-2 py-0.5 font-semibold" style={{ background: `color-mix(in srgb, ${color} 22%, white)` }}>
              {typeName}
            </span>
            {star.status && <span className="text-muted">{star.repeat ? KANBAN_LABEL.repeat : KANBAN_LABEL[star.status]}</span>}
            <span className="text-muted">
              {star.first} ~ {star.last}
            </span>
          </div>
        </div>
        <button type="button" aria-label="별 닫기" className="rounded-control p-1 hover:bg-black/5" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {stat('투입', hoursText(star.hours))}
        {stat('일수', String(starDays(star.hours)))}
        {stat('사람', String(star.people.length))}
        {stat('모멘트', String(moments.length))}
      </div>
      {star.people.length > 0 && <p className="text-xs text-muted">{star.people.map((p) => `${nameOf(p.userId)} ${hoursText(p.hours)}`).join(' · ')}</p>}

      <section>
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-muted">모멘트</h3>
          <Button size="sm" variant="edit" onClick={() => onWrite()}>
            <PenLine size={14} /> 모멘트 쓰기
          </Button>
        </div>
        {moments.length === 0 && <p className="text-xs text-muted">아직 없습니다. 결정 · 측정 · 문제를 그 순간에 남겨 두면 위키와 연결 찾기에 쓰입니다.</p>}
        <ul className="space-y-2">
          {[...moments].reverse().map((m) => (
            <li key={m.id} className="rounded-control border border-black/10 bg-white/70 p-2.5" data-testid="moment">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">{m.title}</div>
                  <div className="text-[11px] text-muted">
                    {nameOf(m.author_id)} · {dayOf(m.created_at)}
                    {m.edited_at ? ' · 고침' : ''}
                  </div>
                </div>
                {canEdit(m) && (
                  <span className="flex shrink-0 gap-0.5">
                    <button type="button" aria-label="모멘트 고치기" className="rounded-control p-1 text-muted hover:bg-black/5" onClick={() => onWrite(m)}>
                      <PenLine size={14} />
                    </button>
                    <button type="button" aria-label="모멘트 지우기" className="rounded-control p-1 text-danger hover:bg-danger-soft" onClick={() => onDelete(m)}>
                      <Trash2 size={14} />
                    </button>
                  </span>
                )}
              </div>
              {m.body && (
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">
                  {momentParts(m.body).map((part, i) =>
                    part.link ? (
                      <button key={i} type="button" className="font-semibold text-[#1F5BE6] hover:underline" onClick={() => onPickTaskId(part.link!)}>
                        {part.text}
                      </button>
                    ) : (
                      <span key={i}>{part.text}</span>
                    ),
                  )}
                </p>
              )}
              {m.images.length > 0 && (
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  {m.images.map((path) =>
                    urls[path] ? (
                      <a key={path} href={urls[path]} target="_blank" rel="noreferrer">
                        <img src={urls[path]} alt="모멘트 사진" className="aspect-video w-full rounded-control border border-black/10 object-cover" loading="lazy" />
                      </a>
                    ) : (
                      <div key={path} className="aspect-video rounded-control bg-black/5" />
                    ),
                  )}
                </div>
              )}
              {(m.tags.length > 0 || m.ai_tags.length > 0) && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {m.tags.map((t) => (
                    <span key={t} className="rounded-chip bg-[#E8F0FF] px-2 py-0.5 text-xs font-semibold text-[#1F5BE6]">
                      #{t}
                    </span>
                  ))}
                  {m.ai_tags.map((t) => (
                    <span key={t} className="flex items-center gap-1 rounded-chip border border-dashed border-[#7C4DDB] px-2 py-0.5 text-xs font-semibold text-[#7C4DDB]" title="밤에 AI가 붙인 태그">
                      <span className="text-[9px]">AI</span>#{t}
                      {canEdit(m) && (
                        <button type="button" aria-label={`AI 태그 ${t} 지우기`} className="-mr-1 rounded-full p-0.5 hover:bg-[#7C4DDB]/10" onClick={() => onRemoveAiTag(m, t)}>
                          <X size={10} />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="mb-1 text-sm font-semibold text-muted">연결</h3>
        {plain.length === 0 && suggestions.length === 0 && <p className="text-xs text-muted">이 별에 닿은 선이 없습니다.</p>}
        <ul className="space-y-1">
          {plain.map((l) => {
            const other = starOf(l.from === star.key ? l.to : l.from)
            return (
              <li key={`${l.kind}|${l.from}|${l.to}|${l.ref ?? ''}`}>
                <button type="button" className="flex w-full items-center gap-2 rounded-control px-2 py-1 text-left text-sm hover:bg-black/5" onClick={() => other && onPick(other.key)}>
                  <svg width="18" height="6" aria-hidden="true" className="shrink-0">
                    <line x1="1" y1="3" x2="17" y2="3" stroke={KINDS[l.kind].swatch === '#C9D3EA' ? '#8A94AD' : KINDS[l.kind].swatch} strokeWidth="2" strokeDasharray={KINDS[l.kind].dash} strokeLinecap="round" />
                  </svg>
                  <span className="shrink-0 text-xs text-muted">{KINDS[l.kind].label}</span>
                  <span className="font-mono text-xs font-semibold">{other?.taskId}</span>
                  <span className="min-w-0 flex-1 truncate">{other?.name}</span>
                  <span className="shrink-0 text-[11px] text-muted">{l.date.slice(5)}</span>
                </button>
              </li>
            )
          })}
          {suggestions.map((s) => {
            const a = starOfCard.get(s.card_a)
            const other = a?.key === star.key ? starOfCard.get(s.card_b) : a
            return (
              <li key={s.id} className={cx('rounded-control border border-dashed p-2', s.status === 'dismissed' ? 'border-black/10 opacity-60' : 'border-[#7FA6FF] bg-[#F3F7FF]')} data-testid="suggestion">
                <button type="button" className="flex w-full items-center gap-2 text-left text-sm" onClick={() => other && onPick(other.key)}>
                  <span className="shrink-0 text-xs font-semibold text-[#1F5BE6]">AI 제안</span>
                  <span className="font-mono text-xs font-semibold">{other?.taskId}</span>
                  <span className="min-w-0 flex-1 truncate">{other?.name}</span>
                </button>
                <p className="mt-1 text-xs leading-relaxed">{s.reason}</p>
                {s.tags.length > 0 && <p className="mt-0.5 text-[11px] text-[#7C4DDB]">{s.tags.map((t) => `#${t}`).join(' ')}</p>}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {s.status === 'suggested' ? (
                    <>
                      <Button size="sm" onClick={() => onDecide(s.id, 'confirmed')}>
                        맞아요
                      </Button>
                      <Button size="sm" variant="neutral" onClick={() => onDecide(s.id, 'dismissed')}>
                        아니에요
                      </Button>
                    </>
                  ) : (
                    <>
                      <span className="text-xs font-semibold">{s.status === 'confirmed' ? '맞아요로 확인됨' : '아니에요 (선이 숨겨짐)'}</span>
                      <span className="text-[11px] text-muted">
                        {nameOf(s.decided_by)} · {s.decided_at ? dayOf(s.decided_at) : ''}
                      </span>
                      <Button size="sm" variant="neutral" onClick={() => onDecide(s.id, 'suggested')}>
                        되돌리기
                      </Button>
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
