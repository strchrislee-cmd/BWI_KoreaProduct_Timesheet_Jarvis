import { MoreHorizontal, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { useEffect, useMemo, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Button, Card, ErrorNote, Loading, TONE, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { syncKanban } from '../../data/kanbanSync'
import { DOING_WIDTH } from '../../data/preferences'
import {
  KANBAN_LABEL,
  KANBAN_STATUSES,
  boardColumns,
  cardKey,
  collapseCards,
  dayBoard,
  dayCount,
  doingSince,
  isRepeat,
  isTaskSlot,
  showsRepeatMark,
  lastLoggedEnd,
  nextSortOrder,
  taskKey,
  periodActivity,
  replayDay,
  teamBlocks,
  type BoardBlock,
  type KanbanCard,
  type KanbanGroup,
  type KanbanStatus,
} from '../../domain/kanban'
import { KANBAN_CHANGED } from '../../components/DoingLogToast'
import { SHOW_REMINDER_TOAST, SLOTS_CHANGED } from '../../components/ReminderToast'
import { mergeRows, mergeSlots, mergeTargets, ownRowId } from '../../domain/cardMerges'
import { orgRows } from '../../domain/org'
import { isSelectable } from '../../domain/projects'
import { EMPTY_TASK_LABEL } from '../../domain/quickTasks'
import { addDays, currentSlot, slotToTime, timeToSlot, todayLocal } from '../../domain/time'
import { WORK_TYPE_GRAY, selectableWorkTypes, withPersonalColors } from '../../domain/workTypes'
import { useAsync } from '../../lib/hooks'
import { useT } from '../../lib/i18n'
import { categoryColor, chipBg, personColor } from './colors'
import { PersonColorDot, usePersonOrder } from './PersonColor'
import { displayName } from './projectUi'
import { useTimesheets } from './TimesheetsLayout'
import { useColorPrefs } from './useColorPrefs'
import { KanbanFlow } from './KanbanFlow'
import { taskIdText } from '../../domain/taskIds'
import { CardDetail, MOVE_ORDER, MoveNoteDialog, confirmCardDelete } from './CardDetail'

/** what a column is for (tooltip on its title) */
const COLUMN_HINT: Record<KanbanStatus, string> = {
  backlog: '언젠가 할 일',
  todo: '곧 할 일',
  wait: 'Hold: 하다가 멈춘 일 (Daily Log에서 다른 업무로 넘어가면 여기로)',
  doing: '지금 하는 일 (Daily Log에 지금 시간으로 기록한 업무)',
  donecheck: '끝났는지 확인할 일',
  done: '끝난 일',
  repeat: 'Repeat: 매번 반복하는 일 (위클리 회의 등) — 기록하면 Doing, 다른 업무로 넘어가면 다시 여기로. 날짜는 세지 않습니다',
}
/** the columns of the 칸반리스트 영역 (to the right of the Doing 영역) */
const LANES = KANBAN_STATUSES.filter((s) => s !== 'doing')
/** … → 이동: the 칸반리스트 columns first, then Doing */

type Period = 'day' | 'week' | 'month' | 'range' | 'all'
/** the period area (기간 영역) */
const PERIODS: { value: Period; label: string; days?: number }[] = [
  { value: 'day', label: '1일' },
  { value: 'week', label: '1주', days: 7 },
  { value: 'month', label: '1달', days: 30 },
  { value: 'range', label: '달력선택' },
  { value: 'all', label: '전체' },
]
/** 달력선택: the start a number of months before the end (same day of the month, or its last day) */
function monthsBefore(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const first = new Date(y, m - 1 - n, 1)
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const day = Math.min(d, last)
  return `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}
/** a card not on DoneCheck / Done for more than this many days stands out (orange) */
const STALE_DAYS = 7
/** a teammate's Doing fades when nothing was logged for this long (minutes) */
const STALE_LOG_MINUTES = 120

/** a board missing in the database (migration 0012 not run yet) */
const missingTable = (e: Error | null | undefined) => !!e && /kanban_(cards|moves)|schema cache|does not exist/i.test(e.message)

type Block = BoardBlock<KanbanGroup>

/**
 * Daily Kanban: one card per Project · Type, titled by the task worked on last (its tasks and contents
 * over time are its history, under … ). Doing is a tall column on the left; Backlog · ToDo · Wait ·
 * DoneCheck · Done are rows of small cards on the right. Follows the Daily Log (what is logged now is
 * Doing, the one before Wait); cards are dragged between columns or moved with … .
 * Period: 그날 (the day's cards, replayed half hour by half hour) · 1주 · 1달 (every card active in it,
 * with how many days it has been going) · 전체 (every card). Team: check people you may read to see
 * what they are Doing now on the same board (read-only).
 */
export function DailyKanban() {
  const tr = useT()
  const { store } = useStore()
  const user = useUser()
  const { date, engineer, projects, usableProjects, workTypes, profiles, visible, nonwork } = useTimesheets()
  const { prefs, update } = useColorPrefs()
  const canEdit = engineer.id === user.id
  const q = useAsync(() => store.listKanban(engineer.id), [store, engineer.id])
  /** 다른 카드와 합치기 (0025): a merged card's rows and half hours show under the card it was merged into */
  const mergesQ = useAsync(() => store.listCardMerges(), [store])
  const merges = useMemo(() => mergesQ.data ?? [], [mergesQ.data])
  const [error, setError] = useState<Error | null>(null)
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<KanbanStatus | null>(null)
  const [detail, setDetail] = useState<Block | null>(null)
  /** a move waiting for "이동 기록을 남기시겠습니까?" */
  const [pending, setPending] = useState<{ card: KanbanGroup; to: KanbanStatus } | null>(null)
  /** the card whose … menu is open */
  const [menuFor, setMenuFor] = useState<string | null>(null)
  /** Kanban Flow's … menu (2026-12-08): the card and its button (the menu floats over the page) */
  const [flowMenu, setFlowMenu] = useState<{ card: Block; anchor: DOMRect } | null>(null)
  const closeMenus = () => (setMenuFor(null), setFlowMenu(null))
  const [adding, setAdding] = useState(false)
  const [period, setPeriod] = useState<Period>('day')

  const byId = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects])
  const types = useMemo(() => withPersonalColors(workTypes, prefs.categoryColors), [workTypes, prefs.categoryColors])
  const typeById = useMemo(() => new Map(types.map((w) => [w.id, w])), [types])
  /** the owner's card rows (one per task, as stored) and the cards on the board (one per Project · Type) */
  const rawCards = useMemo(() => q.data ?? [], [q.data])
  const cards = useMemo(() => mergeRows(rawCards, merges), [rawCards, merges])
  const rowById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])
  const groups = useMemo(() => collapseCards(cards), [cards])

  // Team: the people you may read (Org Chart order); what the checked ones are Doing joins this board
  const teamPeople = useMemo(
    () => orgRows(profiles).map((r) => r.person).filter((p) => p.id !== user.id && p.id !== engineer.id && visible.has(p.id)),
    [profiles, visible, user.id, engineer.id],
  )
  const shownIds = prefs.kanbanTeam.filter((id) => teamPeople.some((p) => p.id === id))
  const setTeam = (ids: string[]) => void update((p) => ({ ...p, kanbanTeam: ids }))
  // Log Enable also asks the browser for notifications (like Settings → 알림), so the popup reaches you in another app
  const [notifyNote, setNotifyNote] = useState('')
  async function setKanbanLog(on: boolean) {
    setNotifyNote('')
    if (on && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
      const p = await Notification.requestPermission()
      if (p !== 'granted') setNotifyNote('브라우저 알림이 차단되어 있어 앱 안의 팝업만 뜹니다. 주소창의 사이트 설정에서 알림을 허용하면 다른 일을 하다가도 알림을 받습니다.')
    }
    await update((p) => ({ ...p, reminder: on ? 'doing' : 'off' }))
  }
  const teamQ = useAsync(() => Promise.all(shownIds.map((id) => store.listKanban(id))).then((r) => r.flat()), [store, shownIds.join('|')])
  const withTeam = shownIds.length > 0
  const people = [engineer.id, ...shownIds]
  const nameOf = (id: string) => (id === user.id ? '나' : (profiles.find((p) => p.id === id)?.name ?? ''))
  const personOrder = usePersonOrder()
  const colorOf = (id: string) => personColor(id, prefs, personOrder).toUpperCase()
  const colorsInUse = [...new Set(people.map(colorOf))]
  const [colorFilter, setColorFilter] = useState<string[]>([])
  const filter = withTeam ? colorFilter.filter((h) => colorsInUse.includes(h)) : []

  // The day (the date at the top): its Daily Log and the moves made by hand replay the board half hour by half hour.
  const rawTeamRows = useMemo(() => (withTeam ? (teamQ.data ?? []) : []), [withTeam, teamQ.data])
  const teamRows = useMemo(() => mergeRows(rawTeamRows, merges), [rawTeamRows, merges])
  /** Kanban Flow goes task by task, as stored (merges do not change it) */
  const allRows = useMemo(() => [...rawCards, ...rawTeamRows], [rawCards, rawTeamRows])
  const allGroups = useMemo(() => [...groups, ...collapseCards(teamRows)], [groups, teamRows])
  const dayStart = useMemo(() => new Date(`${date}T00:00:00`), [date])
  const dayQ = useAsync(
    () => Promise.all(people.map(async (id) => ({ id, slots: await store.listSlots(id, date, date), moves: await store.listKanbanMoves(id, dayStart.toISOString()) }))),
    [store, date, dayStart, people.join('|'), cards],
  )
  /** Kanban Flow: what was Doing task by task (unchanged by the board's Project · Type cards) */
  const flowReplays = useMemo(
    () => new Map((dayQ.data ?? []).map((d) => [d.id, replayDay(allRows.filter((c) => c.user_id === d.id), d.moves, d.slots, dayStart, d.id)])),
    [dayQ.data, allRows, dayStart],
  )
  /** the day's half hours as the board counts them (a merged card's under the card it was merged into) */
  const boardDays = useMemo(() => (dayQ.data ?? []).map((d) => ({ ...d, slots: mergeSlots(d.slots, merges) })), [dayQ.data, merges])
  /** the board: the same day, one card per Project · Type (a row's moves count for its card) */
  const boardReplays = useMemo(() => {
    const groupOf = new Map(allGroups.flatMap((g) => g.memberIds.map((id) => [id, g.id] as const)))
    return new Map(
      boardDays.map((d) => [
        d.id,
        replayDay(
          allGroups.filter((g) => g.user_id === d.id),
          d.moves.map((m) => ({ ...m, card_id: groupOf.get(m.card_id) ?? m.card_id })),
          d.slots,
          dayStart,
          d.id,
          cardKey,
        ),
      ]),
    )
  }, [boardDays, allGroups, dayStart])
  const slotsOf = (id: string) => boardDays.find((d) => d.id === id)?.slots ?? []
  const logged = (dayQ.data ?? []).flatMap((d) => d.slots.filter(isTaskSlot).map((s) => s.slot_index))
  const first = Math.min(timeToSlot(engineer.work_start), ...logged)
  const last = Math.max(timeToSlot(engineer.work_end) - 1, ...logged)
  const range = Array.from({ length: last - first + 1 }, (_, k) => first + k)
  const isToday = date === todayLocal(new Date())
  /** the half hour being replayed; null = the board now (today) or at the end of that day */
  const [pos, setPos] = useState<number | null>(null)
  useEffect(() => setPos(null), [date])
  useEffect(() => {
    if (period !== 'day') setPos(null)
  }, [period])
  const [showAll, setShowAll] = useState(false)
  const dayMode = period === 'day'
  const live = dayMode && pos === null && isToday
  const nowSlot = currentSlot(new Date()).slot

  // 1주 · 1달: the cards logged or moved by hand in the period, each with its first day in it
  const spec = PERIODS.find((p) => p.value === period)!
  // 달력선택: start and end chosen (the start with quick 1 · 2 · 3 months back)
  const [range0, setRange0] = useState<{ from: string; to: string } | null>(null)
  const custom = range0 ?? { from: monthsBefore(date, 1), to: date }
  const periodFrom = spec.days ? addDays(date, -(spec.days - 1)) : period === 'range' ? custom.from : null
  /** the last day of the period (the date at the top, or the chosen end) */
  const periodEnd = period === 'range' ? custom.to : date
  const periodQ = useAsync(
    () =>
      periodFrom
        ? Promise.all([store.listSlots(engineer.id, periodFrom, periodEnd), store.listKanbanMoves(engineer.id, new Date(`${periodFrom}T00:00:00`).toISOString())])
        : Promise.resolve(null),
    [store, engineer.id, periodFrom, periodEnd, cards],
  )
  const activity = useMemo(
    () => (periodFrom && periodQ.data ? periodActivity(groups, mergeSlots(periodQ.data[0], merges), periodQ.data[1], periodFrom, periodEnd, (iso) => todayLocal(new Date(iso))) : null),
    [groups, periodQ.data, periodFrom, periodEnd, merges],
  )
  /** since when a card has been going: the day its first task row was made (every view, so n일째 is the real count) */
  const firstDay = (c: KanbanGroup) => {
    const made = c.memberIds.map((id) => rowById.get(id)?.created_at ?? c.created_at).filter(Boolean).sort()[0]
    return made ? todayLocal(new Date(made)) : undefined
  }

  // What the board shows. 1일: only that day's cards — the Doing one and what just changed (지난 카드도
  // 보기: the day's cards so far), in their columns now; another day: your own cards only; replaying: the
  // columns and tasks of that time. 1주 · 1달 · 전체: your cards in their columns now. Teammates: only what
  // they are Doing now (live, by their Daily Log).
  const groupById = useMemo(() => new Map(allGroups.map((g) => [g.id, g])), [allGroups])
  const shown: KanbanGroup[] = dayMode
    ? (live ? people : [engineer.id]).flatMap((id) =>
        dayBoard(boardReplays.get(id), live ? nowSlot : (pos ?? 47), showAll, live ? nowSlot - 1 : undefined).flatMap((r) => {
          const g = groupById.get(r.card.id)
          // replayed (or a teammate's, by their log): the column and the task of that time
          if (pos !== null || id !== engineer.id) return [{ ...(g ?? (r.card as KanbanGroup)), description: r.card.description, memberIds: g?.memberIds ?? [], lastActive: g?.lastActive ?? '', status: r.status }]
          return g ? [g] : []
        }),
      )
    : [
        ...groups.filter((g) => period === 'all' || activity?.has(g.id)),
        ...(isToday ? people.slice(1).flatMap((id) => (dayBoard(boardReplays.get(id), nowSlot, false, nowSlot - 1) ?? []).filter((r) => r.status === 'doing').flatMap((r) => groupById.get(r.card.id) ?? [])) : []),
      ]
  const movedNow = new Set(dayMode && pos !== null ? people.flatMap((id) => (boardReplays.get(id)?.at[pos] ?? []).filter((r) => r.moved).map((r) => r.card.id)) : [])
  const shownPeople = people.filter((id) => !filter.length || filter.includes(colorOf(id)))
  const blocks = teamBlocks(shown, engineer.id, shownPeople)
  const columns = boardColumns(blocks, people)
  /** the rows to the right: most recently active first */
  const lane = (s: KanbanStatus) => [...(columns.get(s) ?? [])].sort((a, b) => b.lastActive.localeCompare(a.lastActive))
  /** cards are dragged wherever they are shown in their columns now (a replay shows the columns of that time) */
  const editable = canEdit && pos === null
  /** new cards go in today's Backlog, so 카드 추가 is on boards that include today */
  const showsToday = live || (!dayMode && periodEnd === todayLocal(new Date()))
  /** your own cards: the … menu and editing in the card detail — also while replaying and from Kanban Flow (2026-12-08: looking back, move what is done), which moves the card where it is now */
  const own = (c: KanbanCard) => canEdit && c.user_id === engineer.id
  const draggable = (c: KanbanCard) => editable && own(c)
  /** your own card as it is now — its column (a replay shows the column of that time); the Task stays the one shown */
  const current = <C extends KanbanGroup>(c: C): C => {
    const g = own(c) ? groupById.get(c.id) : undefined
    return g ? { ...c, ...g, description: c.description } : c
  }
  const initial = (id: string) => (nameOf(id) || '?').trim().charAt(0).toUpperCase()
  const titleOf = (c: KanbanCard) => c.description.trim() || EMPTY_TASK_LABEL

  // the Doing column's width (drag the line next to it; saved for you)
  const [doingWidth, setDoingWidth] = useState(prefs.kanbanDoingWidth)
  useEffect(() => setDoingWidth(prefs.kanbanDoingWidth), [prefs.kanbanDoingWidth])
  const clampWidth = (w: number) => Math.round(Math.min(DOING_WIDTH.max, Math.max(DOING_WIDTH.min, w)))
  function resizeStart(e: ReactPointerEvent<HTMLDivElement>) {
    const x0 = e.clientX
    const w0 = doingWidth
    let w = w0
    const move = (ev: PointerEvent) => setDoingWidth((w = clampWidth(w0 + ev.clientX - x0)))
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (w !== w0) void update((p) => ({ ...p, kanbanDoingWidth: w }))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // the Log Enable popup (any page) logs and moves cards: show it here at once
  useEffect(() => {
    const reload = () => q.reload()
    window.addEventListener(KANBAN_CHANGED, reload)
    window.addEventListener(SLOTS_CHANGED, reload)
    return () => {
      window.removeEventListener(KANBAN_CHANGED, reload)
      window.removeEventListener(SLOTS_CHANGED, reload)
    }
  }, [q.reload])

  // your own board catches up with today's log when it opens (entries from the phone or the reminder)
  useEffect(() => {
    if (!canEdit) return
    const now = new Date()
    let alive = true
    store
      .listSlots(user.id, todayLocal(now), todayLocal(now))
      .then((day) => syncKanban(store, user.id, day, currentSlot(now).slot, nonwork.map((n) => n.name)))
      .then((changed) => alive && changed && q.reload())
      .catch(() => {}) // shown by the board's own load error
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per board
  }, [store, user.id, canEdit])

  /** change a task's name (my Daily Log too; a name that exists merges); the card detail stays open */
  async function renameTask(rowId: string, name: string) {
    await store.renameTask(rowId, name)
    q.reload()
  }
  /** move my card to another Project · Type (0035); the detail follows it there (the effect below) */
  async function retagCard(g: KanbanGroup, projectId: string, label: string, typeId: string | null) {
    await store.retagTasks(g.memberIds, projectId, label, typeId)
    setDetail((d) => (d && d.id === g.id ? { ...d, group_project_id: projectId, label: '', work_type_id: typeId } : d))
    q.reload()
    mergesQ.reload()
  }
  // after a rename the open card detail follows its card (same person and Project · Type)
  useEffect(() => {
    setDetail((d) => {
      if (!d || d.user_id !== engineer.id) return d
      const fresh = groups.find((g) => g.user_id === d.user_id && cardKey(g) === cardKey(d))
      return fresh && (fresh.id !== d.id || fresh.description !== d.description || fresh.memberIds.join() !== d.memberIds.join()) ? { ...d, ...fresh } : d
    })
  }, [groups, engineer.id])

  async function run(fn: () => Promise<unknown>) {
    try {
      await fn()
      setError(null)
    } catch (e) {
      setError(e as Error)
    }
    q.reload()
  }

  /** move a card: every task row of its Project · Type goes; each move is recorded (time, from → to, the reason if written) */
  const moveCard = (g: KanbanGroup, to: KanbanStatus, note = '') =>
    run(async () => {
      for (const id of g.memberIds) {
        const row = rowById.get(id)
        if (row && row.status !== to) await store.moveKanbanCard(row, to, nextSortOrder(cards, to), 'manual', note)
      }
    })
  /** every move by hand first asks "이동 기록을 남기시겠습니까?" */
  const askMove = (g: KanbanGroup, to: KanbanStatus) => {
    closeMenus()
    const now = current(g)
    if (now.status !== to) setPending({ card: now, to })
  }
  /** 카드 삭제 (0030): off the board, Home 업무 기록 and 내 프로젝트; the project page keeps it as 삭제됨 */
  const deleteCard = (g: KanbanGroup) => run(() => store.setKanbanCardsDeleted(g.memberIds, true))
  /** 다른 카드와 합치기: this card is shown as the chosen card from now on (the detail follows it) */
  async function mergeCard(g: KanbanGroup, targetId: string) {
    const target = groups.find((x) => x.id === targetId)
    const from = ownRowId(g, cards)
    const to = target && ownRowId(target, cards)
    if (!target || !from || !to) throw new Error('합칠 카드를 찾지 못했습니다. 새로 고친 뒤 다시 해 보세요.')
    await store.mergeKanbanCards(from, to)
    setDetail({ ...target, people: [target.user_id], cardIds: target.memberIds })
    mergesQ.reload()
  }
  async function undoMerge(id: string) {
    await store.undoKanbanMerge(id)
    mergesQ.reload()
  }

  const dropProps = (status: KanbanStatus) => ({
    onDragOver: (e: DragEvent) => {
      if (!drag) return
      e.preventDefault()
      if (over !== status) setOver(status)
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      const g = groups.find((x) => x.id === (drag ?? e.dataTransfer.getData('text/plain')))
      setDrag(null)
      setOver(null)
      if (g) askMove(g, status)
    },
  })
  const dragProps = (c: Block) =>
    draggable(c)
      ? {
          draggable: true,
          onDragStart: (e: DragEvent) => {
            e.dataTransfer.setData('text/plain', c.id)
            e.dataTransfer.effectAllowed = 'move'
            setDrag(c.id)
          },
          onDragEnd: () => {
            setDrag(null)
            setOver(null)
          },
        }
      : { draggable: false }

  const projectOf = (c: KanbanCard) => (c.group_project_id ? byId.get(c.group_project_id) : undefined)
  const projectName = (c: KanbanCard) => {
    const p = projectOf(c)
    return p ? displayName(p) : c.label ? `⚠ ${c.label}` : ''
  }
  const chips = (c: KanbanCard) => {
    const p = projectOf(c)
    const w = c.work_type_id ? typeById.get(c.work_type_id) : undefined
    return (
      <>
        {projectName(c) && (
          <span data-chip="project" className="te-clip rounded-chip px-1.5 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: chipBg(categoryColor('work', p, prefs)) }} title={projectName(c)}>
            {projectName(c)}
          </span>
        )}
        {w && (
          <span data-chip="type" className="te-clip rounded-chip px-1.5 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: chipBg(w.color ?? WORK_TYPE_GRAY) }} title={w.name}>
            {w.name}
          </span>
        )}
      </>
    )
  }
  /** a card's 2nd and 3rd lines: the Project, then the Type and n일째 (a Repeat card: none; Repeat while it is Doing) — only the two chips are coloured */
  const cardLines = (c: KanbanGroup, a: { n: number; stale: boolean } | null) => {
    const w = c.work_type_id ? typeById.get(c.work_type_id) : undefined
    const none = (text: string) => <span className="px-0.5 text-[10px] text-muted/70">{text}</span>
    return (
      <>
        <span className="flex min-w-0">
          {projectName(c) ? (
            <span className="te-clip !max-w-full rounded-chip px-1.5 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: chipBg(categoryColor('work', projectOf(c), prefs)) }} title={projectName(c)} data-testid="card-project">
              {projectName(c)}
            </span>
          ) : (
            none('프로젝트 없음')
          )}
        </span>
        <span className="flex min-w-0 items-center gap-1">
          {w ? (
            <span className="te-clip rounded-chip px-1.5 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: chipBg(w.color ?? WORK_TYPE_GRAY) }} title={w.name} data-testid="card-type">
              {w.name}
            </span>
          ) : (
            none('Type 없음')
          )}
          {showsRepeatMark(c) ? (
            <b className="ml-auto shrink-0 text-[10px] font-semibold text-muted" data-testid="age" title="매번 반복하는 일: 다른 업무를 기록하면 Repeat 칸으로 돌아갑니다">
              Repeat
            </b>
          ) : (
            a && (
              <b className={cx('ml-auto shrink-0 text-[10px] font-semibold', a.stale ? 'text-[#c2410c]' : 'text-muted')} data-testid="age">
                {a.n}일째
              </b>
            )
          )}
        </span>
      </>
    )
  }
  /** "n일째" in every view (from the day the card was made); orange when it has not reached DoneCheck / Done for more than a week. A Repeat card counts no days */
  const age = (c: KanbanGroup) => {
    const d = firstDay(c)
    if (!d || isRepeat(c)) return null
    const n = dayCount(d, periodEnd)
    const stale = n > STALE_DAYS && c.status !== 'done' && c.status !== 'donecheck'
    return { n, stale }
  }
  /** the … menu's items, for the card as it is now (`now`: say where it is now — a replay and Kanban Flow show another time) */
  const menuItems = (c: Block, showNow: boolean) => {
    const now = current(c)
    return (
      <>
        <div className="px-2 py-1 text-[11px] font-semibold text-muted">
          이동{showNow && <span data-testid="menu-now"> · 지금 {KANBAN_LABEL[now.status]}</span>}
        </div>
        {MOVE_ORDER.filter((s) => s !== now.status).map((s) => (
          <button key={s} type="button" role="menuitem" className="block w-full rounded-chip px-2 py-1 text-left hover:bg-black/5" onClick={() => askMove(now, s)}>
            → {KANBAN_LABEL[s]}
          </button>
        ))}
        <div className="my-1 border-t border-black/10" />
        <button type="button" role="menuitem" className="block w-full rounded-chip px-2 py-1 text-left hover:bg-black/5" onClick={() => (closeMenus(), setDetail(now))}>
          상세 보기
        </button>
        <button type="button" role="menuitem" className={cx('block w-full rounded-chip px-2 py-1 text-left font-semibold', TONE.danger)} onClick={() => (closeMenus(), confirmCardDelete(() => deleteCard(now)))}>
          카드 삭제
        </button>
      </>
    )
  }
  /** … : your own card → a menu (이동 > columns, 상세 보기, 삭제); someone else's → its details */
  const moreButton = (c: Block, className: string) => (
    <>
      <button
        type="button"
        data-card-menu
        aria-label={`${own(c) ? 'Options for' : 'Details of'} ${titleOf(c)}`}
        aria-haspopup={own(c) ? 'menu' : undefined}
        className={cx('rounded-chip p-0.5 text-muted hover:bg-black/5 hover:text-ink', className)}
        onClick={(e) => {
          e.stopPropagation()
          setFlowMenu(null)
          if (own(c)) setMenuFor(menuFor === c.id ? null : c.id)
          else setDetail(c)
        }}
      >
        <MoreHorizontal size={14} />
      </button>
      {menuFor === c.id && (
        <>
          <div
            role="menu"
            aria-label="Card menu"
            data-card-menu
            className="glass-strong absolute right-1 top-7 z-40 w-44 rounded-menu p-1 text-[13px] text-ink"
            onClick={(e) => e.stopPropagation()}
          >
            {menuItems(c, pos !== null)}
          </div>
        </>
      )}
    </>
  )
  // the … menu closes on a click anywhere else, or Esc (Kanban Flow's also on a scroll: it does not follow its button)
  useEffect(() => {
    if (!menuFor && !flowMenu) return
    const down = (e: MouseEvent) => !(e.target as Element).closest?.('[data-card-menu]') && closeMenus()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && closeMenus()
    const scroll = () => setFlowMenu(null)
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    window.addEventListener('scroll', scroll, true)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
      window.removeEventListener('scroll', scroll, true)
    }
  }, [menuFor, flowMenu])
  /** Kanban Flow: a block is one task row; its … works on the board card (Project · Type) it belongs to */
  const groupOfRow = useMemo(() => new Map(allGroups.flatMap((g) => g.memberIds.map((id) => [id, g] as const))), [allGroups])
  const flowMore = (row: KanbanCard, anchor: DOMRect) => {
    const g = groupOfRow.get(row.id)
    if (!g) return
    const b: Block = { ...g, description: row.description, people: [g.user_id], cardIds: g.memberIds }
    setMenuFor(null)
    if (own(b)) setFlowMenu(flowMenu?.card.id === b.id && flowMenu.anchor.x === anchor.x ? null : { card: b, anchor })
    else setDetail(b)
  }
  const flowSub = (c: KanbanCard) => [projectName(c), c.work_type_id ? typeById.get(c.work_type_id)?.name : ''].filter(Boolean).join(' · ')
  /** while dragging over a column: where the card would land, faded */
  const preview = (status: KanbanStatus) => {
    const g = drag ? groups.find((x) => x.id === drag) : undefined
    if (!g || over !== status || g.status === status) return null
    return { g, title: titleOf(g) }
  }
  /** live: since when each person has been on it, and their last half hour logged (fades after 2 hours) */
  const presence = (c: Block) => {
    if (!live) return null
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes()
    return c.people.map((id) => {
      const daySlots = slotsOf(id)
      const since = doingSince(daySlots, cardKey(c))
      const end = lastLoggedEnd(daySlots)
      const ago = end === null ? null : Math.max(0, nowMin - end * 30)
      const stale = ago === null || ago > STALE_LOG_MINUTES
      return { id, since, ago, stale }
    })
  }

  if ((q.loading && !q.data) || (!dayQ.data && !dayQ.error)) return <Loading />

  const doingList = columns.get('doing') ?? []
  return (
    <Card
      title={tr('Daily Kanban')}
      action={
        <span className="text-xs">
          <Link to="/help#daily-kanban" className="font-semibold text-primary hover:underline">
            도움말
          </Link>
        </span>
      }
    >
      {missingTable(q.error) ? (
        <p className="rounded-control bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="kanban-setup">
          Daily Kanban을 쓰려면 관리자가 Supabase SQL Editor에서 <code>supabase/migrations/0012_kanban.sql</code>을 한 번 실행해야 합니다. Daily Log는 그대로 쓸 수 있습니다.
        </p>
      ) : (
        <>
          <ErrorNote error={error ?? q.error ?? teamQ.error ?? dayQ.error ?? periodQ.error} />
          {/* stays at the top while scrolling down to the board (like frozen panes) */}
          <div className="sticky top-2 z-20 -mx-2 mb-3 rounded-card bg-white/92 px-2 pt-2 shadow-md backdrop-blur-md" data-testid="kanban-controls">
            <div className="mb-2 flex flex-wrap items-center gap-2 px-1 text-sm">
              {canEdit && (
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2" data-testid="kanban-log">
                  <label className="flex items-center gap-1.5 font-semibold" title="정각·30분마다 Doing 카드를 Daily Log에 기록할지 묻습니다 (앱 어느 화면에서나)">
                    <input type="checkbox" aria-label="Log Enable" checked={prefs.reminder === 'doing'} onChange={(e) => void setKanbanLog(e.target.checked)} />
                    Log Enable
                  </label>
                  <span className="text-xs text-muted">
                    {prefs.reminder === 'doing'
                      ? '정각·30분마다 방금 끝난 30분을 Doing 업무로 기록할지 묻습니다 (앱 어느 화면에서나 · 브라우저 알림으로도) · 끄면 30분 알림도 꺼집니다'
                      : '켜면 정각·30분마다 Doing 업무를 Daily Log에 기록할지 묻습니다 (Settings → 알림의 "Doing 카드로 기록"과 같은 설정)'}
                  </span>
                  {notifyNote && (
                    <span className="w-full text-xs text-amber-900" data-testid="kanban-log-blocked">
                      {notifyNote}
                    </span>
                  )}
                  {prefs.reminder === 'doing' && (
                    <button type="button" className="rounded-chip px-2 py-0.5 text-xs font-semibold text-primary hover:bg-white" onClick={() => window.dispatchEvent(new Event(SHOW_REMINDER_TOAST))}>
                      지금 해 보기
                    </button>
                  )}
                </div>
              )}
              {/* 기간 영역: which cards the board shows */}
              <div className="ml-auto flex flex-wrap items-center gap-1.5" data-testid="period-area">
                <div className="flex items-center gap-1 rounded-chip bg-black/[0.05] p-0.5" role="group" aria-label="Board period" title="1일: 그날의 카드 · 1주·1달·달력선택: 그 기간에 움직인 카드 모두 (n일째) · 전체: 모든 카드 기록">
                  {PERIODS.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      aria-pressed={period === p.value}
                      className={cx('rounded-chip px-2.5 py-0.5 text-xs font-semibold', period === p.value ? 'bg-primary text-white' : 'text-muted hover:bg-white')}
                      onClick={() => setPeriod(p.value)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={dayMode && showAll}
                  aria-label="Show earlier cards"
                  disabled={!dayMode}
                  title={dayMode ? '1일: 그날 앞서 있었던 카드도 함께 보기 (다른 날 카드는 보이지 않음)' : '1일 보기에서만 씁니다'}
                  className={cx(
                    'rounded-chip px-2.5 py-0.5 text-xs font-semibold ring-1',
                    dayMode && showAll ? 'bg-primary text-white ring-primary' : 'bg-white/60 text-muted ring-black/10 hover:bg-white',
                    !dayMode && 'cursor-not-allowed opacity-40 hover:bg-white/60',
                  )}
                  onClick={() => setShowAll(!showAll)}
                >
                  지난 카드도 보기
                </button>
              </div>
            </div>
            {period === 'range' && <RangePicker from={custom.from} to={custom.to} onChange={setRange0} />}
            {teamPeople.length > 0 && (
              <div className="mb-3 space-y-1.5 text-sm" data-testid="kanban-team">
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Team on this board">
                  <span className="mr-1 text-xs font-semibold text-muted">{tr('Team')}</span>
                  <span className="flex items-center gap-1.5 rounded-chip bg-white px-2 py-1 shadow-sm">
                    <PersonColorDot person={engineer} size={10} />
                    {nameOf(engineer.id)}
                  </span>
                  {teamPeople.map((p) => {
                    const on = shownIds.includes(p.id)
                    return (
                      <label key={p.id} className={cx('flex cursor-pointer items-center gap-1.5 rounded-chip px-2 py-1', on ? 'bg-white shadow-sm' : 'bg-white/40 text-muted hover:bg-white/70')}>
                        <input type="checkbox" checked={on} aria-label={p.name} onChange={() => setTeam(on ? shownIds.filter((x) => x !== p.id) : [...shownIds, p.id])} />
                        <PersonColorDot person={p} size={10} />
                        <span className="te-clip" title={p.name}>
                          {p.name}
                        </span>
                      </label>
                    )
                  })}
                  {withTeam && (
                    <button type="button" className="ml-1 text-xs font-semibold text-primary hover:underline" onClick={() => setTeam([])}>
                      모두 해제
                    </button>
                  )}
                </div>
                {withTeam && (
                  <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Color filter">
                    <span className="mr-1 text-xs font-semibold text-muted">색으로 보기</span>
                    {[null, ...colorsInUse].map((hex) => {
                      const names = hex ? people.filter((id) => colorOf(id) === hex).map(nameOf) : []
                      const on = hex ? filter.includes(hex) : !filter.length
                      return (
                        <button
                          key={hex ?? 'all'}
                          type="button"
                          aria-pressed={on}
                          aria-label={hex ? `Show ${names.join(', ')}` : 'Show everyone'}
                          title={hex ? `${names.join(', ')}의 카드만` : '모두'}
                          className={cx('flex items-center gap-1.5 rounded-chip px-2 py-1 text-xs font-semibold', on ? 'bg-primary text-white' : 'bg-white/60 hover:bg-white')}
                          onClick={() => setColorFilter(!hex ? [] : on ? filter.filter((h) => h !== hex) : [...filter, hex])}
                        >
                          {hex ? (
                            <>
                              <span className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white" style={{ backgroundColor: hex }} />
                              <span className="te-clip">{names.join(' · ')}</span>
                            </>
                          ) : (
                            '전체'
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
            {dayMode ? (
              <div className="mb-2 rounded-control bg-white/60 px-3 py-2" data-testid="kanban-replay">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="text-xs font-semibold text-muted">하루 되감기</span>
                  <div className="min-w-48 flex-1">
                    <input
                      type="range"
                      aria-label="Replay time"
                      className="w-full accent-primary"
                      min={0}
                      max={range.length}
                      step={1}
                      value={pos === null ? range.length : Math.max(0, range.indexOf(pos))}
                      onChange={(e) => {
                        const k = Number(e.target.value)
                        setPos(k >= range.length ? null : range[k])
                      }}
                    />
                    <div className="flex justify-between text-[10px] text-muted" aria-hidden>
                      <span>{slotToTime(first)}</span>
                      <span>{isToday ? '지금' : '지금 위치'}</span>
                    </div>
                  </div>
                  <span className="w-28 font-mono text-sm font-semibold" data-testid="replay-time">
                    {pos === null ? (isToday ? '지금' : '지금 위치') : `${slotToTime(pos)}–${slotToTime(pos + 1)}`}
                  </span>
                  {pos !== null && (
                    <button type="button" className="rounded-chip px-2 py-0.5 text-xs font-semibold text-primary hover:bg-white" onClick={() => setPos(null)}>
                      {isToday ? '지금으로' : '지금 위치로'}
                    </button>
                  )}
                </div>
                {!live && (
                  <p className="mt-1 text-xs text-muted" data-testid="replay-note">
                    {pos === null
                      ? `${date}의 카드 (지금 있는 칸에) · 내 카드만 · 그날의 모습은 슬라이더로`
                      : `${date} ${slotToTime(pos)} 시점의 보드 · Daily Log 기준 · 내 카드만 · … → 이동은 지금 칸을 옮김(끌기는 안 됨) · 노란 테두리 = 이 30분에 옮겨진 카드`}
                  </p>
                )}
              </div>
            ) : (
              <p className="mb-2 px-1 text-xs text-muted" data-testid="period-note">
                {period === 'all'
                  ? '모든 카드 기록 (지금 있는 칸에) · n일째 = 만든 날부터'
                  : `${periodFrom} ~ ${periodEnd}에 기록되거나 옮겨진 카드 (지금 있는 칸에) · n일째 = 만든 날부터`}{' '}
                · DoneCheck·Done으로 가지 않고 {STALE_DAYS}일 넘은 카드는 주황색
                {!editable && ' · 읽기 전용'}
              </p>
            )}
          </div>
          <KanbanFlow people={shownPeople.map((id) => ({ id, name: nameOf(id) || engineer.name }))} replays={flowReplays} slots={range} pos={pos} until={isToday ? nowSlot : null} colorOf={(c) => categoryColor('work', projectOf(c), prefs)} subOf={flowSub} onPick={(s) => (setPeriod('day'), setPos(s))} onMore={flowMore} />
          {flowMenu &&
            createPortal(
              <div
                role="menu"
                aria-label="Card menu"
                data-card-menu
                className="glass-strong fixed z-[60] w-44 rounded-menu p-1 text-[13px] text-ink"
                // under the …, or above it when there is no room below
                style={{
                  left: Math.max(8, flowMenu.anchor.right - 176),
                  ...(flowMenu.anchor.bottom + 290 > window.innerHeight ? { bottom: window.innerHeight - flowMenu.anchor.top + 4 } : { top: flowMenu.anchor.bottom + 4 }),
                }}
              >
                {menuItems(flowMenu.card, true)}
              </div>,
              document.body,
            )}
          {!canEdit && <p className="mb-2 text-xs text-muted">{engineer.name}의 보드 (읽기 전용)</p>}
          <div className="flex flex-col gap-3 md:flex-row" data-testid="kanban-board">
            {/* Doing 영역: one tall column */}
            <section
              aria-label="Doing 영역"
              data-column="doing"
              className={cx('flex min-h-[260px] shrink-0 flex-col rounded-card bg-primary/[0.07] p-2 max-md:!w-full', drag && over === 'doing' && 'ring-2 ring-primary/50')}
              style={{ width: doingWidth }}
              {...dropProps('doing')}
            >
              <header className="mb-2 flex items-center justify-between px-1" title={COLUMN_HINT.doing}>
                <h3 className="text-sm font-bold text-primary">{KANBAN_LABEL.doing}</h3>
                <span className="rounded-full bg-white/70 px-1.5 text-[11px] tabular-nums text-muted" data-testid="count-doing">
                  {doingList.length}
                </span>
              </header>
              <ul className="flex flex-1 flex-col gap-2">
                {doingList.map((c) => {
                  const moved = c.cardIds.some((id) => movedNow.has(id))
                  const a = age(c)
                  const here = presence(c)
                  return (
                    <li
                      key={c.id}
                      data-card={c.id}
                      data-testid="kanban-card"
                      data-title={titleOf(c)}
                      data-person={withTeam ? nameOf(c.people[0]) : undefined}
                      data-people={withTeam ? c.people.map(nameOf).join(',') : undefined}
                      data-moved={moved || undefined}
                      title={own(c) || c.user_id === engineer.id ? undefined : `${c.people.map(nameOf).join(', ')}의 Doing (읽기 전용)`}
                      {...dragProps(c)}
                      className={cx(
                        'group relative rounded-control bg-white/95 px-3 py-2.5 text-sm shadow-sm ring-1 ring-primary/40',
                        draggable(c) && 'cursor-grab active:cursor-grabbing',
                        drag === c.id && 'opacity-40',
                        moved && 'ring-2 ring-amber-400',
                        here?.every((h) => h.stale) && c.user_id !== engineer.id && 'opacity-60',
                      )}
                    >
                      <div className="flex items-start gap-1.5 pr-5">
                        <span className="min-w-0 flex-1 font-semibold [overflow-wrap:anywhere] [word-break:keep-all]">{titleOf(c)}</span>
                        {withTeam && (
                          // like collaborators on a Figma frame: whose card this is / who is Doing it
                          <span className="flex shrink-0 -space-x-1.5" data-testid="avatars">
                            {c.people.map((id) => (
                              <span
                                key={id}
                                data-testid="avatar"
                                data-person={nameOf(id)}
                                title={nameOf(id)}
                                className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white shadow ring-2 ring-white"
                                style={{ backgroundColor: colorOf(id) }}
                              >
                                {initial(id)}
                              </span>
                            ))}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-col gap-1">{cardLines(c, a)}</div>
                      {here && (
                        <ul className="mt-1.5 space-y-0.5 text-[11px] text-muted" data-testid="presence">
                          {here.map((h) => (
                            <li key={h.id} data-person={nameOf(h.id)} data-stale={h.stale || undefined} className={cx(h.stale && 'italic')}>
                              {withTeam && <b className="font-semibold text-ink">{nameOf(h.id)} </b>}
                              {h.since !== null ? `${slotToTime(h.since)}부터` : '오늘 기록 없음'}
                              {h.id !== user.id && h.ago !== null && ` · 마지막 기록 ${h.ago < 60 ? `${h.ago}분` : `${Math.floor(h.ago / 60)}시간 ${h.ago % 60}분`} 전`}
                              {h.id !== user.id && h.stale && h.ago !== null && ' (2시간 넘게 기록 없음)'}
                            </li>
                          ))}
                        </ul>
                      )}
                      {moreButton(c, 'absolute right-1 top-1 opacity-50 group-hover:opacity-100 focus:opacity-100')}
                    </li>
                  )
                })}
                {preview('doing') && (
                  <li data-testid="drop-preview" className="rounded-control border-2 border-dashed border-primary/50 bg-white/50 px-3 py-2.5 text-sm font-semibold opacity-60">
                    {preview('doing')!.title}
                  </li>
                )}
                {!doingList.length && !preview('doing') && <li className="px-1 text-xs text-muted">지금 Doing인 카드가 없습니다.</li>}
              </ul>
            </section>
            {/* the line between Doing and the rows: drag to change Doing's width */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Doing column width"
              aria-valuemin={DOING_WIDTH.min}
              aria-valuemax={DOING_WIDTH.max}
              aria-valuenow={doingWidth}
              tabIndex={0}
              className="hidden w-1.5 shrink-0 cursor-col-resize rounded-full bg-black/5 hover:bg-primary/30 md:block"
              onPointerDown={resizeStart}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                e.preventDefault()
                const w = clampWidth(doingWidth + (e.key === 'ArrowRight' ? 20 : -20))
                setDoingWidth(w)
                void update((p) => ({ ...p, kanbanDoingWidth: w }))
              }}
            />
            {/* 칸반리스트 영역: the other columns as rows of small cards (latest Task, Project · Type), most recently active first */}
            <div className="flex min-w-0 flex-1 flex-col gap-2" aria-label="칸반리스트 영역" role="group">
              {LANES.map((status) => {
                const list = lane(status)
                return (
                  <section
                    key={status}
                    aria-label={`${KANBAN_LABEL[status]} column`}
                    data-column={status}
                    className={cx('rounded-card bg-black/[0.04] p-2', drag && over === status && 'ring-2 ring-primary/50')}
                    {...dropProps(status)}
                  >
                    <header className="mb-1.5 flex items-center gap-2 px-1" title={COLUMN_HINT[status]}>
                      <h3 className="text-sm font-bold">{KANBAN_LABEL[status]}</h3>
                      <span className="rounded-full bg-white/70 px-1.5 text-[11px] tabular-nums text-muted" data-testid={`count-${status}`}>
                        {list.length}
                      </span>
                      {status === 'backlog' && editable && showsToday && !adding && (
                        <Button variant="ghost" className="ml-auto !px-2 !py-0.5 text-xs" onClick={() => setAdding(true)}>
                          <Plus size={14} /> 카드 추가
                        </Button>
                      )}
                    </header>
                    {/* one card tall even when empty, so a drag preview does not push the rows below */}
                    <ul className="flex min-h-[3.25rem] flex-wrap items-start gap-1.5">
                      {list.map((c) => {
                        const moved = c.cardIds.some((id) => movedNow.has(id))
                        const a = age(c)
                        return (
                          <li
                            key={c.id}
                            data-card={c.id}
                            data-testid="kanban-card"
                            data-title={titleOf(c)}
                            data-person={withTeam ? nameOf(c.people[0]) : undefined}
                            data-people={withTeam ? c.people.map(nameOf).join(',') : undefined}
                            data-moved={moved || undefined}
                            data-stale={a?.stale || undefined}
                            title={[titleOf(c), c.status === 'done' && c.done_at ? `완료 ${new Date(c.done_at).toLocaleDateString()}` : ''].filter(Boolean).join(' · ')}
                            {...dragProps(c)}
                            onClick={() => setDetail(current(c))}
                            className={cx(
                              'group relative flex w-[13.5rem] cursor-pointer flex-col gap-1 rounded-control bg-white/95 py-1.5 pl-2.5 pr-6 text-[12px] shadow-sm ring-1 ring-black/10 hover:ring-primary/40',
                              draggable(c) && 'active:cursor-grabbing',
                              drag === c.id && 'opacity-40',
                              moved && 'ring-2 ring-amber-400',
                              a?.stale && 'ring-2 ring-[#fb923c]',
                            )}
                          >
                            <span className="truncate font-semibold" data-testid="card-title">
                              {titleOf(c)}
                            </span>
                            {cardLines(c, a)}
                            {moreButton(c, 'absolute right-1 top-1 opacity-50 group-hover:opacity-100 focus:opacity-100')}
                          </li>
                        )
                      })}
                      {preview(status) && (
                        <li data-testid="drop-preview" className="flex w-[13.5rem] flex-col justify-center rounded-control border-2 border-dashed border-primary/50 bg-white/50 py-1.5 pl-2 pr-2 text-[12px] font-semibold opacity-60">
                          <span className="truncate">{preview(status)!.title}</span>
                        </li>
                      )}
                      {!list.length && !preview(status) && <li className="self-center px-1 text-xs text-muted/70">—</li>}
                    </ul>
                    {status === 'backlog' && adding && (
                      <div className="mt-2 max-w-sm">
                        <AddCardForm
                          projects={usableProjects.filter(isSelectable)}
                          types={selectableWorkTypes(types)}
                          onCancel={() => setAdding(false)}
                          onAdd={(task) =>
                            void run(async () => {
                              // the same task as a deleted card (0030): that card comes back to Backlog
                              const gone = (await store.listKanban(user.id, true)).find((c) => !!c.deleted_at && taskKey(c) === taskKey(task))
                              if (gone) {
                                await store.setKanbanCardsDeleted([gone.id], false)
                                if (gone.status !== 'backlog') await store.moveKanbanCard({ ...gone, deleted_at: null }, 'backlog', nextSortOrder(cards, 'backlog'), 'manual')
                              } else await store.addKanbanCard({ ...task, user_id: user.id, status: 'backlog', sort_order: nextSortOrder(cards, 'backlog') }, 'manual')
                              setAdding(false)
                            })
                          }
                        />
                      </div>
                    )}
                  </section>
                )
              })}
            </div>
          </div>
          {detail && (
            <CardDetail
              card={detail}
              from={periodFrom ?? addDays(date, -41)}
              to={date}
              title={titleOf(detail)}
              chips={chips(detail)}
              taskIds={detail.memberIds
                .map((id) => rowById.get(id))
                .filter((r): r is KanbanCard => !!r?.task_no)
                .map((r) => ({ id: r.id, label: taskIdText(r, byId), title: titleOf(r) }))}
              onRename={own(detail) ? (rowId, name) => renameTask(rowId, name) : undefined}
              onRetag={own(detail) ? (projectId, label, typeId) => retagCard(detail, projectId, label, typeId) : undefined}
              merges={merges}
              typeName={(id) => (id ? (typeById.get(id)?.name ?? '') : '')}
              mergeTargets={
                own(detail)
                  ? mergeTargets(detail, groups, merges).map((g) => ({ id: g.id, type: g.work_type_id ?? null, title: titleOf(g) }))
                  : undefined
              }
              onMerge={own(detail) ? (targetId) => mergeCard(detail, targetId) : undefined}
              onUndoMerge={own(detail) ? undoMerge : undefined}
              owner={nameOf(detail.user_id) || engineer.name}
              age={age(detail)}
              canMove={own(detail)}
              onMove={(s) => {
                setDetail(null)
                askMove(detail, s)
              }}
              onDelete={() => {
                setDetail(null)
                void deleteCard(detail)
              }}
              onClose={() => setDetail(null)}
            />
          )}
          {pending && (
            <MoveNoteDialog
              title={titleOf(pending.card)}
              project={projectName(pending.card)}
              from={pending.card.status}
              to={pending.to}
              onCancel={() => setPending(null)}
              onConfirm={(note) => {
                const { card, to } = pending
                setPending(null)
                void moveCard(card, to, note)
              }}
            />
          )}
        </>
      )}
    </Card>
  )
}

/** 달력선택: start and end dates; clicking the start offers 1 · 2 · 3 months back from the end */
function RangePicker({ from, to, onChange }: { from: string; to: string; onChange: (r: { from: string; to: string }) => void }) {
  const [quick, setQuick] = useState(false)
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2 px-1 text-xs" data-testid="range-picker">
      <span className="font-semibold text-muted">기간</span>
      <span className="relative">
        <input
          type="date"
          aria-label="Period start"
          className="field !w-auto !px-2 !py-0.5 text-xs"
          value={from}
          max={to}
          onFocus={() => setQuick(true)}
          onClick={() => setQuick(true)}
          onBlur={() => setTimeout(() => setQuick(false), 150)}
          onChange={(e) => e.target.value && onChange({ from: e.target.value, to })}
        />
        {quick && (
          <span className="glass-strong absolute left-0 top-full z-30 mt-1 flex gap-1 rounded-menu p-1" role="group" aria-label="Quick start">
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                className="rounded-chip bg-white/80 px-2 py-0.5 font-semibold shadow-sm hover:bg-white"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange({ from: monthsBefore(to, n), to })
                  setQuick(false)
                }}
              >
                {n}달
              </button>
            ))}
          </span>
        )}
      </span>
      <span className="text-muted">~</span>
      <input
        type="date"
        aria-label="Period end"
        className="field !w-auto !px-2 !py-0.5 text-xs"
        value={to}
        min={from}
        onChange={(e) => e.target.value && onChange({ from: e.target.value < from ? e.target.value : from, to: e.target.value })}
      />
    </div>
  )
}


/** A new Backlog card: the Task, and optionally its project and Type (as in the Daily Log). */
function AddCardForm({
  projects,
  types,
  onAdd,
  onCancel,
}: {
  projects: { id: string; name: string; code: string | null }[]
  types: { id: string; name: string }[]
  onAdd: (task: { group_project_id: string | null; label: string; work_type_id: string | null; description: string }) => void
  onCancel: () => void
}) {
  const [task, setTask] = useState('')
  const [project, setProject] = useState('')
  const [type, setType] = useState('')
  const ok = task.trim() || project
  return (
    <form
      aria-label="New card"
      className="space-y-1.5 rounded-control bg-white/90 p-2 text-sm shadow-sm"
      onSubmit={(e) => {
        e.preventDefault()
        if (ok) onAdd({ group_project_id: project || null, label: '', work_type_id: type || null, description: task.trim() })
      }}
    >
      <input autoFocus aria-label="Task" className="field !px-2 !py-1 text-sm" placeholder="Task (업무)" value={task} onChange={(e) => setTask(e.target.value)} />
      <select aria-label="Project" className="field !px-2 !py-1 text-sm" value={project} onChange={(e) => setProject(e.target.value)}>
        <option value="">Project (선택)</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {displayName(p as never)}
          </option>
        ))}
      </select>
      <select aria-label="Type" className="field !px-2 !py-1 text-sm" value={type} onChange={(e) => setType(e.target.value)}>
        <option value="">Type (선택)</option>
        {types.map((w) => (
          <option key={w.id} value={w.id}>
            {w.name}
          </option>
        ))}
      </select>
      <div className="flex justify-end gap-1">
        <Button type="button" variant="neutral" className="!px-2 !py-1 text-xs" onClick={onCancel}>
          취소
        </Button>
        <Button type="submit" className="!px-2 !py-1 text-xs" disabled={!ok}>
          추가
        </Button>
      </div>
    </form>
  )
}
