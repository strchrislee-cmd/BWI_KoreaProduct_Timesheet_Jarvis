// The person's answer to a 긴급 업무 요청, shared by the requests page and the app-wide popup:
// 지금 시작 → what was Doing goes to Paused ("interrupted"; a Repeat card back to Repeat) and the requested task becomes Doing;
// 일정 잡기 → the task goes to ToDo; 연기 → only the answer. The other person is told in Teams.
import type { DataStore } from '../../data/store'
import { nextSortOrder, offDoing, taskKey } from '../../domain/kanban'
import { acceptPlan, type WorkRequest } from '../../domain/requests'

export type Answer = 'start' | 'schedule' | 'defer'

export async function answerRequest(store: DataStore, me: string, r: WorkRequest, answer: Answer, note: string): Promise<{ teams: string }> {
  if (answer === 'defer') {
    await store.answerRequest(r.id, 'deferred', note, null)
  } else {
    // a deleted card of the same task (0030) comes back: taking the request on makes it work again
    const all = await store.listKanban(me, true)
    const key = taskKey({ group_project_id: r.group_project_id, label: r.label, work_type_id: r.work_type_id, description: r.task })
    const gone = all.find((c) => !!c.deleted_at && taskKey(c) === key)
    if (gone) await store.setKanbanCardsDeleted([gone.id], false)
    const cards = all.flatMap((c) => (c.id === gone?.id ? [{ ...c, deleted_at: null }] : c.deleted_at ? [] : [c]))
    const plan = acceptPlan(r, cards, answer === 'start')
    for (const c of plan.hold) await store.moveKanbanCard(c, offDoing(c), nextSortOrder(cards, offDoing(c)), 'manual', `긴급 요청으로 중단: ${r.task}`)
    let cardId: string
    if (plan.existing) {
      cardId = plan.existing.id
      if (plan.existing.status !== plan.to) await store.moveKanbanCard(plan.existing, plan.to, nextSortOrder(cards, plan.to), 'manual', `긴급 요청: ${r.task}`)
    } else {
      cardId = await store.addKanbanCard(
        { group_project_id: r.group_project_id, label: r.label, work_type_id: r.work_type_id, description: r.task, user_id: me, status: plan.to, sort_order: nextSortOrder(cards, plan.to) },
        'manual',
      )
    }
    await store.answerRequest(r.id, answer === 'start' ? 'accepted' : 'scheduled', note, cardId)
  }
  return { teams: await tellTeams(store, 'answered', r.id) }
}

/** Teams is best-effort: the answer is saved either way; say what happened */
export async function tellTeams(store: DataStore, event: 'created' | 'answered' | 'done' | 'cancelled', id: string): Promise<string> {
  try {
    const out = await store.notifyTeams(event, id)
    return out.sent ? 'Teams에 알렸습니다' : `Teams: ${out.reason ?? '보내지 않음'}`
  } catch (e) {
    return `Teams 알림 실패: ${(e as Error).message}`
  }
}
