import { Send } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { confirmThen } from '../../components/confirm'
import { Button, Card, ErrorNote, Field, ItemCard, Loading, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { isSelectable } from '../../domain/projects'
import { PRIORITY_LABEL, STATUS_LABEL, actualHours, isOpenRequest, requestProblem, type NewRequest, type RequestPriority, type WorkRequest } from '../../domain/requests'
import { todayLocal } from '../../domain/time'
import { selectableWorkTypes } from '../../domain/workTypes'
import { useAsync } from '../../lib/hooks'
import { displayName } from './projectUi'
import { answerRequest, tellTeams, type Answer } from './requestFlow'
import { useTimesheets } from './TimesheetsLayout'
import { taskIdText } from '../../domain/taskIds'
import { myProposals, proposalUnread } from '../../domain/proposals'
import { ProposalCards, useProposals } from './TimeLogProposals'

const EMPTY = (to = ''): NewRequest => ({ to_id: to, group_project_id: null, label: '', work_type_id: null, task: '', reason: '', priority: 'urgent', due_date: null, budget_hours: null })

const TABS = [
  { tab: 'work', label: '업무' },
  { tab: 'timelog', label: 'TimeLog수정요청' },
] as const

/**
 * Team → Requests (2026-12-04): 업무 (urgent work requests) and TimeLog수정요청 (the Daily Log correction proposals
 * sent to me and by me — they were on the Org Chart before) as tabs; `?tab=timelog` opens the second.
 */
export function RequestsPage() {
  const user = useUser()
  const { profiles } = useTimesheets()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'timelog' ? 'timelog' : 'work'
  const proposals = useProposals()
  const mine = myProposals(proposals.data ?? [], user.id)
  const unread = mine.filter((p) => proposalUnread(p, user.id)).length
  const [note, setNote] = useState<string | null>(null)
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Requests" className="flex flex-wrap items-center gap-1">
        {TABS.map((t) => (
          <button
            key={t.tab}
            type="button"
            role="tab"
            aria-selected={tab === t.tab}
            data-tab={t.tab}
            className={cx('flex items-center gap-1 rounded-chip px-3 py-1 text-sm font-semibold', tab === t.tab ? 'bg-primary text-white' : 'bg-white/70 text-muted hover:bg-white')}
            onClick={() => {
              const q = new URLSearchParams(params)
              if (t.tab === 'work') q.delete('tab')
              else q.set('tab', t.tab)
              setParams(q, { replace: true })
              setNote(null)
            }}
          >
            {t.label}
            {t.tab === 'timelog' && unread > 0 && (
              <span data-testid="timelog-count" className="min-w-4 rounded-full bg-[#D92D20] px-1 text-center text-[10px] font-bold text-white">
                {unread}
              </span>
            )}
          </button>
        ))}
      </div>
      {tab === 'work' ? (
        <WorkRequests />
      ) : (
        <>
          {note && (
            <p className="rounded-control bg-primary/10 px-3 py-2 text-sm" role="status" data-testid="proposal-notice">
              {note}
            </p>
          )}
          <ErrorNote error={proposals.error} />
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Card title="받은 수정 제안">
              <ProposalCards
                list={mine.filter((p) => p.owner_id === user.id)}
                all={proposals.data ?? []}
                profiles={profiles}
                onNotice={setNote}
                empty="받은 제안이 없습니다. 상위자가 내 Daily Log에 수정 제안을 보내면 여기와 Home 새로운 소식에 나옵니다."
              />
            </Card>
            <Card title="보낸 수정 제안">
              <ProposalCards
                list={mine.filter((p) => p.author_id === user.id)}
                all={proposals.data ?? []}
                profiles={profiles}
                onNotice={setNote}
                empty="보낸 제안이 없습니다. Daily Log의 팀원 기록에서 수정 제안을 누르면 비교 화면으로 보낼 수 있습니다."
              />
            </Card>
          </div>
        </>
      )}
    </div>
  )
}

/**
 * 요청 (2단계): send a 긴급 업무 요청 to anyone (priority, due date, budget), answer the ones you got
 * (지금 시작 · 일정 잡기 · 연기), follow the ones you sent. Budget vs actual comes from the Daily Log.
 */
function WorkRequests() {
  const { store } = useStore()
  const user = useUser()
  const { profiles, projects, usableProjects, workTypes } = useTimesheets()
  const [params] = useSearchParams()
  const [form, setForm] = useState<NewRequest>(() => EMPTY(params.get('to') ?? ''))
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const data = useAsync(async () => {
    const requests = await store.listRequests()
    const since = requests.map((r) => r.created_at.slice(0, 10)).sort()[0] ?? todayLocal()
    const [slots, cards] = await Promise.all([store.listProjectSlots(since, todayLocal()), store.listKanban(user.id)])
    return { requests, slots, cards }
  }, [store, user.id])
  const nameOf = (id: string) => profiles.find((p) => p.id === id)?.name ?? '(알 수 없음)'

  async function run(fn: () => Promise<string | void>) {
    setError(null)
    setNote(null)
    try {
      const msg = await fn()
      if (msg) setNote(msg)
      data.reload()
    } catch (e) {
      setError(e as Error)
    }
  }

  const send = () =>
    run(async () => {
      const problem = requestProblem(form, user.id)
      if (problem) throw new Error(problem)
      const id = await store.sendRequest(form)
      setForm(EMPTY())
      return `요청을 보냈습니다 · ${await tellTeams(store, 'created', id)}`
    })

  if (!data.data) return <Card>{data.error ? <ErrorNote error={data.error} /> : <Loading />}</Card>
  const { requests, slots, cards } = data.data
  const received = requests.filter((r) => r.to_id === user.id)
  const sent = requests.filter((r) => r.from_id === user.id)
  const byId = new Map(projects.map((p) => [p.id, p]))
  const taskId = (r: WorkRequest) => {
    const c = cards.find((x) => x.id === r.card_id)
    return c ? taskIdText(c, byId) : ''
  }

  /** a request as an item card (2026-12-02): the task · its status; priority, person, Project · Type, Task ID and hours as chips · due date; reason, answer and the buttons below */
  const row = (r: WorkRequest, mine: boolean) => {
    const actual = actualHours(r, slots, (iso) => todayLocal(new Date(iso)))
    const proj = r.group_project_id ? byId.get(r.group_project_id) : undefined
    const project = proj ? displayName(proj) : r.group_project_id ? '' : r.label.trim()
    const type = r.work_type_id ? (workTypes.find((w) => w.id === r.work_type_id)?.name ?? '') : ''
    const where = [project, type].filter(Boolean).join(' · ')
    const canAnswer = mine && (r.status === 'open' || r.status === 'deferred' || r.status === 'scheduled')
    const canClose = r.status === 'accepted' || r.status === 'scheduled'
    const canCancel = !mine && r.status !== 'done' && r.status !== 'cancelled'
    const chip = 'rounded-chip px-1.5 py-0.5 font-semibold'
    return (
      <ItemCard
        key={r.id}
        data-testid={mine ? 'received-request' : 'sent-request'}
        data-task={r.task}
        data-status={r.status}
        className={cx(!isOpenRequest(r) && 'opacity-60')}
        title={r.task}
        titleHint={r.task}
        aside={<span data-testid="request-status">{STATUS_LABEL[r.status]}</span>}
        chips={
          <>
            <span className={cx(chip, 'font-bold', r.priority === 'urgent' ? 'bg-red-100 text-red-700' : r.priority === 'high' ? 'bg-amber-100 text-amber-800' : 'bg-black/5 text-muted')}>{PRIORITY_LABEL[r.priority]}</span>
            <span className={cx(chip, 'bg-black/5 text-ink')}>{mine ? `요청한 사람 ${nameOf(r.from_id)}` : `받는 사람 ${nameOf(r.to_id)}`}</span>
            {where && (
              <span className={cx(chip, 'te-clip bg-black/5')} title={where}>
                {where}
              </span>
            )}
            {r.card_id && taskId(r) && <span className={cx(chip, 'bg-black/5 font-mono')}>{taskId(r)}</span>}
            <span className={cx(chip, 'bg-black/5')} data-testid="request-hours">
              {r.budget_hours ? `예산 ${r.budget_hours}h · ` : ''}실제 {actual}h
            </span>
          </>
        }
        value={r.due_date ? `마감 ${r.due_date}` : undefined}
      >
        {(r.reason || r.answer || canAnswer || canClose || canCancel) && (
          <>
            {(r.reason || r.answer) && (
              <div className="flex flex-wrap gap-x-3 text-[11px] text-muted [overflow-wrap:anywhere]">
                {r.reason && <span>이유: {r.reason}</span>}
                {r.answer && <span>답: {r.answer}</span>}
              </div>
            )}
            {(canAnswer || canClose || canCancel) && (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {canAnswer && <AnswerButtons r={r} onAnswer={(a, n) => run(async () => `답했습니다 · ${(await answerRequest(store, user.id, r, a, n)).teams}`)} />}
                {canClose && (
                  <Button className="!px-2 !py-0.5 text-xs" onClick={() => void run(async () => (await store.closeRequest(r.id), `완료로 표시했습니다 · ${await tellTeams(store, 'done', r.id)}`))}>
                    완료
                  </Button>
                )}
                {canCancel && (
                  <Button
                    variant="danger"
                    className="!px-2 !py-0.5 text-xs"
                    onClick={() =>
                      confirmThen({ title: '이 요청을 취소할까요?', message: `‘${r.task}’ 요청이 취소되고, 받은 사람에게 알림이 갑니다.`, confirm: '요청 취소', cancel: '닫기' }, () => run(async () => (await store.cancelRequest(r.id), `요청을 취소했습니다 · ${await tellTeams(store, 'cancelled', r.id)}`)))
                    }
                  >
                    요청 취소
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </ItemCard>
    )
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <Card title={<span className="flex items-center gap-2"><Send size={16} /> 업무 요청 보내기</span>}>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              void send()
            }}
          >
            <Field label="받는 사람">
              <select aria-label="Request to" className="field" value={form.to_id} onChange={(e) => setForm({ ...form, to_id: e.target.value })}>
                <option value="">고르세요</option>
                {profiles.filter((p) => p.id !== user.id).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Project">
              <select aria-label="Request project" className="field" value={form.group_project_id ?? ''} onChange={(e) => setForm({ ...form, group_project_id: e.target.value || null })}>
                <option value="">(없음)</option>
                {usableProjects.filter(isSelectable).map((p) => (
                  <option key={p.id} value={p.id}>
                    {displayName(p)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Type">
              <select aria-label="Request type" className="field" value={form.work_type_id ?? ''} onChange={(e) => setForm({ ...form, work_type_id: e.target.value || null })}>
                <option value="">(없음)</option>
                {selectableWorkTypes(workTypes).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Task (할 일)">
              <input aria-label="Request task" className="field" maxLength={300} value={form.task} onChange={(e) => setForm({ ...form, task: e.target.value })} />
            </Field>
            <Field label="이유">
              <textarea aria-label="Request reason" className="field min-h-[3.5rem]" maxLength={1000} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            </Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="우선순위">
                <select aria-label="Request priority" className="field" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as RequestPriority })}>
                  {(['urgent', 'high', 'normal'] as const).map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_LABEL[p]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="마감">
                <input type="date" aria-label="Request due" className="field" value={form.due_date ?? ''} onChange={(e) => setForm({ ...form, due_date: e.target.value || null })} />
              </Field>
              <Field label="예산(시간)">
                <input
                  type="number"
                  aria-label="Request budget"
                  className="field"
                  min={0.5}
                  step={0.5}
                  value={form.budget_hours ?? ''}
                  onChange={(e) => setForm({ ...form, budget_hours: e.target.value ? Number(e.target.value) : null })}
                />
              </Field>
            </div>
            <Button type="submit" className="w-full">
              요청 보내기
            </Button>
            <p className="text-xs text-muted">받는 사람에게 앱 안 알림이 뜨고, 관리자가 Teams 주소를 넣었다면 팀 채널에도 알립니다.</p>
          </form>
        </Card>
        <div className="space-y-4">
          {note && (
            <p className="rounded-control bg-primary/10 px-3 py-2 text-sm" role="status" data-testid="request-note">
              {note}
            </p>
          )}
          <ErrorNote error={error} />
          <Card title={`받은 요청 (${received.filter(isOpenRequest).length}건 진행 중)`}>
            {received.length ? <ul className="space-y-2">{received.map((r) => row(r, true))}</ul> : <p className="text-sm text-muted">받은 요청이 없습니다.</p>}
          </Card>
          <Card title="보낸 요청">
            {sent.length ? <ul className="space-y-2">{sent.map((r) => row(r, false))}</ul> : <p className="text-sm text-muted">보낸 요청이 없습니다.</p>}
          </Card>
        </div>
      </div>
    </div>
  )
}

/** 지금 시작 · 일정 잡기 · 연기, with an optional answer */
export function AnswerButtons({ r, onAnswer }: { r: WorkRequest; onAnswer: (a: Answer, note: string) => void }) {
  const [text, setText] = useState('')
  return (
    <div className="flex w-full flex-wrap items-center gap-1.5">
      <input aria-label={`Answer to ${r.task}`} className="field !w-56 !py-1 text-xs" placeholder="답 (선택)" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
      <Button className="!px-2 !py-0.5 text-xs" onClick={() => onAnswer('start', text)}>
        지금 시작
      </Button>
      {r.status !== 'scheduled' && (
        <Button variant="edit" className="!px-2 !py-0.5 text-xs" onClick={() => onAnswer('schedule', text)}>
          일정 잡기
        </Button>
      )}
      {r.status === 'open' && (
        <Button variant="neutral" className="!px-2 !py-0.5 text-xs" onClick={() => onAnswer('defer', text)}>
          연기
        </Button>
      )}
    </div>
  )
}
