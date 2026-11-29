// POST /api/teams/notify core: posts a request event (or a test) to the team channel's Workflows
// webhook. Only the two people on the request (or an admin) can trigger it; the address never leaves
// the server. Dependencies are injected so the rules are unit-tested.
import type { WorkRequest } from '../../src/domain/requests.js'
import { teamsMessage, type TeamsEvent } from '../../src/domain/teams.js'

export interface TeamsDeps {
  userId: string | null
  isAdmin(user: string): Promise<boolean>
  loadRequest(id: string): Promise<WorkRequest | null>
  names(ids: string[]): Promise<Map<string, string>>
  webhook(): Promise<string | null>
  post(url: string, body: unknown): Promise<{ ok: boolean; status: number }>
  /** the app's requests page, for the card's button */
  appUrl: string
}

type Out = { status: number; body: { sent: boolean; reason?: string } | { error: string } }
const EVENTS: TeamsEvent[] = ['created', 'answered', 'done', 'cancelled', 'test']

export async function teamsNotifyCore(body: Record<string, unknown>, deps: TeamsDeps): Promise<Out> {
  const user = deps.userId
  if (!user) return { status: 401, body: { error: '로그인이 필요합니다.' } }
  const event = EVENTS.find((e) => e === body.event)
  if (!event) return { status: 400, body: { error: '알 수 없는 알림입니다.' } }
  let request: WorkRequest | null = null
  if (event === 'test') {
    if (!(await deps.isAdmin(user))) return { status: 403, body: { error: '관리자만 시험 메시지를 보냅니다.' } }
  } else {
    const id = typeof body.request_id === 'string' ? body.request_id : ''
    request = id ? await deps.loadRequest(id) : null
    if (!request) return { status: 404, body: { error: '요청을 찾을 수 없습니다.' } }
    if (user !== request.from_id && user !== request.to_id && !(await deps.isAdmin(user))) return { status: 403, body: { error: '이 요청의 알림은 보낼 수 없습니다.' } }
  }
  const url = await deps.webhook()
  if (!url) return { status: 200, body: { sent: false, reason: 'Teams 주소가 아직 없습니다' } }
  const names = request ? await deps.names([request.from_id, request.to_id]) : new Map<string, string>()
  const res = await deps.post(url, teamsMessage(event, request, (id) => names.get(id) ?? '(알 수 없음)', deps.appUrl))
  if (!res.ok) return { status: 502, body: { error: `Teams가 메시지를 받지 않았습니다 (${res.status}). 관리자 화면의 주소를 확인해 주세요.` } }
  return { status: 200, body: { sent: true } }
}
