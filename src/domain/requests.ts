// 2단계 PM 기능: 긴급 업무 요청 and Task IDs. A request asks someone for a task with a priority, a due
// date and a budget (hours); the person accepts it (start now), schedules it (later) or defers it.
// What was really spent comes from their Daily Log. Pure, so it is unit-tested.
import { SLOT_HOURS } from './time.js'
import type { KanbanCard, KanbanStatus } from './kanban'
import type { TimeSlot } from './types'

export type RequestPriority = 'urgent' | 'high' | 'normal'
export type RequestStatus = 'open' | 'accepted' | 'scheduled' | 'deferred' | 'done' | 'cancelled'

export interface WorkRequest {
  id: string
  from_id: string
  to_id: string
  group_project_id: string | null
  label: string
  work_type_id: string | null
  task: string
  reason: string
  priority: RequestPriority
  due_date: string | null
  budget_hours: number | null
  status: RequestStatus
  answer: string
  answered_at: string | null
  card_id: string | null
  created_at: string
}

export type NewRequest = Pick<WorkRequest, 'to_id' | 'group_project_id' | 'label' | 'work_type_id' | 'task' | 'reason' | 'priority' | 'due_date' | 'budget_hours'>

export const PRIORITY_LABEL: Record<RequestPriority, string> = { urgent: '긴급', high: '높음', normal: '보통' }
export const STATUS_LABEL: Record<RequestStatus, string> = {
  open: '답 기다림',
  accepted: '진행 중',
  scheduled: '일정 잡음',
  deferred: '연기',
  done: '완료',
  cancelled: '취소',
}
/** still to be done by the person */
export const isOpenRequest = (r: WorkRequest) => r.status === 'open' || r.status === 'accepted' || r.status === 'scheduled' || r.status === 'deferred'

/** T-0012 */
export const taskIdLabel = (no: number | null | undefined) => (no ? `T-${String(no).padStart(4, '0')}` : '')

/** what is wrong with a new request (null: fine) */
export function requestProblem(r: Partial<NewRequest>, from: string): string | null {
  if (!r.to_id) return '받는 사람을 고르세요'
  if (r.to_id === from) return '자기 자신에게는 요청할 수 없습니다'
  if (!r.task?.trim()) return 'Task(할 일)를 적어 주세요'
  if (r.task.trim().length > 300) return 'Task는 300자까지'
  if ((r.reason ?? '').length > 1000) return '이유는 1000자까지'
  if (r.budget_hours != null && !(r.budget_hours > 0 && r.budget_hours <= 999)) return '예산은 0보다 크고 999시간 이하'
  return null
}

const sameTask = (s: Pick<TimeSlot, 'group_project_id' | 'label' | 'work_type_id' | 'description'>, r: Pick<WorkRequest, 'group_project_id' | 'label' | 'work_type_id' | 'task'>) =>
  (s.group_project_id ?? null) === (r.group_project_id ?? null) &&
  (r.group_project_id ? true : s.label.trim() === r.label.trim()) &&
  (s.work_type_id ?? null) === (r.work_type_id ?? null) &&
  s.description.trim() === r.task.trim()

/** hours the person logged on the requested task since it was asked (their Daily Log) */
export function actualHours(r: WorkRequest, slots: TimeSlot[], localDay: (iso: string) => string = (iso) => iso.slice(0, 10)): number {
  const since = localDay(r.created_at)
  return slots.filter((s) => s.kind === 'work' && s.user_id === r.to_id && s.work_date >= since && sameTask(s, r)).length * SLOT_HOURS
}

/**
 * Accepting (start now) or scheduling (later) a request on the person's board: the task row to use
 * (an existing one with the same Project · Type · Task, else a new one) and where it goes; starting
 * now moves what was Doing to Paused ("interrupted").
 */
export function acceptPlan(
  r: WorkRequest,
  cards: KanbanCard[],
  start: boolean,
): { existing: KanbanCard | null; to: KanbanStatus; hold: KanbanCard[] } {
  const mine = cards.filter((c) => c.user_id === r.to_id)
  const existing = mine.find((c) => sameTask(c, r)) ?? null
  const hold = start ? mine.filter((c) => c.status === 'doing' && c.id !== existing?.id) : []
  return { existing, to: start ? 'doing' : 'todo', hold }
}
