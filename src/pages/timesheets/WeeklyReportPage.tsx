import { Copy, Download, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button, Card, ErrorNote, Loading } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { addDays, mondayOf, todayLocal } from '../../domain/time'
import { weeklyReport } from '../../domain/weeklyReport'
import { downloadBlob } from '../../lib/files'
import { useAsync } from '../../lib/hooks'
import { displayName } from './projectUi'
import { useTimesheets } from './TimesheetsLayout'
import { taskIdText } from '../../domain/taskIds'

/**
 * 주간 보고 초안 (2단계): the week of the date at the top, for you or everyone you can see — written by
 * rules (hours by project and task, finished work, requests with budget vs actual, stuck cards); edit
 * it, copy or download it, or have AI polish the wording (same key and daily limit as AI 정리).
 */
export function WeeklyReportPage() {
  const { store } = useStore()
  const user = useUser()
  const { date, profiles, visible, projects, aiEnabled } = useTimesheets()
  const [scope, setScope] = useState<'me' | 'team'>('me')
  const monday = mondayOf(date)
  const people = scope === 'me' ? profiles.filter((p) => p.id === user.id) : profiles.filter((p) => visible.has(p.id))
  const ids = people.map((p) => p.id).join(',')
  const data = useAsync(
    async () => {
      const since = new Date(`${monday}T00:00:00`).toISOString()
      const [slots, requests, cards, moves] = await Promise.all([
        store.listProjectSlots(monday, addDays(monday, 6)),
        store.listRequests(),
        Promise.all(people.map((p) => store.listKanban(p.id))),
        Promise.all(people.map((p) => store.listKanbanMoves(p.id, since))),
      ])
      return { slots, requests, cards: cards.flat(), moves: moves.flat() }
    },
    [store, monday, ids],
  )
  const draft = useMemo(() => {
    if (!data.data) return ''
    const byId = new Map(projects.map((p) => [p.id, p]))
    return weeklyReport({
      monday,
      today: date,
      people: people.map((p) => ({ id: p.id, name: p.name })),
      ...data.data,
      projectName: (id, label) => (id && byId.get(id) ? displayName(byId.get(id)!) : label ? `⚠ ${label}` : ''),
      taskId: (c) => taskIdText(c, byId),
      localDay: (iso) => todayLocal(new Date(iso)),
    })
  }, [data.data, monday, date, projects, ids])
  const [text, setText] = useState('')
  useEffect(() => setText(draft), [draft])
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [busy, setBusy] = useState(false)

  async function polish() {
    setBusy(true)
    setError(null)
    try {
      const out = await store.polishReport(text, monday)
      setText(out.text)
      setNote(`AI로 다듬었습니다 · 오늘 남은 횟수 ${out.remaining}`)
    } catch (e) {
      setError(e as Error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="주간 보고 초안">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">
          {monday} ~ {addDays(monday, 6)}
        </span>
        <div className="flex rounded-chip bg-black/[0.05] p-0.5" role="group" aria-label="Report scope">
          {(
            [
              ['me', '나'],
              ['team', `볼 수 있는 사람 (${profiles.filter((p) => visible.has(p.id)).length}명)`],
            ] as const
          ).map(([v, label]) => (
            <button key={v} type="button" aria-pressed={scope === v} onClick={() => setScope(v)} className={scope === v ? 'rounded-chip bg-primary px-2 py-0.5 font-semibold text-white' : 'rounded-chip px-2 py-0.5 text-muted hover:bg-white'}>
              {label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap gap-1.5">
          <Button variant="outline" className="!py-1 text-xs" onClick={() => void navigator.clipboard.writeText(text).then(() => setNote('복사했습니다'))}>
            <Copy size={14} /> 복사
          </Button>
          <Button variant="outline" className="!py-1 text-xs" onClick={() => downloadBlob(new Blob([text], { type: 'text/markdown' }), `weekly-report-${monday}.md`)}>
            <Download size={14} /> 내려받기 (.md)
          </Button>
          <Button className="!py-1 text-xs" disabled={busy || !aiEnabled || !text.trim()} title={aiEnabled ? 'AI가 문장을 다듬습니다 (사실은 그대로)' : 'AI가 꺼져 있습니다 (관리자 → AI)'} onClick={() => void polish()}>
            <Sparkles size={14} /> {busy ? '다듬는 중…' : 'AI로 다듬기'}
          </Button>
        </div>
      </div>
      {note && (
        <p className="mb-2 text-xs text-muted" role="status" data-testid="report-note">
          {note}
        </p>
      )}
      <ErrorNote error={error ?? data.error ?? null} />
      {!data.data ? (
        !data.error && <Loading />
      ) : (
        <textarea aria-label="Weekly report" data-testid="weekly-report" className="field min-h-[28rem] w-full font-mono text-[13px] leading-relaxed" value={text} onChange={(e) => setText(e.target.value)} />
      )}
      <p className="mt-1 text-xs text-muted">규칙으로 만든 초안입니다(한 일 · 끝낸 일 · 요청 받은 일 · 오래 머문 일). 고쳐 쓰거나 복사해서 Teams · 메일로 보내세요.</p>
    </Card>
  )
}
