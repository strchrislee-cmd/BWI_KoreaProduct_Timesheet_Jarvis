import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { pushKeys, pushRemindCore, pushTestCore, TEST_PUSH, type PushSub, type RemindDeps, type TestDeps } from '../api/_lib/pushCore'
import { remindCandidates, remindPayload, type PushPayload, type PushPerson } from '../src/domain/pushPlan'
import { reminderModeOf, reminderNotice, zonedNow } from '../src/domain/reminders'

const person = (x: Partial<PushPerson> = {}): PushPerson => ({
  id: 'u1',
  timezone: 'Asia/Seoul',
  work_start: '08:00',
  work_end: '17:00',
  lunch_start: '12:00',
  lunch_end: '13:00',
  preferences: { reminder: 'input' },
  ...x,
})
// Monday 2026-11-30 14:00:05 in Seoul = 05:00:05 UTC
const MON_1400_KST = new Date('2026-11-30T05:00:05Z')

describe('server push reminders (2026-11-30)', () => {
  it('the reminder setting, and what the notification says (the same in the app and from the server)', () => {
    expect([reminderModeOf({ reminder: 'doing' }), reminderModeOf({ notifications: true }), reminderModeOf({ kanbanLog: true }), reminderModeOf(null)]).toEqual(['doing', 'input', 'doing', 'off'])
    const n = reminderNotice('input', { slot: 27, text: '13:30–14:00 업무를 기록해 주세요' }, '2026-11-30')
    expect(n).toEqual({ title: 'TeamEmbedded · 30분 기록', body: '13:30–14:00 업무를 기록해 주세요', tag: 'timecrumbs-reminder', url: '/work?date=2026-11-30', key: '2026-11-30:27' })
    expect(reminderNotice('doing', { slot: 27, text: 'x' }, '2026-11-30').url).toBe('/work/kanban?date=2026-11-30')
  })

  it("each person's own clock (the server runs in UTC)", () => {
    const local = zonedNow(MON_1400_KST, 'Asia/Seoul')
    expect([local.getDay(), local.getHours(), local.getMinutes()]).toEqual([1, 14, 0])
    expect(zonedNow(MON_1400_KST, 'Not/AZone').getHours()).toBe(14) // an unknown zone: Seoul
    expect(remindCandidates(MON_1400_KST, [person(), person({ id: 'off', preferences: { reminder: 'off' } })]).map((c) => [c.person.id, c.date])).toEqual([['u1', '2026-11-30']])
  })

  it('the push only when the half hour that just ended is empty, on a working day, in working hours, not at lunch', () => {
    const [c] = remindCandidates(MON_1400_KST, [person()])
    expect(remindPayload(c, null, [])).toMatchObject({ body: '13:30–14:00 업무를 기록해 주세요', key: '2026-11-30:27', sticky: true })
    expect(remindPayload(c, null, [27])).toBeNull() // logged
    expect(remindPayload(c, { start_time: '08:00', end_time: '13:30' }, [])).toBeNull() // the day ended earlier
    const [lunch] = remindCandidates(new Date('2026-11-30T03:30:05Z'), [person()]) // 12:30 → 12:00–12:30
    expect(remindPayload(lunch, null, [])).toBeNull()
    const [sunday] = remindCandidates(new Date('2026-11-29T05:00:05Z'), [person()])
    expect(remindPayload(sunday, null, [])).toBeNull()
  })

  const sub = (user: string, n: number): PushSub => ({ endpoint: `https://push.example.com/${user}/${n}`, p256dh: 'p', auth: 'a', user_id: user })
  const fakeDeps = (over: Partial<RemindDeps> = {}) => {
    const store = new Map<string, string>([['cron_secret', 's3cret']])
    const sent: { endpoint: string; payload: PushPayload }[] = []
    const done: [string, string | null, boolean][] = []
    let made = 0
    const deps: RemindDeps = {
      now: MON_1400_KST,
      setting: async (k) => store.get(k) ?? null,
      initSetting: async (k, v) => (store.has(k) ? store.get(k)! : (store.set(k, v), v)),
      generateKeys: () => (made++, { publicKey: `pub${made}`, privateKey: `priv${made}` }),
      send: async (s, payload) => (sent.push({ endpoint: s.endpoint, payload }), s.endpoint.endsWith('/gone') ? { ok: false, status: 410, message: 'expired' } : { ok: true, status: 201 }),
      done: async (e, err, gone) => void done.push([e, err, gone]),
      secret: async () => store.get('cron_secret') ?? null,
      subscriptions: async () => [sub('u1', 1), sub('u1', 2), sub('u2', 1), { ...sub('u1', 3), endpoint: 'https://push.example.com/u1/gone' }],
      people: async () => [person(), person({ id: 'u2' })],
      day: async (user) => ({ day: null, filled: user === 'u2' ? [27] : [] }),
      ...over,
    }
    return { deps, sent, done, made: () => made, store }
  }

  it('push keys are made once and kept', async () => {
    const f = fakeDeps()
    const a = await pushKeys(f.deps)
    const b = await pushKeys(f.deps)
    expect(a).toEqual({ publicKey: 'pub1', privateKey: 'priv1' })
    expect(b).toEqual(a)
    expect(f.made()).toBe(1)
  })

  it('the schedule: wrong secret refused; everyone whose half hour is empty gets it on each browser; dropped browsers are removed', async () => {
    const bad = fakeDeps()
    expect((await pushRemindCore('nope', bad.deps)).status).toBe(401)
    expect((await pushRemindCore('', bad.deps)).status).toBe(401)
    expect(bad.sent).toEqual([])
    const f = fakeDeps()
    const out = await pushRemindCore('s3cret', f.deps)
    expect(out).toEqual({ status: 200, body: { checked: 2, reminded: 1, sent: 2, failed: 1, removed: 1 } })
    expect(f.sent.map((x) => x.endpoint)).toEqual(['https://push.example.com/u1/1', 'https://push.example.com/u1/2', 'https://push.example.com/u1/gone']) // u2 logged 13:30
    expect(f.sent[0].payload).toMatchObject({ title: 'TeamEmbedded · 30분 기록', tag: 'timecrumbs-reminder', key: '2026-11-30:27' })
    expect(f.done.find((d) => d[0].endsWith('/gone'))).toEqual(['https://push.example.com/u1/gone', 'expired', true])
    expect(f.done.filter((d) => d[1] === null)).toHaveLength(2)
  })

  it('the test push: signed in only, to my own browsers', async () => {
    const f = fakeDeps()
    const t = (userId: string | null, subs: PushSub[]): TestDeps => ({ ...f.deps, userId, subscriptionsOf: async () => subs })
    expect((await pushTestCore(t(null, []))).status).toBe(401)
    expect(await pushTestCore(t('u1', []))).toMatchObject({ status: 200, body: { sent: 0 } })
    const out = await pushTestCore(t('u1', [sub('u1', 1)]))
    expect(out).toEqual({ status: 200, body: { sent: 1, failed: 0, errors: [] } })
    expect(f.sent.at(-1)?.payload).toEqual(TEST_PUSH)
  })

  it('the service worker shows a push once per half hour (a second one for the same key is silent)', async () => {
    const shown: { title: string; options: { tag: string; renotify: boolean; silent: boolean; data: { key: string | null; url: string } } }[] = []
    const listeners: Record<string, (e: unknown) => void> = {}
    const self = {
      addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] = fn),
      registration: {
        getNotifications: async ({ tag }: { tag: string }) => shown.filter((n) => n.options.tag === tag).map((n) => ({ data: n.options.data })),
        showNotification: async (title: string, options: (typeof shown)[number]['options']) => void shown.push({ title, options }),
      },
      clients: { claim: () => undefined },
      skipWaiting: () => undefined,
    }
    runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, URL })
    const push = async (payload: object) => {
      let wait: Promise<unknown> = Promise.resolve()
      listeners.push({ data: { json: () => payload, text: () => JSON.stringify(payload) }, waitUntil: (p: Promise<unknown>) => (wait = p) })
      await wait
    }
    const n = reminderNotice('input', { slot: 27, text: '13:30–14:00 업무를 기록해 주세요' }, '2026-11-30')
    await push({ ...n, sticky: true })
    await push({ ...n, sticky: true })
    await push({ ...n, key: '2026-11-30:28', body: '14:00–14:30 업무를 기록해 주세요' })
    expect(shown.map((s) => [s.options.data.key, s.options.renotify, s.options.silent])).toEqual([
      ['2026-11-30:27', true, false],
      ['2026-11-30:27', false, true],
      ['2026-11-30:28', true, false],
    ])
    expect(shown[0]).toMatchObject({ title: 'TeamEmbedded · 30분 기록', options: { tag: 'timecrumbs-reminder', data: { url: '/work?date=2026-11-30' } } })
  })
})
