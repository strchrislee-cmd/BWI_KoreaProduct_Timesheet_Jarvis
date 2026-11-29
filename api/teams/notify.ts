import type { VercelRequest, VercelResponse } from '@vercel/node'
import type { WorkRequest } from '../../src/domain/requests.js'
import { teamsNotifyCore } from '../_lib/teamsCore.js'
import { adminClient } from '../_lib/server.js'

/**
 * POST /api/teams/notify { event, request_id? } with "Authorization: Bearer <access token>".
 * See api/_lib/teamsCore.ts (who may send, what is posted).
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  try {
    const sb = adminClient()
    const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
    const { data: auth } = token ? await sb.auth.getUser(token) : { data: { user: null } }
    const host = req.headers['x-forwarded-host'] ?? req.headers.host ?? 'teamembedded.vercel.app'
    const out = await teamsNotifyCore((req.body ?? {}) as Record<string, unknown>, {
      userId: auth.user?.id ?? null,
      isAdmin: async (user) => {
        const { data } = await sb.from('profiles').select('role').eq('id', user).maybeSingle()
        return data?.role === 'admin'
      },
      loadRequest: async (id) => {
        const { data, error } = await sb.from('work_requests').select('*').eq('id', id).maybeSingle()
        if (error) throw new Error(error.message)
        return (data as WorkRequest | null) ?? null
      },
      names: async (ids) => {
        const { data } = await sb.from('profiles').select('id, name').in('id', ids)
        return new Map((data ?? []).map((p: { id: string; name: string }) => [p.id, p.name]))
      },
      webhook: async () => {
        const { data, error } = await sb.rpc('get_teams_webhook')
        if (error) throw new Error(error.message)
        return (data as string | null) ?? null
      },
      post: async (url, body) => {
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        return { ok: r.ok, status: r.status }
      },
      appUrl: `https://${host}/team/requests`,
    })
    return res.status(out.status).json(out.body)
  } catch (e) {
    return res.status(500).json({ error: (e as Error).message })
  }
}
