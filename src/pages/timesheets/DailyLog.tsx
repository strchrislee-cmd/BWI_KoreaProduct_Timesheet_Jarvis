import { ChartPie, CircleAlert, GripVertical, LayoutDashboard, List, Plus, Sparkles, Upload } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { SLOTS_CHANGED } from '../../components/ReminderToast'
import { TimeRangePicker } from '../../components/TimeRangePicker'
import { askConfirm } from '../../components/confirm'
import { Button, Card, ErrorNote, Loading, Pill, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { isNewProject, isSelectable } from '../../domain/projects'
import { SLOTS_PER_DAY, SLOT_HOURS, currentSlot, shownWorkSlots, timeToSlot, todayLocal } from '../../domain/time'
import type { TaskTemplate, TimeSlot } from '../../domain/types'
import { useAsync, useFillToViewport, useIsMobile, useMinuteClock } from '../../lib/hooks'
import { useT } from '../../lib/i18n'
import { sortItems } from '../../lib/ordering'
import { categoryColor, chipBg, templateColor } from './colors'
import { DailyGrid, type GridColors, type GridOptionsApi } from './grid/DailyGrid'
import { applyTemplate, cellText, effectiveSlot, type CellChange, type GridContext } from './grid/gridModel'
import { cardKey, collapseCards, pastTaskNames, type KanbanCard, type KanbanGroup } from '../../domain/kanban'
import { mergeRows, mergeSlots } from '../../domain/cardMerges'
import { RowCardMenu } from './RowCardMenu'
import { RowMomentEditor } from './RowMomentEditor'
import { momentLabel, rowMoments } from '../../domain/galaxy'
import { wikiHref } from '../../domain/wiki'
import { ImportWizard } from './ImportWizard'
import { TemplatesTable } from './TemplatesTable'
import { TodayDonut } from './TodayDonut'
import { DotGrid, EdgeDock, EdgeDropHint, LayoutToast, LayoutWindow, SidePanel, useWindowLayout } from './layout/WindowLayout'
import { canvasHeight, type PanelId, type SidePanelId } from '../../lib/layout'
import { MobileDayLog } from './mobile/MobileDayLog'
import { displayName } from './projectUi'
import { useTimesheets } from './TimesheetsLayout'
import { useColorPrefs } from './useColorPrefs'
import { PlanHint } from './planUi'
import { syncKanban } from '../../data/kanbanSync'
import { EMPTY_TASK_CONFIRM, QUICK_SLOTS, QUICK_TASKS, quickTaskFor, quickTaskName, slotOf } from '../../domain/quickTasks'
import { QuickSlotTabs } from './QuickSlotTabs'
import { WORK_TYPE_GRAY, withPersonalColors } from '../../domain/workTypes'
import { orgRows } from '../../domain/org'
import { TeamPicker, TeamSheets, type SheetBase } from './TeamSheets'
import { applyItems, type AiCleanupResult, type ProposalItem } from '../../domain/aiCleanup'
import { ApplyItemsDialog } from './ProposalDialogs'
import { proposalsChanged, useProposals } from './TimeLogProposals'
import { fieldNames } from './ProposalDiff'

/** Task(업무)가 빈 줄을 업무 빠른 등록에 넣을 때 묻는 앱 안 확인 창 (지우는 일이 아니라 파랑 버튼) */
function askEmptyTask() {
  const [title, message] = EMPTY_TASK_CONFIRM.split('\n')
  return askConfirm({ title, message, confirm: '저장', tone: 'primary' })
}

export function DailyLog() {
  const tr = useT()
  const { store } = useStore()
  const user = useUser()
  const { search } = useLocation()
  const { date, setDate, engineer, projects, usableProjects, aliases, workTypes, nonwork, latestImport, reloadMaster, profiles, visible, aiEnabled } = useTimesheets()
  const nonworkNames = useMemo(() => nonwork.map((x) => x.name), [nonwork])
  const canEdit = engineer.id === user.id || user.role === 'admin'

  const q = useAsync(() => store.listSlots(engineer.id, date, date), [store, engineer.id, date])
  // the reminder toast saved something for this day: show it
  useEffect(() => {
    const onSaved = (e: Event) => (e as CustomEvent<{ date: string }>).detail.date === date && q.reload()
    window.addEventListener(SLOTS_CHANGED, onSaved)
    return () => window.removeEventListener(SLOTS_CHANGED, onSaved)
  }, [date, q.reload])
  const templatesQ = useAsync(() => store.listTemplates(user.id), [store, user.id])
  /** this person's cards: the Task column suggests their earlier Tasks of the same Project · Type */
  const cardsQ = useAsync(() => store.listKanban(engineer.id), [store, engineer.id])
  const [localOrder, setLocalOrder] = useState<string[] | null>(null) // optimistic drag order
  useEffect(() => setLocalOrder(null), [templatesQ.data])
  const templates = useMemo(() => {
    const list = [...(templatesQ.data ?? [])].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
    if (!localOrder) return list
    const rank = new Map(localOrder.map((id, i) => [id, i]))
    return list.sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9))
  }, [templatesQ.data, localOrder])
  const [slots, setSlots] = useState<Map<number, TimeSlot>>(new Map())
  const [error, setError] = useState<Error | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [importing, setImporting] = useState(false)
  const [selection, setSelection] = useState<{ rows: number[]; active: number }>({ rows: [], active: 0 })
  const page = useRef<HTMLDivElement>(null)
  const fillHeight = useFillToViewport(page) // wide screens: end where the left navigation ends
  const filled = fillHeight !== undefined
  const isMobile = useIsMobile() // phones get a tap-friendly list instead of the spreadsheet
  const undoStack = useRef<CellChange[][]>([])
  const colorPrefs = useColorPrefs()
  const { prefs } = colorPrefs
  const clock = useMinuteClock()
  const now = date === todayLocal(clock) ? currentSlot(clock) : null

  // Working hours of this day: saved per day, else the profile default (Settings → Work hours).
  const workDayQ = useAsync(() => store.getWorkDay(engineer.id, date), [store, engineer.id, date])
  const [hoursEdit, setHoursEdit] = useState<{ key: string; start: string; end: string } | null>(null)
  const dayKey = `${engineer.id}-${date}`
  const hours =
    hoursEdit?.key === dayKey
      ? hoursEdit
      : workDayQ.data
        ? { start: workDayQ.data.start_time, end: workDayQ.data.end_time }
        : { start: engineer.work_start, end: engineer.work_end }

  async function changeHours(range: { start: string; end: string }) {
    setHoursEdit({ key: dayKey, ...range })
    try {
      await store.saveWorkDay({ user_id: engineer.id, work_date: date, start_time: range.start, end_time: range.end })
      setError(null)
    } catch (e) {
      setError(e as Error)
    }
  }

  useEffect(() => {
    if (q.data) setSlots(new Map(q.data.map((s) => [s.slot_index, s])))
  }, [q.data])
  useEffect(() => {
    undoStack.current = []
  }, [date, engineer.id])

  const byId = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects])
  // Types in this user's own colours (Daily Log dropdown → … on a Type); the team colours stay in Projects
  const myWorkTypes = useMemo(() => withPersonalColors(workTypes, prefs.categoryColors), [workTypes, prefs.categoryColors])
  const workTypeById = useMemo(() => new Map(myWorkTypes.map((w) => [w.id, w])), [myWorkTypes])

  // the … in front of a row (2026-12-08): the row's Kanban card — its task's card on the board (Project · Type · Task,
  // card merges counted) — with the same menu as on the Daily Kanban (이동 · 상세 보기 · 카드 삭제)
  const mergesQ = useAsync(() => store.listCardMerges(), [store])
  const merges = useMemo(() => mergesQ.data ?? [], [mergesQ.data])
  const cardRows = useMemo(() => mergeRows(cardsQ.data ?? [], merges), [cardsQ.data, merges])
  const cardGroups = useMemo(() => collapseCards(cardRows), [cardRows])
  const cardOfRow = (i: number): KanbanGroup | undefined => {
    const s = slots.get(i)
    if (!s || s.kind !== 'work') return undefined
    const key = cardKey(mergeSlots([s], merges)[0])
    return cardGroups.find((c) => cardKey(c) === key)
  }
  const [rowCard, setRowCard] = useState<{ index: number; anchor: DOMRect } | null>(null)
  const closeRowCard = useCallback(() => setRowCard(null), [])
  useEffect(() => setRowCard(null), [date, engineer.id])
  const openCard = rowCard ? cardOfRow(rowCard.index) : undefined
  // Moment (2026-12-13, 0046): the moments of the day's row cards; a row shows those written with its Content (M1 …)
  const dayCardIds = useMemo(() => {
    const ids = new Set<string>()
    for (const i of slots.keys()) for (const id of cardOfRow(i)?.memberIds ?? []) ids.add(id)
    return [...ids].sort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots, cardGroups, merges])
  const momentsQ = useAsync(() => (dayCardIds.length ? store.listMomentsOfCards(dayCardIds) : Promise.resolve([])), [store, dayCardIds.join(',')])
  const momentsOfRow = (i: number) => {
    const c = cardOfRow(i)
    const s = slots.get(i)
    if (!c?.group_project_id || !s) return []
    return rowMoments(momentsQ.data ?? [], c.memberIds, s.details).map((m) => ({ id: m.id, label: momentLabel(m), title: m.title, href: wikiHref({ project: c.group_project_id, moment: m.id }) }))
  }
  // M after ↵: the moment popup for the row's card (my own sheet only)
  const [momentRow, setMomentRow] = useState<number | null>(null)
  useEffect(() => setMomentRow(null), [date, engineer.id])
  const momentCard = momentRow !== null ? cardOfRow(momentRow) : undefined
  const projectLabel = (c: KanbanCard) => {
    const p = c.group_project_id ? byId.get(c.group_project_id) : undefined
    return p ? displayName(p) : c.label ? `⚠ ${c.label}` : ''
  }
  const cardChips = (c: KanbanCard) => {
    const p = c.group_project_id ? byId.get(c.group_project_id) : undefined
    const name = projectLabel(c)
    const w = c.work_type_id ? workTypeById.get(c.work_type_id) : undefined
    return (
      <>
        {name && (
          <span data-chip="project" className="te-clip rounded-chip px-1.5 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: chipBg(categoryColor('work', p, prefs)) }} title={name}>
            {name}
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
  const newProjects = projects.filter((p) => !p.hidden && isNewProject(p, latestImport))

  // Lunch (Settings → Work hours, default 12:00–13:00) shows as 점심 unless something else is saved.
  const lunch = useMemo(() => {
    const set = new Set<number>()
    for (let i = timeToSlot(engineer.lunch_start); i < timeToSlot(engineer.lunch_end); i++) set.add(i)
    return set
  }, [engineer.lunch_start, engineer.lunch_end])

  // quick-add items of all four presets, the one in use first (a row takes the first that matches)
  const quickOrder = useMemo(() => {
    const first = (t: TaskTemplate) => (slotOf(prefs.quickSlots, t.id) === prefs.quickSlots.active ? 0 : 1)
    return [...templates].sort((a, b) => first(a) - first(b) || a.sort_order - b.sort_order)
  }, [templates, prefs.quickSlots])

  const ctx = useMemo<GridContext>(
    () => ({
      // the dropdown offers the projects in this person's lists (적용범위); names come from every readable one
      projects: usableProjects,
      aliases,
      byId,
      workTypes: myWorkTypes,
      workTypeById,
      saved: slots,
      lunch,
      blank: (index) => ({ user_id: engineer.id, work_date: date, slot_index: index, kind: 'work', group_project_id: null, label: '', description: '', details: '', focus: null, work_type_id: null }),
      color: (kind, projectId, label) => categoryColor(kind, projectId ? byId.get(projectId) : undefined, prefs, label),
      nonwork: nonworkNames,
      // my own log: a Task that is one of my quick-add items shows as a chip in that item's colour
      quickColor:
        engineer.id === user.id
          ? (s) => {
              const t = quickTaskFor(quickOrder, s)
              return t ? templateColor(t, t.group_project_id ? byId.get(t.group_project_id) : undefined, prefs) : null
            }
          : undefined,
      pastTasks: (s, query) => pastTaskNames(cardsQ.data ?? [], s, query),
    }),
    [usableProjects, aliases, byId, myWorkTypes, workTypeById, slots, lunch, engineer.id, user.id, date, prefs, nonworkNames, quickOrder, cardsQ.data],
  )

  const colorOfTemplate = (t: TaskTemplate) => templateColor(t, t.group_project_id ? byId.get(t.group_project_id) : undefined, prefs)
  const gridColors: GridColors = {
    saved: prefs.palette,
    isCustom: colorPrefs.isCustom,
    setCategory: (key, hex) => void colorPrefs.setCategoryColor(key, hex),
    save: (hex) => void colorPrefs.savePreset(hex),
    removeSaved: (hex) => void colorPrefs.removePreset(hex),
    template: colorOfTemplate,
  }

  const rows = useMemo(() => {
    if (showAll) return Array.from({ length: SLOTS_PER_DAY }, (_, i) => i)
    // from 30 minutes before work starts to 30 minutes after it ends
    const { first, last } = shownWorkSlots(hours.start, hours.end)
    const set = new Set<number>(slots.keys())
    for (let i = first; i <= last; i++) set.add(i)
    return [...set].sort((a, b) => a - b)
  }, [showAll, hours.start, hours.end, slots])

  /** Save changes optimistically; `record` keeps the previous state for Ctrl+Z. */
  async function persist(changes: CellChange[], record = true) {
    const real = changes.filter((c) => c.slot || slots.has(c.index)) // deleting nothing is a no-op
    if (!real.length) return
    if (record) undoStack.current.push(real.map((c) => ({ index: c.index, slot: slots.get(c.index) ?? null })))
    setSlots((prev) => {
      const m = new Map(prev)
      for (const c of real) (c.slot ? m.set(c.index, c.slot) : m.delete(c.index))
      return m
    })
    try {
      await store.saveSlots(real.flatMap((c) => (c.slot ? [c.slot] : [])))
      await store.clearSlots(engineer.id, date, real.filter((c) => !c.slot).map((c) => c.index))
      setError(null)
      if (engineer.id === user.id) syncBoard()
    } catch (e) {
      setError(e as Error)
      q.reload()
    }
  }

  /** The Daily Kanban follows your own log (the task logged now → Doing); never blocks the log. */
  function syncBoard() {
    const clockNow = new Date()
    const nowSlot = date === todayLocal(clockNow) ? (currentSlot(clockNow)?.slot ?? null) : null
    void store
      .listSlots(user.id, date, date)
      .then((day) => syncKanban(store, user.id, day, nowSlot, nonworkNames))
      // new Tasks join the suggestions
      .then((changed) => changed && cardsQ.reload())
      .catch((e) => console.warn('Daily Kanban sync failed', e))
  }

  function undo() {
    const last = undoStack.current.pop()
    if (last) void persist(last, false)
  }

  // AI 정리 of your own day, and correction proposals sent to you: a diff to choose from, then applied
  // through persist (Ctrl+Z works, the Daily Kanban follows)
  const [aiResult, setAiResult] = useState<AiCleanupResult | null>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiNotice, setAiNotice] = useState('')
  const [openProposal, setOpenProposal] = useState<string | null>(null)
  const proposalsQ = useProposals()
  const received = engineer.id === user.id ? (proposalsQ.data ?? []).filter((p) => p.status === 'open' && p.owner_id === user.id) : []
  const shownProposal = received.find((p) => p.id === openProposal && p.work_date === date)
  const nameOf = (id: string) => profiles.find((p) => p.id === id)?.name ?? '알 수 없음'

  async function runAiCleanup() {
    setAiBusy(true)
    setAiNotice('')
    try {
      setAiResult(await store.aiCleanup(date, user.id))
      setError(null)
    } catch (e) {
      setError(e as Error)
    }
    setAiBusy(false)
  }

  /** apply the chosen changes; half hours changed since the proposal are left alone */
  async function applyChosen(items: ProposalItem[]) {
    const { slots: next, skipped } = applyItems(slots, items)
    await persist(next.map((s) => ({ index: s.slot_index, slot: s })))
    setAiNotice(`${items.length - skipped}개 적용했습니다${skipped ? ` · ${skipped}개는 그사이 바뀐 칸이 있어 건너뛰었습니다` : ''} (Ctrl+Z로 되돌리기)`)
  }

  const onSelectionChange = useCallback((rowsSel: number[], active: number) => setSelection({ rows: rowsSel, active }), [])

  // Quick add preset slots: only the slot in use shows in the table, the Task dropdown and on phones
  const quickSlots = prefs.quickSlots
  const slotTemplates = templates.filter((t) => slotOf(quickSlots, t.id) === quickSlots.active)
  const updateSlots = (fn: (s: typeof quickSlots) => typeof quickSlots) => void colorPrefs.update((p) => ({ ...p, quickSlots: fn(p.quickSlots) }))

  /** Save a repeated task (category, MID, sub category — never the content); returns false when it already exists. */
  async function createTemplate(t: Pick<TaskTemplate, 'kind' | 'group_project_id' | 'label' | 'description' | 'work_type_id'>): Promise<boolean> {
    const exists = slotTemplates.some(
      (x) =>
        x.kind === t.kind &&
        x.group_project_id === t.group_project_id &&
        x.label === t.label &&
        x.description === t.description &&
        x.work_type_id === t.work_type_id,
    )
    if (exists) return false
    try {
      const id = await store.addTemplate({ ...t, user_id: user.id, sort_order: slotTemplates.length + 1, color: null })
      // a new item goes into the slot in use (slot 1 is the default, nothing to store)
      if (quickSlots.active !== 0) updateSlots((s) => ({ ...s, of: { ...s.of, [id]: s.active } }))
      templatesQ.reload()
      return true
    } catch (e) {
      setError(e as Error)
      return false
    }
  }

  /** the + in front of a row: everything but the time and the content becomes a repeated task */
  async function rowToTemplate(index: number): Promise<string> {
    const s = effectiveSlot(ctx, index)
    if (!s || (!s.description.trim() && !s.label.trim() && !s.group_project_id)) return ''
    const t = { kind: s.kind, group_project_id: s.group_project_id, label: s.label, description: s.description, work_type_id: s.work_type_id }
    if (!s.description.trim() && !(await askEmptyTask())) return ''
    const name = [cellText(s, 'category', ctx.byId), cellText(s, 'mid', ctx.byId, ctx.workTypeById), quickTaskName(s)].filter(Boolean).join(' · ')
    return (await createTemplate(t)) ? `${QUICK_TASKS}에 추가: ${name}` : `이미 ${QUICK_TASKS}에 있습니다: ${name}`
  }

  async function saveSelectedRowAsTemplate() {
    const s = effectiveSlot(ctx, selection.active)
    if (!s || (!s.description.trim() && !s.label.trim() && !s.group_project_id)) {
      setError(new Error('선택한 행에 프로젝트나 업무 내용이 없습니다.'))
      return
    }
    if (!s.description.trim() && !(await askEmptyTask())) return
    void createTemplate({ kind: s.kind, group_project_id: s.group_project_id, label: s.label, description: s.description, work_type_id: s.work_type_id })
  }

  async function updateTemplate(id: string, patch: Parameters<typeof store.updateTemplate>[1]) {
    try {
      await store.updateTemplate(id, patch)
      templatesQ.reload()
    } catch (e) {
      setError(e as Error)
    }
  }

  /** New manual order of repeated tasks (drag in the dropdown or the chips). */
  async function reorderTemplates(ids: string[]) {
    setLocalOrder(ids)
    if (prefs.sort.template !== 'manual') void colorPrefs.update((p) => ({ ...p, sort: { ...p.sort, template: 'manual' } }))
    try {
      for (const [i, id] of ids.entries()) {
        const t = templates.find((x) => x.id === id)
        if (t && t.sort_order !== i + 1) await store.updateTemplate(id, { sort_order: i + 1 })
      }
      templatesQ.reload()
    } catch (e) {
      setError(e as Error)
    }
  }

  const optionsApi: GridOptionsApi = {
    sort: prefs.sort,
    categoryOrder: prefs.categoryOrder,
    typeOrder: prefs.typeOrder,
    setSort: (list, mode) => void colorPrefs.update((p) => ({ ...p, sort: { ...p.sort, [list]: mode } })),
    reorderCategories: (keys) =>
      void colorPrefs.update((p) => ({
        ...p,
        categoryOrder: [...keys, ...p.categoryOrder.filter((k) => !keys.includes(k))],
        sort: { ...p.sort, category: 'manual' },
      })),
    reorderTemplates: (ids) => void reorderTemplates(ids),
    reorderTypes: (ids) =>
      void colorPrefs.update((p) => ({ ...p, typeOrder: [...ids, ...p.typeOrder.filter((k) => !ids.includes(k))], sort: { ...p.sort, type: 'manual' } })),
    renameTemplate: (id, name) => void updateTemplate(id, { description: name }),
    deleteTemplate: (id) => void deleteTemplate(id),
    setTemplateColor: (id, hex) => void updateTemplate(id, { color: hex }),
  }

  // the repeated-task table on the right follows the same sort as the Task dropdown
  const chips = sortItems(slotTemplates, prefs.sort.template, { key: (t) => t.id, name: quickTaskName, created: (t) => t.created_at }, templates.map((t) => t.id))

  async function deleteTemplate(id: string) {
    try {
      await store.deleteTemplate(id)
      if (id in quickSlots.of) updateSlots((s) => ({ ...s, of: Object.fromEntries(Object.entries(s.of).filter(([k]) => k !== id)) }))
      templatesQ.reload()
    } catch (e) {
      setError(e as Error)
    }
  }

  async function mapLabel(label: string, groupProjectId: string) {
    try {
      await store.addAlias(groupProjectId, label, user.role !== 'admin') // L1–L3: personal alias
      await persist(
        [...slots.values()]
          .filter((s) => s.kind === 'work' && !s.group_project_id && s.label === label)
          .map((s) => ({ index: s.slot_index, slot: { ...s, group_project_id: groupProjectId } })),
      )
      reloadMaster()
    } catch (e) {
      setError(e as Error)
    }
  }

  // windows on a dot grid (move / resize / right-edge dock), saved per user; phones keep the fixed layout
  const layout = useWindowLayout({
    saved: prefs.layout,
    onSave: (next) => void colorPrefs.update((p) => ({ ...p, layout: next })),
    page,
    enabled: !isMobile,
  })
  // Team: the people you may read (Org Chart); the window shows only when there is someone
  const teamRows = useMemo(() => {
    const list = orgRows(profiles).filter((r) => r.person.id !== user.id && visible.has(r.person.id))
    const top = Math.min(...list.map((r) => r.depth))
    return list.map((r) => ({ ...r, depth: r.depth - top }))
  }, [profiles, visible, user.id])
  const teamShown = prefs.teamView.flatMap((id) => teamRows.find((r) => r.person.id === id)?.person ?? [])
  const setTeamView = (ids: string[]) => void colorPrefs.update((p) => ({ ...p, teamView: ids }))
  const sidePanels: SidePanelId[] = ['today', 'quick', ...(teamRows.length ? (['team'] as const) : [])]
  const inEdge = (id: SidePanelId) => layout.enabled && layout.cur.edge[id]
  const onPage: PanelId[] = ['log', ...sidePanels.filter((id) => !inEdge(id))]
  const canvas = layout.canvas && layout.rects
  const fitHeight = filled || !!canvas

  const work = [...slots.values()].filter((s) => s.kind === 'work')
  const total = work.length * SLOT_HOURS
  const breakdown = new Map<string, { hours: number; color: string }>()
  for (const s of work) {
    const key = s.group_project_id ? displayName(byId.get(s.group_project_id)!) : `⚠ ${s.label || 'Unmapped'}`
    const cur = breakdown.get(key) ?? { hours: 0, color: ctx.color(s.kind, s.group_project_id) }
    breakdown.set(key, { ...cur, hours: cur.hours + SLOT_HOURS })
  }
  const unmappedLabels = [...new Set(work.filter((s) => !s.group_project_id && s.label).map((s) => s.label))]

  // the Planner's events whose author is in the people lists (test accounts' stay out of sight)
  const planAuthors = useMemo(() => new Set(profiles.map((p) => p.id)), [profiles])
  const logCard = (
    <Card
      className={cx('relative flex min-h-0 flex-col', fitHeight && 'h-full')}
      title={
        <span
          className={cx('flex items-center gap-2', layout.enabled && 'cursor-grab touch-none select-none')}
          onPointerDown={(e) => layout.startMove('log', e)}
          title={layout.enabled ? '끌어서 옮기기 (배치 편집)' : undefined}
          data-testid="log-handle"
        >
          {layout.enabled && <GripVertical size={16} className="-ml-1 text-muted" aria-hidden />}
          {tr('30-min Log')}
        </span>
      }
      action={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <TimeRangePicker
            start={hours.start}
            end={hours.end}
            targetHours={engineer.daily_target_hours}
            lunchStart={engineer.lunch_start}
            lunchEnd={engineer.lunch_end}
            disabled={!canEdit}
            onChange={(r) => void changeHours(r)}
          />
          <label className="flex items-center gap-1 text-sm text-muted">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> 24h
          </label>
          {canEdit && (
            <Button variant="outline" onClick={() => setImporting(true)}>
              <Upload size={16} /> Import .xlsx
            </Button>
          )}
          {aiEnabled && engineer.id === user.id && (
            <Button variant="ghost" disabled={aiBusy} onClick={() => void runAiCleanup()} title="AI가 Project · Type · Task를 살펴보고 고칠 곳을 제안합니다 (확인 후 적용)">
              <Sparkles size={16} /> {aiBusy ? 'AI가 살펴보는 중…' : 'AI 정리'}
            </Button>
          )}
          {layout.enabled && !layout.editing && (
            <Button variant="ghost" onClick={layout.beginEdit} title="창을 옮기고 크기를 바꿉니다">
              <LayoutDashboard size={16} /> 배치 편집
            </Button>
          )}
        </div>
      }
    >
      <ErrorNote error={error ?? q.error ?? colorPrefs.error} />
      {aiNotice && (
        <p className="mb-2 rounded-control bg-emerald-50 px-3 py-1.5 text-sm text-emerald-900" role="status">
          {aiNotice}
        </p>
      )}
      {q.loading && !q.data ? (
        <Loading />
      ) : isMobile ? (
        <MobileDayLog
          key={`${engineer.id}-${date}`}
          rows={rows}
          ctx={ctx}
          templates={slotTemplates}
          templateColor={colorOfTemplate}
          now={now}
          readOnly={!canEdit}
          onChange={(changes) => void persist(changes)}
          rowMoments={momentsOfRow}
          canWriteMoment={(i) => !!cardOfRow(i)?.group_project_id}
          onRowMoment={engineer.id === user.id ? setMomentRow : undefined}
        />
      ) : (
        <div className={cx('min-h-0 flex-1 overflow-auto', !fitHeight && 'max-h-[70vh]')} data-testid="grid-scroll">
          <DailyGrid
            key={`${engineer.id}-${date}`}
            rows={rows}
            ctx={ctx}
            templates={slotTemplates}
            colors={gridColors}
            options={optionsApi}
            layout={prefs.grid}
            onLayoutChange={(grid) => void colorPrefs.update((p) => ({ ...p, grid }))}
            now={now}
            readOnly={!canEdit}
            onChange={(changes) => void persist(changes)}
            onUndo={undo}
            onCreateTemplate={(t) => void createTemplate(t)}
            onRowToTemplate={rowToTemplate}
            hasRowCard={(i) => !!cardOfRow(i)}
            onRowCard={engineer.id === user.id ? (i, anchor) => setRowCard((r) => (r?.index === i ? null : { index: i, anchor })) : undefined}
            rowMoments={momentsOfRow}
            canWriteMoment={(i) => !!cardOfRow(i)?.group_project_id}
            onRowMoment={engineer.id === user.id ? setMomentRow : undefined}
            onSelectionChange={onSelectionChange}
          />
        </div>
      )}
      {rowCard && (
        <RowCardMenu
          key={rowCard.index}
          card={openCard}
          rows={cardRows}
          groups={cardGroups}
          merges={merges}
          anchor={rowCard.anchor}
          chips={openCard && cardChips(openCard)}
          project={openCard ? projectLabel(openCard) : ''}
          byId={byId}
          typeName={(id) => (id ? (workTypeById.get(id)?.name ?? '') : '')}
          owner="나"
          date={date}
          onClose={closeRowCard}
          onChanged={(rowsToo) => {
            cardsQ.reload()
            mergesQ.reload()
            if (rowsToo) q.reload()
          }}
          onError={setError}
        />
      )}
      {momentCard && momentRow !== null && (
        <RowMomentEditor
          card={momentCard}
          content={slots.get(momentRow)?.details ?? ''}
          onClose={() => setMomentRow(null)}
          onSaved={() => {
            setMomentRow(null)
            momentsQ.reload()
          }}
        />
      )}
      {/* Gantt Planner (2026-12-06): this person's events of the day, as a faint strip at the right edge */}
      {!isMobile && <PlanHint who={engineer.id} day={date} visible={planAuthors} projects={projects} />}
    </Card>
  )
  const todayPanel = (
    <SidePanel
      id="today"
      layout={layout}
      title={tr('Today')}
      testId="today-panel"
      actions={
        <span className="flex rounded-control bg-black/5 p-0.5" role="group" aria-label="Today view">
          {(
            [
              ['list', '목록', <List key="l" size={14} />],
              ['graph', '그래프', <ChartPie key="g" size={14} />],
            ] as const
          ).map(([v, label, icon]) => (
            <button
              key={v}
              type="button"
              aria-pressed={prefs.todayView === v}
              aria-label={label}
              title={label}
              className={cx('rounded-[7px] p-1', prefs.todayView === v ? 'bg-white text-primary shadow-sm' : 'text-muted hover:text-ink')}
              onClick={() => void colorPrefs.update((p) => ({ ...p, todayView: v }))}
            >
              {icon}
            </button>
          ))}
        </span>
      }
    >
      {prefs.todayView === 'graph' ? (
        <>
          <TodayDonut items={[...breakdown].map(([name, v]) => ({ name, hours: v.hours, color: v.color }))} total={total} />
          <p className="mt-2 text-center text-xs text-muted">
            {tr('target')} {engineer.daily_target_hours}h · % = 오늘 기록한 시간 중 비율
          </p>
        </>
      ) : (
        // a wide window (≥ 28rem): the total on the left, the hours on the right
        <div className="@md:flex @md:items-start @md:gap-6">
          <div className="shrink-0">
            <div className="font-display text-5xl font-extrabold text-primary" data-testid="today-total">
              {Math.floor(total)}h {total % 1 ? '30m' : '00m'}
            </div>
            <p className="mb-3 text-sm text-muted">{tr('target')} {engineer.daily_target_hours}h</p>
          </div>
          <ul className="min-w-0 space-y-1.5 text-sm @md:flex-1 @md:pt-2" aria-label="Today hours">
            {[...breakdown.entries()]
              .sort((a, b) => b[1].hours - a[1].hours)
              .map(([name, v]) => (
                <li key={name} className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: v.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="te-clip" title={name}>
                      {name}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">{v.hours.toFixed(1)}h</span>
                </li>
              ))}
          </ul>
        </div>
      )}
    </SidePanel>
  )

  const quickPanel = (
    <SidePanel
      id="quick"
      layout={layout}
      title={tr('Quick add')}
      testId="templates-panel"
      actions={
        canEdit && (
          <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => void saveSelectedRowAsTemplate()}>
            <Plus size={14} /> 선택한 행 저장
          </Button>
        )
      }
    >
      <QuickSlotTabs
        slots={quickSlots}
        counts={Array.from({ length: QUICK_SLOTS }, (_, i) => templates.filter((t) => slotOf(quickSlots, t.id) === i).length)}
        onPick={(i) => updateSlots((s) => ({ ...s, active: i }))}
        onRename={(i, name) => updateSlots((s) => ({ ...s, names: s.names.map((n, k) => (k === i ? name : n)) }))}
      />
      {slotTemplates.length === 0 ? (
        <p className="text-sm text-muted">
          {templates.length > 0 && <>이 프리셋은 비어 있습니다. </>}자주 하는 업무를 등록해 두세요. 행 앞 <strong>+</strong>를 누르거나, 행을 고르고 <strong>선택한 행 저장</strong>, 또는 {tr('Task')} 칸에 입력한 뒤 <strong>{QUICK_TASKS}에 추가</strong>를 고르면 됩니다.
        </p>
      ) : (
        <TemplatesTable
          items={chips}
          ctx={ctx}
          colorOf={colorOfTemplate}
          canEdit={canEdit}
          selectedCount={selection.rows.length}
          onApply={(t) => void persist(selection.rows.map((r) => ({ index: r, slot: applyTemplate(effectiveSlot(ctx, r), r, t, ctx) })))}
          onReorder={(ids) => void reorderTemplates(ids)}
          onRename={(id, n) => void updateTemplate(id, { description: n })}
          onDelete={(id) => void deleteTemplate(id)}
          onColor={(id, hex) => void updateTemplate(id, { color: hex })}
          palette={{ saved: prefs.palette, onSave: (hex) => void colorPrefs.savePreset(hex), onRemove: (hex) => void colorPrefs.removePreset(hex) }}
        />
      )}
    </SidePanel>
  )

  const teamPanel = (
    <SidePanel id="team" layout={layout} title={tr('Team')} testId="team-panel">
      <p className="mb-2 text-xs text-muted">체크한 사람의 30분 기록이 내 기록 아래에 체크한 순서대로 나옵니다 (읽기 전용) · 끌어서 순서 바꾸기</p>
      <TeamPicker people={teamRows} checked={prefs.teamView} onChange={setTeamView} />
    </SidePanel>
  )
  const panel = (id: PanelId) => (id === 'log' ? logCard : id === 'today' ? todayPanel : id === 'quick' ? quickPanel : teamPanel)
  const sheet: SheetBase = {
    date,
    base: { projects: usableProjects, aliases, byId, workTypes: myWorkTypes, workTypeById, color: ctx.color, nonwork: nonworkNames },
    colors: gridColors,
    options: optionsApi,
    layout: prefs.grid,
    onLayoutChange: (grid) => void colorPrefs.update((p) => ({ ...p, grid })),
    now,
    isMobile,
  }
  const teamSheets = <TeamSheets people={teamShown} sheet={sheet} onHide={(id) => setTeamView(prefs.teamView.filter((x) => x !== id))} />

  // shown under the windows (default layout: in the right column)
  const notices = (
    <>
        {newProjects.length > 0 && (
          <Card tone="accent" title={`${newProjects.length} new group project${newProjects.length > 1 ? 's' : ''} detected`}>
            <ul className="mb-3 space-y-1.5">
              {newProjects.map((p) => (
                <li key={p.id} className="truncate rounded-control bg-white/90 px-3 py-1.5 text-sm font-semibold text-ink">
                  {p.name}
                </li>
              ))}
            </ul>
            <Link to={{ pathname: '/projects/mapping', search }} className="inline-block rounded-control bg-white px-4 py-1.5 text-sm font-semibold text-ink">
              Map now
            </Link>
          </Card>
        )}

        {unmappedLabels.length > 0 && (
          <Card tone="sage" title={<span className="flex items-center gap-2"><CircleAlert size={18} /> {tr('Unmapped categories')}</span>}>
            <p className="mb-2 text-sm text-muted">
              {user.role === 'admin'
                ? 'These hours are not in any group project yet. Pick one to save an alias for everyone.'
                : '아직 그룹 프로젝트에 연결되지 않은 시간입니다. 하나를 고르면 내 별칭(나에게만 적용)으로 저장됩니다.'}
            </p>
            <ul className="space-y-2">
              {unmappedLabels.map((label) => (
                <li key={label} className="flex items-center gap-2">
                  <Pill tone="orange">{label}</Pill>
                  <select
                    aria-label={`Map ${label}`}
                    className="field !py-1 text-sm"
                    defaultValue=""
                    disabled={!canEdit}
                    onChange={(e) => e.target.value && void mapLabel(label, e.target.value)}
                  >
                    <option value="">Map to…</option>
                    {usableProjects
                      .filter(isSelectable)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {displayName(p)}
                        </option>
                      ))}
                  </select>
                </li>
              ))}
            </ul>
          </Card>
        )}
    </>
  )

  const names = fieldNames(byId, workTypeById)

  return (
    <>
      {received.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-card bg-amber-50/95 px-4 py-2 text-sm shadow-sm" data-testid="proposal-banner">
          <strong>받은 수정 제안 {received.length}건</strong>
          {received.map((p) => (
            <button
              key={p.id}
              type="button"
              className="rounded-chip bg-white px-2 py-1 text-xs font-semibold shadow-sm hover:bg-white/70"
              onClick={() => {
                if (p.work_date !== date) setDate(p.work_date)
                setOpenProposal(p.id)
              }}
            >
              {p.work_date.slice(5).replace('-', '/')} · {nameOf(p.author_id)} · {p.items.length}줄
            </button>
          ))}
        </div>
      )}
      {canvas ? (
        <>
          <div
            ref={page}
            className="relative"
            style={{ height: Math.max(canvasHeight(canvas, onPage), layout.editing ? (fillHeight ?? 0) : 0) }}
            data-testid="daily-log-page"
            data-layout="grid"
          >
            {layout.editing && <DotGrid />}
            {onPage.map((id) => (
              <LayoutWindow key={id} id={id} layout={layout}>
                {panel(id)}
              </LayoutWindow>
            ))}
          </div>
          {teamSheets}
          {(newProjects.length > 0 || unmappedLabels.length > 0) && <div className="mt-4 grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">{notices}</div>}
        </>
      ) : (
        <div
          ref={page}
          className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]"
          style={filled ? { height: fillHeight } : undefined}
          data-testid="daily-log-page"
          data-layout="default"
        >
          <LayoutWindow id="log" layout={layout} flowClassName={cx('flex min-h-0 flex-col', filled && 'h-full')}>
            {logCard}
          </LayoutWindow>
          <div className={cx('flex flex-col gap-4', filled && 'min-h-0 overflow-y-auto')}>
            {!inEdge('today') && (
              <LayoutWindow id="today" layout={layout}>
                {todayPanel}
              </LayoutWindow>
            )}
            {/* phones apply quick tasks from the entry sheet; managing them stays on the desktop layout */}
            {!inEdge('quick') && (
              <LayoutWindow id="quick" layout={layout} flowClassName="max-md:hidden">
                {quickPanel}
              </LayoutWindow>
            )}
            {sidePanels.includes('team') && !inEdge('team') && (
              <LayoutWindow id="team" layout={layout}>
                {teamPanel}
              </LayoutWindow>
            )}
            {notices}
          </div>
        </div>
      )}
      {!canvas && teamSheets}

      {layout.enabled && sidePanels.some(inEdge) && (
        <EdgeDock>
          {sidePanels.filter(inEdge).map((id) => (
            <div key={id} ref={layout.register(id)} data-window={id}>
              {panel(id)}
            </div>
          ))}
        </EdgeDock>
      )}
      {layout.editing && <LayoutToast layout={layout} />}
      {layout.near && <EdgeDropHint />}

      {aiResult && (
        <ApplyItemsDialog
          title="AI 정리"
          intro={<p className="text-sm text-muted">{date} 기록에서 AI가 제안한 수정입니다. 적용할 줄만 골라 주세요 · 오늘 남은 AI 정리 {aiResult.remaining}회</p>}
          items={aiResult.items}
          names={names}
          onApply={async (idx) => {
            await applyChosen(idx.map((i) => aiResult.items[i]))
            setAiResult(null)
          }}
          onClose={() => setAiResult(null)}
        />
      )}
      {shownProposal && !q.loading && (
        <ApplyItemsDialog
          title={`수정 제안 · ${nameOf(shownProposal.author_id)}`}
          intro={
            <div className="space-y-1 text-sm">
              <p className="text-muted">
                {nameOf(shownProposal.author_id)}님이 {shownProposal.work_date} 기록에 보낸 제안입니다{shownProposal.by_ai && ' (AI로 만든 제안)'}. 적용할 줄만 골라 주세요.
              </p>
              {shownProposal.note && <p className="rounded-control bg-white/80 px-3 py-2">📝 {shownProposal.note}</p>}
            </div>
          }
          items={shownProposal.items}
          names={names}
          onApply={async (idx, note) => {
            await applyChosen(idx.map((i) => shownProposal.items[i]))
            await store.answerProposal(shownProposal.id, idx, note)
            setOpenProposal(null)
            proposalsChanged()
          }}
          onDecline={async (note) => {
            await store.answerProposal(shownProposal.id, [], note)
            setOpenProposal(null)
            setAiNotice('제안을 거절했습니다')
            proposalsChanged()
          }}
          onClose={() => setOpenProposal(null)}
        />
      )}

      {importing && (
        <ImportWizard
          onClose={() => setImporting(false)}
          onDone={() => {
            setImporting(false)
            reloadMaster()
            q.reload()
          }}
        />
      )}
    </>
  )
}
