import { useStore } from '../../data/StoreContext'
import { daysText, leaveBalance, type LeaveBalance } from '../../domain/leave'
import { addDays, todayLocal } from '../../domain/time'
import type { Profile } from '../../domain/types'
import { useAsync } from '../../lib/hooks'
import { cx } from '../../components/ui'

// 잔여휴가 (2026-12-04, 0036): admins and L3s put in, in the Org Chart, each person's remaining days on a day; the
// Calendar shows it now — minus the Annual leave / half days / Company leave put in after that day — to everyone.

export type BalanceRow = LeaveBalance & { remaining: number; used: number; planned: number }

/** the remaining leave of these people now (only those who have one) */
export function useLeaveBalances(ids: string[]) {
  const { store } = useStore()
  const today = todayLocal()
  return useAsync(async () => {
    const set = (await store.listLeaveBalances()).filter((b) => ids.includes(b.user_id))
    if (!set.length) return new Map<string, BalanceRow>()
    const from = set.map((b) => addDays(b.base_date, 1)).sort()[0]
    const leaves = await store.listTeamLeave(
      set.map((b) => b.user_id),
      from,
      addDays(today, 730),
    )
    return new Map(set.map((b) => [b.user_id, { ...b, ...leaveBalance(b, leaves, today) }]))
  }, [store, ids.join(','), today])
}

const md = (d: string) => d.slice(5).replace('-', '/')

/** "12/04 기준 12일 · 사용 1일 · 예정 1.5일" */
export const balanceDetail = (b: BalanceRow) => [`${md(b.base_date)} 기준 ${daysText(Number(b.base_days))}`, b.used && `사용 ${daysText(b.used)}`, b.planned && `예정 ${daysText(b.planned)}`].filter(Boolean).join(' · ')

/** Org Chart (admins, L3s): the remaining days and the day they are true on; empty days clear it */
export function BalanceInputs({ person, row, today, onSave }: { person: Profile; row: BalanceRow | undefined; today: string; onSave: (baseDate: string | null, days: number | null) => void }) {
  const days = row ? String(Number(row.base_days)) : ''
  const base = row?.base_date ?? today
  return (
    <span className="flex items-center gap-1 text-xs" data-testid="balance-inputs">
      <span className="text-muted">잔여</span>
      <input
        key={`d-${days}`}
        type="number"
        step="0.5"
        aria-label={`Remaining leave of ${person.name}`}
        className="field !h-7 !w-16 !py-0 text-xs"
        placeholder="일"
        defaultValue={days}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={(e) => {
          const v = e.target.value.trim()
          if (v === days) return
          const date = (e.currentTarget.parentElement?.querySelector('input[type=date]') as HTMLInputElement | null)?.value || today
          onSave(v ? date : null, v ? Number(v) : null)
        }}
      />
      <span className="text-muted">일 · 기준</span>
      <input
        key={`b-${base}`}
        type="date"
        aria-label={`Remaining leave date of ${person.name}`}
        className="field !h-7 !w-auto !py-0 text-xs"
        defaultValue={base}
        onChange={(e) => {
          const v = e.target.value
          if (row && v && v !== row.base_date) onSave(v, Number(row.base_days))
        }}
      />
      {row && (
        <b className={cx('whitespace-nowrap', row.remaining < 0 ? 'text-red-700' : 'text-primary')} title={balanceDetail(row)} data-testid="balance-now">
          → {daysText(row.remaining)}
        </b>
      )}
    </span>
  )
}
