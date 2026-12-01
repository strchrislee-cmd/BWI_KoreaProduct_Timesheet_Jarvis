import { ArrowLeft, MoreHorizontal } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { Button, Card, ErrorNote, Loading, Modal, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import type { CardMerge } from '../../domain/cardMerges'
import { KANBAN_LABEL, KANBAN_STATUSES, cardKey, dayCount, nextSortOrder, type KanbanCard, type KanbanGroup, type KanbanStatus } from '../../domain/kanban'
import { myProjects, type MyCard, type MyProject } from '../../domain/myProjects'
import { STUCK_DAYS } from '../../domain/projectHub'
import { EMPTY_TASK_LABEL } from '../../domain/quickTasks'
import { taskIdText } from '../../domain/taskIds'
import type { GroupProject } from '../../domain/types'
import { WORK_TYPE_GRAY, withPersonalColors } from '../../domain/workTypes'
import { useAsync } from '../../lib/hooks'
import { CardDetail, MoveNoteDialog } from './CardDetail'
import { categoryColor, chipBg } from './colors'
import { displayName } from './projectUi'
import { useTimesheets } from './TimesheetsLayout'
import { useColorPrefs } from './useColorPrefs'

/** the filter on a project's cards: a column, or the cards with no Daily Log record */
type Filter = 'all' | 'none' | KanbanStatus
const isFilter = (v: string | null): v is Filter => v === 'all' || v === 'none' || (KANBAN_STATUSES as readonly string[]).includes(v ?? '')

/**
 * 내 프로젝트 (2026-12-01): the projects you have cards in, with how many are in each column, and per project
 * your own cards (as on 프로젝트 허브's 카드 이력) — tick 선택 on several and move them to another column at once
 * (one move reason for all), or remove the ones that have no Daily Log record.
 */
export function MyProjects() {
  const { projectKey } = useParams()
  const { store } = useStore()
  const user = useUser()
  const { date, projects } = useTimesheets()
  const data = useAsync(
    () => Promise.all([store.listKanban(user.id), store.listSlots(user.id, '2000-01-01', date), store.listCardMerges().catch(() => [] as CardMerge[])]),
    [store, user.id, date],
  )
  const list = useMemo(() => (data.data ? myProjects(data.data[0], data.data[1], data.data[2]) : []), [data.data])
  const byId = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects])

  if (!data.data) return <Card>{data.error ? <ErrorNote error={data.error} /> : <Loading />}</Card>
  if (projectKey === undefined) return <ProjectList list={list} byId={byId} />
  const project = list.find((p) => p.key === projectKey)
  return project ? (
    <ProjectCards key={project.key} project={project} byId={byId} rows={data.data[0]} merges={data.data[2]} reload={data.reload} />
  ) : (
    <Card>
      <BackLink />
      <p className="mt-2 text-sm text-muted">이 프로젝트에 내 카드가 없습니다.</p>
    </Card>
  )
}

function BackLink() {
  const { search } = useLocation()
  return (
    <Link to={{ pathname: '/projects/mine', search: withoutStatus(search) }} className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
      <ArrowLeft size={14} /> 내 프로젝트
    </Link>
  )
}

const withoutStatus = (search: string) => {
  const q = new URLSearchParams(search)
  q.delete('status')
  const s = q.toString()
  return s ? `?${s}` : ''
}

/** the project's name and colour as everywhere else (typed text when it is not mapped) */
function useProjectChip(byId: Map<string, GroupProject>) {
  const { prefs } = useColorPrefs()
  return (p: Pick<MyProject, 'group_project_id' | 'label'>) => {
    const gp = p.group_project_id ? byId.get(p.group_project_id) : undefined
    const name = gp ? displayName(gp) : p.label || '(Project 없음)'
    return { name, color: chipBg(categoryColor('work', gp, prefs)) }
  }
}

function ProjectList({ list, byId }: { list: MyProject[]; byId: Map<string, GroupProject> }) {
  const { search } = useLocation()
  const chip = useProjectChip(byId)
  const to = (key: string, status?: Filter) => {
    const q = new URLSearchParams(withoutStatus(search))
    if (status) q.set('status', status)
    const s = q.toString()
    return { pathname: `/projects/mine/${encodeURIComponent(key)}`, search: s ? `?${s}` : '' }
  }
  const total = (f: (p: MyProject) => number) => list.reduce((n, p) => n + f(p), 0)
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="font-display text-lg font-bold">내 프로젝트</h2>
        <span className="text-xs text-muted">내 카드가 있는 프로젝트 · 칸반 상태별 카드 수 (최근에 움직인 순)</span>
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-muted">아직 내 카드가 없습니다. Daily Log에 기록하면 Daily Kanban에 카드가 생깁니다.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="sheet w-full text-sm" aria-label="My projects">
            <thead>
              <tr>
                <th>프로젝트</th>
                {KANBAN_STATUSES.map((s) => (
                  <th key={s} className="num">
                    {KANBAN_LABEL[s]}
                  </th>
                ))}
                <th className="num" title="Daily Log에 한 번도 기록되지 않은 카드">
                  기록 없음
                </th>
                <th className="num">내 시간</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const c = chip(p)
                return (
                  <tr key={p.key} data-testid="my-project-row" data-project={c.name}>
                    <td>
                      <Link to={to(p.key)} className="inline-flex max-w-full items-center gap-2 hover:underline">
                        <span className="te-clip rounded-chip px-1.5 py-0.5 font-semibold" style={{ backgroundColor: c.color }} title={c.name}>
                          {c.name}
                        </span>
                        <span className="shrink-0 text-[11px] text-muted">카드 {p.cards.length}</span>
                      </Link>
                    </td>
                    {KANBAN_STATUSES.map((s) => (
                      <td key={s} className="num" data-status={s}>
                        {p.counts[s] ? (
                          <Link to={to(p.key, s)} className={cx('font-semibold hover:underline', s === 'wait' && 'text-[#b45309]')}>
                            {p.counts[s]}
                          </Link>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                    ))}
                    <td className="num" data-status="none">
                      {p.noRecord ? (
                        <Link to={to(p.key, 'none')} className="font-semibold text-[#9a3a0e] hover:underline">
                          {p.noRecord}
                        </Link>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="num font-mono">{p.hours ? `${p.hours}h` : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr className="font-semibold" data-testid="my-project-total">
                <td>합계</td>
                {KANBAN_STATUSES.map((s) => (
                  <td key={s} className="num" data-status={s}>
                    {total((p) => p.counts[s]) || '—'}
                  </td>
                ))}
                <td className="num" data-status="none">
                  {total((p) => p.noRecord) || '—'}
                </td>
                <td className="num font-mono">{total((p) => p.hours) ? `${total((p) => p.hours)}h` : '—'}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Card>
  )
}

function ProjectCards({ project, byId, rows, merges, reload }: { project: MyProject; byId: Map<string, GroupProject>; rows: KanbanCard[]; merges: CardMerge[]; reload: () => void }) {
  const { store } = useStore()
  const user = useUser()
  const { date, workTypes } = useTimesheets()
  const { prefs } = useColorPrefs()
  const { search } = useLocation()
  const chip = useProjectChip(byId)(project)
  const initial = new URLSearchParams(search).get('status')
  const [filter, setFilter] = useState<Filter>(isFilter(initial) ? initial : 'all')
  /** ticked cards, by their Project · Type (stays the same after a move) */
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [target, setTarget] = useState<KanbanStatus>('done')
  const [pending, setPending] = useState<{ cards: KanbanGroup[]; to: KanbanStatus } | null>(null)
  const [removing, setRemoving] = useState<MyCard[] | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [busy, setBusy] = useState(false)

  const types = withPersonalColors(workTypes, prefs.categoryColors)
  const typeName = (id: string | null) => (id ? (types.find((x) => x.id === id)?.name ?? '') : '') || 'Type 없음'
  const rowById = new Map(rows.map((r) => [r.id, r]))
  const titleOf = (c: Pick<KanbanCard, 'description'>) => c.description.trim() || EMPTY_TASK_LABEL
  const keyOf = (c: MyCard) => cardKey(c.g)
  const ageOf = (c: MyCard) => dayCount(c.first || date, date)
  const cards = [...project.cards].sort((a, b) => Number(a.g.status === 'done') - Number(b.g.status === 'done') || ageOf(b) - ageOf(a))
  const shown = cards.filter((c) => filter === 'all' || (filter === 'none' ? !c.hours : c.g.status === filter))
  const chosen = cards.filter((c) => picked.has(keyOf(c)))
  const chosenNoRecord = chosen.filter((c) => !c.hours)
  const allShownPicked = shown.length > 0 && shown.every((c) => picked.has(keyOf(c)))
  const open = openKey ? cards.find((c) => keyOf(c) === openKey) : undefined

  async function run(fn: () => Promise<void>) {
    setError(null)
    setBusy(true)
    try {
      await fn()
      setPicked(new Set())
    } catch (e) {
      setError(e as Error)
    } finally {
      setBusy(false)
      reload()
    }
  }
  /** each card: every task row of its Project · Type goes (as on the board), each move recorded with the reason */
  const moveAll = (list: KanbanGroup[], to: KanbanStatus, note: string) =>
    run(async () => {
      let pool = await store.listKanban(user.id)
      for (const g of list)
        for (const id of g.memberIds) {
          const row = pool.find((r) => r.id === id)
          if (!row || row.status === to) continue
          const sortOrder = nextSortOrder(pool, to)
          await store.moveKanbanCard(row, to, sortOrder, 'manual', note)
          pool = pool.map((r) => (r.id === id ? { ...r, status: to, sort_order: sortOrder } : r))
        }
    })
  /** 카드 삭제 (0030): off your screens; the project page keeps the cards as 삭제됨 */
  const removeAll = (list: KanbanGroup[]) => run(() => store.setKanbanCardsDeleted(list.flatMap((g) => g.memberIds), true))
  const toggle = (k: string, on: boolean) =>
    setPicked((s) => {
      const n = new Set(s)
      if (on) n.add(k)
      else n.delete(k)
      return n
    })
  const typeChip = (c: KanbanCard) => {
    const w = c.work_type_id ? types.find((x) => x.id === c.work_type_id) : undefined
    return w ? (
      <span className="te-clip rounded-chip px-1.5 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: chipBg(w.color ?? WORK_TYPE_GRAY) }} title={w.name}>
        {w.name}
      </span>
    ) : null
  }
  const count = (f: Filter) => (f === 'all' ? cards.length : f === 'none' ? project.noRecord : project.counts[f])
  const filters: Filter[] = ['all', ...KANBAN_STATUSES, 'none']
  const moving = chosen.filter((c) => c.g.status !== target)

  return (
    <div className="space-y-4" data-testid="my-project-page">
      <Card>
        <BackLink />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h2 className="rounded-chip px-2 py-0.5 font-display text-xl font-bold" style={{ backgroundColor: chip.color }} data-testid="my-project-title">
            {chip.name}
          </h2>
          <span className="text-xs text-muted">내 카드 {cards.length}장{project.hours ? ` · 내 시간 ${project.hours}h` : ''}</span>
          {project.group_project_id && (
            <Link to={{ pathname: `/projects/${project.group_project_id}`, search: withoutStatus(search) }} className="ml-auto text-xs font-semibold text-primary hover:underline">
              프로젝트 허브에서 보기 →
            </Link>
          )}
        </div>
        <ErrorNote error={error} />
      </Card>

      {open && (
        <CardDetail
          card={open.g}
          from={open.first || date}
          to={date}
          title={titleOf(open.g)}
          chips={
            <>
              <span className="te-clip rounded-chip px-1.5 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: chip.color }} title={chip.name}>
                {chip.name}
              </span>
              {typeChip(open.g)}
            </>
          }
          taskIds={open.g.memberIds
            .map((id) => rowById.get(id))
            .filter((r): r is KanbanCard => !!r?.task_no)
            .map((r) => ({ id: r.id, label: taskIdText(r, byId), title: titleOf(r) }))}
          owner="나"
          age={{ n: ageOf(open), stale: ageOf(open) > STUCK_DAYS && open.g.status !== 'done' && open.g.status !== 'donecheck' }}
          canMove
          onMove={(to) => {
            setOpenKey(null)
            if (open.g.status !== to) setPending({ cards: [open.g], to })
          }}
          onDelete={() => {
            setOpenKey(null)
            void removeAll([open.g])
          }}
          onClose={() => setOpenKey(null)}
          merges={merges}
          typeName={typeName}
          onRename={async (rowId, name) => {
            await store.renameTask(rowId, name)
            reload()
          }}
        />
      )}
      {pending && (
        <MoveNoteDialog
          title={pending.cards.length === 1 ? titleOf(pending.cards[0]) : `카드 ${pending.cards.length}장`}
          project={chip.name}
          from={pending.cards.every((g) => g.status === pending.cards[0].status) ? pending.cards[0].status : null}
          to={pending.to}
          onCancel={() => setPending(null)}
          onConfirm={(note) => {
            const { cards: list, to } = pending
            setPending(null)
            void moveAll(list, to, note)
          }}
        />
      )}
      {removing && (
        <Modal title="기록 없는 카드 지우기" onClose={() => setRemoving(null)}>
          <div className="space-y-3 text-sm" data-testid="remove-cards">
            <p>
              Daily Log에 한 번도 기록되지 않은 카드 <b>{removing.length}장</b>을 삭제합니다. Daily Kanban · Home 업무 기록 · 내 프로젝트에서 빠지고, 프로젝트 페이지 카드 이력에는 ‘삭제됨’으로 남습니다(되돌리기 가능).
            </p>
            <ul className="max-h-40 list-disc overflow-auto pl-5 text-xs text-muted">
              {removing.map((c) => (
                <li key={keyOf(c)}>
                  {titleOf(c.g)} · {typeName(c.g.work_type_id)} · {KANBAN_LABEL[c.g.status]}
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setRemoving(null)}>
                취소
              </Button>
              <Button
                type="button"
                onClick={() => {
                  const list = removing.map((c) => c.g)
                  setRemoving(null)
                  void removeAll(list)
                }}
              >
                지우기
              </Button>
            </div>
          </div>
        </Modal>
      )}

      <Card title="내 카드 이력">
        <div role="group" aria-label="Card filter" className="mb-3 flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              disabled={f !== 'all' && !count(f)}
              className={cx('rounded-chip px-2 py-0.5 text-xs font-semibold disabled:opacity-40', filter === f ? 'bg-primary text-white' : 'bg-black/[0.06] hover:bg-black/10')}
              onClick={() => setFilter(f)}
            >
              {f === 'all' ? '전체' : f === 'none' ? '기록 없음' : KANBAN_LABEL[f]} {count(f)}
            </button>
          ))}
        </div>
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-control bg-black/[0.04] px-2 py-1.5 text-sm" data-testid="bulk-bar">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              aria-label="Select all shown cards"
              checked={allShownPicked}
              disabled={!shown.length}
              onChange={(e) => setPicked((s) => (e.target.checked ? new Set([...s, ...shown.map(keyOf)]) : new Set([...s].filter((k) => !shown.some((c) => keyOf(c) === k)))))}
            />
            보이는 카드 모두 선택
          </label>
          <span className="text-muted" data-testid="picked-count">
            {chosen.length}장 선택
          </span>
          <span className="mx-1 h-4 w-px bg-black/15" aria-hidden />
          <select aria-label="Move to" className="field !w-auto !py-1" value={target} onChange={(e) => setTarget(e.target.value as KanbanStatus)}>
            {KANBAN_STATUSES.map((s) => (
              <option key={s} value={s}>
                {KANBAN_LABEL[s]}
              </option>
            ))}
          </select>
          <Button type="button" className="!px-2.5 !py-1" disabled={busy || !moving.length} onClick={() => setPending({ cards: moving.map((c) => c.g), to: target })}>
            {moving.length ? `${moving.length}장 ${KANBAN_LABEL[target]}(으)로 옮기기` : '옮기기'}
          </Button>
          {chosenNoRecord.length > 0 && (
            <Button type="button" variant="outline" className="!px-2.5 !py-1" disabled={busy} onClick={() => setRemoving(chosenNoRecord)}>
              기록 없는 카드 {chosenNoRecord.length}장 지우기
            </Button>
          )}
          {chosen.length > 0 && (
            <button type="button" className="ml-auto text-xs text-muted hover:underline" onClick={() => setPicked(new Set())}>
              선택 해제
            </button>
          )}
        </div>
        {shown.length ? (
          <ul className="flex flex-wrap gap-2" aria-label="My cards">
            {shown.map((c) => {
              const { g } = c
              const days = ageOf(c)
              const stuck = days > STUCK_DAYS && g.status !== 'done' && g.status !== 'donecheck'
              const k = keyOf(c)
              return (
                <li
                  key={k}
                  data-testid="my-card"
                  data-title={titleOf(g)}
                  data-status={g.status}
                  className={cx('w-[16rem] rounded-control bg-white/95 px-2.5 py-1.5 text-[12px] shadow-sm ring-1 ring-black/10', stuck && 'ring-2 ring-[#fb923c]', picked.has(k) && '!ring-2 !ring-primary', g.status === 'done' && 'opacity-70')}
                >
                  <div className="flex items-center gap-1">
                    <span className="min-w-0 flex-1 truncate font-semibold" title={titleOf(g)}>
                      {titleOf(g)}
                    </span>
                    <button type="button" aria-label={`Options for ${titleOf(g)}`} title="카드 상세 (옮기기 · 이름 고치기)" className="shrink-0 rounded-control px-0.5 text-muted hover:bg-black/5" onClick={() => setOpenKey(k)}>
                      <MoreHorizontal size={14} />
                    </button>
                    <label className="flex shrink-0 items-center gap-1 text-[11px] text-muted" title="선택해서 여러 카드를 한 번에 옮기기">
                      <input type="checkbox" aria-label={`Select ${titleOf(g)}`} checked={picked.has(k)} onChange={(e) => toggle(k, e.target.checked)} />
                      선택
                    </label>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 text-[11px] text-muted">
                    {typeChip(g)}
                    <span className={cx('rounded-chip px-1', g.status === 'wait' ? 'bg-[#fde68a] text-[#78350f]' : 'bg-black/[0.06]')}>{KANBAN_LABEL[g.status]}</span>
                    {c.hours ? (
                      <span className="font-mono">{c.hours}h</span>
                    ) : (
                      <span className="rounded-chip bg-[#fee2e2] px-1 font-semibold text-[#9a3a0e]" data-testid="no-record" title="Daily Log에 한 번도 기록되지 않은 카드">
                        기록 없음
                      </span>
                    )}
                    <b className={cx('ml-auto shrink-0', stuck ? 'text-[#c2410c]' : '')}>{days}일째</b>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">이 필터에 맞는 카드가 없습니다.</p>
        )}
      </Card>
    </div>
  )
}
