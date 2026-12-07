import { Plus, Star } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Button, Card, ErrorNote, Loading, Modal, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { ganttBuckets, type GanttBucket, type GanttScale } from '../../domain/gantt'
import { orgRows } from '../../domain/org'
import { PLAN_NOTE_MAX, PLAN_TITLE_MAX, canEditPlan, dayX, isForMe, planProblem, planRange, planWhen, plansIn, sortPlans, type PlanEvent, type PlanEventInput } from '../../domain/planner'
import { isSelectable } from '../../domain/projects'
import { addDays, todayLocal } from '../../domain/time'
import type { GroupProject, Profile } from '../../domain/types'
import { PlanMark, usePlanColor, usePlanEvents } from './planUi'
import { displayName } from './projectUi'
import { useTimesheets } from './TimesheetsLayout'

/** the Planner's scales (big milestones: days, weeks, months) and a bucket's width in px */
const SCALES: { id: Extract<GanttScale, 'day' | 'week' | 'month'>; label: string; w: number }[] = [
  { id: 'day', label: '일', w: 30 },
  { id: 'week', label: '주', w: 56 },
  { id: 'month', label: '월', w: 84 },
]
/** how long the chart is, from its start day */
const SPANS = [
  { label: '1달', days: 30 },
  { label: '3달', days: 90 },
  { label: '6달', days: 180 },
  { label: '1년', days: 365 },
]
const DEFAULT_DAYS = 90
/** the chart starts this many days before the date above */
const DEFAULT_BACK = 14
const ROW_H = 38
const HEAD_H = 46
const CHIP = 'rounded-chip px-2 py-0.5 text-xs font-semibold'
const isDay = (v: string | null): v is string => /^\d{4}-\d\d-\d\d$/.test(v ?? '')

/** stretches of buckets next to each other with the same header group */
function groups(buckets: GanttBucket[]): { start: number; len: number; value: string }[] {
  const out: { start: number; len: number; value: string }[] = []
  buckets.forEach((b, i) => {
    const last = out[out.length - 1]
    if (last && last.value === b.group) last.len++
    else out.push({ start: i, len: 1, value: b.group })
  })
  return out
}

/** who an event is for, said short: 팀 전체, or the names */
function forWhom(e: Pick<PlanEvent, 'assignees'>, people: Profile[]): string {
  if (!e.assignees.length) return '팀 전체'
  return e.assignees.map((id) => people.find((p) => p.id === id)?.name ?? '(알 수 없음)').join(', ')
}

/**
 * Projects → Gantt → Planner (2026-12-06, 0037): the team's plan events — big milestones such as the head
 * office's Wrike schedule — one row each, as a bar (from a day to a day) or a ◆ milestone, along days, weeks or
 * months, with today's line. Everyone adds them; the one who added it, admins and L3s change or delete them.
 * ★ 중요 ones and milestones also show on Home (다가오는 일정); the Daily Log shows yours quietly at its right edge.
 */
export function Planner() {
  const user = useUser()
  const { date, profiles, projects } = useTimesheets()
  const [params, setParams] = useSearchParams()
  const scale = SCALES.find((s) => s.id === params.get('pscale')) ?? SCALES[1]
  const from = isDay(params.get('pfrom')) ? params.get('pfrom')! : addDays(date, -DEFAULT_BACK)
  const days = SPANS.some((s) => String(s.days) === params.get('pdays')) ? Number(params.get('pdays')) : DEFAULT_DAYS
  const to = addDays(from, days - 1)
  const set = (key: string, value: string) => {
    const q = new URLSearchParams(params)
    q.set(key, value)
    setParams(q, { replace: true })
  }
  const [mine, setMine] = useState(false)
  const [open, setOpen] = useState<PlanEventInput | null>(null)
  const visible = useMemo(() => new Set(profiles.map((p) => p.id)), [profiles])
  const q = usePlanEvents(visible)
  const color = usePlanColor(projects)
  const [nameW] = useState(() => (window.innerWidth < 768 ? 140 : 260))
  const today = todayLocal()

  const buckets = useMemo(() => ganttBuckets(scale.id, from, to), [scale.id, from, to])
  const first = buckets[0]?.date ?? from
  const last = buckets[buckets.length - 1]?.end ?? to
  const rows = sortPlans(plansIn(q.data ?? [], first, last)).filter((e) => !mine || isForMe(e, user.id))
  const colW = scale.w
  const width = buckets.length * colW
  const x = (d: string, edge: 'start' | 'end') => dayX(buckets, colW, d, edge)
  const todayX = today >= first && today <= last ? (x(today, 'start') + x(today, 'end')) / 2 : null
  const byId = new Map(projects.map((p) => [p.id, p]))
  const people = orgRows(profiles).map((r) => r.person)
  const blank = (): PlanEventInput => ({ title: '', kind: 'bar', start_date: date, end_date: addDays(date, 6), important: false, assignees: [], group_project_id: null, note: '' })
  const editing = open?.id ? q.data?.find((e) => e.id === open.id) : undefined

  return (
    <Card
      title="Planner"
      action={
        <Button onClick={() => setOpen(blank())} data-testid="plan-add">
          <Plus size={16} /> 일정 추가
        </Button>
      }
    >
      <p className="mb-3 text-xs text-muted">
        팀이 함께 보는 큰 일정입니다(예: 본사 Wrike의 마일스톤). 막대는 기간, ◆는 하루짜리 마일스톤, ★는 중요 일정입니다. 줄을 누르면 자세히 보고, 넣은 사람 · 관리자 · L3는 고칠 수 있습니다. ★ 중요 일정과 마일스톤은 Home의 <b>다가오는 일정</b>에, 내 일정은 Daily Log 오른쪽 끝에 조용히 표시됩니다.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" data-testid="plan-controls">
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 font-semibold">기간</span>
          <input type="date" aria-label="Planner start date" className="field !h-8 !w-auto !py-0 text-sm" value={from} onChange={(e) => e.target.value && set('pfrom', e.target.value)} />
          <span className="text-muted" data-testid="plan-period">
            ~ {to}
          </span>
          {SPANS.map((s) => (
            <button key={s.days} type="button" className={cx(CHIP, days === s.days ? 'bg-primary text-white' : 'bg-black/5 text-muted hover:bg-black/10')} aria-pressed={days === s.days} onClick={() => set('pdays', String(s.days))}>
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Planner 단위">
          <span className="mr-1 font-semibold">단위</span>
          {SCALES.map((s) => (
            <button key={s.id} type="button" data-pscale={s.id} className={cx(CHIP, scale.id === s.id ? 'bg-primary text-white' : 'bg-black/5 text-muted hover:bg-black/10')} aria-pressed={scale.id === s.id} onClick={() => set('pscale', s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> 내 일정만 (나 · 팀 전체)
        </label>
      </div>
      <ErrorNote error={q.error} />
      {!q.data ? (
        !q.error && <Loading />
      ) : !rows.length ? (
        <p className="text-sm text-muted" data-testid="plan-empty">
          이 기간에 일정이 없습니다. <b>일정 추가</b>로 본사 마일스톤 같은 큰 일정을 넣어 보세요.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-control bg-white/80" data-testid="planner" data-pscale={scale.id} data-buckets={buckets.length}>
          <div className="relative" style={{ width: nameW + width }}>
            <div aria-hidden className="pointer-events-none absolute bottom-0" style={{ left: nameW, top: HEAD_H, width }}>
              {buckets.map((b, i) => b.weekend && <div key={`w${i}`} className="absolute inset-y-0 bg-black/[0.04]" style={{ left: i * colW, width: colW }} />)}
              {groups(buckets).map((g) => g.start > 0 && <div key={`g${g.start}`} className="absolute inset-y-0 w-px bg-black/20" style={{ left: g.start * colW }} />)}
              {todayX !== null && <div data-testid="plan-today" className="absolute inset-y-0 w-0.5 bg-[#D92D20]/70" style={{ left: todayX - 1 }} />}
            </div>
            <div className="flex border-b border-black/10 text-xs" style={{ height: HEAD_H }}>
              <div className="sticky left-0 z-20 flex shrink-0 items-end bg-white px-2 pb-1 font-semibold" style={{ width: nameW }}>
                일정 {rows.length}
              </div>
              <div className="relative shrink-0" style={{ width }}>
                {groups(buckets).map((g) => (
                  <div key={g.start} className="absolute top-0 flex h-5 items-center overflow-hidden whitespace-nowrap border-l border-black/20 px-1 font-semibold" style={{ left: g.start * colW, width: g.len * colW }}>
                    {g.value}
                  </div>
                ))}
                {buckets.map((b, i) => (
                  <div key={i} title={b.title} className={cx('absolute top-5 flex h-[26px] flex-col items-center justify-center leading-none', b.weekend ? 'text-[#D92D20]' : 'text-muted')} style={{ left: i * colW, width: colW }}>
                    <span>{b.label}</span>
                    {b.sub && <span className="text-[9px]">{b.sub}</span>}
                  </div>
                ))}
              </div>
            </div>
            {rows.map((e) => {
              const c = color(e)
              const gp = e.group_project_id ? byId.get(e.group_project_id) : undefined
              const left = x(e.start_date, 'start')
              const right = x(e.end_date, 'end')
              const tip = `${e.title} · ${planRange(e)} · ${forWhom(e, people)}${gp ? ` · ${displayName(gp)}` : ''}`
              return (
                <div key={e.id} className="flex border-b border-black/5" style={{ height: ROW_H }} data-testid="plan-row" data-title={e.title} data-kind={e.kind}>
                  <button type="button" className="sticky left-0 z-10 flex shrink-0 items-center gap-1.5 bg-white px-2 text-left text-sm hover:bg-sage-light" style={{ width: nameW }} title={tip} onClick={() => setOpen({ ...e })}>
                    <PlanMark e={e} color={c} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1">
                        <span className="min-w-0 truncate font-semibold">{e.title}</span>
                        {e.important && <Star size={12} className="shrink-0 fill-amber-400 text-amber-400" aria-label="중요" />}
                      </span>
                      <span className="block truncate text-[11px] text-muted">
                        {planRange(e)} · {forWhom(e, people)}
                      </span>
                    </span>
                  </button>
                  <div className="relative shrink-0" style={{ width }}>
                    {e.kind === 'milestone' ? (
                      <span
                        data-testid="plan-milestone"
                        title={tip}
                        className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[2px] shadow-sm"
                        style={{ left: (left + right) / 2, background: e.important ? '#D92D20' : c }}
                      />
                    ) : (
                      <div
                        data-testid="plan-bar"
                        title={tip}
                        className={cx('absolute flex items-center whitespace-nowrap rounded-[5px] px-1.5 text-[11px] font-semibold text-ink shadow-sm', e.important && 'ring-2 ring-amber-400')}
                        style={{ left: left + 1, width: Math.max(4, right - left - 2), top: 7, height: ROW_H - 14, background: `color-mix(in srgb, ${c} 55%, white)` }}
                      >
                        {/* one event a row: nothing comes after it, so the whole name shows (past the bar's end) */}
                        {e.title}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
      {open && (
        <PlanDialog
          initial={open}
          canEdit={!editing || canEditPlan(editing, user)}
          addedBy={editing?.created_by ? (profiles.find((p) => p.id === editing.created_by)?.name ?? '(알 수 없음)') : null}
          people={people}
          projects={projects}
          today={today}
          onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null)
            q.reload()
          }}
        />
      )}
    </Card>
  )
}

/** add, look at, change or delete one event (changing: the one who added it, admins, L3s) */
function PlanDialog({ initial, canEdit, addedBy, people, projects, today, onClose, onSaved }: { initial: PlanEventInput; canEdit: boolean; addedBy: string | null; people: Profile[]; projects: GroupProject[]; today: string; onClose: () => void; onSaved: () => void }) {
  const { store } = useStore()
  const [f, setF] = useState<PlanEventInput>(initial)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const pickable = projects.filter((p) => isSelectable(p) && p.kind !== 'local_section')
  const put = (patch: Partial<PlanEventInput>) => setF((v) => ({ ...v, ...patch }))
  async function run(fn: () => Promise<unknown>) {
    setBusy(true)
    try {
      setError(null)
      await fn()
      onSaved()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const save = () => {
    const problem = planProblem(f)
    if (problem) return setError(problem)
    void run(() => store.savePlanEvent(f))
  }
  const label = 'mb-1 block text-xs font-semibold text-muted'
  return (
    <Modal title={initial.id ? (canEdit ? '일정 고치기' : '일정') : '일정 추가'} onClose={onClose}>
      <fieldset disabled={!canEdit || busy} className="space-y-3" data-testid="plan-dialog">
        <div>
          <label className={label} htmlFor="plan-title">
            이름
          </label>
          <input id="plan-title" className="field w-full" maxLength={PLAN_TITLE_MAX} placeholder="예: 시제품 1차 출하" value={f.title} onChange={(e) => put({ title: e.target.value })} />
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm" role="radiogroup" aria-label="종류">
          <label className="flex items-center gap-1">
            <input type="radio" name="plan-kind" checked={f.kind === 'bar'} onChange={() => put({ kind: 'bar', end_date: f.end_date < f.start_date ? f.start_date : f.end_date })} /> 기간 (막대)
          </label>
          <label className="flex items-center gap-1">
            <input type="radio" name="plan-kind" checked={f.kind === 'milestone'} onChange={() => put({ kind: 'milestone' })} /> 마일스톤 (하루)
          </label>
          <label className="ml-auto flex items-center gap-1" title="Home의 다가오는 일정에 나옵니다">
            <input type="checkbox" checked={f.important} onChange={(e) => put({ important: e.target.checked })} />
            <Star size={13} className="fill-amber-400 text-amber-400" /> 중요
          </label>
        </div>
        <div className="flex flex-wrap gap-3">
          <div>
            <label className={label} htmlFor="plan-start">
              {f.kind === 'milestone' ? '날짜' : '시작일'}
            </label>
            <input id="plan-start" type="date" className="field !w-auto" value={f.start_date} onChange={(e) => e.target.value && put({ start_date: e.target.value, end_date: e.target.value > f.end_date ? e.target.value : f.end_date })} />
          </div>
          {f.kind === 'bar' && (
            <div>
              <label className={label} htmlFor="plan-end">
                종료일 (마감)
              </label>
              <input id="plan-end" type="date" className="field !w-auto" min={f.start_date} value={f.end_date} onChange={(e) => e.target.value && put({ end_date: e.target.value })} />
            </div>
          )}
          <p className="self-end pb-2 text-xs text-muted">{planWhen({ ...f, end_date: f.kind === 'milestone' ? f.start_date : f.end_date }, today)}</p>
        </div>
        <div>
          <label className={label} htmlFor="plan-project">
            프로젝트 (선택)
          </label>
          <select id="plan-project" className="field w-full" value={f.group_project_id ?? ''} onChange={(e) => put({ group_project_id: e.target.value || null })}>
            <option value="">(없음)</option>
            {pickable.map((p) => (
              <option key={p.id} value={p.id}>
                {displayName(p)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <span className={label}>담당자 · 아무도 고르지 않으면 팀 전체</span>
          <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto rounded-control bg-white/60 p-1.5" data-testid="plan-assignees">
            {people.map((p) => {
              const on = f.assignees.includes(p.id)
              return (
                <label key={p.id} className={cx('flex cursor-pointer items-center gap-1 rounded-chip px-2 py-0.5 text-xs font-semibold', on ? 'bg-primary text-white' : 'bg-black/5 text-ink')}>
                  <input type="checkbox" className="sr-only" checked={on} onChange={() => put({ assignees: on ? f.assignees.filter((id) => id !== p.id) : [...f.assignees, p.id] })} />
                  {p.name}
                </label>
              )
            })}
          </div>
        </div>
        <div>
          <label className={label} htmlFor="plan-note">
            메모
          </label>
          <textarea id="plan-note" rows={2} maxLength={PLAN_NOTE_MAX} className="field w-full text-sm" placeholder="예: Wrike 링크, 확인할 사람" value={f.note} onChange={(e) => put({ note: e.target.value })} />
        </div>
      </fieldset>
      {error && <ErrorNote error={error} />}
      {addedBy && <p className="mt-2 text-xs text-muted">넣은 사람: {addedBy}{!canEdit && ' · 넣은 사람 · 관리자 · L3만 고칠 수 있습니다'}</p>}
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        {initial.id && canEdit && (
          <Button variant={sure ? 'dangerStrong' : 'danger'} className="mr-auto" disabled={busy} onClick={() => (sure ? void run(() => store.deletePlanEvent(initial.id!)) : setSure(true))}>
            {sure ? '한 번 더 누르면 삭제' : '삭제'}
          </Button>
        )}
        <Button variant="neutral" onClick={onClose}>
          {canEdit ? '취소' : '닫기'}
        </Button>
        {canEdit && (
          <Button disabled={busy} onClick={save} data-testid="plan-save">
            저장
          </Button>
        )}
      </div>
    </Modal>
  )
}
