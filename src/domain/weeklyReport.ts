// 주간 보고 초안 (2단계): per person — hours by project with the tasks, what was finished (moved to
// Done), requests (budget vs actual) and what has sat too long. Rules only (no AI); the page can then
// have AI polish the wording. Pure, so it is unit-tested.
import type { KanbanCard, KanbanMove } from './kanban'
import { stuckCards } from './projectHub'
import { PRIORITY_LABEL, STATUS_LABEL, actualHours, taskIdLabel, type WorkRequest } from './requests'
import { SLOT_HOURS, addDays } from './time'
import type { TimeSlot } from './types'

export interface ReportInput {
  /** the Monday of the week */
  monday: string
  /** the day the report is written (stuck cards are counted to it) */
  today: string
  people: { id: string; name: string }[]
  slots: TimeSlot[]
  cards: KanbanCard[]
  moves: KanbanMove[]
  requests: WorkRequest[]
  projectName: (id: string | null, label: string) => string
  /** a task row's Task ID (CODE-0003); default: the old T-0012 */
  taskId?: (card: KanbanCard) => string
  localDay?: (iso: string) => string
}

const h = (n: number) => `${Math.round(n * 10) / 10}h`
const mmdd = (d: string) => d.slice(5).replace('-', '/')

export function weeklyReport(i: ReportInput): string {
  const idOf = i.taskId ?? ((c: KanbanCard) => taskIdLabel(c.task_no))
  const sunday = addDays(i.monday, 6)
  const day = i.localDay ?? ((iso: string) => iso.slice(0, 10))
  const inWeek = (d: string) => d >= i.monday && d <= sunday
  const out: string[] = [`# 주간 보고 초안 · ${i.monday} ~ ${sunday}`, '']
  for (const p of i.people) {
    const slots = i.slots.filter((s) => s.user_id === p.id && s.kind === 'work' && inWeek(s.work_date))
    out.push(`## ${p.name} · ${h(slots.length * SLOT_HOURS)}`)
    // hours by project, with the tasks (most first)
    const byProject = new Map<string, { hours: number; tasks: Map<string, number> }>()
    for (const s of slots) {
      const name = i.projectName(s.group_project_id, s.label) || '(프로젝트 없음)'
      const e = byProject.get(name) ?? { hours: 0, tasks: new Map<string, number>() }
      e.hours += SLOT_HOURS
      const task = s.description.trim() || '(내용 없음)'
      e.tasks.set(task, (e.tasks.get(task) ?? 0) + SLOT_HOURS)
      byProject.set(name, e)
    }
    out.push('### 한 일')
    if (!byProject.size) out.push('- (기록 없음)')
    for (const [name, e] of [...byProject].sort((a, b) => b[1].hours - a[1].hours)) {
      const tasks = [...e.tasks].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, n]) => `${t}(${h(n)})`)
      out.push(`- ${name} ${h(e.hours)}: ${tasks.join(', ')}`)
    }
    // finished this week: moved to Done
    const cardById = new Map(i.cards.map((c) => [c.id, c]))
    const done = i.moves.filter((m) => m.user_id === p.id && m.to_status === 'done' && inWeek(day(m.moved_at)))
    const doneTasks = [...new Map(done.map((m) => [m.card_id, m])).values()].map((m) => {
      const c = cardById.get(m.card_id)
      return c ? `- ${c.description.trim() || '(내용 없음)'}${idOf(c) ? ` (${idOf(c)})` : ''} · ${mmdd(day(m.moved_at))}` : null
    })
    if (doneTasks.some(Boolean)) out.push('### 끝낸 일', ...(doneTasks.filter(Boolean) as string[]))
    // requests the person got, still going or finished this week
    const reqs = i.requests.filter((r) => r.to_id === p.id && r.status !== 'cancelled' && (r.status !== 'done' || inWeek(day(r.answered_at ?? r.created_at)) || inWeek(day(r.created_at))))
    if (reqs.length) {
      out.push('### 요청 받은 일')
      for (const r of reqs) {
        const card = r.card_id ? cardById.get(r.card_id) : undefined
        const budget = r.budget_hours ? `예산 ${h(r.budget_hours)} · 실제 ${h(actualHours(r, i.slots, day))}` : `실제 ${h(actualHours(r, i.slots, day))}`
        out.push(`- [${PRIORITY_LABEL[r.priority]}] ${card && idOf(card) ? `${idOf(card)} ` : ''}${r.task} · ${budget} · ${STATUS_LABEL[r.status]}`)
      }
    }
    const stuck = stuckCards(i.cards.filter((c) => c.user_id === p.id), i.today, day)
    if (stuck.length) out.push('### 오래 머문 일', ...stuck.slice(0, 5).map(({ card, days }) => `- ${card.description.trim() || '(내용 없음)'} · ${days}일째`))
    out.push('')
  }
  return out.join('\n').trimEnd() + '\n'
}
