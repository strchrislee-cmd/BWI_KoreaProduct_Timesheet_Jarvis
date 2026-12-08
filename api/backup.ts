import type { VercelRequest, VercelResponse } from '@vercel/node'
import { BACKUP_BUCKET, backupRunCore } from './_lib/backupCore.js'
import { adminClient } from './_lib/server.js'

/**
 * 매일 백업 (2026-12-08): POST /api/backup from the database schedule (0040, header x-cron-secret).
 * See api/_lib/backupCore.ts.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  try {
    const sb = adminClient()
    const bucket = sb.storage.from(BACKUP_BUCKET)
    const out = await backupRunCore(String(req.headers['x-cron-secret'] ?? ''), {
      now: new Date(),
      secret: async () => {
        const { data, error } = await sb.rpc('get_push_setting', { p_key: 'cron_secret' })
        if (error) throw new Error(error.message)
        return (data as string | null) ?? null
      },
      readTable: async (table) => {
        const rows: unknown[] = []
        // 1000 rows per request (the API's limit)
        for (let at = 0; ; at += 1000) {
          const { data, error } = await sb.from(table).select('*').range(at, at + 999)
          if (error && /does not exist|could not find the table/i.test(error.message)) return null
          if (error) throw new Error(`${table}: ${error.message}`)
          rows.push(...(data ?? []))
          if (!data || data.length < 1000) return rows
        }
      },
      upload: async (path, json) => {
        const { error } = await bucket.upload(path, Buffer.from(json, 'utf8'), { contentType: 'application/json', upsert: true })
        if (error) throw new Error(`upload: ${error.message}`)
      },
      list: async (folder) => {
        const { data, error } = await bucket.list(folder, { limit: 1000 })
        if (error) throw new Error(`list: ${error.message}`)
        return (data ?? []).map((f) => f.name)
      },
      remove: async (paths) => {
        const { error } = await bucket.remove(paths)
        if (error) throw new Error(`remove: ${error.message}`)
      },
    })
    return res.status(out.status).json(out.body)
  } catch (e) {
    return res.status(500).json({ error: (e as Error).message })
  }
}
