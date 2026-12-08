import { useMemo, useState } from 'react'
import { askConfirm, confirmThen } from '../../components/confirm'
import { Button, ErrorNote, ItemCard, Modal, TONE, cx } from '../../components/ui'
import { useStore } from '../../data/StoreContext'
import { mergeSlots, mergesInto, type CardMerge } from '../../domain/cardMerges'
import { KANBAN_LABEL, KANBAN_STATUSES, cardHistory, cardKey, isRepeat, pastTaskNames, showsRepeatMark, type KanbanCard, type KanbanGroup, type KanbanStatus } from '../../domain/kanban'
import { EMPTY_TASK_LABEL } from '../../domain/quickTasks'
import { slotToTime } from '../../domain/time'
import { useAsync } from '../../lib/hooks'
import { ChipPicker, OptionList, useListKeys } from './CardPickers'

/** where a card can be moved to: the list columns, then Doing */
export const MOVE_ORDER: KanbanStatus[] = [...KANBAN_STATUSES.filter((s) => s !== 'doing'), 'doing']

/**
 * … on a card: what it is — its Project · Type, the latest Content and its history from the Daily Log
 * (Task and Content per stretch of half hours, latest first), the time spent — and, on your own
 * cards, moving it, deleting it, (2026-11-29) changing a Task's name and (2026-12-04) its Project · Type.
 * Used by Daily Kanban, the Home 업무 기록 widget, 내 프로젝트 and the project page.
 */
/** 카드 삭제 (0030) asks first, in the app's confirm (2026-12-07): what it does, then a red 카드 삭제 */
export const confirmCardDelete = (action: () => unknown) =>
  confirmThen(
    {
      title: '이 카드를 삭제할까요?',
      message: 'Daily Kanban · Home 업무 기록 · 내 프로젝트에서 빠지고, 프로젝트 페이지 카드 이력에는 ‘삭제됨’으로 남습니다(되돌리기 가능). Daily Log 기록은 그대로입니다.',
      confirm: '카드 삭제',
    },
    action,
  )

/**
 * The … menu of your own card (Daily Kanban board, Kanban Flow and, 2026-12-08, a Daily Log row): 이동 → the columns
 * (not the one it is in), then 상세 보기 and 카드 삭제. `showNow`: say which column it is in now (where it is shown at
 * another time, or not as a card at all).
 */
export function CardMenuItems({ status, showNow, onMove, onDetail, onDelete }: { status: KanbanStatus; showNow: boolean; onMove: (s: KanbanStatus) => void; onDetail: () => void; onDelete: () => void }) {
  return (
    <>
      <div className="px-2 py-1 text-[11px] font-semibold text-muted">
        이동{showNow && <span data-testid="menu-now"> · 지금 {KANBAN_LABEL[status]}</span>}
      </div>
      {MOVE_ORDER.filter((s) => s !== status).map((s) => (
        <button key={s} type="button" role="menuitem" className="block w-full rounded-chip px-2 py-1 text-left hover:bg-black/5" onClick={() => onMove(s)}>
          → {KANBAN_LABEL[s]}
        </button>
      ))}
      <div className="my-1 border-t border-black/10" />
      <button type="button" role="menuitem" className="block w-full rounded-chip px-2 py-1 text-left hover:bg-black/5" onClick={onDetail}>
        상세 보기
      </button>
      <button type="button" role="menuitem" className={cx('block w-full rounded-chip px-2 py-1 text-left font-semibold', TONE.danger)} onClick={onDelete}>
        카드 삭제
      </button>
    </>
  )
}

export function CardDetail({
  card,
  from,
  to,
  title,
  chips,
  taskIds,
  owner,
  age,
  canMove,
  onMove,
  onDelete,
  onClose,
  onRename,
  onRetag,
  merges = [],
  typeName = () => '',
  mergeTargets,
  onMerge,
  onUndoMerge,
  mergedNote,
  canDelete,
  onRestore,
  links,
}: {
  card: KanbanGroup
  from: string
  to: string
  title: string
  chips: React.ReactNode
  /** the tasks (rows) in this card with their Task ID (CODE-0003; T-0012 before 0019) */
  taskIds: { id: string; label: string; title: string }[]
  owner: string
  age: { n: number; stale: boolean } | null
  canMove: boolean
  onMove: (s: KanbanStatus) => void
  onDelete: () => void
  onClose: () => void
  /** your own card: double-click a Task name to change it (the Daily Log too; a name that exists merges) */
  onRename?: (rowId: string, name: string) => Promise<void>
  /**
   * your own card (0035): double-click the Project chip or the Type chip (the chips marked data-chip="project" /
   * "type") to move the whole card — every task in it and its Daily Log records — to another Project · Type
   */
  onRetag?: (projectId: string, label: string, typeId: string | null) => Promise<void>
  /** card merges you can see (0025): a card merged into this one counts here, and its records are listed */
  merges?: CardMerge[]
  typeName?: (id: string | null) => string
  /** your own card: 다른 카드와 합치기 — the cards it can be merged into (same project, one per other Type) */
  mergeTargets?: { id: string; type: string | null; title: string }[]
  onMerge?: (targetId: string) => Promise<void>
  onUndoMerge?: (mergeId: string) => Promise<void>
  /** the project's history: this card is shown as another card (merged into it) */
  mergedNote?: string
  /** your own card where it cannot be moved (Home 업무 기록): 카드 삭제 only */
  canDelete?: boolean
  /** a deleted card (0030) of yours: 되돌리기 */
  onRestore?: () => void
  /** buttons to other pages (Home: 프로젝트 페이지 · 내 프로젝트) */
  links?: React.ReactNode
}) {
  const { store } = useStore()
  const raw = useAsync(() => store.listSlots(card.user_id, from, to), [store, card.user_id, from, to])
  // a merged card's half hours count under this card (the Daily Log keeps their own Type)
  const merged = useMemo(() => (raw.data ? mergeSlots(raw.data, merges) : raw.data), [raw.data, merges])
  const slots = { ...raw, data: merged }
  const records = useMemo(() => mergesInto(merges, card), [merges, card])
  const [mergeOpen, setMergeOpen] = useState(false)
  const [mergeTo, setMergeTo] = useState<string | null>(null)
  const [mergeError, setMergeError] = useState<Error | null>(null)
  const when = (iso: string) => `${new Date(iso).toLocaleDateString(undefined, { month: '2-digit', day: '2-digit' })} ${new Date(iso).toTimeString().slice(0, 5)}`
  const deleted = !!card.deleted_at
  /** 카드 삭제 (0030) asks first: the card leaves your screens, the project page keeps it */
  const askDelete = () => confirmCardDelete(() => onDelete())
  async function run(f: () => Promise<void>) {
    try {
      setMergeError(null)
      await f()
    } catch (e) {
      setMergeError(e as Error)
    }
  }
  const moves = useAsync(() => store.listKanbanMoves(card.user_id, new Date(`${from}T00:00:00`).toISOString()), [store, card.user_id, from])
  const history = useMemo(() => cardHistory(merged ?? [], cardKey(card)), [merged, card])
  const latest = history[0]
  const hours = history.reduce((n, h) => n + (h.to - h.from) * 0.5, 0)
  /** the card's moves (all its task rows), latest first */
  const journey = useMemo(() => (moves.data ?? []).filter((m) => card.memberIds.includes(m.card_id)).reverse(), [moves.data, card.memberIds])
  /** the task row whose name is being changed, where (the title or its Task ID chip — the title's row has a chip too), and the text */
  const [editing, setEditing] = useState<{ id: string; where: 'title' | 'chip'; text: string } | null>(null)
  const [renameError, setRenameError] = useState<Error | null>(null)
  const startEdit = (id: string, where: 'title' | 'chip', current: string) => onRename && setEditing({ id, where, text: current === EMPTY_TASK_LABEL ? '' : current })
  /** my task rows: while a Task name is typed, my earlier Tasks of the same Project · Type are offered */
  const mine = useAsync(() => (onRename ? store.listKanban(card.user_id) : Promise.resolve([] as KanbanCard[])), [store, card.user_id, !!onRename])
  const editRow = editing ? mine.data?.find((r) => r.id === editing.id) : undefined
  const suggestions =
    editing && editRow && editing.text.trim()
      ? pastTaskNames(mine.data ?? [], editRow, editing.text)
          .filter((n) => n !== editRow.description.trim())
          .map((n) => ({ key: n, label: n }))
      : []
  const suggestKeys = useListKeys(suggestions, (o) => void saveEdit(o.label), () => setEditing(null), -1)
  async function saveEdit(picked?: string) {
    if (!editing || !onRename) return
    const { id } = editing
    const text = picked ?? editing.text
    setEditing(null)
    try {
      await onRename(id, text)
      setRenameError(null)
      slots.reload()
      moves.reload()
      mine.reload()
    } catch (e) {
      setRenameError(e as Error)
    }
  }
  const editBox = (label: string) => (
    <span className="block min-w-[12rem] flex-1">
      <input
        autoFocus
        aria-label={label}
        className="field !py-1 text-sm"
        maxLength={500}
        placeholder="Task 이름"
        value={editing?.text ?? ''}
        onChange={(e) => {
          setEditing((x) => (x ? { ...x, text: e.target.value } : x))
          suggestKeys.setHi(-1)
        }}
        onKeyDown={(e) => {
          if (!suggestKeys.onKeyDown(e) && e.key === 'Enter') void saveEdit()
        }}
        onBlur={() => void saveEdit()}
      />
      {suggestions.length > 0 && (
        <OptionList label="Earlier tasks" options={[{ ...suggestions[0], group: '이전 Task (같은 Project · Type)' }, ...suggestions.slice(1)]} hi={suggestKeys.hi} setHi={suggestKeys.setHi} onPick={(o) => void saveEdit(o.label)} empty="" />
      )}
    </span>
  )
  /** Project · Type: which chip was double-clicked (its picker is open) */
  const [picking, setPicking] = useState<'project' | 'type' | null>(null)
  const [retagError, setRetagError] = useState<Error | null>(null)
  function pickChip(e: React.MouseEvent) {
    const which = (e.target as HTMLElement).closest<HTMLElement>('[data-chip]')?.dataset.chip
    if (!onRetag || deleted || (which !== 'project' && which !== 'type')) return
    setRetagError(which === 'type' && !card.group_project_id ? new Error('Project가 연결되지 않은 카드입니다. Project를 먼저 고르세요.') : null)
    if (which === 'project' || card.group_project_id) setPicking(which)
  }
  async function retag(projectId: string, label: string, typeId: string | null) {
    setPicking(null)
    if (projectId === card.group_project_id && typeId === (card.work_type_id ?? null)) return
    const tasks = taskIds.length || card.memberIds.length
    const ok = await askConfirm({
      title: `“${label}${typeId ? ` · ${typeName(typeId) || 'Type'}` : ''}”(으)로 옮길까요?`,
      message: `이 카드(Task ${tasks}개)와 지난 Daily Log 기록을 옮깁니다. 같은 Project · Type에 같은 Task 이름이 있으면 하나로 합쳐집니다.`,
      confirm: '옮기기',
      tone: 'primary',
    })
    if (!ok) return
    try {
      await onRetag!(projectId, label, typeId)
      setRetagError(null)
      slots.reload()
      moves.reload()
      mine.reload()
    } catch (e) {
      setRetagError(e as Error)
    }
  }
  return (
    <Modal title="카드 상세" onClose={onClose}>
      <div className="space-y-3 text-sm" data-testid="card-detail">
        <div>
          {editing?.where === 'title' ? (
            editBox('Rename task')
          ) : (
            <div
              className={cx('text-lg font-bold [overflow-wrap:anywhere]', onRename && 'cursor-text')}
              data-testid="detail-title"
              title={onRename ? '더블클릭해서 Task 이름 고치기 (Daily Log 기록도 같이)' : undefined}
              onDoubleClick={() => startEdit(card.id, 'title', title)}
            >
              {title}
            </div>
          )}
          <div
            className={cx('mt-1 flex flex-wrap items-center gap-1', onRetag && !deleted && '[&_[data-chip]]:cursor-pointer')}
            title={onRetag && !deleted ? 'Project · Type 칩을 더블클릭해서 바꾸기' : undefined}
            onDoubleClick={pickChip}
          >
            {chips}
            {onRetag && !deleted && !card.work_type_id && (
              <span data-chip="type" className="rounded-chip border border-dashed border-black/20 px-1.5 py-0.5 text-[11px] text-muted">
                Type 없음
              </span>
            )}
            {card.deleted_at ? (
              <span className="rounded-chip bg-[#fee2e2] px-1.5 py-0.5 text-[11px] font-semibold text-[#9a3a0e]">삭제됨</span>
            ) : (
              <span className="rounded-chip bg-black/[0.06] px-1.5 py-0.5 text-[11px] font-semibold">{KANBAN_LABEL[card.status]}</span>
            )}
            {/* a Repeat card counts no days; while it is Doing it says Repeat (it goes back there) */}
            {showsRepeatMark(card) ? (
              <span className="text-[11px] font-semibold text-muted" data-testid="detail-repeat" title="매번 반복하는 일: 다른 업무를 기록하면 Repeat 칸으로 돌아갑니다">
                Repeat
              </span>
            ) : (
              !isRepeat(card) &&
              age && <span className={cx('text-[11px] font-semibold', age.stale ? 'text-[#c2410c]' : 'text-muted')}>{age.n}일째</span>
            )}
            {card.status === 'done' && card.done_at && (
              <span className="text-[11px] font-semibold text-muted" data-testid="detail-done">
                완료 {new Date(card.done_at).toLocaleDateString()}
              </span>
            )}
            <span className="text-[11px] text-muted">· {owner}</span>
          </div>
          {picking && <ChipPicker key={picking} kind={picking} card={card} onPick={(p, l, t) => void retag(p, l, t)} onClose={() => setPicking(null)} />}
          {taskIds.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1 text-[11px]" data-testid="detail-task-ids">
              {taskIds.map((t) =>
                editing?.where === 'chip' && editing.id === t.id ? (
                  <span key={t.id} className="flex items-center gap-1">
                    <b className="font-mono">{t.label}</b>
                    {editBox(`Rename ${t.label}`)}
                  </span>
                ) : (
                  <span
                    key={t.id}
                    className={cx('rounded-chip bg-black/[0.05] px-1.5 py-0.5', onRename && 'cursor-text hover:bg-black/10')}
                    title={onRename ? `${t.title} · 더블클릭해서 이름 고치기` : t.title}
                    data-testid="detail-task-id"
                    onDoubleClick={() => startEdit(t.id, 'chip', t.title)}
                  >
                    <b className="font-mono">{t.label}</b> {t.title}
                  </span>
                ),
              )}
            </div>
          )}
        </div>
        {onRename && (
          <p className="text-[11px] text-muted">
            Task 이름(제목이나 Task ID 옆){onRetag && !deleted ? ' · Project · Type 칩' : ''}을 더블클릭하면 고칠 수 있습니다. Daily Log 기록도 같이 바뀌고, 같은 이름이 있으면 하나로 합쳐집니다.
          </p>
        )}
        <ErrorNote error={renameError} />
        <ErrorNote error={retagError} />
        {mergedNote && (
          <p className="rounded-control bg-sage px-3 py-1.5 text-xs font-semibold text-primary" data-testid="merged-note">
            {mergedNote}
          </p>
        )}
        {records.length > 0 && (
          <div data-testid="merge-records">
            <div className="mb-1 text-[11px] font-semibold text-muted">합친 기록</div>
            <ol className="space-y-1">
              {records.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-x-2 rounded-control bg-white/60 px-2.5 py-1 text-xs" data-testid="merge-record">
                  <span className="font-mono text-muted">{when(m.merged_at)}</span>
                  <span>
                    <b>{typeName(m.from_type) || 'Type 없음'}</b> 카드를 <b>{typeName(m.to_type) || 'Type 없음'}</b> 카드에 합침
                  </span>
                  {m.undone_at ? (
                    <span className="text-muted">· {when(m.undone_at)} 취소</span>
                  ) : (
                    onUndoMerge && (
                      <button type="button" className="ml-auto rounded-chip px-1.5 font-semibold text-muted hover:bg-black/5" onClick={() => void run(() => onUndoMerge(m.id))}>
                        합치기 취소
                      </button>
                    )
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
        <div className="rounded-control bg-white/70 px-3 py-2">
          <div className="text-[11px] font-semibold text-muted">가장 최근 기록 (Task · Content)</div>
          <div className="[overflow-wrap:anywhere]" data-testid="detail-latest">
            {!slots.data ? (
              '불러오는 중…'
            ) : latest ? (
              <>
                <b data-testid="detail-latest-task">{latest.task || EMPTY_TASK_LABEL}</b>
                <span className="text-muted"> · </span>
                <span data-testid="detail-latest-content">{latest.content || '(Content 없음)'}</span>
              </>
            ) : (
              '(이 기간 기록 없음)'
            )}
          </div>
        </div>
        <div>
          <div className="mb-1 flex items-baseline justify-between text-[11px] font-semibold text-muted">
            <span>
              기록 ({from} ~ {to})
            </span>
            <span data-testid="detail-hours">{hours}시간</span>
          </div>
          <ErrorNote error={slots.error} />
          <ol className="max-h-64 space-y-1 overflow-y-auto" data-testid="detail-history">
            {/* each stretch as an item card (2026-12-02): the Task · the time; the day and (merged cards) the Type as chips · hours; the Content below */}
            {history.map((h) => (
              <ItemCard
                key={`${h.date}-${h.from}`}
                data-testid="history-entry"
                title={h.task || EMPTY_TASK_LABEL}
                titleHint={h.task || EMPTY_TASK_LABEL}
                aside={`${slotToTime(h.from)}–${slotToTime(h.to)}`}
                asideClass="font-mono text-muted"
                chips={
                  <>
                    <span className="rounded-chip bg-black/5 px-1.5 py-0.5 font-mono font-semibold">{h.date.slice(5).replace('-', '/')}</span>
                    {h.ownType !== undefined && (
                      <span className="rounded-chip bg-black/[0.06] px-1.5 py-0.5 font-semibold" title="합친 카드의 기록 (Daily Log의 Type)" data-testid="history-own-type">
                        {typeName(h.ownType) || 'Type 없음'}
                      </span>
                    )}
                  </>
                }
                value={`${(h.to - h.from) * 0.5}h`}
              >
                {h.content && <div className="text-xs text-muted [overflow-wrap:anywhere]">{h.content}</div>}
              </ItemCard>
            ))}
            {slots.data && !history.length && <li className="text-xs text-muted">이 기간 Daily Log에 이 Project·Type 기록이 없습니다.</li>}
          </ol>
        </div>
        <div>
          <div className="mb-1 text-[11px] font-semibold text-muted">이동 기록</div>
          <ol className="max-h-40 space-y-1 overflow-y-auto" data-testid="move-history">
            {journey.map((m) => (
              <li key={m.id} className="rounded-control bg-white/60 px-2.5 py-1 text-xs" data-testid="move-entry">
                <span className="font-mono text-muted">
                  {new Date(m.moved_at).toLocaleDateString(undefined, { month: '2-digit', day: '2-digit' })} {new Date(m.moved_at).toTimeString().slice(0, 5)}
                </span>{' '}
                <b>
                  {m.from_status ? KANBAN_LABEL[m.from_status] : '만듦'} → {KANBAN_LABEL[m.to_status]}
                </b>
                {m.reason === 'log' && <span className="text-muted"> (Daily Log)</span>}
                {m.note && <span className="block text-ink [overflow-wrap:anywhere]">이유: {m.note}</span>}
              </li>
            ))}
            {moves.data && !journey.length && <li className="text-xs text-muted">이 기간 이동 기록이 없습니다.</li>}
          </ol>
        </div>
        {onMerge && mergeTargets && !deleted && (
          <div className="border-t border-black/10 pt-3" data-testid="merge-area">
            {!mergeOpen ? (
              <button
                type="button"
                className={cx('rounded-chip px-2 py-1 text-xs font-semibold disabled:opacity-50', TONE.edit)}
                disabled={!mergeTargets.length}
                title={mergeTargets.length ? '같은 프로젝트의 다른 카드와 한 장으로' : '같은 프로젝트의 다른 Type 카드가 없습니다'}
                onClick={() => setMergeOpen(true)}
              >
                다른 카드와 합치기
              </button>
            ) : (
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-muted">이 카드를 합칠 카드 (같은 프로젝트)</div>
                <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Merge into">
                  {mergeTargets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={mergeTo === t.id}
                      className={cx('rounded-chip px-2 py-1 text-xs shadow-sm', mergeTo === t.id ? 'bg-primary text-white' : 'bg-white/80 hover:bg-white')}
                      onClick={() => setMergeTo(t.id)}
                    >
                      <b>{typeName(t.type) || 'Type 없음'}</b> · {t.title}
                    </button>
                  ))}
                </div>
                {mergeTo && (
                  <p className="text-xs text-muted" data-testid="merge-explain">
                    이 카드의 Type(<b>{typeName(card.work_type_id ?? null) || 'Type 없음'}</b>)을 <b>{typeName(mergeTargets.find((t) => t.id === mergeTo)?.type ?? null) || 'Type 없음'}</b>에 합칩니다. 이 프로젝트의 그 Type 카드가 모두 옮겨 가고, Task가 같은 카드끼리 보드 · 업무 기록 · 카드 상세에서 한 장으로 보입니다. Daily Log 기록과 Type은 그대로이고, 프로젝트 이력에는 Type별 카드가 따로 남고, 합친 기록이 남습니다.
                  </p>
                )}
                <div className="flex gap-1">
                  <Button
                    className="!px-2.5 !py-1 text-xs"
                    disabled={!mergeTo}
                    onClick={() =>
                      mergeTo &&
                      void run(async () => {
                        await onMerge(mergeTo)
                        // the detail now shows the card it was merged into
                        setMergeOpen(false)
                        setMergeTo(null)
                      })
                    }
                  >
                    합치기
                  </Button>
                  <Button
                    variant="neutral"
                    size="sm"
                    onClick={() => {
                      setMergeOpen(false)
                      setMergeTo(null)
                    }}
                  >
                    취소
                  </Button>
                </div>
              </div>
            )}
            <ErrorNote error={mergeError} />
          </div>
        )}
        {links && <div className="flex flex-wrap items-center gap-2 border-t border-black/10 pt-3" data-testid="detail-links">{links}</div>}
        {deleted && (
          <div className="flex flex-wrap items-center gap-2 rounded-control bg-black/[0.05] px-3 py-2 text-xs" data-testid="detail-deleted">
            <span className="font-semibold">삭제한 카드</span>
            <span className="text-muted">{when(card.deleted_at!)} · 보드 · Home 업무 기록 · 내 프로젝트에는 보이지 않습니다</span>
            {onRestore && (
              <Button variant="edit" size="sm" className="ml-auto" onClick={onRestore}>
                되돌리기
              </Button>
            )}
          </div>
        )}
        {!deleted && canDelete && !canMove && (
          <div className="flex justify-end border-t border-black/10 pt-3">
            <button type="button" className={cx('rounded-chip px-2 py-1 text-xs font-semibold', TONE.danger)} onClick={askDelete}>
              카드 삭제
            </button>
          </div>
        )}
        {canMove && !deleted && (
          <div role="menu" aria-label="Card menu" className="flex flex-wrap gap-1 border-t border-black/10 pt-3">
            <span className="self-center px-1 text-[11px] font-semibold text-muted">이동</span>
            {MOVE_ORDER.filter((s) => s !== card.status).map((s) => (
              <button key={s} type="button" role="menuitem" className="rounded-chip bg-white/80 px-2 py-1 text-xs font-semibold shadow-sm hover:bg-white" onClick={() => onMove(s)}>
                → {KANBAN_LABEL[s]}
              </button>
            ))}
            <button type="button" role="menuitem" className={cx('ml-auto rounded-chip px-2 py-1 text-xs font-semibold', TONE.danger)} onClick={askDelete}>
              카드 삭제
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}

/** "이동 기록을 남기시겠습니까?" — 예: the reason is kept with the move; 아니오: only the time and from → to */
export function MoveNoteDialog({ title, project, from, to, onConfirm, onCancel }: { title: string; project: string; from: KanbanStatus | null; to: KanbanStatus; onConfirm: (note: string) => void; onCancel: () => void }) {
  const [note, setNote] = useState('')
  return (
    <Modal title="이동 기록을 남기시겠습니까?" onClose={onCancel}>
      <form
        className="space-y-3 text-sm"
        data-testid="move-note"
        onSubmit={(e) => {
          e.preventDefault()
          if (note.trim()) onConfirm(note.trim())
        }}
      >
        <p>
          <b className="[overflow-wrap:anywhere]">{project || title}</b>
          {project && <span className="text-muted"> · {title}</span>}
          <br />
          <span className="font-semibold">
            {from ? KANBAN_LABEL[from] : '여러 상태'} → {KANBAN_LABEL[to]}
          </span>
          <span className="text-muted"> · {new Date().toTimeString().slice(0, 5)}</span>
        </p>
        <textarea
          autoFocus
          aria-label="Move reason"
          className="field min-h-20"
          maxLength={500}
          placeholder="이유를 적으면 이동 기록에 함께 남습니다 (예: 긴급 업무로 보류)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <p className="text-xs text-muted">아니오: 이유 없이 시간과 이동 전 → 후만 남깁니다.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="neutral" onClick={onCancel}>
            취소
          </Button>
          <Button type="button" variant="outline" onClick={() => onConfirm('')}>
            아니오
          </Button>
          <Button type="submit" disabled={!note.trim()}>
            예, 기록 남기기
          </Button>
        </div>
      </form>
    </Modal>
  )
}
