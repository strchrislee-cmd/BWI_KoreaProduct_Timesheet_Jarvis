import { Diamond, Star } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { CHIP_W, COL_REST, ErrorNote, ItemCard, Loading, col, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { dayHints, planRange, planWhen, upcomingPlans, visiblePlans, type PlanEvent } from '../../domain/planner'
import type { GroupProject } from '../../domain/types'
import { useAsync } from '../../lib/hooks'
import { categoryColor, chipBg } from './colors'
import { displayName } from './projectUi'
import { useColorPrefs } from './useColorPrefs'

// Gantt Planner (2026-12-06, 0037) outside the Planner: a quiet hint at the right edge of the Daily Log's 30-min Log,
// and the Home widget 다가오는 일정.

/** the team's plan events whose author can be seen (`visible`: the people lists' ids); none before 0037 */
export function usePlanEvents(visible: ReadonlySet<string>) {
  const { store } = useStore()
  const q = useAsync(() => store.listPlanEvents(), [store])
  return { ...q, data: q.data && visiblePlans(q.data, visible) }
}

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`

/** a milestone ◆ or a bar ▬, in the event's colour */
export function PlanMark({ e, color }: { e: Pick<PlanEvent, 'kind' | 'important'>; color: string }) {
  return e.kind === 'milestone' ? (
    <Diamond size={12} className="shrink-0" style={{ color, fill: color }} aria-label="마일스톤" />
  ) : (
    <span aria-label="기간" className="inline-block h-2 w-3 shrink-0 rounded-[2px]" style={{ background: color }} />
  )
}

/** an event's colour: its project's (as on the charts), else the app's */
export function usePlanColor(projects: GroupProject[]) {
  const { prefs } = useColorPrefs()
  const byId = new Map(projects.map((p) => [p.id, p]))
  return (e: Pick<PlanEvent, 'group_project_id'>) => {
    const gp = e.group_project_id ? byId.get(e.group_project_id) : undefined
    return gp ? categoryColor('work', gp, prefs) : 'var(--color-primary)'
  }
}

/**
 * Daily Log → 30-min Log (2026-12-06): when the Planner has events for this person on this day — going on, or a
 * deadline or milestone within 7 days — a thin, faint strip at the panel's right edge. Pointing at it (or focusing
 * it) lists them; nothing pops up by itself.
 */
export function PlanHint({ who, day, visible, projects }: { who: string; day: string; visible: ReadonlySet<string>; projects: GroupProject[] }) {
  const q = usePlanEvents(visible)
  const color = usePlanColor(projects)
  const [open, setOpen] = useState(false)
  const hints = q.data ? dayHints(q.data, who, day) : []
  if (!hints.length) return null
  const byId = new Map(projects.map((p) => [p.id, p]))
  return (
    <div className="absolute bottom-4 right-0.5 top-16 z-10 flex w-3 justify-center" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} data-testid="plan-hint" data-count={hints.length}>
      <button
        type="button"
        aria-label={`Planner 일정 ${hints.length}개`}
        aria-expanded={open}
        className={cx('h-full rounded-full transition-all', open ? 'w-1.5 bg-amber-400/80' : 'w-1 bg-amber-400/35')}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((v) => !v)}
      />
      {open && (
        <div role="tooltip" className="glass-strong absolute right-3 top-0 w-72 rounded-control p-3 text-sm shadow-xl" data-testid="plan-hint-list">
          <p className="mb-1.5 text-xs font-semibold text-muted">Planner · {md(day)} 기준 (진행 중 · 7일 안 마감)</p>
          <ul className="space-y-1.5">
            {hints.map((e) => {
              const gp = e.group_project_id ? byId.get(e.group_project_id) : undefined
              return (
                <li key={e.id} className="flex items-start gap-1.5" data-testid="plan-hint-item" data-title={e.title}>
                  <span className="mt-1">
                    <PlanMark e={e} color={color(e)} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1">
                      <b className="min-w-0 truncate" title={e.title}>
                        {e.title}
                      </b>
                      {e.important && <Star size={11} className="shrink-0 fill-amber-400 text-amber-400" aria-label="중요" />}
                    </span>
                    <span className="block text-xs text-muted">
                      {planRange(e)}
                      {gp && ` · ${displayName(gp)}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-primary">{planWhen(e, day)}</span>
                </li>
              )
            })}
          </ul>
          <Link to={`/projects/gantt?view=planner&date=${day}`} className="mt-2 inline-block text-xs font-semibold text-primary hover:underline">
            Planner에서 보기 →
          </Link>
        </div>
      )}
    </div>
  )
}

/**
 * Home → 다가오는 일정 (2026-12-06): the Planner's important events and milestones for me (or the whole team) that
 * end in the next two weeks, soonest first — as item cards like the 휴가 widget.
 */
export function UpcomingPlansWidget({ visible, projects, today }: { visible: ReadonlySet<string>; projects: GroupProject[]; today: string }) {
  const user = useUser()
  const q = usePlanEvents(visible)
  const color = usePlanColor(projects)
  if (!q.data) return q.error ? <ErrorNote error={q.error} /> : <Loading />
  const list = upcomingPlans(q.data, user.id, today)
  if (!list.length) return <p className="text-sm text-muted">앞으로 2주 동안 중요 일정 · 마일스톤이 없습니다 (Projects → Gantt Chart → Planner에서 넣습니다).</p>
  const byId = new Map(projects.map((p) => [p.id, p]))
  return (
    <ul className="space-y-1.5">
      {list.map((e) => {
        const gp = e.group_project_id ? byId.get(e.group_project_id) : undefined
        const when = planWhen(e, today)
        return (
          <ItemCard
            key={e.id}
            data-testid="upcoming-plan"
            data-title={e.title}
            to={`/projects/gantt?view=planner&date=${today}`}
            title={
              <span className="inline-flex max-w-full items-center gap-1.5">
                <PlanMark e={e} color={color(e)} />
                <span className="truncate">{e.title}</span>
                {e.important && <Star size={12} className="shrink-0 fill-amber-400 text-amber-400" aria-label="중요" />}
              </span>
            }
            titleHint={e.title}
            aside={<span className={cx(/오늘|내일/.test(when) && 'text-[#c2410c]')}>{when}</span>}
            grid={{
              cols: [col(CHIP_W, 35), col(CHIP_W, 35), COL_REST],
              cells: [
                <span key="k" className="te-clip rounded-chip bg-black/[0.06] px-1.5 py-0.5 font-semibold">
                  {e.kind === 'milestone' ? '마일스톤' : '기간'}
                </span>,
                gp && (
                  <span key="p" className="te-clip rounded-chip px-1.5 py-0.5 font-semibold" style={{ backgroundColor: chipBg(color(e)) }} title={displayName(gp)}>
                    {displayName(gp)}
                  </span>
                ),
              ],
            }}
            value={<span title={`${e.start_date} ~ ${e.end_date}`}>{planRange(e)}</span>}
          />
        )
      })}
    </ul>
  )
}
