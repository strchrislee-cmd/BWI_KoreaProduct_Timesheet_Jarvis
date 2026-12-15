import { Maximize2, Minimize2, Pause, PenLine, Play, Scan, Sparkles, Star, X, ZoomIn, ZoomOut } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { Navigate, useSearchParams } from 'react-router'
import { confirmThen } from '../../components/confirm'
import { Button, Card, ErrorNote, Loading, cx } from '../../components/ui'
import { LocalStore } from '../../data/localStore'
import { useStore, useUser } from '../../data/StoreContext'
import { ganttSlots } from '../../domain/gantt'
import { KANBAN_LABEL } from '../../domain/kanban'
import {
  armAngles,
  armPoint,
  daysBetween,
  flowLines,
  galaxyRings,
  galaxySpan,
  galaxyStars,
  hoursUntil,
  momentLines,
  requestLines,
  ringRadius,
  starCounts,
  starDays,
  starPlaces,
  suggestionLines,
  type GalaxyLine,
  type GalaxyStar,
  type GalaxySuggestion,
  type LineKind,
  type TaskMoment,
} from '../../domain/galaxy'
import { addDays, isoWeek, todayLocal } from '../../domain/time'
import { WORK_TYPE_GRAY, withPersonalColors } from '../../domain/workTypes'
import { useAsync, useIsMobile } from '../../lib/hooks'
import { MomentEditor } from './MomentEditor'
import { MomentItem } from './MomentItem'
import { personColor } from './colors'
import { usePersonOrder } from './PersonColor'
import { ProjectChip, ProjectPicker } from './ProjectPicker'
import { useTimesheets } from './TimesheetsLayout'
import { useColorPrefs } from './useColorPrefs'

// Projects › Galaxy (2026-12-13, DB 0042): one project as a spiral galaxy — a star per task (Project · Type · Task, of
// anyone), an arm per Type, days from the project's first record push a star out. Solid lines come from the records
// (이어짐 · 요청 · 모멘트 링크), dashed blue ones are AI suggestions people answer with 맞아요 / 아니에요.
// 2026-12-14 (the user's design picture): stars sit ON their arm, rings for months (weeks when short) labelled on the
// right, the page fits the window, the wheel zooms and a drag moves, the project list shows each project's stars.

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
/** the arms of Types with no colour of their own (2026-12-14: before, all gray): blue, teal, orange, pink, purple, … */
const ARM_COLORS = ['#7FB2FF', '#6FE3B4', '#FFB061', '#FF8FA3', '#C3A1FF', '#7DE0F0', '#F5E27A']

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
/** 2026-12-11 → 12월 11일 */
const dayText = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`
const ringLabel = (r: { date: string; kind: 'month' | 'week' }) => (r.kind === 'week' ? `W${isoWeek(r.date).week}` : `${Number(r.date.slice(5, 7))}월`)
/** the day of a time, on this computer's calendar */
const dayOf = (iso: string) => todayLocal(new Date(iso))
/** a white five-point star (the picked star) */
const starGlyph = (cx: number, cy: number, r: number) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const d = i % 2 ? r * 0.45 : r
    return `${f1(cx + d * Math.cos(a))},${f1(cy + d * Math.sin(a))}`
  }).join(' ')

// ── the view: the part of the 720 × 720 stage shown (the wheel zooms, a drag moves) ──
type View = { x: number; y: number; w: number }
type Person = { name: string; letter: string; color: string }
const FULL: View = { x: 0, y: 0, w: SIZE }
const MIN_W = SIZE / 8
function clampView(v: View): View {
  const w = Math.min(SIZE, Math.max(MIN_W, v.w))
  if (w >= SIZE) return FULL
  const lo = -w / 4
  const hi = SIZE - w + w / 4
  return { w, x: Math.min(hi, Math.max(lo, v.x)), y: Math.min(hi, Math.max(lo, v.y)) }
}
/** closer by `k` (below 1: further), keeping the stage point (px, py) where it is on the screen */
function zoomAt(v: View, k: number, px: number, py: number): View {
  const w = Math.min(SIZE, Math.max(MIN_W, v.w / k))
  const s = w / v.w
  return clampView({ w, x: px - (px - v.x) * s, y: py - (py - v.y) * s })
}

/** wide screens (lg): from the element's top to the bottom of the window, so the galaxy and its panel fit the screen */
function useFitHeight(ref: RefObject<HTMLElement | null>, on: boolean, again: unknown): number | null {
  const [h, setH] = useState<number | null>(null)
  useEffect(() => {
    if (!on) return
    const wide = window.matchMedia('(min-width: 1024px)')
    const fit = () => {
      const el = ref.current
      if (!el || !wide.matches) return setH(null)
      setH(Math.max(480, Math.round(window.innerHeight - (el.getBoundingClientRect().top + window.scrollY) - 16)))
    }
    fit()
    void document.fonts?.ready.then(fit)
    window.addEventListener('resize', fit)
    wide.addEventListener('change', fit)
    return () => {
      window.removeEventListener('resize', fit)
      wide.removeEventListener('change', fit)
    }
  }, [ref, on, again])
  return h
}

/** one project's galaxy, worked out from its records */
interface Galaxy {
  stars: GalaxyStar[]
  lines: GalaxyLine[]
  span: { start: string; end: string }
  /** each Type's arm angle, in the Types' order */
  angles: Map<string | null, number>
  /** each arm's colour: the Type's (the user's own first), else one of ARM_COLORS by its place */
  armColor: Map<string | null, string>
  /** each star's place on the stage (px) and how far along its arm (0 … 1) */
  places: Map<string, { x: number; y: number; f: number }>
  /** month rings (week rings when short), for the stage and the replay bar */
  rings: { date: string; f: number; kind: 'month' | 'week' }[]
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
  const { prefs } = useColorPrefs()
  const { date: end, projects, workTypes, profiles, nonwork, reloadMaster } = useTimesheets()
  const [params, setParams] = useSearchParams()
  const choices = useMemo(() => projects.filter((p) => !p.hidden && p.kind !== 'local_section'), [projects])
  const projectId = params.get('project') ?? choices.find((p) => p.kind === 'project')?.id ?? choices[0]?.id ?? ''
  const project = projects.find((p) => p.id === projectId)
  const setProject = (id: string) => setParams((p) => (p.set('project', id), p))
  // the wiki was Galaxy's 은하 | 위키 (?view=wiki) until 2026-12-14: those addresses open Projects › Wiki
  const toWiki = params.get('view') === 'wiki'
  const [tick, setTick] = useState(0)
  const reload = () => setTick((t) => t + 1)

  const q = useAsync(async () => {
    if (!projectId || toWiki) return null
    const [slots, cards, requests, moments, suggestions] = await Promise.all([
      store.listProjectSlots('2000-01-01', end, projectId),
      store.listProjectKanban(projectId),
      store.listRequests(),
      store.listMoments(projectId),
      store.listGalaxySuggestions(projectId),
    ])
    return { slots, cards, requests: requests.filter((r) => r.group_project_id === projectId), moments, suggestions }
  }, [store, projectId, end, tick])

  const typeById = useMemo(() => new Map(withPersonalColors(workTypes, prefs.categoryColors).map((w, i) => [w.id, { ...w, order: i }])), [workTypes, prefs.categoryColors])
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
    const armColor = new Map(
      [...angles.keys()].map((t, i) => {
        const own = t ? typeById.get(t)?.color : null
        return [t, own && own.toUpperCase() !== WORK_TYPE_GRAY ? own : ARM_COLORS[i % ARM_COLORS.length]]
      }),
    )
    const places = new Map([...starPlaces(stars, span.start, span.end, angles)].map(([k, p]) => [k, { ...toXY(p), f: p.f }]))
    const starOfCard = new Map(stars.flatMap((s) => s.cardIds.map((c) => [c, s] as const)))
    const momentsByStar = new Map<string, TaskMoment[]>()
    for (const m of q.data.moments) {
      const s = starOfCard.get(m.card_id)
      if (s) momentsByStar.set(s.key, [...(momentsByStar.get(s.key) ?? []), m])
    }
    const tagCount = new Map<string, number>()
    for (const m of q.data.moments) for (const t of [...m.tags, ...m.ai_tags]) tagCount.set(t, (tagCount.get(t) ?? 0) + 1)
    const knownTags = [...tagCount].sort((a, b) => b[1] - a[1]).map(([t]) => t)
    const total = Math.max(1, daysBetween(span.start, span.end))
    return { stars, lines, span, angles, armColor, places, rings: galaxyRings(span.start, span.end), total, momentsByStar, starOfCard, knownTags }
  }, [q.data, projects, nonworkNames, end, typeById])

  // the project list's star counts: everyone's records of every project, read when the list first opens
  const [wantCounts, setWantCounts] = useState(false)
  const counts = useAsync(async () => {
    if (!wantCounts) return null
    const [slots, cards] = await Promise.all([store.listProjectSlots('2000-01-01', end), store.listCardTasks()])
    return starCounts(ganttSlots(slots, nonworkNames), cards)
  }, [store, wantCounts, end, nonworkNames, tick])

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
  // people turned off in the 사람 chips (2026-12-15): their stars fade and their lines hide; none off = everyone
  const [offPeople, setOffPeople] = useState<Set<string>>(() => new Set())
  useEffect(() => setOffPeople(new Set()), [projectId])
  const togglePerson = (id: string) =>
    setOffPeople((o) => {
      const n = new Set(o)
      if (!n.delete(id)) n.add(id)
      return n
    })
  const [sel, setSel] = useState<string | null>(null)
  useEffect(() => setSel(null), [projectId])
  const [view, setView] = useState<View>(FULL)
  useEffect(() => setView(FULL), [projectId])
  // phones: the star's panel is under the galaxy, so a tapped star brings it into view (2026-12-14)
  const isMobile = useIsMobile()
  const panelRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (sel && isMobile) panelRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [sel, isMobile])
  const [editing, setEditing] = useState<{ star: GalaxyStar; moment?: TaskMoment } | null>(null)
  const [error, setError] = useState<string | null>(null)

  // the galaxy and its panel fill the window on wide screens; 전체 화면 shows the galaxy alone
  const gridRef = useRef<HTMLDivElement>(null)
  const fitH = useFitHeight(gridRef, !!g, `${error ?? ''}|${q.error ?? ''}`)
  const stageRef = useRef<HTMLElement>(null)
  const [full, setFull] = useState(false)
  useEffect(() => {
    const changed = () => setFull(!!stageRef.current && document.fullscreenElement === stageRef.current)
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])
  const canFull = typeof document !== 'undefined' && !!document.fullscreenEnabled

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
  // who worked on a star (2026-12-15): the first letter of the name in the person's colour, as the Kanban team avatars
  const personOrder = usePersonOrder()
  const personOf = (id: string): Person => {
    const name = (id === user.id ? '나' : profiles.find((p) => p.id === id)?.name) || '?'
    return { name, letter: name.trim().charAt(0).toUpperCase(), color: personColor(id, prefs, personOrder) }
  }
  const people = g ? [...g.stars.flatMap((s) => s.people).reduce((m, p) => m.set(p.userId, (m.get(p.userId) ?? 0) + p.hours), new Map<string, number>())].sort((a, b) => b[1] - a[1]).map(([id]) => id) : []
  const colorOf = (typeId: string | null) => g?.armColor.get(typeId) ?? ARM_COLORS[0]
  const typeName = (typeId: string | null) => (typeId ? typeById.get(typeId)?.name : null) ?? 'Type 없음'

  const selected = g?.stars.find((s) => s.key === sel) ?? null
  const byTaskId = (id: string) => g?.stars.find((s) => s.taskId === id)

  if (toWiki) {
    const rest = new URLSearchParams(params)
    rest.delete('view')
    return <Navigate to={`/projects/wiki?${rest}`} replace />
  }

  const fitted = fitH !== null || full
  const shownStars = g ? g.stars.filter((s) => s.first <= at && isLit(s, offPeople)).length : 0
  const zoomBtn = 'flex h-8 w-8 items-center justify-center rounded-control border border-white/20 bg-white/10 hover:bg-white/20 disabled:opacity-40'
  const darkChip = 'rounded-chip border border-white/20 bg-white/10 px-2.5 py-1 text-xs font-semibold'
  const personChip = 'flex items-center gap-1.5 rounded-chip border px-2 py-0.5 text-xs font-semibold'
  const labelEvery = g ? Math.max(1, Math.ceil(g.rings.length / 12)) : 1

  return (
    <div className="space-y-3">
      {/* one line (2026-12-14: the two-line description pushed the galaxy below the screen) */}
      {/* relative z-20: the open project list stays above the galaxy (2026-12-15: the galaxy covered it and took the wheel) */}
      <Card className="relative z-20 py-3 md:py-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="flex shrink-0 items-center gap-2 font-display text-lg font-bold">
            <Sparkles size={18} /> Galaxy
          </h2>
          <ProjectPicker
            label="Galaxy 프로젝트"
            choices={choices}
            value={projectId}
            onPick={setProject}
            onOpen={() => setWantCounts(true)}
            count={(p) => (counts.data ? `별 ${counts.data.get(p.id) ?? 0}` : null)}
          />
          {demo && !hasExample && (
            <Button variant="outline" size="sm" onClick={() => void seedExample()} disabled={seeding}>
              예시 은하 만들기
            </Button>
          )}
          <p
            className="min-w-0 basis-full text-xs text-muted lg:flex-1 lg:basis-0 lg:truncate"
            title="별 하나가 업무(Project · Type · Task) 하나입니다. 궤적은 Type, 바깥일수록 나중에 시작한 업무이고, 별 크기는 투입 일수(8시간 = 1일)입니다. 별 오른쪽 위 글자는 그 업무를 한 사람(이름 첫 글자 · 사람 색, 많이 한 순서로 둘까지, 더 있으면 +n)입니다. 아래 사람 칩을 누르면 그 사람을 끄고 켭니다(꺼진 사람만 한 별은 흐리게, 그 사람의 선은 숨김 · 모두 → 사람 하나를 누르면 그 사람만). 실선은 기록에서 바로 나오고(이어짐 · 요청 · 모멘트 링크), 파란 점선은 AI 제안입니다. 프로젝트의 글과 모멘트는 Wiki 탭에 있습니다."
          >
            별 = 업무 · 궤적 = Type(바깥일수록 나중) · 크기 = 투입 일수 · 글자 = 사람 · 실선 = 기록 · 파란 점선 = AI 제안 · 휠로 확대, 끌어서 이동
          </p>
        </div>
      </Card>
      <ErrorNote error={error ?? q.error} />
      {q.loading && !g && <Loading />}
      {g && project && (
        <div ref={gridRef} className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_380px]" style={fitH ? { height: fitH } : undefined}>
          <section ref={stageRef} className={cx('galaxy-stage flex min-w-0 flex-col rounded-card p-3 text-[#E6ECFF] md:p-4', fitH !== null && 'h-full min-h-0')} aria-label={`${project.name} 은하`}>
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <ProjectChip project={project} className="text-xs" maxWidth="14rem" />
              <span className={darkChip} data-testid="galaxy-arms">
                궤적 {g.angles.size}
              </span>
              <span className={darkChip} data-testid="galaxy-count">
                별 {shownStars}
              </span>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="선 종류">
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
              <div className="ml-auto flex items-center gap-1" role="group" aria-label="보기">
                <span className="mr-1 text-xs tabular-nums text-white/60" data-testid="galaxy-zoom">
                  {Math.round((SIZE / view.w) * 100)}%
                </span>
                <button type="button" aria-label="확대" title="확대 (휠 위로)" className={zoomBtn} disabled={view.w <= MIN_W} onClick={() => setView((v) => zoomAt(v, 1.5, v.x + v.w / 2, v.y + v.w / 2))}>
                  <ZoomIn size={15} />
                </button>
                <button type="button" aria-label="축소" title="축소 (휠 아래로)" className={zoomBtn} disabled={view.w >= SIZE} onClick={() => setView((v) => zoomAt(v, 1 / 1.5, v.x + v.w / 2, v.y + v.w / 2))}>
                  <ZoomOut size={15} />
                </button>
                <button type="button" aria-label="처음 크기" title="은하 전체 보기" className={zoomBtn} disabled={view.w >= SIZE} onClick={() => setView(FULL)}>
                  <Scan size={15} />
                </button>
                {canFull && (
                  <button
                    type="button"
                    aria-label={full ? '전체 화면 끝내기' : '전체 화면'}
                    title={full ? '전체 화면 끝내기 (Esc)' : '전체 화면'}
                    className={zoomBtn}
                    onClick={() => void (full ? document.exitFullscreen() : stageRef.current?.requestFullscreen())}
                  >
                    {full ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                  </button>
                )}
              </div>
            </div>
            <div className={cx('relative min-w-0', fitted && 'min-h-0 flex-1')}>
              <GalaxySvg g={g} at={at} day={shownDay} on={on} off={offPeople} sel={sel} onPick={setSel} colorOf={colorOf} personOf={personOf} view={view} onView={setView} fitted={fitted} />
            </div>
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
              <div className="min-w-0 flex-1">
                <input
                  type="range"
                  min={0}
                  max={total}
                  value={shownDay}
                  aria-label="은하 되감기 날짜"
                  className="block w-full accent-[#5B8CFF]"
                  onChange={(e) => {
                    setPlaying(false)
                    const v = Number(e.target.value)
                    setDay(v >= total ? null : v)
                  }}
                />
                {/* the rings as ticks under the bar (the thumb's centre travels 8px in from each end) */}
                <div className="relative mx-2 h-4" aria-hidden="true" data-testid="galaxy-ticks">
                  {g.rings.map((r, i) => (
                    <span key={r.date} className="absolute top-0 flex -translate-x-1/2 flex-col items-center whitespace-nowrap text-[10px] leading-tight text-white/55" style={{ left: `${r.f * 100}%` }}>
                      <i className="block h-1 w-px bg-white/40" />
                      {i % labelEvery === 0 ? ringLabel(r) : ''}
                    </span>
                  ))}
                </div>
              </div>
              <span className="shrink-0 text-right text-xs leading-tight" aria-live="polite" data-date={at}>
                <b className="block font-semibold">{dayText(at)}</b>
                <span className="text-white/60">{shownDay + 1}일째</span>
              </span>
            </div>
            <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-white/70" aria-label="Type 궤적">
              {[...g.angles.keys()].map((t) => (
                <li key={t ?? 'none'} className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: colorOf(t), boxShadow: `0 0 6px ${colorOf(t)}` }} />
                  {typeName(t)}
                </li>
              ))}
            </ul>
            {/* the people as on/off chips, like the line chips (2026-12-15): the number = the stars they worked on */}
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5" role="group" aria-label="사람" data-testid="galaxy-people">
              <button
                type="button"
                aria-pressed={!offPeople.size}
                title={offPeople.size ? '모두 켜기' : '모두 끄기 (그다음 사람을 눌러 그 사람만)'}
                onClick={() => setOffPeople(offPeople.size ? new Set() : new Set(people))}
                className={cx(personChip, !offPeople.size ? 'border-white/30 bg-white/10' : 'border-white/10 text-white/40')}
              >
                모두
              </button>
              {people.map((id) => {
                const p = personOf(id)
                const isOn = !offPeople.has(id)
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={isOn}
                    data-person={p.name}
                    onClick={() => togglePerson(id)}
                    className={cx(personChip, isOn ? 'border-white/30 bg-white/10' : 'border-white/10 text-white/40')}
                  >
                    <span className={cx('flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold text-white', !isOn && 'opacity-40')} style={{ backgroundColor: p.color }} aria-hidden="true">
                      {p.letter}
                    </span>
                    {p.name}
                    <span className="tabular-nums opacity-60">{g.stars.filter((s) => s.people.some((x) => x.userId === id)).length}</span>
                  </button>
                )
              })}
            </div>
          </section>
          <Card className={cx('min-w-0', fitH ? 'h-full overflow-auto' : 'self-start')}>
            <div ref={panelRef} className="scroll-mt-3">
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
                onChanged={reload}
              />
            ) : (
              <Summary g={g} at={at} onPick={setSel} nameCount={new Set(g.stars.flatMap((s) => s.people.map((p) => p.userId))).size} />
            )}
            </div>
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

/** points along an arm from f0 to f1 (stage px) */
function armPath(angle: number, f0: number, f1v: number) {
  const n = Math.max(2, Math.ceil((f1v - f0) * 120))
  const pts = Array.from({ length: n + 1 }, (_, i) => toXY(armPoint(angle, f0 + ((f1v - f0) * i) / n)))
  return `M${pts.map((p) => `${f1(p.x)} ${f1(p.y)}`).join(' L')}`
}

function GalaxySvg({
  g,
  at,
  day,
  on,
  off,
  sel,
  onPick,
  colorOf,
  personOf,
  view,
  onView,
  fitted,
}: {
  g: Galaxy
  at: string
  day: number
  on: Record<LineKind, boolean>
  off: Set<string>
  sel: string | null
  onPick: (k: string | null) => void
  colorOf: (t: string | null) => string
  personOf: (id: string) => Person
  view: View
  onView: Dispatch<SetStateAction<View>>
  fitted: boolean
}) {
  const shown = g.stars.filter((s) => s.first <= at)
  const litKeys = new Set(shown.filter((s) => isLit(s, off)).map((s) => s.key))
  const top = shown.filter((s) => litKeys.has(s.key)).sort((a, b) => hoursUntil(b, at) - hoursUntil(a, at)).slice(0, 3).map((s) => s.key)
  /** how much closer than the whole galaxy: words and lines keep their size on the screen */
  const k = SIZE / view.w
  const fNow = day / g.total
  // the arms (2026-12-14): from the inner ring, softer up to the Type's first star, bright through its stars
  const arms = [...g.angles].flatMap(([t, angle]) => {
    const fs = shown.filter((s) => s.typeId === t).map((s) => g.places.get(s.key)!.f)
    if (!fs.length) return []
    const first = Math.min(...fs)
    const last = Math.max(...fs)
    return [{ t, lead: first > 0.005 ? armPath(angle, 0, first) : null, d: armPath(angle, first, Math.max(last, first + 0.01)) }]
  })
  const nowR = ringRadius(fNow) * RMAX
  // ring names on the right axis: a name that would touch the one before it is left out (1/k: they keep their screen size)
  const ringMarks = [{ date: g.span.start, f: 0, label: dayText(g.span.start) }, ...g.rings.map((r) => ({ date: r.date, f: r.f, label: ringLabel(r) })), { date: g.span.end, f: 1, label: dayText(g.span.end) }].reduce<
    { date: string; f: number; label: string; named: boolean }[]
  >((out, r) => {
    const half = (label: string) => (label.replace(/[가-힣]/g, 'xx').length * 0.27 * 10.5) / k
    const last = [...out].reverse().find((o) => o.named)
    const named = !last || (ringRadius(r.f) - ringRadius(last.f)) * RMAX >= half(r.label) + half(last.label) + 10 / k
    return [...out, { ...r, named }]
  }, [])
  // a line of a person turned off, or touching a faded star, is hidden
  const lines = g.lines.filter((l) => on[l.kind] && l.date <= at && litKeys.has(l.from) && litKeys.has(l.to) && !(l.who && off.has(l.who)))

  // the wheel zooms round the pointer (not the page: a listener that may stop the scroll)
  const svgRef = useRef<SVGSVGElement>(null)
  useEffect(() => {
    const el = svgRef.current
    if (!el) return
    const wheel = (e: WheelEvent) => {
      const m = el.getScreenCTM()
      if (!m) return
      e.preventDefault()
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
      const step = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015))
      onView((v) => zoomAt(v, step, p.x, p.y))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [onView])
  // a drag moves the view once zoomed (on a phone: only then, so the page still scrolls)
  const drag = useRef<{ id: number; x: number; y: number; view: View; moved: boolean } | null>(null)
  const skipClick = useRef(false)
  const [dragging, setDragging] = useState(false)
  const zoomed = view.w < SIZE
  const endDrag = useCallback(() => {
    if (drag.current?.moved) skipClick.current = true
    drag.current = null
    setDragging(false)
  }, [])

  return (
    <svg
      ref={svgRef}
      viewBox={`${f1(view.x)} ${f1(view.y)} ${f1(view.w)} ${f1(view.w)}`}
      className={cx('mx-auto block select-none', fitted ? 'h-full w-full' : 'aspect-square w-full max-w-[720px]', dragging ? 'cursor-grabbing' : zoomed && 'cursor-grab')}
      style={{ touchAction: zoomed ? 'none' : 'pan-y' }}
      role="group"
      aria-label="별 지도"
      data-view={`${f1(view.x)} ${f1(view.y)} ${f1(view.w)}`}
      onPointerDown={(e) => {
        skipClick.current = false
        if (e.button !== 0 || (e.pointerType === 'touch' && !zoomed)) return
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, view, moved: false }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d || d.id !== e.pointerId) return
        const dx = e.clientX - d.x
        const dy = e.clientY - d.y
        if (!d.moved) {
          if (Math.hypot(dx, dy) < 5) return
          d.moved = true
          setDragging(true)
          e.currentTarget.setPointerCapture(e.pointerId)
        }
        const r = e.currentTarget.getBoundingClientRect()
        const per = d.view.w / Math.min(r.width, r.height)
        onView(() => clampView({ ...d.view, x: d.view.x - dx * per, y: d.view.y - dy * per }))
      }}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onClickCapture={(e) => {
        if (!skipClick.current) return
        skipClick.current = false
        e.stopPropagation()
      }}
    >
      <defs>
        <radialGradient id="galaxy-core">
          <stop offset="0%" stopColor="rgba(255,244,220,.6)" />
          <stop offset="30%" stopColor="rgba(255,214,160,.2)" />
          <stop offset="60%" stopColor="rgba(91,140,255,.10)" />
          <stop offset="100%" stopColor="rgba(91,140,255,0)" />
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
      {/* the empty sky takes the clicks and drags too */}
      <rect x={-SIZE} y={-SIZE} width={SIZE * 3} height={SIZE * 3} fill="transparent" />
      {DUST.map((p, i) => (
        <circle key={i} className="galaxy-dust" cx={f1(p.x)} cy={f1(p.y)} r={f1(p.d / 2)} fill="#fff" style={{ animationDuration: `${f1(p.dur)}s`, animationDelay: `${f1(p.delay)}s` }} />
      ))}
      {/* rings: the first day (inner), each month (or Monday), the end (edge); names on the right, as in the picture */}
      <g aria-hidden="true" data-testid="galaxy-rings">
        <line x1={f1(C + ringRadius(0) * RMAX)} y1={C} x2={C + RMAX + 4} y2={C} stroke="rgba(255,255,255,.06)" strokeWidth={1 / k} />
        {ringMarks.map((r, i, all) => {
          const rr = ringRadius(r.f) * RMAX
          const past = r.f <= fNow + 1e-9
          const edge = i === 0 || i === all.length - 1
          return (
            <g key={`${r.date}-${i}`}>
              <circle cx={C} cy={C} r={f1(rr)} fill="none" stroke={past ? 'rgba(255,255,255,.09)' : 'rgba(255,255,255,.04)'} strokeWidth={1 / k} strokeDasharray={edge ? undefined : `${3 / k} ${4 / k}`} />
              {r.named && (
                <text x={f1(C + rr)} y={f1(C - 5 / k)} textAnchor="middle" fontSize={10.5 / k} fill={past ? 'rgba(230,236,255,.55)' : 'rgba(230,236,255,.25)'} data-ring={r.date}>
                  {r.label}
                </text>
              )}
            </g>
          )
        })}
      </g>
      {day < g.total && <circle cx={C} cy={C} r={f1(nowR)} fill="none" stroke="rgba(91,140,255,.45)" strokeWidth={1.2 / k} strokeDasharray={`${4 / k} ${4 / k}`} aria-hidden="true" />}
      <circle className="galaxy-core" cx={C} cy={C} r={f1(ringRadius(0) * RMAX * 1.25)} fill="url(#galaxy-core)" aria-hidden="true" />
      {arms.map((a) => (
        <g key={a.t ?? 'none'} aria-hidden="true" data-arm={a.t ?? 'none'}>
          {a.lead && (
            <g data-lead="">
              <path d={a.lead} fill="none" stroke={colorOf(a.t)} strokeOpacity={0.1} strokeWidth={7 / Math.sqrt(k)} strokeLinecap="round" />
              <path d={a.lead} fill="none" stroke={colorOf(a.t)} strokeOpacity={0.45} strokeWidth={1.4 / Math.sqrt(k)} strokeLinecap="round" />
            </g>
          )}
          <g style={{ filter: `drop-shadow(0 0 6px ${colorOf(a.t)})` }}>
            <path d={a.d} fill="none" stroke={colorOf(a.t)} strokeOpacity={0.18} strokeWidth={9 / Math.sqrt(k)} strokeLinecap="round" />
            <path d={a.d} fill="none" stroke={colorOf(a.t)} strokeOpacity={0.9} strokeWidth={2 / Math.sqrt(k)} strokeLinecap="round" />
          </g>
        </g>
      ))}
      {lines.map((l) => {
        const kind = KINDS[l.kind]
        return (
          <path
            key={`${l.kind}|${l.from}|${l.to}|${l.ref ?? ''}`}
            data-kind={l.kind}
            className={l.kind === 'ai' ? 'galaxy-aiflow' : undefined}
            d={curve(g.places.get(l.from)!, g.places.get(l.to)!)}
            fill="none"
            stroke={kind.stroke}
            strokeWidth={(sel && (l.from === sel || l.to === sel) ? kind.width + 1 : kind.width) / Math.sqrt(k)}
            strokeDasharray={kind.dash}
            strokeLinecap="round"
            style={{ filter: kind.glow }}
          />
        )
      })}
      {shown.map((s, i) => {
        const p = g.places.get(s.key)!
        const days = starDays(hoursUntil(s, at))
        const picked = s.key === sel
        const r = starRadius(days, picked)
        const doing = s.status === 'doing' && at >= g.span.end
        // Paused: a fainter star (2026-12-15: no dashed edge — it looked like a virus up close)
        const paused = s.status === 'wait' && !picked
        // nobody turned on in the 사람 chips worked on it: faded, with no letters (the shape of the galaxy stays)
        const dim = !litKeys.has(s.key) && !picked
        const c = colorOf(s.typeId)
        const moons = g.momentsByStar.get(s.key)?.filter((m) => dayOf(m.created_at) <= at).length ?? 0
        return (
          <g
            key={s.key}
            role="button"
            tabIndex={0}
            aria-label={`${s.taskId || '번호 없음'} ${s.name}, 투입 ${days}일 · ${s.people.map((x) => personOf(x.userId).name).join(', ')}`}
            aria-pressed={picked}
            opacity={dim ? 0.15 : undefined}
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
              opacity={picked ? 0.95 : doing ? 0.9 : paused ? 0.3 : 0.6}
              pointerEvents="none"
              style={{ animationDuration: `${doing ? 2.4 : 3.4 + (i % 5) * 0.55}s`, animationDelay: `${-i * 0.7}s` }}
            />
            {days >= 5 && !picked && <circle cx={f1(p.x)} cy={f1(p.y)} r={f1(r * 1.9)} fill="none" stroke="rgba(255,255,255,.13)" strokeWidth={1 / k} pointerEvents="none" />}
            {/* where a click lands: a still circle a little bigger than the star (the halo twinkles) */}
            <circle cx={f1(p.x)} cy={f1(p.y)} r={f1(r + 8)} fill="transparent" />
            <circle
              cx={f1(p.x)}
              cy={f1(p.y)}
              r={f1(r)}
              fill={picked ? '#3D7BFF' : s.repeat ? 'rgba(255,255,255,.08)' : `url(#galaxy-star-${s.typeId ?? 'none'})`}
              stroke={s.repeat ? c : 'none'}
              strokeWidth={2}
              opacity={paused ? 0.5 : undefined}
              style={{ filter: `drop-shadow(0 0 ${doing ? 7 : 4}px ${picked ? '#5B8CFF' : c})` }}
            />
            <circle className="galaxy-ring opacity-0" cx={f1(p.x)} cy={f1(p.y)} r={f1(r + 6)} fill="none" stroke="#fff" strokeWidth={1.5} pointerEvents="none" />
            {Array.from({ length: Math.min(moons, 6) }, (_, j) => {
              // from the lower left: the people's letters sit at the upper right
              const a = (2 * Math.PI) / 3 + (j * 2 * Math.PI) / Math.max(moons, 3)
              return <circle key={j} cx={f1(p.x + (r + 7) * Math.cos(a))} cy={f1(p.y + (r + 7) * Math.sin(a))} r={1.6} fill="rgba(214,222,240,.8)" pointerEvents="none" />
            })}
            {picked && (
              <g pointerEvents="none" data-testid="galaxy-picked">
                <polygon points={starGlyph(p.x, p.y, r * 0.62)} fill="#fff" />
                <circle className="galaxy-sel" cx={f1(p.x)} cy={f1(p.y)} r={f1(r + 7)} fill="none" stroke="#5B8CFF" strokeWidth={2} />
                <circle cx={f1(p.x)} cy={f1(p.y)} r={f1(r + 13)} fill="none" stroke="rgba(91,140,255,.35)" strokeWidth={1} />
                <text x={f1(p.x + r + 16)} y={f1(p.y + 4.5 / k)} fontSize={13 / k} fontWeight={800} fill="#fff" paintOrder="stroke" stroke="rgba(10,17,40,.85)" strokeWidth={4 / k}>
                  {s.taskId || s.name}
                </text>
              </g>
            )}
            {!picked && top.includes(s.key) && (
              <text pointerEvents="none" x={f1(p.x)} y={f1(p.y + r + 14 / k)} textAnchor="middle" fontSize={11 / k} fill="rgba(230,236,255,.75)" paintOrder="stroke" stroke="rgba(10,17,40,.8)" strokeWidth={3 / k}>
                {s.name}
              </text>
            )}
          </g>
        )
      })}
      {/* who worked on it (2026-12-15): up to two first letters in the people's colours (most hours first), then +n —
          one layer over all the stars, so a star next door does not cover them */}
      <g pointerEvents="none">
        {shown.filter((s) => litKeys.has(s.key) || s.key === sel).map((s) => {
          const p = g.places.get(s.key)!
          const r = starRadius(starDays(hoursUntil(s, at)), s.key === sel)
          // a little bigger as you zoom in (1/√k, like the lines), the stars grow fully
          const br = 7.5 / Math.sqrt(k)
          const more = s.people.length - 2
          return (
            <g key={s.key} data-testid="star-people">
              {[...s.people.slice(0, 2).map((x) => personOf(x.userId)), ...(more > 0 ? [{ name: `+${more}`, letter: `+${more}`, color: '#5B6478' }] : [])].map((who, j) => {
                const bx = p.x + r * 0.72 + br * 0.55 + j * br * 1.7
                const by = p.y - r * 0.72 - br * 0.55
                return (
                  <g key={j} data-person={who.name}>
                    <circle cx={f1(bx)} cy={f1(by)} r={f1(br)} fill={who.color} stroke="#0a1128" strokeWidth={br * 0.2} />
                    <text x={f1(bx)} y={f1(by)} textAnchor="middle" dominantBaseline="central" fontSize={br * (who.letter.length > 1 ? 1.05 : 1.3)} fontWeight={800} fill="#fff">
                      {who.letter}
                    </text>
                  </g>
                )
              })}
            </g>
          )
        })}
      </g>
    </svg>
  )
}

/** a star someone turned on in the 사람 chips worked on (all stars when nobody is off) */
const isLit = (s: GalaxyStar, off: Set<string>) => !off.size || s.people.some((p) => !off.has(p.userId))

/** a star's radius (stage px): by days put in, the picked one at least 13, a star with no hours yet smaller */
const starRadius = (days: number, picked: boolean) => (picked ? Math.max(13, 4.5 + 2.5 * Math.sqrt(days)) : 4.5 + 2.5 * Math.sqrt(days)) * (days ? 1 : 0.7)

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
  onChanged,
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
  onChanged: () => void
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
            <MomentItem key={m.id} m={m} urls={urls} nameOf={nameOf} canEdit={canEdit(m)} onEdit={() => onWrite(m)} onDelete={() => onDelete(m)} onRemoveAiTag={(t) => onRemoveAiTag(m, t)} onPickTaskId={onPickTaskId} onChanged={onChanged} />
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
