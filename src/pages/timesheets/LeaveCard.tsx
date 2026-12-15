import { useState } from 'react'
import { confirmThen } from '../../components/confirm'
import { CHIP_W, COL_REST, ItemCard, NAME_W, TONE, col, cx } from '../../components/ui'
import { LEAVE_LABEL, leaveLength, leaveRange, leaveWhen } from '../../domain/leave'
import type { LeaveRequest, LeaveType } from '../../domain/types'
import { chipBg } from './colors'

export const LEAVE_COLOR: Record<LeaveType, string> = {
  annual: 'bg-primary text-white',
  half_am: 'bg-sage text-primary',
  half_pm: 'bg-sage text-primary',
  sick: 'bg-cat-meeting',
  company: 'bg-[#d9d9d9]',
  biz_trip: 'bg-cat-general',
  parental: 'bg-[#fbcfe8]',
  gemba_walk: 'bg-[#fde68a]',
}

/**
 * One leave as an item card (2026-12-02; Calendar → Upcoming and the Home 휴가 widget): the reason (or the kind) ·
 * when (`leaveWhen`; 2026-12-15 in words: 8일째 · 23일 남음 · 6일 후 시작) · "…" only where it can be deleted; the person and the kind as chips · dates and length.
 * "등록: 이름" when someone else put it in (0032), on the first line (2026-12-04). Line 2 in columns that meet from
 * card to card (2026-12-04): 이름 | 종류 | 날짜 · 일수, a long one ends in "…". "…" → 수정 (2026-12-07, 0038; the
 * Calendar only: `onEdit`), for the same people as 삭제. The row reads 닫기 · 수정 · 삭제 (shortened 2026-12-07).
 * On today (2026-12-08: starts today or is under way): a blue frame, and the note as a blue badge.
 */
export function LeaveCard({ leave: l, today, person, color, registrar, onDelete, onEdit, testId }: { leave: LeaveRequest; today: string; person: string; color: string; registrar?: string; onDelete?: () => Promise<void> | void; onEdit?: () => void; testId: string }) {
  const [open, setOpen] = useState(false)
  const kind = LEAVE_LABEL[l.leave_type]
  const onToday = l.start_date <= today && today <= l.end_date
  return (
    <ItemCard
      data-testid={testId}
      data-person={l.user_id}
      data-today={onToday || undefined}
      className={cx(onToday && 'ring-2 ring-inset ring-primary')}
      title={l.note || kind}
      titleHint={l.note ? `${kind} · ${l.note}` : kind}
      aside={
        <span className="inline-flex items-center gap-1.5">
          {registrar && (
            <span className="inline-block max-w-[7rem] truncate rounded-chip bg-black/5 px-1.5 py-0.5 align-bottom text-[11px] font-semibold text-muted" title={`등록: ${registrar}`} data-testid="leave-by">
              등록: {registrar}
            </span>
          )}
          {onToday ? (
            <span className="rounded-chip bg-primary px-1.5 py-0.5 text-white" data-testid="leave-now">
              {leaveWhen(l, today)}
            </span>
          ) : (
            leaveWhen(l, today)
          )}
        </span>
      }
      menu={(onDelete || onEdit) && { label: `More for ${l.note || kind}`, hint: [onEdit && '수정', onDelete && '삭제'].filter(Boolean).join(' · '), onClick: () => setOpen((v) => !v) }}
      grid={{
        cols: [NAME_W, col(CHIP_W, 35), COL_REST],
        cells: [
          <span key="p" className="te-clip rounded-chip px-1.5 py-0.5 font-semibold text-ink" style={{ backgroundColor: chipBg(color) }} title={person} data-testid="leave-person">
            {person}
          </span>,
          <span key="t" className={cx('te-clip rounded-chip px-1.5 py-0.5 font-semibold', LEAVE_COLOR[l.leave_type])} title={kind} data-testid="leave-type">
            {kind}
          </span>,
        ],
      }}
      value={
        <span data-testid="leave-when" title={`${l.start_date} ~ ${l.end_date} · 주말 포함`}>
          {leaveRange(l)} · {leaveLength(l).text}
        </span>
      }
    >
      {open && (onDelete || onEdit) && (
        <div className="mt-1.5 flex items-center justify-end gap-2 text-xs">
          <button type="button" className={cx('rounded-control px-2 py-0.5 font-semibold', TONE.neutral)} onClick={() => setOpen(false)}>
            닫기
          </button>
          {onEdit && (
            <button
              type="button"
              aria-label="Edit leave"
              className={cx('rounded-control px-2 py-0.5 font-semibold', TONE.edit)}
              onClick={() => {
                setOpen(false)
                onEdit()
              }}
            >
              수정
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              aria-label="Delete leave"
              className={cx('rounded-control px-2 py-0.5 font-semibold', TONE.danger)}
              onClick={() => confirmThen({ title: `${person} · ${l.note || kind} 일정을 삭제할까요?`, message: leaveRange(l), confirm: '삭제' }, () => onDelete())}
            >
              삭제
            </button>
          )}
        </div>
      )}
    </ItemCard>
  )
}
