import { useStore } from '../../data/StoreContext'
import { daysText, leaveBalance, type BalanceNow, type LeaveBalance } from '../../domain/leave'
import { addDays, todayLocal } from '../../domain/time'
import type { Profile } from '../../domain/types'
import { useAsync } from '../../lib/hooks'
import { cx } from '../../components/ui'

// 잔여휴가 (2026-12-04, 0036): admins and L3s put in, in the Org Chart, each person's remaining days on a day; the
// Calendar shows it now — minus the Annual leave / half days / Company leave put in after that day — to everyone.
// (2026-12-06, 0037) or the 입사일: the leave of the current leave year (2026-12-07: 07-01 … 06-30) is worked out from it.

export type BalanceRow = LeaveBalance & BalanceNow

/** the remaining leave of these people now (`rows`: only those who have one) and what is saved for them (`saved`) */
export function useLeaveBalances(ids: string[]) {
  const { store } = useStore()
  const today = todayLocal()
  return useAsync(async () => {
    const set = (await store.listLeaveBalances()).filter((b) => ids.includes(b.user_id))
    const saved = new Map(set.map((b) => [b.user_id, b]))
    const rows = new Map<string, BalanceRow>()
    // the first day any of them counts leave from
    const starts = set.map((b) => leaveBalance(b, [], today)).filter((x): x is BalanceNow => !!x)
    if (!starts.length) return { rows, saved }
    const from = starts.map((x) => (x.start.manual ? addDays(x.start.date, 1) : x.start.date)).sort()[0]
    const leaves = await store.listTeamLeave(
      set.map((b) => b.user_id),
      from,
      addDays(today, 730),
    )
    for (const b of set) {
      const now = leaveBalance(b, leaves, today)
      if (now) rows.set(b.user_id, { ...b, ...now })
    }
    return { rows, saved }
  }, [store, ids.join(','), today])
}

const md = (d: string) => d.slice(5).replace('-', '/')

/**
 * "12/04 기준 12일 · 사용 1일 · 예정 1.5일", or from the hire date "4년차 · 07/01~06/30 16일 · 사용 1일" (the year
 * of the hire "입사 첫해(매달 1일) · …", the next "매달 1일 + 비례 1.93일 · 05/15~06/30 7.93일") — without `service`
 * (Calendar → 팀원정보, 2026-12-07: 근속 has its own line there) "연차 07/01~06/30 16일 · …"
 */
export const balanceDetail = (b: BalanceRow, service = true) => {
  const y = b.year
  const start = b.start.manual
    ? `${md(b.start.date)} 기준 ${daysText(b.start.days)}`
    : y && `${!y.years ? '입사 첫해(매달 1일) ·' : y.years === 1 ? `매달 1일 + 비례 ${daysText(y.prorated ?? 0)} ·` : service ? `${y.years + 1}년차 ·` : '연차'} ${md(y.from)}~${md(y.to)} ${daysText(y.days)}`
  return [start, b.used && `사용 ${daysText(b.used)}`, b.planned && `예정 ${daysText(b.planned)}`].filter(Boolean).join(' · ')
}

/**
 * Org Chart (admins, L3s): the 입사일 (0037; the leave of the current leave year is worked out from it), and the
 * remaining days with the day they are true on (empty days clear it; dated inside the current leave year, they count
 * instead of the worked-out days)
 */
export function BalanceInputs({ person, row, saved, today, onSave, onHire }: { person: Profile; row: BalanceRow | undefined; saved: LeaveBalance | undefined; today: string; onSave: (baseDate: string | null, days: number | null) => void; onHire: (hire: string | null) => void }) {
  const days = saved?.base_days != null ? String(Number(saved.base_days)) : ''
  const base = saved?.base_date ?? today
  const hire = saved?.hire_date ?? ''
  return (
    <span className="flex flex-wrap items-center gap-1 text-xs" data-testid="balance-inputs">
      <span className="text-muted">입사</span>
      <input
        key={`h-${hire}`}
        type="date"
        aria-label={`Hire date of ${person.name}`}
        title="입사일을 넣으면 이번 연차 기간(7월 1일 ~ 6월 30일)의 연차가 자동으로 계산됩니다"
        className="field !h-7 !w-auto !py-0 text-xs"
        defaultValue={hire}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={(e) => {
          const v = e.target.value
          if (v !== hire) onHire(v || null)
        }}
      />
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
          const date = (e.currentTarget.parentElement?.querySelector('input[data-base]') as HTMLInputElement | null)?.value || today
          onSave(v ? date : null, v ? Number(v) : null)
        }}
      />
      <span className="text-muted">일 · 기준</span>
      <input
        key={`b-${base}`}
        type="date"
        aria-label={`Remaining leave date of ${person.name}`}
        data-base
        className="field !h-7 !w-auto !py-0 text-xs"
        defaultValue={base}
        onChange={(e) => {
          const v = e.target.value
          if (saved?.base_days != null && v && v !== saved.base_date) onSave(v, Number(saved.base_days))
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
