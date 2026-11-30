import type { VercelRequest, VercelResponse } from '@vercel/node'
import webpush from 'web-push'
import { REMINDER_TAG } from '../src/domain/reminders.js'
import type { PushPerson } from '../src/domain/pushPlan.js'
import { pushKeyCore, pushRemindCore, pushTestCore, type PushDeps, type PushSub } from './_lib/pushCore.js'
import { adminClient } from './_lib/server.js'

/**
 * Server push for the 30-minute reminder (2026-11-30), one function for three actions:
 *   GET  /api/push?action=key     the public key browsers subscribe with
 *   POST /api/push?action=remind  every :00 / :30, from the database schedule (header x-cron-secret, 0023)
 *   POST /api/push?action=test    a test push to my own browsers ("Authorization: Bearer <access token>")
 * See api/_lib/pushCore.ts.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const action = String(req.query.action ?? '')
  try {
    const sb = adminClient()
    const subject = process.env.APP_URL || 'https://teamembedded.vercel.app'
    const deps: PushDeps = {
      setting: async (key) => {
        const { data, error } = await sb.rpc('get_push_setting', { p_key: key })
        if (error) throw new Error(error.message)
        return (data as string | null) ?? null
      },
      initSetting: async (key, value) => {
        const { data, error } = await sb.rpc('init_push_setting', { p_key: key, p_value: value })
        if (error) throw new Error(error.message)
        return data as string
      },
      generateKeys: () => webpush.generateVAPIDKeys(),
      send: async (sub, payload, keys) => {
        try {
          const r = await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), {
            vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
            TTL: 1800, // a reminder older than its half hour is not worth showing
            urgency: 'high',
            // a newer reminder replaces one the browser has not received yet (offline, asleep)
            ...(payload.tag === REMINDER_TAG ? { topic: 'te-reminder' } : {}),
          })
          return { ok: true, status: r.statusCode }
        } catch (e) {
          const err = e as { statusCode?: number; body?: string; message?: string }
          return { ok: false, status: err.statusCode ?? 0, message: String(err.body || err.message || '').slice(0, 200) }
        }
      },
      done: async (endpoint, error, gone) => {
        if (gone) await sb.from('push_subscriptions').delete().eq('endpoint', endpoint)
        else await sb.from('push_subscriptions').update({ last_sent_at: new Date().toISOString(), last_error: error }).eq('endpoint', endpoint)
      },
    }

    if (action === 'key' && req.method === 'GET') {
      const out = await pushKeyCore(deps)
      return res.status(out.status).json(out.body)
    }

    if (action === 'remind' && req.method === 'POST') {
      const out = await pushRemindCore(String(req.headers['x-cron-secret'] ?? ''), {
        ...deps,
        now: new Date(),
        secret: () => deps.setting('cron_secret'),
        subscriptions: async () => {
          const { data, error } = await sb.from('push_subscriptions').select('endpoint, p256dh, auth, user_id')
          if (error) throw new Error(error.message)
          return (data ?? []) as PushSub[]
        },
        people: async (ids) => {
          const { data, error } = await sb.from('profiles').select('id, timezone, work_start, work_end, lunch_start, lunch_end, preferences').in('id', ids)
          if (error) throw new Error(error.message)
          return (data ?? []) as PushPerson[]
        },
        day: async (userId, date) => {
          const [day, slots] = await Promise.all([
            sb.from('work_days').select('start_time, end_time').match({ user_id: userId, work_date: date }).maybeSingle(),
            sb.from('time_slots').select('slot_index').match({ user_id: userId, work_date: date }),
          ])
          if (day.error) throw new Error(day.error.message)
          if (slots.error) throw new Error(slots.error.message)
          return { day: day.data ?? null, filled: (slots.data ?? []).map((s: { slot_index: number }) => s.slot_index) }
        },
      })
      return res.status(out.status).json(out.body)
    }

    if (action === 'test' && req.method === 'POST') {
      const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
      const { data: auth } = token ? await sb.auth.getUser(token) : { data: { user: null } }
      const out = await pushTestCore({
        ...deps,
        userId: auth.user?.id ?? null,
        subscriptionsOf: async (userId) => {
          const { data, error } = await sb.from('push_subscriptions').select('endpoint, p256dh, auth, user_id').eq('user_id', userId)
          if (error) throw new Error(error.message)
          return (data ?? []) as PushSub[]
        },
      })
      return res.status(out.status).json(out.body)
    }

    return res.status(404).json({ error: 'unknown action' })
  } catch (e) {
    return res.status(500).json({ error: (e as Error).message })
  }
}
