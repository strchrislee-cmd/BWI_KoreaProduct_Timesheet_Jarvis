// Teams 알림 (2단계): the message posted to the team channel's Workflows webhook — an Adaptive Card
// ("When a Teams webhook request is received" → post card to a channel). Pure, so it is unit-tested.
import { PRIORITY_LABEL, STATUS_LABEL, type WorkRequest } from './requests.js'

export type TeamsEvent = 'created' | 'answered' | 'done' | 'cancelled' | 'test'

export interface TeamsMessage {
  type: 'message'
  attachments: { contentType: 'application/vnd.microsoft.card.adaptive'; content: Record<string, unknown> }[]
}

const card = (title: string, lines: string[], url: string): TeamsMessage => ({
  type: 'message',
  attachments: [
    {
      contentType: 'application/vnd.microsoft.card.adaptive',
      content: {
        $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
        type: 'AdaptiveCard',
        version: '1.4',
        body: [
          { type: 'TextBlock', text: title, weight: 'Bolder', size: 'Medium', wrap: true },
          ...lines.filter(Boolean).map((text) => ({ type: 'TextBlock', text, wrap: true, spacing: 'Small' })),
        ],
        actions: [{ type: 'Action.OpenUrl', title: 'TeamEmbedded에서 보기', url }],
      },
    },
  ],
})

/** the card for an event on a request (names: id → name); `url` opens the requests page */
export function teamsMessage(event: TeamsEvent, r: WorkRequest | null, nameOf: (id: string) => string, url: string): TeamsMessage {
  if (event === 'test' || !r) return card('TeamEmbedded 연결 테스트', ['이 채널로 긴급 업무 요청 알림이 옵니다.'], url)
  const from = nameOf(r.from_id)
  const to = nameOf(r.to_id)
  const facts = [
    `Task: ${r.task}`,
    r.reason ? `이유: ${r.reason}` : '',
    [r.due_date ? `마감 ${r.due_date}` : '', r.budget_hours ? `예산 ${r.budget_hours}h` : ''].filter(Boolean).join(' · '),
  ]
  if (event === 'created') return card(`[${PRIORITY_LABEL[r.priority]}] ${from} → @${to}: 업무 요청`, facts, url)
  if (event === 'answered') return card(`${to}: ${STATUS_LABEL[r.status]} — ${r.task}`, [r.answer ? `답: ${r.answer}` : '', `요청한 사람: ${from}`], url)
  if (event === 'done') return card(`완료: ${r.task}`, [`${to} (요청한 사람: ${from})`], url)
  return card(`취소: ${r.task}`, [`${from}가 ${to}에게 보낸 요청을 취소했습니다.`], url)
}
