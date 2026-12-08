import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../../data/StoreContext'
import { mergeTargets, ownRowId, type CardMerge, type MergedRow } from '../../domain/cardMerges'
import { dayCount, isRepeat, nextSortOrder, type KanbanCard, type KanbanGroup, type KanbanStatus } from '../../domain/kanban'
import { EMPTY_TASK_LABEL } from '../../domain/quickTasks'
import { taskIdText } from '../../domain/taskIds'
import { todayLocal } from '../../domain/time'
import type { GroupProject } from '../../domain/types'
import { CardDetail, CardMenuItems, MoveNoteDialog, confirmCardDelete } from './CardDetail'

/**
 * A Daily Log row's Kanban card (2026-12-08): the … in front of the row opens the same menu as the card's … on the
 * Daily Kanban — 이동 → a column, 상세 보기 (the card detail, where it can be moved too) and 카드 삭제. The card is the
 * row's task card (Project · Type · Task). Rendered while the row's … is open; `card` is missing for
 * a moment while the log reloads after a change of its Project · Type or Task (the menu stays where it was).
 */
export function RowCardMenu({
  card,
  rows,
  groups,
  merges,
  anchor,
  chips,
  project,
  byId,
  typeName,
  owner,
  date,
  onClose,
  onChanged,
  onError,
}: {
  card: KanbanGroup | undefined
  /** the owner's card rows as the board shows them (merges applied) and the board's cards */
  rows: MergedRow<KanbanCard>[]
  groups: KanbanGroup[]
  merges: CardMerge[]
  /** the … button the menu opens under */
  anchor: DOMRect
  chips: ReactNode
  /** the Project's name, for the move dialog */
  project: string
  byId: Map<string, GroupProject>
  typeName: (id: string | null) => string
  owner: string
  /** the Daily Log's date: the card detail's records run to it (or to today, whichever is later) */
  date: string
  onClose: () => void
  /** after a change: reload the cards, and the Daily Log too when its rows changed (Task name, Project · Type) */
  onChanged: (rowsToo?: boolean) => void
  onError: (e: Error) => void
}) {
  const { store } = useStore()
  const [detail, setDetail] = useState(false)
  const [moveTo, setMoveTo] = useState<KanbanStatus | null>(null)
  const menuOpen = !detail && !moveTo

  // the menu closes on a click anywhere else, Esc or a scroll (it does not follow its button)
  useEffect(() => {
    if (!menuOpen) return
    const down = (e: MouseEvent) => !(e.target as Element).closest?.('[data-card-menu]') && onClose()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    window.addEventListener('scroll', onClose, true)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
      window.removeEventListener('scroll', onClose, true)
    }
  }, [menuOpen, onClose])

  if (!card) return null
  const rowById = new Map(rows.map((r) => [r.id, r]))
  const titleOf = (c: KanbanCard) => c.description.trim() || EMPTY_TASK_LABEL
  const today = todayLocal()
  const first = card.memberIds.map((id) => todayLocal(new Date(rowById.get(id)?.created_at ?? card.created_at))).sort()[0] ?? today
  const n = dayCount(first, today)

  /** move a card: every task row of it goes (a merged card has several; as on the Daily Kanban); each move is recorded */
  async function move(to: KanbanStatus, note: string) {
    try {
      for (const id of card!.memberIds) {
        const row = rowById.get(id)
        if (row && row.status !== to) await store.moveKanbanCard(row, to, nextSortOrder(rows, to), 'manual', note)
      }
    } catch (e) {
      onError(e as Error)
    }
    onChanged()
  }
  const remove = (ids: string[]) =>
    void store.setKanbanCardsDeleted(ids, true).then(
      () => onChanged(),
      (e: Error) => onError(e),
    )

  return (
    <>
      {menuOpen &&
        createPortal(
          <div
            role="menu"
            aria-label="Card menu"
            data-card-menu
            className="glass-strong fixed z-[60] w-44 rounded-menu p-1 text-[13px] text-ink"
            // beside the …, under it — or above it when there is no room below
            style={{
              left: anchor.right + 4,
              ...(anchor.bottom + 290 > window.innerHeight ? { bottom: window.innerHeight - anchor.bottom } : { top: anchor.top }),
            }}
          >
            <CardMenuItems
              status={card.status}
              showNow
              onMove={setMoveTo}
              onDetail={() => setDetail(true)}
              onDelete={() => {
                const ids = card.memberIds
                onClose()
                confirmCardDelete(() => remove(ids))
              }}
            />
          </div>,
          document.body,
        )}
      {detail && !moveTo && (
        <CardDetail
          card={card}
          from={first}
          to={date > today ? date : today}
          title={titleOf(card)}
          chips={chips}
          taskIds={card.memberIds
            .map((id) => rowById.get(id))
            .filter((r): r is MergedRow<KanbanCard> => !!r?.task_no)
            .map((r) => ({ id: r.id, label: taskIdText(r, byId), title: titleOf(r) }))}
          owner={owner}
          age={isRepeat(card) ? null : { n, stale: n > 7 && card.status !== 'done' && card.status !== 'donecheck' }}
          canMove
          onMove={setMoveTo}
          onDelete={() => {
            const ids = card.memberIds
            onClose()
            remove(ids)
          }}
          onClose={onClose}
          onRename={async (rowId, name) => {
            await store.renameTask(rowId, name)
            onChanged(true)
          }}
          onRetag={async (projectId, label, typeId) => {
            await store.retagTasks(card.memberIds, projectId, label, typeId)
            onChanged(true)
          }}
          merges={merges}
          typeName={typeName}
          mergeTargets={mergeTargets(card, groups, merges).map((g) => ({ id: g.id, type: g.work_type_id ?? null, title: titleOf(g) }))}
          onMerge={async (targetId) => {
            const target = groups.find((g) => g.id === targetId)
            const fromId = ownRowId(card, rows)
            const toId = target && ownRowId(target, rows)
            if (!target || !fromId || !toId) throw new Error('합칠 카드를 찾지 못했습니다. 새로 고친 뒤 다시 해 보세요.')
            await store.mergeKanbanCards(fromId, toId)
            onChanged()
          }}
          onUndoMerge={async (id) => {
            await store.undoKanbanMerge(id)
            onChanged()
          }}
        />
      )}
      {moveTo && (
        <MoveNoteDialog
          title={titleOf(card)}
          project={project}
          from={card.status}
          to={moveTo}
          onCancel={onClose}
          onConfirm={(note) => {
            const to = moveTo
            onClose()
            void move(to, note)
          }}
        />
      )}
    </>
  )
}
