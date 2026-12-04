import { Minus, Plus, Ruler } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Card, ErrorNote } from '../components/ui'
import { useStore } from '../data/StoreContext'
import { CHIP_MAX, CHIP_MIN, applyChipChars, clampChipChars } from '../domain/chips'
import { useAsync } from '../lib/hooks'

/** the column is missing in the database (migration 0034 not run yet) */
const missing = (e: Error | null) => !!e && /chip_chars|schema cache|does not exist/i.test(e.message)

/**
 * 관리 → 칩 글자 수 (2026-12-04): how many characters the chips on the Home cards and the Quick add Task chips show
 * (5–12, default 8), for the whole team. Each − / ＋ saves at once; the preview shows a short and a long name.
 */
export function AdminChips() {
  const { store } = useStore()
  const org = useAsync(() => store.getOrgSettings(), [store])
  const [n, setN] = useState<number | null>(null)
  const [error, setError] = useState<Error | null>(null)
  useEffect(() => {
    if (org.data) setN(clampChipChars(org.data.chip_chars))
  }, [org.data])

  async function save(next: number) {
    if (n === null) return
    const before = n
    setN(next)
    applyChipChars(next)
    try {
      await store.updateOrgSettings({ chip_chars: next })
      setError(null)
    } catch (e) {
      setN(before)
      applyChipChars(before)
      setError(e as Error)
    }
  }

  return (
    <Card title={<span className="flex items-center gap-2"><Ruler size={18} /> 칩 글자 수</span>} action={<span className="text-xs text-muted">Home 카드 · Quick add · 팀 전체</span>}>
      <div className="space-y-3" data-testid="admin-chips">
        {missing(error) ? (
          <p className="rounded-control bg-amber-50 px-3 py-2 text-sm text-amber-900">
            바꾸려면 Supabase SQL Editor에서 <code>supabase/migrations/0034_chip_chars.sql</code>을 한 번 실행해야 합니다 (지금은 8글자).
          </p>
        ) : (
          <ErrorNote error={error ?? org.error} />
        )}
        {n !== null && (
          <div className="flex flex-wrap items-center gap-4">
            <div className="inline-flex items-center gap-1">
              <Button variant="outline" className="!px-2" aria-label="칩 글자 수 줄이기" disabled={n <= CHIP_MIN} onClick={() => void save(n - 1)}>
                <Minus size={14} />
              </Button>
              <span className="w-16 text-center font-mono text-lg font-bold" data-testid="chip-chars">
                {n}글자
              </span>
              <Button variant="outline" className="!px-2" aria-label="칩 글자 수 늘리기" disabled={n >= CHIP_MAX} onClick={() => void save(n + 1)}>
                <Plus size={14} />
              </Button>
            </div>
            {/* the same chips as Quick add: a short name leaves the rest empty, a long one ends in … */}
            <div className="flex flex-wrap gap-1.5 text-[13px] font-semibold">
              <span className="te-clip te-chip rounded-chip bg-sage px-2 py-0.5" data-testid="chip-preview">회의</span>
              <span className="te-clip te-chip rounded-chip bg-sage px-2 py-0.5" title="신제품 시험 장비 설계 검토 회의" data-testid="chip-preview">신제품 시험 장비 설계 검토 회의</span>
            </div>
          </div>
        )}
        <p className="text-xs text-muted">
          Project · Type · 휴가 종류 · 소식 종류 칩과 Quick add Task 칩이 모두 이 글자 수만큼의 같은 너비가 됩니다. 짧은 이름은 남는 칸을 비워 두고, 긴 이름은 …로 줄입니다. 이름 칩은 5글자로 고정입니다. 바꾸면 바로 저장되고, 다른 사람에게는 다음에 열 때 적용됩니다.
        </p>
      </div>
    </Card>
  )
}
