import { useState } from 'react'
import { ItemCard, cx } from '../../components/ui'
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
 * 오늘 / 진행 중 / 내일 / D-n · "…" only where it can be deleted; the person and the kind as chips · dates and length.
 * "등록: 이름" when someone else put it in (0032).
 */
export function LeaveCard({ leave: l, today, person, color, registrar, onDelete, testId }: { leave: LeaveRequest; today: string; person: string; color: string; registrar?: string; onDelete?: () => Promise<void> | void; testId: string }) {
  const [open, setOpen] = useState(false)
  const kind = LEAVE_LABEL[l.leave_type]
  return (
    <ItemCard
      data-testid={testId}
      data-person={l.user_id}
      title={l.note || kind}
      titleHint={l.note ? `${kind} · ${l.note}` : kind}
      aside={leaveWhen(l, today)}
      menu={onDelete && { label: `More for ${l.note || kind}`, hint: '삭제', onClick: () => setOpen((v) => !v) }}
      chips={
        <>
          <span className="te-clip rounded-chip px-1.5 py-0.5 font-semibold text-ink" style={{ backgroundColor: chipBg(color) }} data-testid="leave-person">
            {person}
          </span>
          <span className={cx('rounded-chip px-1.5 py-0.5 font-semibold', LEAVE_COLOR[l.leave_type])} data-testid="leave-type">
            {kind}
          </span>
          {registrar && (
            <span className="te-clip rounded-chip bg-black/5 px-1.5 py-0.5 font-semibold" data-testid="leave-by">
              등록: {registrar}
            </span>
          )}
        </>
      }
      value={
        <span data-testid="leave-when" title={`${l.start_date} ~ ${l.end_date} · 평일만 셈`}>
          {leaveRange(l)} · {leaveLength(l).text}
        </span>
      }
    >
      {open && onDelete && (
        <div className="mt-1.5 flex items-center justify-end gap-2 text-xs">
          <button type="button" className="rounded-control px-2 py-0.5 font-semibold text-muted hover:bg-black/5" onClick={() => setOpen(false)}>
            닫기
          </button>
          <button type="button" aria-label="Delete leave" className="rounded-control bg-[#fee2e2] px-2 py-0.5 font-semibold text-[#b91c1c] hover:bg-[#fecaca]" onClick={() => void onDelete()}>
            이 일정 삭제
          </button>
        </div>
      )}
    </ItemCard>
  )
}
