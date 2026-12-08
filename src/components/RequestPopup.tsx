import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useStore, useUser } from '../data/StoreContext'
import { KANBAN_LABEL } from '../domain/kanban'
import { PRIORITY_LABEL, type WorkRequest } from '../domain/requests'
import { EMPTY_TASK_LABEL } from '../domain/quickTasks'
import { answerRequest } from '../pages/timesheets/requestFlow'
import { AnswerButtons } from '../pages/timesheets/Requests'
import { ErrorNote, Modal } from './ui'

/** how often new requests are looked for */
const POLL_MS = 60_000
const DISMISSED = 'te-requests-later'

const readDismissed = (): string[] => {
  try {
    return JSON.parse(sessionStorage.getItem(DISMISSED) ?? '[]') as string[]
  } catch {
    return []
  }
}

/**
 * 긴급 업무 요청 popup (2단계), anywhere in the app: a request sent to you that is still open, with what
 * you are Doing now (it goes to Paused if you start the request) — 지금 시작 · 일정 잡기 · 연기, or 나중에
 * (asked again next time the app opens).
 */
export function RequestPopup() {
  const { store } = useStore()
  const user = useUser()
  const [open, setOpen] = useState<WorkRequest | null>(null)
  const [doing, setDoing] = useState<string[]>([])
  const [names, setNames] = useState<Map<string, string>>(new Map())
  const [error, setError] = useState<Error | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let alive = true
    const look = async () => {
      try {
        const later = readDismissed()
        const next = (await store.listRequests()).filter((r) => r.to_id === user.id && r.status === 'open' && !later.includes(r.id)).sort((a, b) => a.created_at.localeCompare(b.created_at))[0]
        if (!alive) return
        if (!next) return setOpen(null)
        const [cards, people] = await Promise.all([store.listKanban(user.id), store.listProfiles()])
        if (!alive) return
        setDoing(cards.filter((c) => c.status === 'doing').map((c) => c.description.trim() || EMPTY_TASK_LABEL))
        setNames(new Map(people.map((p) => [p.id, p.name])))
        setOpen(next)
      } catch {
        // before 0017, or offline: nothing to show
      }
    }
    void look()
    const timer = window.setInterval(() => void look(), POLL_MS)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [store, user.id, tick])

  if (!open) return null
  const later = () => {
    try {
      sessionStorage.setItem(DISMISSED, JSON.stringify([...readDismissed(), open.id]))
    } catch {
      // private mode: it just shows again
    }
    setOpen(null)
  }
  return (
    <Modal title="업무 요청이 왔습니다" onClose={later}>
      <div className="space-y-3 text-sm" data-testid="request-popup">
        <div className="rounded-control bg-white/80 px-3 py-2">
          <div className="flex items-center gap-2">
            <span className="rounded-chip bg-red-100 px-1.5 text-[11px] font-bold text-red-700">{PRIORITY_LABEL[open.priority]}</span>
            <b className="text-base">{open.task}</b>
          </div>
          <div className="mt-1 space-y-0.5 text-[13px] text-muted">
            <div>요청한 사람: {names.get(open.from_id) ?? '(알 수 없음)'}</div>
            {open.reason && <div>이유: {open.reason}</div>}
            {(open.due_date || open.budget_hours) && (
              <div>
                {open.due_date && `마감 ${open.due_date}`}
                {open.due_date && open.budget_hours ? ' · ' : ''}
                {open.budget_hours && `예산 ${open.budget_hours}h`}
              </div>
            )}
          </div>
        </div>
        <div>
          <div className="text-xs font-semibold text-muted">지금 {KANBAN_LABEL.doing}인 일 (지금 시작하면 {KANBAN_LABEL.wait}로, 이동 기록에 "긴급 요청으로 중단")</div>
          <ul className="mt-1 list-disc pl-5" data-testid="popup-doing">
            {doing.length ? doing.map((d) => <li key={d}>{d}</li>) : <li className="list-none text-muted">없음</li>}
          </ul>
        </div>
        <ErrorNote error={error} />
        <AnswerButtons
          r={open}
          onAnswer={(a, note) =>
            void answerRequest(store, user.id, open, a, note).then(
              () => setTick((t) => t + 1),
              (e: Error) => setError(e),
            )
          }
        />
        <div className="flex items-center justify-between text-xs">
          <Link to="/team/requests" className="font-semibold text-primary hover:underline" onClick={later}>
            요청 화면에서 보기
          </Link>
          <button type="button" className="rounded-chip px-2 py-1 font-semibold text-muted hover:bg-black/5" onClick={later}>
            나중에
          </button>
        </div>
      </div>
    </Modal>
  )
}
