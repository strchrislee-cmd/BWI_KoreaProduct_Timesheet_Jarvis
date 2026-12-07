import { GripVertical, Pause, Play, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router'
import { Card, ErrorNote, Loading, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { GANTT_NAME_WIDTH } from '../../data/preferences'
import { usePreferences } from '../../data/usePreferences'
import { GANTT_SCALES, ganttBuckets, ganttLabels, ganttLinks, ganttLoadFrom, ganttRows, ganttRuns, ganttSlots, ganttSteps, isGanttScale, keptGanttOrder, orderGanttRows, type GanttBucket, type GanttLabel, type GanttLink, type GanttScale, type GanttWork } from '../../domain/gantt'
import { peopleByLevel } from '../../domain/org'
import { roleLabel } from '../../domain/roles'
import { addDays } from '../../domain/time'
import { useAsync } from '../../lib/hooks'
import { moveItem } from '../../lib/ordering'
import { useDragReorder } from '../../lib/useDragReorder'
import { categoryColor } from './colors'
import { Planner } from './GanttPlanner'
import { displayName } from './projectUi'
import { useTimesheets } from './TimesheetsLayout'

/** a bucket's width in px */
const COL_W: Record<GanttScale, number> = { '30m': 30, '1h': 30, '2h': 34, '4h': 44, day: 34, week: 64, month: 84 }
const ROW_H = 34
const HEAD_H = 46
/** the space above and below a bar in its row */
const BAR_PAD = 5
/** the flow lines: their rounded corners, and how far off a bucket's end they turn (px) */
const LINK_R = 5
const LINK_GAP = 11
/** the period buttons: how many days back from the date above */
const PERIODS = [
  { label: '1주', days: 7 },
  { label: '2주', days: 14 },
  { label: '1달', days: 30 },
  { label: '3달', days: 90 },
  { label: '6달', days: 180 },
  { label: '1년', days: 365 },
]
const DEFAULT_DAYS = 14
/** the animation: seconds between two steps */
const SPEEDS = [
  { value: 200, label: '0.2초' },
  { value: 500, label: '0.5초' },
  { value: 1000, label: '1초' },
  { value: 2000, label: '2초' },
]
const hoursText = (h: number) => `${Math.round(h * 10) / 10}h`
/** keeps a label readable where a line runs under it */
const HALO = '0 0 2px #fff, 0 0 3px #fff'
const TAB = 'flex items-center gap-1 rounded-chip px-3 py-1 text-sm font-semibold'
const CHIP = 'rounded-chip px-2 py-0.5 text-xs font-semibold'

/** stretches of buckets next to each other for which `pick` gives the same value (the header groups, the weekends) */
function spans<T>(buckets: GanttBucket[], pick: (b: GanttBucket) => T): { start: number; len: number; value: T }[] {
  const out: { start: number; len: number; value: T }[] = []
  buckets.forEach((b, i) => {
    const last = out[out.length - 1]
    if (last && last.value === pick(b)) last.len++
    else out.push({ start: i, len: 1, value: pick(b) })
  })
  return out
}

/**
 * Rows slide to their new place (a drag, another order) instead of jumping; the lines are drawn from the same
 * positions, so they follow every frame. Without motion (reduced motion) they jump.
 */
function useSlidingRows(keys: string[]) {
  const sig = keys.join('\n')
  const target = useMemo(() => new Map((sig ? sig.split('\n') : []).map((k, i) => [k, i * ROW_H])), [sig])
  const [shown, setShown] = useState(target)
  const now = useRef(target)
  useEffect(() => {
    const from = now.current
    const moving = [...target].some(([k, y]) => from.has(k) && from.get(k) !== y)
    if (!moving || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      now.current = target
      setShown(target)
      return
    }
    const t0 = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 320)
      const e = 1 - (1 - p) ** 3
      const next = new Map([...target].map(([k, y]) => [k, (from.get(k) ?? y) + (y - (from.get(k) ?? y)) * e] as const))
      now.current = next
      setShown(next)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target])
  return (key: string) => shown.get(key) ?? target.get(key) ?? 0
}

const r1 = (n: number) => Math.round(n * 10) / 10

/** a line through the points with rounded corners (at most `r`, less where a side is short) */
function roundedPath(pts: [number, number][], r: number) {
  const p = (x: number, y: number) => `${r1(x)} ${r1(y)}`
  let d = `M${p(...pts[0])}`
  for (let k = 1; k < pts.length - 1; k++) {
    const [c, a, b] = [pts[k], pts[k - 1], pts[k + 1]]
    // a point on the side from the corner towards `to`, at most r (or half the side) away
    const near = (to: [number, number]) => {
      const len = Math.hypot(to[0] - c[0], to[1] - c[1])
      const t = len ? Math.min(r, len / 2) / len : 0
      return [c[0] + (to[0] - c[0]) * t, c[1] + (to[1] - c[1]) * t] as const
    }
    d += ` L${p(...near(a))} Q${p(...c)} ${p(...near(b))}`
  }
  return `${d} L${p(...pts[pts.length - 1])}`
}

/**
 * A flow line, like a link on a Gantt chart (2026-12-07: rounded corners, a few px off the bucket's end):
 * out of the right end of the record, a rounded corner, down (or up), then
 *  - a later bucket with room: a rounded corner into the left end of the next record (→);
 *  - the next bucket: onto the next record's edge (↓ / ↑).
 * Inside one bucket (a day, an hour …) the labels fill the right side, so the line goes out of the left end and
 * back into the left end of the next record (→), like a start-to-start link (in the chart's first bucket: the right
 * ends). When a record goes on into the bucket where the line turns, the line leaves from (or lands on) its edge.
 */
function linkPath(l: GanttLink, y: (key: string) => number, colW: number, shown: (key: string, i: number) => boolean) {
  const { from: a, to: b } = l
  const [ya, yb] = [y(a.key), y(b.key)]
  const s = yb >= ya ? 1 : -1
  const [y1, y2] = [ya + ROW_H / 2, yb + ROW_H / 2]
  // the side of a bar (row top `top`) that faces down (d > 0) or up
  const side = (top: number, d: number) => (d > 0 ? top + ROW_H - BAR_PAD : top + BAR_PAD)
  const left = b.i === a.i && a.i > 0
  const xe = left ? a.i * colW + 1 : (a.i + 1) * colW - 1
  const xv = xe + (left ? -LINK_GAP : LINK_GAP)
  const turn = left ? a.i - 1 : a.i + 1
  const pts: [number, number][] = shown(a.key, turn) ? [[xv, side(ya, s)]] : [[xe, y1], [xv, y1]]
  if (b.i > a.i + 1) pts.push([xv, y2], [b.i * colW + 1, y2])
  else if (shown(b.key, turn)) pts.push([xv, side(yb, -s)])
  else pts.push([xv, y2], [xe, y2])
  return roundedPath(pts, LINK_R)
}

/** the card shown over a label: everything it holds, whether or not the label had room for it */
function LabelCard({ tip, buckets, workText }: { tip: { name: string; color: string; label: GanttLabel; rect: DOMRect }; buckets: GanttBucket[]; workText: (w: GanttWork) => string }) {
  const { name, color, label: l, rect } = tip
  const [a, b] = [buckets[l.start], buckets[l.start + l.len - 1]]
  const below = rect.bottom + 220 < window.innerHeight
  // on <body>: inside a glass card (backdrop-filter) `fixed` would be relative to the card, not the screen
  return createPortal(
    <div
      role="tooltip"
      data-testid="gantt-card"
      className="glass-strong pointer-events-none fixed z-50 w-72 rounded-menu p-3 text-xs shadow-lg"
      style={{ left: Math.max(8, Math.min(rect.left, window.innerWidth - 296)), ...(below ? { top: rect.bottom + 6 } : { bottom: window.innerHeight - rect.top + 6 }) }}
    >
      <div className="flex items-center gap-1.5 font-semibold">
        <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <span>{hoursText(l.hours)}</span>
      </div>
      <p className="mt-0.5 text-muted">{l.len > 1 ? `${a.title} – ${b.title}` : a.title}</p>
      <ul className="mt-2 space-y-0.5">
        {l.works.map((w) => (
          <li key={`${w.work_type_id}|${w.task}`} className="flex gap-2">
            <span className="min-w-0 flex-1 break-words">{workText(w)}</span>
            <span className="shrink-0 text-muted">{hoursText(w.hours)}</span>
          </li>
        ))}
      </ul>
    </div>,
    document.body,
  )
}

/**
 * Projects → Gantt (2026-12-06; named Gantt Chart until the same day). History: the Daily Log of the person above as bars — one row per project
 * (drag a row's handle to move it up or down; your order is kept), time along the top by 1 · 2 · 4 hours, day,
 * week or month, from the start day you choose to the date above. 재생 lets the records flow from the start of
 * the period to the latest one, a step every 0.2–2 seconds. Planner (0037): the team's plan events (GanttPlanner.tsx).
 */
export function GanttChart() {
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'planner' ? 'planner' : 'history'
  const setView = (v: 'planner' | 'history') => {
    const q = new URLSearchParams(params)
    if (v === 'history') q.delete('view')
    else q.set('view', v)
    setParams(q, { replace: true })
  }
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Gantt" className="flex flex-wrap items-center gap-1">
        {(['planner', 'history'] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} data-tab={v} className={cx(TAB, view === v ? 'bg-primary text-white' : 'bg-white/70 text-muted hover:bg-white')} onClick={() => setView(v)}>
            {v === 'planner' ? 'Planner' : 'History'}
          </button>
        ))}
      </div>
      {view === 'planner' ? (
        <Planner />
      ) : (
        <History />
      )}
    </div>
  )
}

function History() {
  const { store } = useStore()
  const user = useUser()
  const { date: to, engineer, projects, nonwork, workTypes, profiles, visible } = useTimesheets()
  const { prefs, update, error: prefsError } = usePreferences()
  const [params, setParams] = useSearchParams()
  // 사람 (2026-12-07): L1–L3 pick someone whose time they may read (the Org Chart's level rules, as the Team window);
  // admins keep the Engineer picker above
  const groups = useMemo(() => (user.role === 'admin' ? [] : peopleByLevel(profiles, visible, user.id)), [profiles, visible, user.id, user.role])
  const who = params.get('who')
  const person = (who && groups.flatMap((g) => g.people).find((p) => p.id === who)) || engineer
  const setWho = (id: string) => {
    const q = new URLSearchParams(params)
    if (id === user.id) q.delete('who')
    else q.set('who', id)
    setParams(q, { replace: true })
  }
  const scale: GanttScale = isGanttScale(params.get('scale')) ? (params.get('scale') as GanttScale) : 'day'
  const from = /^\d{4}-\d\d-\d\d$/.test(params.get('from') ?? '') ? params.get('from')! : addDays(to, -(DEFAULT_DAYS - 1))
  const set = (key: string, value: string) => {
    const q = new URLSearchParams(params)
    q.set(key, value)
    setParams(q, { replace: true })
  }
  const [speed, setSpeed] = useState(500)
  // the animation: null = the whole chart; otherwise the bucket the playhead is on (−1: before the first step)
  const [pos, setPos] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  // the project name column: drag the line after it (saved for you); double-click: the default for the screen
  const nameWidth = (w: number | null) =>
    Math.round(Math.max(GANTT_NAME_WIDTH.min, Math.min(GANTT_NAME_WIDTH.max, window.innerWidth - 96, w ?? (window.innerWidth < 768 ? 124 : 230))))
  const [nameW, setNameW] = useState(() => nameWidth(prefs.ganttNameWidth))
  useEffect(() => setNameW(nameWidth(prefs.ganttNameWidth)), [prefs.ganttNameWidth])
  const saveNameW = (w: number | null) => void update((p) => ({ ...p, ganttNameWidth: w }))
  function resizeStart(e: ReactPointerEvent<HTMLDivElement>) {
    e.preventDefault()
    const [x0, w0] = [e.clientX, nameW]
    let w = w0
    const move = (ev: PointerEvent) => setNameW((w = nameWidth(w0 + ev.clientX - x0)))
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (w !== w0) saveNameW(w)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const loadFrom = ganttLoadFrom(scale, from)
  const q = useAsync(() => (from > to ? Promise.resolve([]) : store.listSlots(person.id, loadFrom, to)), [store, person.id, loadFrom, to])
  const nonworkNames = useMemo(() => nonwork.map((n) => n.name), [nonwork])
  const { buckets, rows, steps } = useMemo(() => {
    const work = ganttSlots(q.data ?? [], nonworkNames)
    const b = ganttBuckets(scale, from, to, work)
    const r = orderGanttRows(ganttRows(work, b), prefs.ganttOrder)
    return { buckets: b, rows: r, steps: ganttSteps(r) }
  }, [q.data, nonworkNames, scale, from, to, prefs.ganttOrder])

  // another period, scale or person: the animation starts over
  useEffect(() => {
    setPlaying(false)
    setPos(null)
  }, [scale, from, to, person.id])

  // one step at a time, over the buckets that have a record, up to the latest one
  useEffect(() => {
    if (!playing) return
    const next = steps.find((s) => s > (pos ?? -1))
    if (next === undefined) return setPlaying(false)
    const t = window.setTimeout(() => setPos(next), speed)
    return () => window.clearTimeout(t)
  }, [playing, pos, speed, steps])

  const colW = COL_W[scale]
  const width = buckets.length * colW
  const scroller = useRef<HTMLDivElement>(null)
  // the playhead stays in view
  useEffect(() => {
    const el = scroller.current
    if (!el || pos === null || pos < 0) return
    el.scrollLeft = Math.max(0, pos * colW + colW / 2 - (el.clientWidth - nameW) / 2)
  }, [pos, colW, nameW])

  const body = useRef<HTMLDivElement>(null)
  const keys = rows.map((r) => r.key)
  const drag = useDragReorder(body, (_, a, b) => void update((p) => ({ ...p, ganttOrder: keptGanttOrder(moveItem(keys, a, b), p.ganttOrder) })))

  const y = useSlidingRows(keys)
  const [tip, setTip] = useState<{ name: string; color: string; label: GanttLabel; rect: DOMRect } | null>(null)
  const typeName = useMemo(() => new Map(workTypes.map((t) => [t.id, t.name])), [workTypes])
  const workText = (w: GanttWork) => [w.work_type_id ? typeName.get(w.work_type_id) : '', w.task].filter(Boolean).join(' · ') || '(Task 없음)'
  const links = useMemo(() => ganttLinks(rows, pos), [rows, pos])
  // a record in a bucket, as far as the chart shows (the animation shows up to its bucket)
  const shown = useMemo(() => {
    const cells = new Map(rows.map((r) => [r.key, r.cells]))
    return (key: string, i: number) => (pos === null || i <= pos) && !!cells.get(key)?.has(i)
  }, [rows, pos])

  const byId = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects])
  const chip = (r: { group_project_id: string | null; label: string }) => {
    const gp = r.group_project_id ? byId.get(r.group_project_id) : undefined
    return { name: gp ? displayName(gp) : r.label || '(Project 없음)', color: categoryColor('work', gp, prefs) }
  }
  const full = GANTT_SCALES.find((s) => s.id === scale)!.full
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1
  const total = rows.reduce((n, r) => n + r.hours, 0)
  const play = () => {
    if (!steps.length) return
    if (pos === null || pos >= steps[steps.length - 1]) setPos(-1)
    setPlaying(true)
  }
  const at = pos !== null && pos >= 0 ? buckets[pos] : undefined
  const active = at ? rows.filter((r) => r.cells.has(pos!)) : []

  return (
    <Card title={person.id === user.id ? 'History' : `History — ${person.name}`}>
      <p className="mb-3 text-xs text-muted">Daily Log에 기록한 업무를 프로젝트별 막대로 봅니다. 가로는 시간, 세로는 프로젝트입니다(점심 · 휴식 같은 Non-Work는 빼고). 막대에는 시간과 Type · Task, 선은 시간 순서로 다음에 한 프로젝트로 이어집니다. 줄 앞의 손잡이를 끌면 프로젝트 순서가 바뀌고, 그 순서는 저장됩니다.{groups.length > 0 && ' 사람: 조직도에서 내 아래의 낮은 등급 팀원(L3는 L2 · L1, L2는 L1)과 열람을 승인받은 사람의 History도 봅니다.'}</p>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" data-testid="gantt-controls">
        {groups.length > 0 && (
          <label className="flex items-center gap-1">
            <span className="mr-1 font-semibold">사람</span>
            <select aria-label="Gantt person" className="field !h-8 !w-auto !py-0 text-sm" value={person.id} onChange={(e) => setWho(e.target.value)}>
              <option value={user.id}>나 · {user.name}</option>
              {groups.map((g) => (
                <optgroup key={g.role} label={roleLabel(g.role)}>
                  {g.people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 font-semibold">기간</span>
          <input type="date" aria-label="Gantt start date" className="field !h-8 !w-auto !py-0 text-sm" value={from} max={to} onChange={(e) => e.target.value && set('from', e.target.value)} />
          <span className="text-muted" data-testid="gantt-period">
            ~ {to} · {days > 0 ? `${days}일` : '시작일이 끝 날짜보다 늦습니다'}
          </span>
          {PERIODS.map((p) => (
            <button key={p.days} type="button" className={cx(CHIP, days === p.days ? 'bg-primary text-white' : 'bg-black/5 text-muted hover:bg-black/10')} aria-pressed={days === p.days} onClick={() => set('from', addDays(to, -(p.days - 1)))}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="시간 단위">
          <span className="mr-1 font-semibold">단위</span>
          {GANTT_SCALES.map((s) => (
            <button key={s.id} type="button" data-scale={s.id} className={cx(CHIP, scale === s.id ? 'bg-primary text-white' : 'bg-black/5 text-muted hover:bg-black/10')} aria-pressed={scale === s.id} onClick={() => set('scale', s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 font-semibold">애니메이션</span>
          <button type="button" className={cx(CHIP, 'inline-flex items-center gap-1 bg-primary text-white disabled:opacity-40')} disabled={!steps.length} onClick={playing ? () => setPlaying(false) : play}>
            {playing ? <Pause size={12} /> : <Play size={12} />} {playing ? '일시정지' : pos !== null && pos < (steps[steps.length - 1] ?? 0) ? '이어서 재생' : '재생'}
          </button>
          <button type="button" className={cx(CHIP, 'inline-flex items-center gap-1 bg-black/5 text-muted hover:bg-black/10 disabled:opacity-40')} disabled={pos === null} onClick={() => (setPlaying(false), setPos(null))}>
            <RotateCcw size={12} /> 전체 보기
          </button>
          <label className="flex items-center gap-1 text-xs text-muted">
            간격
            <select aria-label="재생 간격" className="field !h-7 !w-auto !py-0 text-xs" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
              {SPEEDS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <ErrorNote error={q.error ?? prefsError} />
      {pos !== null && (
        <p className="mb-2 rounded-control bg-primary/10 px-2 py-1 text-xs" role="status" data-testid="gantt-now">
          {at ? (
            <>
              <b>{at.title}</b> · {active.map((r) => `${chip(r).name} ${hoursText(r.cells.get(pos)!)}`).join(' · ')}
            </>
          ) : (
            '기간의 처음부터 재생합니다…'
          )}
        </p>
      )}
      {!q.data ? (
        !q.error && <Loading />
      ) : !rows.length ? (
        <p className="text-sm text-muted" data-testid="gantt-empty">
          이 기간에 업무 기록이 없습니다. 기간을 넓히거나 위의 날짜를 바꿔 보세요.
        </p>
      ) : (
        <div ref={scroller} className="overflow-x-auto rounded-control bg-white/80" data-testid="gantt" data-scale={scale} data-buckets={buckets.length} data-pos={pos ?? ''}>
          <div ref={body} className="relative" style={{ width: nameW + width }}>
            {/* the line after the names, over the whole height (sticks while the chart scrolls sideways) */}
            <div className="sticky left-0 z-30 h-0" style={{ width: nameW }}>
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Project column width"
                aria-valuemin={GANTT_NAME_WIDTH.min}
                aria-valuemax={GANTT_NAME_WIDTH.max}
                aria-valuenow={nameW}
                tabIndex={0}
                title="끌어서 이름 칸 너비 바꾸기 · 더블클릭: 처음 너비"
                data-testid="gantt-name-resize"
                className="group absolute -right-1 top-0 flex w-2 cursor-col-resize touch-none justify-center outline-none"
                style={{ height: HEAD_H + rows.length * ROW_H }}
                onPointerDown={resizeStart}
                onDoubleClick={() => {
                  setNameW(nameWidth(null))
                  saveNameW(null)
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                  e.preventDefault()
                  const w = nameWidth(nameW + (e.key === 'ArrowRight' ? 20 : -20))
                  setNameW(w)
                  saveNameW(w)
                }}
              >
                <span aria-hidden className="h-full w-px bg-black/10 transition-colors group-hover:w-0.5 group-hover:bg-primary/60 group-focus-visible:w-0.5 group-focus-visible:bg-primary group-active:w-0.5 group-active:bg-primary" />
              </div>
            </div>
            {/* behind the rows: weekends, the lines between the header groups, the playhead */}
            <div aria-hidden className="pointer-events-none absolute bottom-0" style={{ left: nameW, top: HEAD_H, width }}>
              {spans(buckets, (b) => b.weekend).map((s) => s.value && <div key={`w${s.start}`} className="absolute inset-y-0 bg-black/[0.04]" style={{ left: s.start * colW, width: s.len * colW }} />)}
              {spans(buckets, (b) => b.group).map((g) => g.start > 0 && <div key={`g${g.start}`} className="absolute inset-y-0 w-px bg-black/20" style={{ left: g.start * colW }} />)}
              {at && <div data-testid="gantt-playhead" className="absolute inset-y-0 border-x border-primary bg-primary/15" style={{ left: pos! * colW, width: colW }} />}
            </div>
            <div className="flex border-b border-black/10 text-xs" style={{ height: HEAD_H }}>
              <div className="sticky left-0 z-20 flex shrink-0 items-end justify-between gap-1 bg-white px-2 pb-1 font-semibold" style={{ width: nameW }}>
                <span>Project {rows.length}</span>
                <span className="text-muted" data-testid="gantt-total">
                  {hoursText(total)}
                </span>
              </div>
              <div className="relative shrink-0" style={{ width }}>
                {spans(buckets, (b) => b.group).map((g) => (
                  <div key={g.start} className="absolute top-0 flex h-5 items-center overflow-hidden whitespace-nowrap border-l border-black/20 px-1 font-semibold" style={{ left: g.start * colW, width: g.len * colW }} data-testid="gantt-group">
                    {g.value}
                  </div>
                ))}
                {buckets.map((b, i) => (
                  <div key={i} title={b.title} data-testid="gantt-head" className={cx('absolute top-5 flex h-[26px] flex-col items-center justify-center leading-none', i === pos ? 'bg-primary font-bold text-white' : b.weekend ? 'text-[#D92D20]' : 'text-muted')} style={{ left: i * colW, width: colW }}>
                    <span>{b.label}</span>
                    {b.sub && <span className="text-[9px]">{b.sub}</span>}
                  </div>
                ))}
              </div>
            </div>
            <div className="relative" style={{ height: rows.length * ROW_H }} data-testid="gantt-rows">
              {rows.map((r, i) => {
                const { name, color } = chip(r)
                const d = drag.state
                const on = pos !== null && r.cells.has(pos)
                return (
                  <div key={r.key} className={cx('absolute inset-x-0 flex border-b border-black/5', d?.from === i && 'opacity-50')} style={{ top: y(r.key), height: ROW_H }} data-testid="gantt-row" data-key={r.key} data-name={name}>
                    <div data-reorder="gantt" className={cx('sticky left-0 z-10 flex shrink-0 items-center gap-1 bg-white pr-2 text-sm', d && d.over === i && d.from !== i && 'shadow-[inset_0_0_0_2px_var(--color-primary)]')} style={{ width: nameW }}>
                      <button type="button" aria-label={`Move ${name}`} title="끌어서 위아래로 옮기기" className="cursor-grab touch-none rounded-chip p-1 text-muted hover:bg-black/5" {...drag.bind('gantt', i)}>
                        <GripVertical size={14} />
                      </button>
                      <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
                      <span className={cx('min-w-0 flex-1 truncate', on ? 'font-bold text-primary' : 'font-medium')} title={name}>
                        {name}
                      </span>
                      <span className="shrink-0 text-xs text-muted">{hoursText(r.hours)}</span>
                    </div>
                    <div
                      className="relative shrink-0"
                      style={{ width, backgroundImage: `repeating-linear-gradient(to right, transparent 0, transparent ${colW - 1}px, rgba(0,0,0,0.06) ${colW - 1}px, rgba(0,0,0,0.06) ${colW}px)` }}
                    >
                      {ganttRuns(r, buckets, pos).map((run) => (
                        <div key={run.start} data-testid="gantt-bar" data-start={run.start} data-len={run.len} className="absolute flex overflow-hidden rounded-[5px] shadow-sm" style={{ left: run.start * colW + 1, width: run.len * colW - 2, top: BAR_PAD, height: ROW_H - BAR_PAD * 2 }}>
                          {Array.from({ length: run.len }, (_, k) => {
                            const h = r.cells.get(run.start + k)!
                            return (
                              <div
                                key={k}
                                data-testid="gantt-cell"
                                data-i={run.start + k}
                                data-hours={h}
                                title={`${name} · ${buckets[run.start + k].title} · ${hoursText(h)}`}
                                className="min-w-0 flex-1"
                                style={{ background: `color-mix(in srgb, ${color} ${Math.round(35 + 65 * Math.min(1, h / full))}%, white)` }}
                              />
                            )
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })}
              {/* the flow in time order: over the bars, under the labels; drawn from the rows' (sliding) places */}
              <svg aria-hidden className="pointer-events-none absolute top-0 overflow-visible" style={{ left: nameW, width, height: rows.length * ROW_H }} data-testid="gantt-links">
                <defs>
                  <marker id="gantt-flow-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto">
                    <path d="M0 0.5 L8 4 L0 7.5 z" fill="var(--color-primary)" fillOpacity={0.75} />
                  </marker>
                </defs>
                {links.map((l) => (
                  <path
                    key={`${l.from.key}:${l.from.i}>${l.to.key}:${l.to.i}`}
                    data-testid="gantt-link"
                    data-from={`${l.from.key}:${l.from.i}`}
                    data-to={`${l.to.key}:${l.to.i}`}
                    d={linkPath(l, y, colW, shown)}
                    fill="none"
                    stroke="var(--color-primary)"
                    strokeOpacity={0.5}
                    strokeWidth={1.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    markerEnd="url(#gantt-flow-arrow)"
                  />
                ))}
              </svg>
              {/* the labels: hours and Type · Task; cut where the row's next record begins, whole when nothing comes after
                  (past the chart's end too: the box scrolls to it) */}
              <div className="pointer-events-none absolute top-0" style={{ left: nameW, width, height: rows.length * ROW_H }}>
                {rows.flatMap((r) => {
                  const { name, color } = chip(r)
                  return ganttLabels(r, buckets, pos).map((l) => {
                    const cut = l.room !== null
                    const text = `${hoursText(l.hours)} ${workText(l.works[0])}${l.works.length > 1 ? ` 외 ${l.works.length - 1}` : ''}`
                    return (
                      <div
                        key={`${r.key}:${l.start}`}
                        data-testid="gantt-label"
                        data-key={r.key}
                        data-start={l.start}
                        data-room={l.room ?? ''}
                        className={cx('pointer-events-auto absolute flex cursor-default items-center whitespace-nowrap text-[11px] font-semibold leading-none text-ink', cut ? 'overflow-hidden px-1' : 'px-1.5')}
                        style={{ left: l.start * colW + 1, top: y(r.key) + BAR_PAD, height: ROW_H - BAR_PAD * 2, maxWidth: cut ? l.room! * colW - 2 : undefined, textShadow: HALO }}
                        onMouseEnter={(e) => setTip({ name, color, label: l, rect: e.currentTarget.getBoundingClientRect() })}
                        onMouseLeave={() => setTip(null)}
                      >
                        <span className={cx(cut && 'min-w-0 truncate')}>{text}</span>
                      </div>
                    )
                  })
                })}
              </div>
            </div>
          </div>
        </div>
      )}
      {tip && <LabelCard tip={tip} buckets={buckets} workText={workText} />}
    </Card>
  )
}
