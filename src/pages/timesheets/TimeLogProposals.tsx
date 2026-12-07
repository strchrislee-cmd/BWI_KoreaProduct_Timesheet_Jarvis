import { useEffect, useState } from 'react'
import { confirmThen } from '../../components/confirm'
import { Button, CHIP_W, COL_REST, ErrorNote, ItemCard, Loading, Modal, NAME_W, col, cx } from '../../components/ui'
import { syncKanban } from '../../data/kanbanSync'
import type { DataStore } from '../../data/store'
import { useStore, useUser } from '../../data/StoreContext'
import { applyItems, type CorrectionProposal } from '../../domain/aiCleanup'
import { newsWhen } from '../../domain/news'
import { canResend, proposalStatusText, proposalUnread, unappliedItems } from '../../domain/proposals'
import { currentSlot, todayLocal } from '../../domain/time'
import type { Profile } from '../../domain/types'
import { useAsync } from '../../lib/hooks'
import { ApplyItemsDialog } from './ProposalDialogs'
import { ProposalDiff, fieldNames } from './ProposalDiff'

// TimeLog 수정 제안 (2026-12-04): the proposals to me and by me, in Team → Requests → TimeLog수정요청 and the Home
// 새로운 소식 → TimeLog수정제안 tab. Opening one sent to me: apply the lines I choose, or decline, with a reason.
// Opening an answer to mine marks it read; when lines were not applied I can ask again with a reason (0036).

/** a proposal was answered, sent, asked again or read: the lists and their numbers read them again */
export const PROPOSALS_CHANGED = 'te-proposals-changed'
export const proposalsChanged = () => window.dispatchEvent(new Event(PROPOSALS_CHANGED))

/** proposals to me or by me (admins: all), read again whenever one changes anywhere in the app */
export function useProposals() {
  const { store } = useStore()
  const q = useAsync(() => store.listProposals().catch(() => [] as CorrectionProposal[]), [store])
  useEffect(() => {
    window.addEventListener(PROPOSALS_CHANGED, q.reload)
    return () => window.removeEventListener(PROPOSALS_CHANGED, q.reload)
  }, [q.reload])
  return q
}

/**
 * Outside the Daily Log (Home, Requests): apply the chosen lines to my own day — half hours changed since the
 * proposal are left alone — let the Daily Kanban follow, then answer.
 */
export async function answerProposalHere(store: DataStore, userId: string, p: CorrectionProposal, idx: number[], note: string): Promise<{ applied: number; skipped: number }> {
  let skipped = 0
  if (idx.length) {
    const day = await store.listSlots(userId, p.work_date, p.work_date)
    const res = applyItems(new Map(day.map((s) => [s.slot_index, s])), idx.map((i) => p.items[i]))
    skipped = res.skipped
    if (res.slots.length) {
      await store.saveSlots(res.slots)
      const now = new Date()
      const nowSlot = p.work_date === todayLocal(now) ? (currentSlot(now)?.slot ?? null) : null
      const nonwork = (await store.listNonworkItems().catch(() => [])).map((x) => x.name)
      await syncKanban(store, userId, await store.listSlots(userId, p.work_date, p.work_date), nowSlot, nonwork).catch((e) => console.warn('Daily Kanban sync failed', e))
    }
  }
  await store.answerProposal(p.id, idx, note)
  proposalsChanged()
  return { applied: idx.length - skipped, skipped }
}

const day = (d: string) => d.slice(5).replace('-', '/')

/** the proposals as item cards: the day and lines · status (red dot: needs a look); the other person | 받은/보낸 제안 | reason */
export function ProposalCards({ list, all, profiles, empty, onNotice }: { list: CorrectionProposal[]; all: CorrectionProposal[]; profiles: Profile[]; empty: string; onNotice?: (msg: string) => void }) {
  const user = useUser()
  const [open, setOpen] = useState<string | null>(null)
  const nameOf = (id: string) => (id === user.id ? '나' : (profiles.find((p) => p.id === id)?.name ?? '알 수 없음'))
  const now = new Date()
  const shown = all.find((p) => p.id === open)
  if (!list.length) return <p className="text-sm text-muted">{empty}</p>
  return (
    <>
      <ul className="space-y-1">
        {list.map((p) => {
          const received = p.owner_id === user.id
          const fresh = proposalUnread(p, user.id)
          const status = proposalStatusText(p)
          const reason = p.answer_note?.trim() ? `사유: ${p.answer_note.trim()}` : p.note.trim()
          return (
            <ItemCard
              key={p.id}
              data-testid="timelog-proposal"
              data-direction={received ? 'received' : 'sent'}
              data-status={status}
              data-unread={fresh ? 'true' : 'false'}
              onOpen={() => setOpen(p.id)}
              title={`${day(p.work_date)} 기록 · ${p.items.length}줄${p.by_ai ? ' · AI' : ''}`}
              titleClass={fresh ? 'font-bold' : 'font-medium'}
              aside={
                <span className="inline-flex items-center gap-1">
                  <span data-testid="proposal-status" className={cx(status === '거절' ? 'text-red-700' : p.status === 'open' ? 'text-amber-700' : 'text-primary')}>
                    {status}
                  </span>
                  <span className="font-normal text-muted">{newsWhen(p.answered_at ?? p.created_at, now)}</span>
                  {fresh && <span className="h-2 w-2 rounded-full bg-[#D92D20]" aria-label="안 읽음" />}
                </span>
              }
              grid={{
                cols: [NAME_W, col(CHIP_W, 30), COL_REST],
                cells: [
                  <span key="a" className="te-clip rounded-chip bg-black/5 px-1.5 py-0.5 font-semibold text-ink" title={nameOf(received ? p.author_id : p.owner_id)}>
                    {nameOf(received ? p.author_id : p.owner_id)}
                  </span>,
                  <span key="k" className="te-clip rounded-chip bg-black/[0.06] px-1.5 py-0.5">
                    {p.resent_from ? '다시 ' : ''}
                    {received ? '받은 제안' : '보낸 제안'}
                  </span>,
                  reason && (
                    <span key="d" className="truncate" title={reason}>
                      {reason}
                    </span>
                  ),
                ],
              }}
            />
          )
        })}
      </ul>
      {shown && <ProposalDialog p={shown} all={all} nameOf={nameOf} onClose={() => setOpen(null)} onNotice={onNotice} />}
    </>
  )
}

/** one proposal: to me and open → apply / decline with a reason; else the comparison, the reasons, 취소 or 다시 요청 */
export function ProposalDialog({ p, all, nameOf, onClose, onNotice }: { p: CorrectionProposal; all: CorrectionProposal[]; nameOf: (id: string) => string; onClose: () => void; onNotice?: (msg: string) => void }) {
  const { store } = useStore()
  const user = useUser()
  const namesQ = useAsync(() => Promise.all([store.listProjects(), store.listWorkTypes()]), [store])
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const received = p.owner_id === user.id
  // opening an answer to mine marks it read
  useEffect(() => {
    if (p.author_id === user.id && p.status === 'answered' && p.author_read_at === null)
      void store
        .markProposalsRead([p.id])
        .then(proposalsChanged)
        .catch(() => undefined)
  }, [store, p.id, p.author_id, p.status, p.author_read_at, user.id])

  if (!namesQ.data)
    return (
      <Modal title="TimeLog 수정 제안" onClose={onClose}>
        {namesQ.error ? <ErrorNote error={namesQ.error} /> : <Loading />}
      </Modal>
    )
  const [projects, types] = namesQ.data
  const names = fieldNames(new Map(projects.map((x) => [x.id, x])), new Map(types.map((x) => [x.id, x])))
  const notes = (
    <>
      {p.resent_from && <p className="text-xs font-semibold text-amber-800">다시 요청한 제안입니다</p>}
      {p.note.trim() && (
        <p className="rounded-control bg-white/80 px-3 py-2 text-sm [overflow-wrap:anywhere]" data-testid="proposal-note">
          📝 {p.note.trim()}
        </p>
      )}
    </>
  )

  if (received && p.status === 'open')
    return (
      <ApplyItemsDialog
        title={`TimeLog 수정 제안 · ${nameOf(p.author_id)}`}
        intro={
          <div className="space-y-1 text-sm">
            <p className="text-muted">
              {nameOf(p.author_id)}님이 {p.work_date} 기록에 보낸 제안입니다{p.by_ai && ' (AI로 만든 제안)'}. 적용할 줄만 골라 주세요. 그사이 바꾼 칸은 그대로 둡니다.
            </p>
            {notes}
          </div>
        }
        items={p.items}
        names={names}
        onApply={async (idx, note) => {
          const r = await answerProposalHere(store, user.id, p, idx, note)
          onNotice?.(`${r.applied}줄 적용했습니다${r.skipped ? ` · ${r.skipped}줄은 그사이 바뀐 칸이 있어 건너뛰었습니다` : ''}`)
          onClose()
        }}
        onDecline={async (note) => {
          await store.answerProposal(p.id, [], note)
          proposalsChanged()
          onNotice?.('제안을 거절했습니다')
          onClose()
        }}
        onClose={onClose}
      />
    )

  const status = proposalStatusText(p)
  const resend = canResend(p, user.id, all)
  const again = all.find((x) => x.resent_from === p.id)
  const left = unappliedItems(p).length
  async function run(fn: () => Promise<void>, msg: string) {
    setBusy(true)
    try {
      await fn()
      proposalsChanged()
      onNotice?.(msg)
      onClose()
    } catch (e) {
      setError(e as Error)
      setBusy(false)
    }
  }
  return (
    <Modal title={`TimeLog 수정 제안 · ${nameOf(received ? p.author_id : p.owner_id)}`} wide onClose={onClose}>
      <div className="space-y-3" data-testid="proposal-view">
        <p className="text-sm text-muted">
          {received ? `${nameOf(p.author_id)}님이 내 ${p.work_date} 기록에 보낸 제안` : `${nameOf(p.owner_id)}님의 ${p.work_date} 기록에 보낸 제안`} ·{' '}
          <b className={cx(status === '거절' ? 'text-red-700' : 'text-ink')}>{status}</b>
        </p>
        {notes}
        {p.answer_note?.trim() && (
          <p className="rounded-control bg-red-50 px-3 py-2 text-sm text-red-900 [overflow-wrap:anywhere]" data-testid="proposal-answer-note">
            {status === '거절' ? '거절 사유' : '사유'}: {p.answer_note.trim()}
          </p>
        )}
        <ErrorNote error={error} />
        <ProposalDiff items={p.items} names={names} applied={p.status === 'answered' ? (p.applied ?? []) : null} />
        {again && <p className="text-xs text-muted">다시 요청함 · {proposalStatusText(again)}</p>}
        {resend && (
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-muted">다시 요청 사유 · 적용 안 된 {left}줄을 다시 보냅니다</span>
            <textarea aria-label="Resend reason" className="field min-h-14" maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 회의록에 18시 회의가 없습니다" />
          </label>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {!received && p.status === 'open' && (
            <Button
              variant="danger"
              disabled={busy}
              onClick={() =>
                confirmThen({ title: '이 제안을 취소할까요?', message: '받은 사람에게서 제안이 사라집니다.', confirm: '제안 취소', cancel: '닫기' }, () => run(() => store.withdrawProposal(p.id), '제안을 취소했습니다'))
              }
            >
              제안 취소
            </Button>
          )}
          <Button variant="neutral" onClick={onClose}>
            닫기
          </Button>
          {resend && (
            <Button disabled={busy} onClick={() => void run(() => store.resendProposal(p, reason), '다시 요청했습니다')}>
              다시 요청 ({left}줄)
            </Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
