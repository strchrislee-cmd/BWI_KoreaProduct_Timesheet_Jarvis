import { describe, expect, it } from 'vitest'
import { teamsNotifyCore, type TeamsDeps } from '../api/_lib/teamsCore'
import type { WorkRequest } from '../src/domain/requests'

const request: WorkRequest = {
  id: 'r1',
  from_id: 'pm',
  to_id: 'u1',
  group_project_id: null,
  label: '고객',
  work_type_id: null,
  task: '긴급 견적',
  reason: '',
  priority: 'urgent',
  due_date: null,
  budget_hours: 4,
  status: 'open',
  answer: '',
  answered_at: null,
  card_id: null,
  created_at: '2026-11-29T00:00:00Z',
}

const teams = (p: Partial<TeamsDeps> = {}) => {
  const posted: unknown[] = []
  const deps: TeamsDeps = {
    userId: 'pm',
    isAdmin: async (u) => u === 'admin',
    loadRequest: async (id) => (id === 'r1' ? request : null),
    names: async () => new Map([['pm', '김PM'], ['u1', '이팀원']]),
    webhook: async () => 'https://example.webhook.office.com/x',
    post: async (_url, body) => (posted.push(body), { ok: true, status: 202 }),
    appUrl: 'https://app.example/team/requests',
    ...p,
  }
  return { deps, posted }
}

describe('Teams notify: who may send, what is posted', () => {
  it('refuses strangers and unknown events; tests are for admins', async () => {
    expect((await teamsNotifyCore({ event: 'created', request_id: 'r1' }, teams({ userId: null }).deps)).status).toBe(401)
    expect((await teamsNotifyCore({ event: 'hello' }, teams().deps)).status).toBe(400)
    expect((await teamsNotifyCore({ event: 'test' }, teams().deps)).status).toBe(403)
    expect((await teamsNotifyCore({ event: 'created', request_id: 'nope' }, teams().deps)).status).toBe(404)
    expect((await teamsNotifyCore({ event: 'created', request_id: 'r1' }, teams({ userId: 'other' }).deps)).status).toBe(403)
  })
  it('posts the card for the two people (or an admin), says when no address is set, reports Teams errors', async () => {
    const ok = teams()
    expect(await teamsNotifyCore({ event: 'created', request_id: 'r1' }, ok.deps)).toEqual({ status: 200, body: { sent: true } })
    expect(JSON.stringify(ok.posted[0])).toContain('[긴급] 김PM → @이팀원')
    expect((await teamsNotifyCore({ event: 'test' }, teams({ userId: 'admin' }).deps)).status).toBe(200)
    expect((await teamsNotifyCore({ event: 'answered', request_id: 'r1' }, teams({ userId: 'u1', webhook: async () => null }).deps)).body).toEqual({ sent: false, reason: 'Teams 주소가 아직 없습니다' })
    expect((await teamsNotifyCore({ event: 'done', request_id: 'r1' }, teams({ post: async () => ({ ok: false, status: 400 }) }).deps)).status).toBe(502)
  })
})
