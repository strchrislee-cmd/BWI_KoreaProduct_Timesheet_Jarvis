// /api/push core (2026-11-30): the push keys (made on first use, kept in the private schema), the 30-minute
// reminders the database schedule asks for (0023), and a test push to your own browsers. Dependencies are
// injected so the rules are unit-tested.
import { remindCandidates, remindPayload, type PushPayload, type PushPerson } from '../../src/domain/pushPlan.js'

export interface PushSub {
  endpoint: string
  p256dh: string
  auth: string
  user_id: string
}
export interface PushKeys {
  publicKey: string
  privateKey: string
}
export interface SendResult {
  ok: boolean
  status: number
  message?: string
}

export interface PushDeps {
  setting(key: string): Promise<string | null>
  /** first writer wins; returns the stored value */
  initSetting(key: string, value: string): Promise<string>
  generateKeys(): PushKeys
  send(sub: PushSub, payload: PushPayload, keys: PushKeys): Promise<SendResult>
  /** after a send: the error (null = delivered); `gone` = the browser dropped the subscription (404 / 410) */
  done(endpoint: string, error: string | null, gone: boolean): Promise<void>
}

export interface RemindDeps extends PushDeps {
  now: Date
  /** the schedule's secret (0022) */
  secret(): Promise<string | null>
  subscriptions(): Promise<PushSub[]>
  people(ids: string[]): Promise<PushPerson[]>
  day(userId: string, date: string): Promise<{ day: { start_time: string | null; end_time: string | null } | null; filled: number[] }>
}

export interface TestDeps extends PushDeps {
  userId: string | null
  subscriptionsOf(userId: string): Promise<PushSub[]>
}

type Out<T> = { status: number; body: T | { error: string } }

/** the key pair, made once and kept together (two servers starting at once end up with the same pair) */
export async function pushKeys(deps: PushDeps): Promise<PushKeys> {
  const saved = await deps.setting('vapid')
  if (saved) return JSON.parse(saved) as PushKeys
  return JSON.parse(await deps.initSetting('vapid', JSON.stringify(deps.generateKeys()))) as PushKeys
}

export async function pushKeyCore(deps: PushDeps): Promise<Out<{ publicKey: string }>> {
  return { status: 200, body: { publicKey: (await pushKeys(deps)).publicKey } }
}

async function deliver(deps: PushDeps, subs: PushSub[], payload: PushPayload, keys: PushKeys) {
  let sent = 0
  let failed = 0
  let removed = 0
  const errors: string[] = []
  for (const sub of subs) {
    const r = await deps.send(sub, payload, keys)
    const gone = r.status === 404 || r.status === 410
    if (r.ok) sent++
    else {
      failed++
      if (gone) removed++
      errors.push(`${r.status || '연결 실패'}${r.message ? ` ${r.message}` : ''}`)
    }
    await deps.done(sub.endpoint, r.ok ? null : (r.message ?? String(r.status)), gone)
  }
  return { sent, failed, removed, errors }
}

/** every :00 / :30 (the database schedule): remind each person whose half hour just ended is empty */
export async function pushRemindCore(givenSecret: string, deps: RemindDeps): Promise<Out<{ checked: number; reminded: number; sent: number; failed: number; removed: number }>> {
  const secret = await deps.secret()
  if (!givenSecret || !secret || givenSecret !== secret) return { status: 401, body: { error: 'not allowed' } }
  const subs = await deps.subscriptions()
  const byUser = new Map<string, PushSub[]>()
  for (const s of subs) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s])
  if (!byUser.size) return { status: 200, body: { checked: 0, reminded: 0, sent: 0, failed: 0, removed: 0 } }
  const keys = await pushKeys(deps)
  const people = await deps.people([...byUser.keys()])
  const total = { checked: people.length, reminded: 0, sent: 0, failed: 0, removed: 0 }
  for (const c of remindCandidates(deps.now, people)) {
    const { day, filled } = await deps.day(c.person.id, c.date)
    const payload = remindPayload(c, day, filled)
    if (!payload) continue
    total.reminded++
    const r = await deliver(deps, byUser.get(c.person.id) ?? [], payload, keys)
    total.sent += r.sent
    total.failed += r.failed
    total.removed += r.removed
  }
  return { status: 200, body: total }
}

export const TEST_PUSH: PushPayload = {
  title: 'TeamEmbedded · 서버 알림 시험',
  body: '서버에서 보낸 알림이 도착했습니다. TeamEmbedded 탭이 잠들거나 닫혀 있어도 이렇게 옵니다.',
  tag: 'te-push-test',
  url: '/settings',
  sticky: true,
}

/** Settings → 서버 알림 시험: a push to every browser of mine */
export async function pushTestCore(deps: TestDeps): Promise<Out<{ sent: number; failed: number; errors: string[] }>> {
  if (!deps.userId) return { status: 401, body: { error: '로그인이 필요합니다.' } }
  const subs = await deps.subscriptionsOf(deps.userId)
  if (!subs.length) return { status: 200, body: { sent: 0, failed: 0, errors: ['이 계정에 등록된 브라우저가 없습니다. 알림 권한을 허용한 뒤 다시 해 보세요.'] } }
  const r = await deliver(deps, subs, TEST_PUSH, await pushKeys(deps))
  return { status: 200, body: { sent: r.sent, failed: r.failed, errors: r.errors } }
}
