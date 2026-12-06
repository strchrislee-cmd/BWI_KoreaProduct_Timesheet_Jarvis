import { GripVertical, Pause, Play, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Card, ErrorNote, Loading, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { usePreferences } from '../../data/usePreferences'
import { GANTT_SCALES, ganttBuckets, ganttLoadFrom, ganttRows, ganttRuns, ganttSlots, ganttSteps, isGanttScale, keptGanttOrder, orderGanttRows, type GanttBucket, type GanttScale } from '../../domain/gantt'
import { addDays } from '../../domain/time'
import { useAsync } from '../../lib/hooks'
import { moveItem } from '../../lib/ordering'
import { useDragReorder } from '../../lib/useDragReorder'
import { categoryColor } from './colors'
import { displayName } from './projectUi'
import { useTimesheets } from './TimesheetsLayout'

/** a bucket's width in px */
const COL_W: Record<GanttScale, number> = { '1h': 30, '2h': 34, '4h': 44, day: 34, week: 64, month: 84 }
const ROW_H = 34
const HEAD_H = 46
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
 * Projects → Gantt Chart (2026-12-06). History: the Daily Log of the person above as bars — one row per project
 * (drag a row's handle to move it up or down; your order is kept), time along the top by 1 · 2 · 4 hours, day,
 * week or month, from the start day you choose to the date above. 재생 lets the records flow from the start of
 * the period to the latest one, a step every 0.2–2 seconds. Planner comes later.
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
      <div role="tablist" aria-label="Gantt Chart" className="flex flex-wrap items-center gap-1">
        {(['planner', 'history'] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={view === v} data-tab={v} className={cx(TAB, view === v ? 'bg-primary text-white' : 'bg-white/70 text-muted hover:bg-white')} onClick={() => setView(v)}>
            {v === 'planner' ? 'Planner' : 'History'}
            {v === 'planner' && <span className={cx('rounded-full px-1.5 text-[10px] font-bold', view === v ? 'bg-white/30' : 'bg-black/10')}>준비 중</span>}
          </button>
        ))}
      </div>
      {view === 'planner' ? (
        <Card title="Planner">
          <p className="text-sm text-muted" data-testid="gantt-planner">
            준비 중입니다. 프로젝트마다 계획 막대(이름 · 시작일 · 종료일)를 넣고, History의 실제 기록과 나란히 비교하는 화면을 만들 예정입니다. 지금은 <b>History</b>에서 실제 업무 흐름을 볼 수 있습니다.
          </p>
        </Card>
      ) : (
        <History />
      )}
    </div>
  )
}

function History() {
  const { store } = useStore()
  const user = useUser()
  const { date: to, engineer, projects, nonwork } = useTimesheets()
  const { prefs, update, error: prefsError } = usePreferences()
  const [params, setParams] = useSearchParams()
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
  const [nameW] = useState(() => (window.innerWidth < 768 ? 124 : 230))

  const loadFrom = ganttLoadFrom(scale, from)
  const q = useAsync(() => (from > to ? Promise.resolve([]) : store.listSlots(engineer.id, loadFrom, to)), [store, engineer.id, loadFrom, to])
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
  }, [scale, from, to, engineer.id])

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
    <Card title={engineer.id === user.id ? 'History' : `History — ${engineer.name}`}>
      <p className="mb-3 text-xs text-muted">Daily Log에 기록한 업무를 프로젝트별 막대로 봅니다. 가로는 시간, 세로는 프로젝트입니다(점심 · 휴식 같은 Non-Work는 빼고). 줄 앞의 손잡이를 끌면 프로젝트 순서가 바뀌고, 그 순서는 저장됩니다.</p>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" data-testid="gantt-controls">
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
            {rows.map((r, i) => {
              const { name, color } = chip(r)
              const d = drag.state
              const on = pos !== null && r.cells.has(pos)
              return (
                <div key={r.key} className={cx('flex border-b border-black/5', d?.from === i && 'opacity-50')} style={{ height: ROW_H }} data-testid="gantt-row" data-key={r.key} data-name={name}>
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
                      <div key={run.start} data-testid="gantt-bar" data-start={run.start} data-len={run.len} className="absolute flex overflow-hidden rounded-[5px] shadow-sm" style={{ left: run.start * colW + 1, width: run.len * colW - 2, top: 5, height: ROW_H - 10 }}>
                        {Array.from({ length: run.len }, (_, k) => {
                          const h = r.cells.get(run.start + k)!
                          return (
                            <div
                              key={k}
                              data-testid="gantt-cell"
                              data-i={run.start + k}
                              data-hours={h}
                              title={`${name} · ${buckets[run.start + k].title} · ${hoursText(h)}`}
                              className="flex min-w-0 flex-1 items-center justify-center overflow-hidden text-[10px] font-semibold text-ink"
                              style={{ background: `color-mix(in srgb, ${color} ${Math.round(35 + 65 * Math.min(1, h / full))}%, white)` }}
                            >
                              {colW >= 34 && hoursText(h).replace('h', '')}
                            </div>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </Card>
  )
}
