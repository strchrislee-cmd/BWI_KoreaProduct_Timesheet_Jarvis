import { describe, expect, it } from 'vitest'
import { aiReportCore, type AiReportDeps } from '../api/_lib/aiReportCore'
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

const ai = (p: Partial<AiReportDeps> = {}) => {
  const log: string[] = []
  const deps: AiReportDeps = {
    userId: 'u1',
    settings: async () => ({ enabled: true, dailyLimit: 10 }),
    apiKey: async () => 'sk-test-key-long-enough',
    begin: async () => (log.push('begin'), 7),
    finish: async (_id, u) => void log.push(`finish ${u.input_tokens}/${u.output_tokens}`),
    release: async () => void log.push('release'),
    usedToday: async () => 3,
    callModel: async () => ({ text: '# 다듬은 보고', refused: false, input_tokens: 100, output_tokens: 50 }),
    ...p,
  }
  return { deps, log }
}

describe('AI report polish: the switch, the key, the daily limit', () => {
  it('needs sign-in, a draft, AI on and a key; counts toward the daily limit', async () => {
    expect((await aiReportCore({ draft: 'x' }, ai({ userId: null }).deps)).status).toBe(401)
    expect((await aiReportCore({ draft: '  ' }, ai().deps)).status).toBe(400)
    expect((await aiReportCore({ draft: 'x' }, ai({ settings: async () => ({ enabled: false, dailyLimit: 10 }) }).deps)).status).toBe(403)
    expect((await aiReportCore({ draft: 'x' }, ai({ apiKey: async () => null }).deps)).status).toBe(503)
    expect((await aiReportCore({ draft: 'x' }, ai({ begin: async () => null }).deps)).status).toBe(429)
  })
  it('returns the polished text and what is left today; a failed call does not count; a refusal is recorded', async () => {
    const ok = ai()
    expect(await aiReportCore({ draft: '# 초안', week: '2026-11-23' }, ok.deps)).toEqual({ status: 200, body: { text: '# 다듬은 보고', remaining: 7 } })
    expect(ok.log).toEqual(['begin', 'finish 100/50'])
    const down = ai({ callModel: async () => Promise.reject(new Error('AI에 연결하지 못했습니다.')) })
    expect((await aiReportCore({ draft: 'x' }, down.deps)).status).toBe(502)
    expect(down.log).toEqual(['begin', 'release'])
    const refused = ai({ callModel: async () => ({ text: null, refused: true, input_tokens: 10, output_tokens: 0 }) })
    expect((await aiReportCore({ draft: 'x' }, refused.deps)).status).toBe(502)
    expect(refused.log).toEqual(['begin', 'finish 10/0'])
  })
})
