import { ArrowRight, GripVertical, Info, LayoutDashboard, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { Link } from 'react-router'
import { PageTitle } from '../components/Shell'
import { Button, CHIP_W, COL_REST, Card, ErrorNote, ItemCard, Loading, NAME_W, TONE, col, cx } from '../components/ui'
import { useStore, useUser } from '../data/StoreContext'
import { readPrefs } from '../data/preferences'
import { DEFAULT_HOME, HOME_COLS, WIDGETS, addWidget, missingWidgets, moveWidget, removeWidget, resizeWidget, type WidgetPlace, type WidgetType } from '../domain/homeLayout'
import { KANBAN_LABEL, cardKey, collapseCards, dayCount, type KanbanCard, type KanbanGroup } from '../domain/kanban'
import { mergeRows, mergeSlots, mergeTargets, ownRowId, type CardMerge } from '../domain/cardMerges'
import { orgRows, visibleIds, withoutTestAccounts, type AccessRequest } from '../domain/org'
import { doingNow, periodStart, projectTotals, workRecords, type WorkPeriod } from '../domain/projectHub'
import { EMPTY_TASK_LABEL } from '../domain/quickTasks'
import { SLOT_HOURS, addDays, currentSlot, slotToTime, todayLocal } from '../domain/time'
import type { GroupProject, Profile, TimeSlot, WorkType } from '../domain/types'
import { taskIdText } from '../domain/taskIds'
import { WORK_TYPE_GRAY, withPersonalColors } from '../domain/workTypes'
import { useAsync, useMinuteClock } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { categoryColor, chipBg, personColor } from './timesheets/colors'
import { CardDetail } from './timesheets/CardDetail'
import { LeaveCard } from './timesheets/LeaveCard'
import { canDeleteLeave, showsLeave } from '../domain/leave'
import { displayName } from './timesheets/projectUi'
import { useColorPrefs } from './timesheets/useColorPrefs'
import { NoticesWidget } from './board/NoticesWidget'
import { NewsWidget } from './NewsWidget'
import { projectKeyOf } from '../domain/myProjects'
import { CLOCK_ZONES, zonedClock, type ClockZone } from '../lib/clockZones'
import { QuickLinksWidget } from './QuickLinksWidget'
import { UpcomingPlansWidget } from './timesheets/planUi'

/** a teammate with no Daily Log record for this long is shown faded (as on the Kanban board) */
const STALE_MINUTES = 120
/** the gap between widgets (px, gap-3; 16 before 2026-12-06) — used to turn a resize drag into columns and rows */
const GAP = 12
/** how far ahead the 휴가 widget looks (days, today included) */
const LEAVE_DAYS = 14

interface HomeData {
  projects: GroupProject[]
  profiles: Profile[]
  team: Profile[]
  mySlots: TimeSlot[]
  myCards: KanbanCard[]
  /** card merges (0025): 업무 기록 shows a merged card as the card it was merged into */
  merges: CardMerge[]
  teamSlots: TimeSlot[][]
  workTypes: WorkType[]
}

/**
 * Home (2026-11-29): widgets in a bento grid, like the first Home design. 배치 편집: add (+), remove (×),
 * move (drag the title) and resize (drag the corner, in grid columns × rows); saved per person.
 * Widgets: 오늘 내 업무, 팀 진행 업무, 업무 기록 (longest first in a period), 휴가 (me + checked teammates),
 * 퀵링크 (my links and my team's, 2026-11-30), 다가오는 일정 (Gantt Planner, 2026-12-06).
 */
export function Home() {
  const tr = useT()
  const { store } = useStore()
  const user = useUser()
  const { prefs, update } = useColorPrefs()
  const clock = useMinuteClock()
  const today = todayLocal(clock)
  const [draft, setDraft] = useState<WidgetPlace[] | null>(null)
  const [active, setActive] = useState<WidgetType | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  // 2026-12-07: for the first seconds after Home opens, the item cards inside each widget come up one by one
  // (te-fill); after that, cards that appear later (another tab, a new item) just show
  const [filling, setFilling] = useState(true)
  useEffect(() => {
    const t = window.setTimeout(() => setFilling(false), 4000)
    return () => window.clearTimeout(t)
  }, [])
  const editing = draft !== null
  const list = draft ?? prefs.home

  const data = useAsync(async (): Promise<HomeData> => {
    const [projects, everyone, requests] = await Promise.all([
      store.listProjects(),
      store.listProfiles(),
      store.listAccessRequests().catch(() => [] as AccessRequest[]),
    ])
    const profiles = withoutTestAccounts(everyone, user, readPrefs(user.preferences).showTestData)
    const me = profiles.find((p) => p.id === user.id) ?? user
    const team = profiles.filter((p) => p.id !== user.id && visibleIds(me, profiles, requests, new Date()).has(p.id))
    const [mySlots, myCards, teamSlots, workTypes, merges] = await Promise.all([
      store.listSlots(user.id, today, today),
      store.listKanban(user.id),
      Promise.all(team.map((p) => store.listSlots(p.id, today, today))),
      store.listWorkTypes(),
      store.listCardMerges().catch(() => [] as CardMerge[]),
    ])
    return { projects, profiles, team, mySlots, myCards, merges, teamSlots, workTypes }
  }, [store, user, today])

  /** drag a widget's title: it takes the place of the widget under the pointer */
  function startMove(type: WidgetType, e: ReactPointerEvent) {
    if (e.button !== 0) return
    e.preventDefault()
    let lastOver: string | null = null
    const onMove = (ev: PointerEvent) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-widget]')
      const over = el?.dataset.widget ?? null
      if (!over || over === type) return void (lastOver = null)
      if (over === lastOver) return
      lastOver = over
      setDraft((d) => (d ? moveWidget(d, type, d.findIndex((x) => x.type === over)) : d))
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setActive(null)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    setActive(type)
  }

  /** drag the bottom-right corner: the size snaps to whole columns and rows */
  function startResize(type: WidgetType, e: ReactPointerEvent) {
    if (e.button !== 0 || !gridRef.current) return
    e.preventDefault()
    e.stopPropagation()
    const grid = gridRef.current
    const cs = getComputedStyle(grid)
    const gap = parseFloat(cs.columnGap) || GAP
    const inner = grid.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
    const colW = (inner - gap * (HOME_COLS - 1)) / HOME_COLS + gap
    const rowH = parseFloat(cs.gridAutoRows) + (parseFloat(cs.rowGap) || GAP)
    const start = list.find((x) => x.type === type)!
    const [x0, y0] = [e.clientX, e.clientY]
    const onMove = (ev: PointerEvent) => setDraft((d) => (d ? resizeWidget(d, type, start.w + (ev.clientX - x0) / colW, start.h + (ev.clientY - y0) / rowH) : d))
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setActive(null)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    setActive(type)
  }

  const save = () => {
    if (draft) void update((p) => ({ ...p, home: draft }))
    setDraft(null)
  }

  const content = (type: WidgetType, d: HomeData) =>
    type === 'today' ? (
      <TodayWidget d={d} clock={clock} />
    ) : type === 'team' ? (
      <TeamWidget d={d} clock={clock} />
    ) : type === 'worklog' ? (
      <WorkLogWidget d={d} today={today} onChanged={data.reload} />
    ) : type === 'quicklinks' ? (
      <QuickLinksWidget projects={d.projects} profiles={d.profiles} />
    ) : type === 'notices' ? (
      <NoticesWidget />
    ) : type === 'news' ? (
      <NewsWidget profiles={d.profiles} />
    ) : type === 'plans' ? (
      <UpcomingPlansWidget visible={new Set(d.profiles.map((p) => p.id))} projects={d.projects} today={today} />
    ) : (
      <LeaveWidget d={d} today={today} />
    )
  const linkOf: Record<WidgetType, { to: string; label: string }> = {
    today: { to: `/work?date=${today}`, label: 'Daily Log' },
    team: { to: `/work/kanban?date=${today}`, label: 'Daily Kanban' },
    worklog: { to: `/work/kanban?date=${today}`, label: 'Daily Kanban' },
    leave: { to: `/team/calendar?date=${today}`, label: 'Calendar' },
    plans: { to: `/projects/gantt?view=planner&date=${today}`, label: 'Planner' },
    quicklinks: { to: `/projects?date=${today}`, label: 'Project hub' },
    notices: { to: `/board?tag=${encodeURIComponent('공지사항')}`, label: '게시판' },
    news: { to: '/board', label: '게시판' },
  }
  const missing = missingWidgets(list)

  return (
    <div>
      <p className="text-sm text-muted">{tr('Welcome back,')}</p>
      <PageTitle
        center={<HomeClock now={clock} zone={prefs.homeClockZone} onZone={(z) => void update((p) => ({ ...p, homeClockZone: z }))} />}
        actions={
          !editing && (
            <Button variant="outline" className="!gap-1 !px-2.5 !py-1 text-xs" onClick={() => setDraft(list.map((x) => ({ ...x })))} aria-label="Edit home layout">
              <LayoutDashboard size={13} /> 배치 편집
            </Button>
          )
        }
      >
        {tr('Home')}
      </PageTitle>
      <ErrorNote error={data.error} />
      {!data.data ? (
        !data.error && <Loading />
      ) : (
        <div ref={gridRef} className={cx('te-home-grid grid gap-3 md:grid-cols-8', filling && 'te-fill', editing && 'te-dot-grid -m-2 rounded-card p-2')} data-testid="home-grid" data-editing={editing || undefined}>
          {list.map((place, i) => (
            <section
              key={place.type}
              data-widget={place.type}
              data-w={place.w}
              data-h={place.h}
              className={cx('te-widget @container relative min-h-0 min-w-0', editing && active !== place.type && 'te-jiggle', active === place.type && 'z-10 drop-shadow-2xl')}
              style={{ '--w': place.w, '--h': place.h, '--i': i } as CSSProperties}
            >
              <Card
                className="te-rise flex h-full min-h-0 flex-col"
                title={
                  <span className="flex items-center gap-1.5">
                    {editing && (
                      <span
                        role="button"
                        aria-label={`Move ${WIDGETS[place.type].title}`}
                        title="끌어서 옮기기"
                        className="cursor-grab touch-none text-muted active:cursor-grabbing"
                        onPointerDown={(e) => startMove(place.type, e)}
                      >
                        <GripVertical size={16} />
                      </span>
                    )}
                    {WIDGETS[place.type].title}
                    {/* 휴가 (2026-12-04): today's date beside the title, YY-MM-DD */}
                    {place.type === 'leave' && (
                      <span className="font-mono text-xs font-semibold text-muted" data-testid="leave-today">
                        {today.slice(2)}
                      </span>
                    )}
                  </span>
                }
                action={
                  editing ? (
                    <span className="flex items-center gap-1">
                      <span className="font-mono text-[11px] text-muted" data-testid="widget-size">
                        {place.w}×{place.h}
                      </span>
                      <button type="button" aria-label={`Remove ${WIDGETS[place.type].title}`} title="위젯 빼기" className="rounded-control p-1 text-muted hover:bg-black/5" onClick={() => setDraft((d) => (d ? removeWidget(d, place.type) : d))}>
                        <X size={14} />
                      </button>
                    </span>
                  ) : (
                    <Link to={linkOf[place.type].to} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                      {linkOf[place.type].label} <ArrowRight size={12} />
                    </Link>
                  )
                }
              >
                <div className="te-widget-scroll min-h-0 flex-1 overflow-y-auto" data-testid={`widget-${place.type}`}>
                  {content(place.type, data.data!)}
                </div>
              </Card>
              {editing && (
                <span
                  role="button"
                  aria-label={`Resize ${WIDGETS[place.type].title}`}
                  title="끌어서 크기 바꾸기 (칸에 맞춰짐)"
                  className="absolute bottom-1 right-1 hidden h-5 w-5 cursor-nwse-resize touch-none rounded-br-[14px] border-b-[3px] border-r-[3px] border-primary/60 md:block"
                  onPointerDown={(e) => startResize(place.type, e)}
                />
              )}
            </section>
          ))}
          {editing && missing.length > 0 && (
            <section className="te-widget flex min-h-32 flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed border-primary/30 bg-white/40 p-4" style={{ '--w': 2, '--h': 1 } as CSSProperties} data-testid="widget-add">
              <span className="flex items-center gap-1 text-sm font-semibold text-muted">
                <Plus size={16} /> 위젯 추가
              </span>
              <span className="flex flex-wrap justify-center gap-1.5">
                {missing.map((t) => (
                  <button key={t} type="button" title={WIDGETS[t].desc} className="rounded-chip border border-primary/30 bg-white/80 px-2 py-0.5 text-xs font-semibold text-primary hover:bg-white" onClick={() => setDraft((d) => (d ? addWidget(d, t) : d))}>
                    + {WIDGETS[t].title}
                  </button>
                ))}
              </span>
            </section>
          )}
          {!editing && list.length === 0 && (
            <section className="te-widget flex min-h-32 items-center justify-center rounded-card border-2 border-dashed border-primary/30 bg-white/40 p-4 text-sm text-muted" style={{ '--w': HOME_COLS, '--h': 1 } as CSSProperties}>
              위젯이 없습니다 · 배치 편집에서 + 로 추가하세요
            </section>
          )}
        </div>
      )}
      {editing && <HomeLayoutToast onReset={() => setDraft(DEFAULT_HOME.map((x) => ({ ...x })))} onCancel={() => setDraft(null)} onSave={save} />}
    </div>
  )
}

function HomeLayoutToast({ onReset, onCancel, onSave }: { onReset: () => void; onCancel: () => void; onSave: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])
  // the bottom Dock steps aside while this bar is up (as in the Daily Log layout editing)
  useEffect(() => {
    document.body.dataset.layoutEditing = 'true'
    return () => {
      delete document.body.dataset.layoutEditing
    }
  }, [])
  const btn = 'rounded-control px-2.5 py-1 text-xs font-semibold'
  // 2026-12-14: in the page, under the grid, and sticky to the screen's bottom while the grid goes on below:
  // scrolled to the end, the bar sits below the last widgets and leaves their corners free to drag
  return (
    <div
      role="dialog"
      aria-label="Save home layout"
      data-testid="home-layout-toast"
      className="glass-strong sticky bottom-24 z-30 mx-auto mt-4 flex w-fit max-w-full flex-wrap items-center gap-x-3 gap-y-1 whitespace-nowrap rounded-full py-1 pl-4 pr-1.5 text-xs shadow-xl md:bottom-2"
    >
      <span className="font-semibold">배치를 저장하겠습니까?</span>
      <span title="제목 왼쪽 손잡이를 끌어 옮기고, 오른쪽 아래 모서리를 끌어 크기(칸 × 줄)를 바꿉니다. × 로 빼고, + 로 다시 넣습니다." className="text-muted">
        <Info size={13} aria-label="도움말" />
      </span>
      <span className="flex items-center gap-1">
        <button type="button" className={cx(btn, 'text-muted hover:bg-black/5')} onClick={onReset}>
          기본 설정으로
        </button>
        <button type="button" className={cx(btn, TONE.neutral)} onClick={onCancel}>
          취소
        </button>
        <button type="button" className={cx(btn, 'bg-primary text-white hover:opacity-90')} onClick={onSave}>
          저장
        </button>
      </span>
    </div>
  )
}

function useProjectChip() {
  const { prefs } = useColorPrefs()
  return (projects: GroupProject[], id: string | null, label = '') => {
    const p = projects.find((x) => x.id === id)
    const name = p ? displayName(p) : label ? `⚠ ${label}` : ''
    return name ? (
      <span data-chip="project" className="te-clip rounded-chip px-1.5 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: chipBg(categoryColor('work', p, prefs)) }} title={name}>
        {name}
      </span>
    ) : null
  }
}

const taskOf = (s: TimeSlot) => s.description.trim() || EMPTY_TASK_LABEL

function TodayWidget({ d, clock }: { d: HomeData; clock: Date }) {
  const projectChip = useProjectChip()
  const now = doingNow(d.mySlots, currentSlot(clock).slot)
  const work = d.mySlots.filter((s) => s.kind === 'work')
  const totals = [...projectTotals(work)].sort((a, b) => b[1].hours - a[1].hours)
  return (
    <>
      {now ? (
        <div className="rounded-control bg-white/80 px-3 py-2" data-testid="today-now">
          <div className="text-[11px] font-semibold text-muted">지금 · {slotToTime(now.since)}부터</div>
          <div className="font-semibold">{taskOf(now.slot)}</div>
          <div className="mt-1">{projectChip(d.projects, now.slot.group_project_id, now.slot.label)}</div>
        </div>
      ) : (
        <p className="text-sm text-muted">아직 오늘 기록이 없습니다.</p>
      )}
      <div className="mt-3 text-sm">
        오늘 기록 <b data-testid="today-hours">{work.length * SLOT_HOURS}h</b>
      </div>
      <ul className="mt-1 space-y-1">
        {totals.map(([id, t]) => (
          <li key={id} className="flex items-center gap-2 text-xs">
            {projectChip(d.projects, id)}
            <span className="ml-auto font-mono">{t.hours}h</span>
          </li>
        ))}
      </ul>
    </>
  )
}

/**
 * 팀 진행 업무 as item cards (2026-12-03): the task now (or 오늘 기록 없음) · since when; the person in their
 * colour, the Project · Type as chips · how long ago the last half hour was logged.
 */
const agoText = (min: number) => (min < 60 ? `${min}분` : `${Math.floor(min / 60)}시간 ${min % 60}분`)

function TeamWidget({ d, clock }: { d: HomeData; clock: Date }) {
  const projectChip = useProjectChip()
  const { prefs } = useColorPrefs()
  const nowSlot = currentSlot(clock).slot
  const nowMin = clock.getHours() * 60 + clock.getMinutes()
  if (d.team.length === 0) return <p className="text-sm text-muted">볼 수 있는 팀원이 없습니다 (조직도의 보기 권한을 따릅니다).</p>
  const order = orgRows(d.profiles).map((r) => r.person.id)
  const types = withPersonalColors(d.workTypes, prefs.categoryColors)
  return (
    <ul className="space-y-2">
      {d.team.map((p, k) => {
        const now = doingNow(d.teamSlots[k], nowSlot)
        const ago = now ? Math.max(0, nowMin - now.lastEnd * 30) : null
        const stale = ago === null || ago > STALE_MINUTES
        const type = now?.slot.work_type_id ? types.find((x) => x.id === now.slot.work_type_id) : undefined
        return (
          <ItemCard
            key={p.id}
            data-testid="team-doing"
            data-person={p.name}
            data-stale={stale || undefined}
            className={cx(stale && 'opacity-60')}
            title={now ? taskOf(now.slot) : '오늘 기록 없음'}
            titleHint={now ? taskOf(now.slot) : undefined}
            titleClass={now ? undefined : 'font-medium text-muted'}
            aside={now && `${slotToTime(now.since)}부터`}
            grid={{
              // 이름 | Project | Type | 마지막 기록 (2026-12-04): columns that meet from card to card
              cols: [NAME_W, col(CHIP_W, 27), col(CHIP_W, 27), COL_REST],
              cells: [
                <span key="n" className="te-clip rounded-chip px-1.5 py-0.5 font-semibold text-ink" style={{ backgroundColor: chipBg(personColor(p.id, prefs, order)) }} title={p.name}>
                  {p.name}
                </span>,
                now && projectChip(d.projects, now.slot.group_project_id, now.slot.label),
                type && (
                  <span key="t" className="te-clip rounded-chip px-1.5 py-0.5 font-semibold" style={{ backgroundColor: chipBg(type.color ?? WORK_TYPE_GRAY) }} title={type.name}>
                    {type.name}
                  </span>
                ),
              ],
            }}
            value={
              now && (
                <span title={`마지막 기록 ${agoText(ago!)} 전`}>
                  {/* a narrow widget keeps only the time */}
                  <span className="te-wide">마지막 기록 </span>
                  {agoText(ago!)} 전
                </span>
              )
            }
          />
        )
      })}
    </ul>
  )
}

const PERIODS: { value: WorkPeriod; label: string }[] = [
  { value: 'week', label: '이번 주' },
  { value: 'month', label: '이번 달' },
  { value: 'all', label: '전체' },
  { value: 'done', label: '완료' },
]

/** the 상태 column of 업무 기록: room for the longest label (DoneCheck) + the chip's px-1 */
const STATUS_W = 'calc(6.5em + 0.5rem)'

/**
 * 업무 기록: my cards open in the period, the ones that took the most days first, with the hours logged
 * in it; done cards under 완료 only (2026-12-08). … opens the card detail (as on the Daily Kanban), where a Task's name can be changed.
 */
function WorkLogWidget({ d, today, onChanged }: { d: HomeData; today: string; onChanged: () => void }) {
  const { store } = useStore()
  const user = useUser()
  const { prefs } = useColorPrefs()
  const projectChip = useProjectChip()
  const [period, setPeriod] = useState<WorkPeriod>('week')
  /** the card whose detail is open (its card key: Project · Type · Task, set again after a rename or a move) */
  const [openKey, setOpenKey] = useState<string | null>(null)
  const local = (iso: string) => todayLocal(new Date(iso))
  /** my card rows as the board shows them (a merged card under the card it was merged into, 0025) */
  const cards = mergeRows(d.myCards, d.merges)
  const first = d.myCards.map((c) => local(c.created_at)).sort()[0] ?? today
  const from = period === 'all' || period === 'done' ? first : periodStart(period, today)
  const slots = useAsync(() => store.listSlots(user.id, from, today), [store, user.id, from, today])
  const rows = slots.data ? workRecords(cards, mergeSlots(slots.data, d.merges), period, today, local) : null
  const projectsById = new Map(d.projects.map((p) => [p.id, p]))
  const types = withPersonalColors(d.workTypes, prefs.categoryColors)
  const groups = collapseCards(cards)
  const open = openKey ? groups.find((g) => cardKey(g) === openKey) : undefined
  const rowById = new Map(cards.map((c) => [c.id, c]))
  const titleOf = (c: KanbanCard) => c.description.trim() || EMPTY_TASK_LABEL
  const firstDay = (g: KanbanGroup) => g.memberIds.map((id) => local(rowById.get(id)?.created_at ?? g.created_at)).sort()[0] ?? today
  const typeChip = (c: KanbanCard) => {
    const w = c.work_type_id ? types.find((x) => x.id === c.work_type_id) : undefined
    return w ? (
      <span data-chip="type" className="te-clip rounded-chip px-1.5 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: chipBg(w.color ?? WORK_TYPE_GRAY) }} title={w.name}>
        {w.name}
      </span>
    ) : null
  }
  return (
    <>
      {open && (
        <CardDetail
          card={open}
          from={firstDay(open)}
          to={today}
          title={titleOf(open)}
          chips={
            <>
              {projectChip(d.projects, open.group_project_id, open.label)}
              {typeChip(open)}
            </>
          }
          taskIds={open.memberIds
            .map((id) => rowById.get(id))
            .filter((r): r is KanbanCard => !!r?.task_no)
            .map((r) => ({ id: r.id, label: taskIdText(r, projectsById), title: titleOf(r) }))}
          owner="나"
          age={{ n: dayCount(firstDay(open), today), stale: dayCount(firstDay(open), today) > 7 && open.status !== 'done' && open.status !== 'donecheck' }}
          canMove={false}
          onMove={() => {}}
          canDelete
          onDelete={() => {
            const ids = open.memberIds
            setOpenKey(null)
            // 카드 삭제 (0030): off 업무 기록 (and the board); the project page keeps it as 삭제됨
            void store.setKanbanCardsDeleted(ids, true).then(onChanged, (e: Error) => alert(e.message))
          }}
          links={
            <>
              <span className="text-[11px] font-semibold text-muted">이동</span>
              {open.group_project_id && (
                <Link to={`/projects/${open.group_project_id}?date=${today}`} className="rounded-chip bg-white/80 px-2 py-1 text-xs font-semibold text-primary shadow-sm hover:bg-white" data-testid="go-project">
                  프로젝트 페이지 →
                </Link>
              )}
              <Link to={`/projects/mine/${encodeURIComponent(projectKeyOf(open))}?date=${today}`} className="rounded-chip bg-white/80 px-2 py-1 text-xs font-semibold text-primary shadow-sm hover:bg-white" data-testid="go-my-project">
                내 프로젝트 →
              </Link>
            </>
          }
          onClose={() => setOpenKey(null)}
          onRename={async (rowId, name) => {
            await store.renameTask(rowId, name)
            // the Task is part of the card (2026-12-08): the detail follows the renamed card
            setOpenKey(cardKey({ ...open, description: name }))
            onChanged()
          }}
          onRetag={async (projectId, label, typeId) => {
            await store.retagTasks(open.memberIds, projectId, label, typeId)
            // the detail follows the card to its new Project · Type (same Task)
            setOpenKey(cardKey({ group_project_id: projectId, label: '', work_type_id: typeId, description: open.description }))
            onChanged()
          }}
          merges={d.merges}
          typeName={(id) => (id ? (types.find((x) => x.id === id)?.name ?? '') : '')}
          mergeTargets={mergeTargets(open, groups, d.merges).map((g) => ({ id: g.id, type: g.work_type_id ?? null, title: titleOf(g) }))}
          onMerge={async (targetId) => {
            const target = groups.find((g) => g.id === targetId)
            const fromId = ownRowId(open, cards)
            const toId = target && ownRowId(target, cards)
            if (!target || !fromId || !toId) throw new Error('합칠 카드를 찾지 못했습니다. 새로 고친 뒤 다시 해 보세요.')
            await store.mergeKanbanCards(fromId, toId)
            setOpenKey(cardKey(target))
            onChanged()
          }}
          onUndoMerge={async (id) => {
            await store.undoKanbanMerge(id)
            onChanged()
          }}
        />
      )}
      <div className="mb-2 flex flex-wrap items-center gap-2">
      <div role="group" aria-label="Work period" className="inline-flex rounded-control bg-black/[0.05] p-0.5 text-xs">
        {PERIODS.map((p) => (
          <button key={p.value} type="button" aria-pressed={period === p.value} className={cx('rounded-[8px] px-2 py-0.5 font-semibold', period === p.value ? 'bg-white text-primary shadow-sm' : 'text-muted')} onClick={() => setPeriod(p.value)}>
            {p.label}
          </button>
        ))}
      </div>
      <Link to={`/projects/mine?date=${today}`} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline" data-testid="worklog-my-projects">
        내 프로젝트 <ArrowRight size={12} />
      </Link>
      </div>
      {!rows ? (
        <Loading />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted">{period === 'done' ? '완료한 업무가 없습니다.' : '이 기간에 진행한 업무가 없습니다.'}</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map(({ card, days, hours, done }) => (
            <ItemCard
              key={card.id}
              data-testid="work-record"
              data-title={card.description || EMPTY_TASK_LABEL}
              data-days={days}
              title={card.description || EMPTY_TASK_LABEL}
              aside={done ? `${days}일 걸림` : `${days}일째`}
              asideClass={done ? 'text-muted' : days > 7 ? 'text-[#c2410c]' : undefined}
              menu={{ label: `More for ${card.description || EMPTY_TASK_LABEL}`, hint: '카드 상세 (Task 이름 고치기)', onClick: () => setOpenKey(cardKey(card)) }}
              grid={{
                // Project | Type | 상태 | 시간 (2026-12-04): columns that meet from card to card
                cols: [col(CHIP_W, 30), col(CHIP_W, 30), col(STATUS_W, 18), COL_REST],
                cells: [
                  projectChip(d.projects, card.group_project_id, card.label),
                  typeChip(card),
                  <span key="s" className="te-clip rounded-chip bg-black/[0.06] px-1">
                    {KANBAN_LABEL[card.status]}
                  </span>,
                ],
              }}
              value={<span data-testid="work-record-hours">{hours}h</span>}
            />
          ))}
        </ul>
      )}
    </>
  )
}

/**
 * 휴가: mine and the people checked in Team → Calendar, from today for two weeks — as item cards (2026-12-02).
 * Admins are not on the team (2026-12-04): their leave is not shown.
 */
function LeaveWidget({ d, today }: { d: HomeData; today: string }) {
  const { store } = useStore()
  const user = useUser()
  const { prefs } = useColorPrefs()
  const ids = [user.id, ...prefs.leaveTeam.filter((id) => id !== user.id)].filter((id) => showsLeave(id === user.id ? user : d.profiles.find((p) => p.id === id)))
  const to = addDays(today, LEAVE_DAYS - 1)
  const q = useAsync(() => store.listTeamLeave(ids, today, to), [store, ids.join(','), today, to])
  // everyone in their own colour (as on the Calendar and the Daily Kanban); yourself too, without 나- since 2026-12-04
  const nameOf = (id: string) => (id === user.id ? user.name : (d.profiles.find((p) => p.id === id)?.name ?? ''))
  const order = orgRows(d.profiles).map((r) => r.person.id)
  if (!q.data) return q.error ? <ErrorNote error={q.error} /> : <Loading />
  return (
    <>
      {q.data.length === 0 ? (
        <p className="text-sm text-muted">앞으로 2주 동안 휴가가 없습니다{prefs.leaveTeam.length ? '' : ' (팀원은 Team → Calendar에서 체크하면 함께 나옵니다)'}.</p>
      ) : (
        <ul className="space-y-1.5">
          {q.data.map((l) => (
            <LeaveCard
              key={l.id}
              testId="leave-row"
              leave={l}
              today={today}
              person={nameOf(l.user_id)}
              color={personColor(l.user_id, prefs, order)}
              registrar={l.created_by && l.created_by !== l.user_id ? (l.created_by === user.id ? '나' : d.profiles.find((p) => p.id === l.created_by)?.name || '알 수 없음') : undefined}
              onDelete={
                canDeleteLeave(user, l)
                  ? async () => {
                      await store.deleteLeave(l.id)
                      q.reload()
                    }
                  : undefined
              }
            />
          ))}
        </ul>
      )}
    </>
  )
}

/** Home 시계 (2026-12-02): the date and time now in Melbourne, Korea or North Carolina (yours to choose, kept) */
function HomeClock({ now, zone, onZone }: { now: Date; zone: ClockZone; onZone: (z: ClockZone) => void }) {
  const c = zonedClock(now, zone)
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1" data-testid="home-clock" data-zone={zone}>
      <span className="font-display text-3xl font-extralight tabular-nums" data-testid="home-clock-time">
        {c.time}
      </span>
      <span className="text-sm font-semibold text-muted" data-testid="home-clock-date">
        {c.date}
      </span>
      <div role="group" aria-label="Clock time zone" className="inline-flex rounded-chip bg-black/[0.06] p-0.5 text-[11px]">
        {CLOCK_ZONES.map((z) => (
          <button key={z.id} type="button" aria-pressed={zone === z.id} className={cx('rounded-chip px-1.5 py-0.5 font-semibold', zone === z.id ? 'bg-white text-primary shadow-sm' : 'text-muted hover:text-ink')} onClick={() => onZone(z.id)}>
            {z.label}
          </button>
        ))}
      </div>
    </div>
  )
}
