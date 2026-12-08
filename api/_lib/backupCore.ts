import { BACKUP_TABLES, type Backup } from '../../src/data/store.js'

/**
 * 매일 백업 (2026-12-08). Every night at 03:00 in Seoul the database schedule (0040) calls api/backup.ts with the
 * schedule's secret (0022). Every table the admin backup holds (BACKUP_TABLES — the same JSON as 관리 → 백업) goes
 * to the private Storage bucket "backups" as daily/<Seoul date>.json; only then are old copies deleted: the last
 * 7 days stay, and Mondays for 4 weeks.
 */
export const BACKUP_BUCKET = 'backups'
export const BACKUP_FOLDER = 'daily'

const NAME = /^(\d{4}-\d{2}-\d{2})\.json$/
const dayNo = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000
const isMonday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay() === 1

/** the date in Seoul ("2026-12-09" at 18:00 UTC on 12-08) */
export const seoulDate = (now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(now)

/**
 * The daily copies to delete on `today`: 7 days old or more, unless a Monday less than 4 weeks old. Other names
 * and dates after today are never touched.
 */
export function backupsToDelete(names: string[], today: string): string[] {
  return names.filter((name) => {
    const m = NAME.exec(name)
    if (!m) return false
    const age = dayNo(today) - dayNo(m[1])
    return age >= 7 && !(isMonday(m[1]) && age < 28)
  })
}

export interface BackupDeps {
  now: Date
  /** the schedule's secret (0022) */
  secret(): Promise<string | null>
  /** every row of a table; null when the table is not there (a later DB change not run yet) */
  readTable(table: string): Promise<unknown[] | null>
  upload(path: string, json: string): Promise<void>
  /** the file names in a folder of the bucket */
  list(folder: string): Promise<string[]>
  remove(paths: string[]): Promise<void>
}

export async function backupRunCore(givenSecret: string, deps: BackupDeps): Promise<{ status: number; body: Record<string, unknown> }> {
  const secret = await deps.secret()
  if (!givenSecret || !secret || givenSecret !== secret) return { status: 401, body: { error: 'not allowed' } }
  const tables: Record<string, unknown[]> = {}
  let rows = 0
  for (const table of BACKUP_TABLES) {
    const r = await deps.readTable(table)
    if (r === null) continue
    tables[table] = r
    rows += r.length
  }
  const backup: Backup = { app: 'TeamEmbedded', mode: 'supabase', exported_at: deps.now.toISOString(), tables }
  const json = JSON.stringify(backup)
  const today = seoulDate(deps.now)
  const file = `${BACKUP_FOLDER}/${today}.json`
  await deps.upload(file, json)
  const old = backupsToDelete(await deps.list(BACKUP_FOLDER), today)
  if (old.length) await deps.remove(old.map((n) => `${BACKUP_FOLDER}/${n}`))
  return { status: 200, body: { file, tables: Object.keys(tables).length, rows, bytes: Buffer.byteLength(json), deleted: old } }
}
