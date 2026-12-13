import { Orbit } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button, Card, ErrorNote, Field } from '../components/ui'
import { useStore } from '../data/StoreContext'
import { galaxyAiMonth, nightText } from '../domain/galaxy'
import { useAsync } from '../lib/hooks'

const seoulTime = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(5, 16).replace('T', ' ')

/**
 * Admin → Galaxy AI (2026-12-13, DB 0044): turn the night job on (moment AI tags and the project wikis, 02:30
 * every night), set the monthly cost limit (default US$10), and see this month's cost and the last night.
 */
export function AdminGalaxyAi() {
  const { store } = useStore()
  const org = useAsync(() => store.getOrgSettings(), [store])
  // this month, and the last night even on the 1st
  const since = useMemo(() => new Date(Date.now() - 40 * 86_400_000).toISOString(), [])
  const runs = useAsync(() => store.listGalaxyAiRuns(since), [store, since])
  const [form, setForm] = useState<{ enabled: boolean; limit: number } | null>(null)
  useEffect(() => {
    if (org.data) setForm({ enabled: org.data.galaxy_ai_enabled, limit: org.data.galaxy_ai_monthly_usd })
  }, [org.data])
  const [notice, setNotice] = useState('')
  const [error, setError] = useState<Error | null>(null)
  const month = galaxyAiMonth(runs.data ?? [], new Date())
  const title = (
    <span className="flex items-center gap-2">
      <Orbit size={18} /> Galaxy AI
    </span>
  )

  if (runs.error && /0044/.test(runs.error.message)) {
    return (
      <Card title={title}>
        <p className="rounded-control bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="galaxy-ai-setup">
          {runs.error.message}
        </p>
      </Card>
    )
  }

  return (
    <Card title={title} action={<span className="text-xs text-muted">매일 밤 02:30 · 모멘트 AI 태그 · 프로젝트 위키 · Claude Haiku</span>}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)]" data-testid="admin-galaxy-ai">
        <div className="space-y-3">
          <ErrorNote error={error ?? org.error} />
          {notice && (
            <p className="rounded-control bg-sage px-3 py-1.5 text-sm font-semibold text-primary" role="status">
              {notice}
            </p>
          )}
          {form && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                store.updateOrgSettings({ galaxy_ai_enabled: form.enabled, galaxy_ai_monthly_usd: form.limit }).then(
                  () => (setNotice('Galaxy AI 설정을 저장했습니다'), setError(null)),
                  (err: Error) => (setError(err), setNotice('')),
                )
              }}
            >
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" aria-label="Enable Galaxy AI" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
                Galaxy AI 쓰기
              </label>
              <Field label="한 달 비용 한도 (US$)">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  aria-label="Galaxy AI monthly limit (US$)"
                  className="field"
                  value={form.limit}
                  onChange={(e) => setForm({ ...form, limit: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) })}
                />
              </Field>
              <Button type="submit" variant="outline">
                Galaxy AI 저장
              </Button>
            </form>
          )}
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted">
            <li>켜기 전에는 아무것도 보내지 않습니다. 모멘트의 글만 보내고 사진은 보내지 않습니다.</li>
            <li>새로 쓰거나 고친 모멘트에 AI 태그를 3개까지 붙입니다. 그 프로젝트에서 쓰던 태그를 먼저 고릅니다.</li>
            <li>모멘트 원문은 프로젝트마다 하나인 위키에 Task와 달별 파일로 들어갑니다 (moments/Task ID/YYYY-MM.md).</li>
            <li>이번 달 비용이 한도에 닿으면 그 달에는 새 AI 요청을 하지 않습니다. 위키 기록은 계속합니다.</li>
            <li>API 키는 위 AI 정리의 키를 같이 씁니다.</li>
          </ul>
        </div>
        <div className="space-y-3 text-sm">
          <ErrorNote error={runs.error} />
          <div>
            <h3 className="mb-1 text-sm font-bold">이번 달</h3>
            <p data-testid="galaxy-ai-month">
              US${month.cost.toFixed(4)} / {form?.limit ?? '–'} · AI 요청 {month.requests}회 · 모멘트 {month.moments}개
            </p>
          </div>
          <div>
            <h3 className="mb-1 text-sm font-bold">지난 밤</h3>
            {month.lastNight ? (
              <div data-testid="galaxy-ai-night">
                <p>
                  {seoulTime(month.lastNight.created_at)} · {nightText(month.lastNight.summary)}
                </p>
                {(month.lastNight.summary.errors ?? []).map((e) => (
                  <p key={e} className="text-xs text-red-700">
                    {e}
                  </p>
                ))}
              </div>
            ) : (
              <p className="text-muted" data-testid="galaxy-ai-night">
                아직 실행 기록이 없습니다.
              </p>
            )}
          </div>
        </div>
      </div>
    </Card>
  )
}
