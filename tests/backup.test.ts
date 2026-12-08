import { describe, expect, it } from 'vitest'
import { backupRunCore, backupsToDelete, seoulDate, type BackupDeps } from '../api/_lib/backupCore'
import { BACKUP_TABLES } from '../src/data/store'

// 18:00 UTC on Tue 2026-12-08 = 03:00 on Wed 2026-12-09 in Seoul
const NIGHT = new Date('2026-12-08T18:00:00Z')

function fakeDeps(x: Partial<BackupDeps> = {}) {
  const calls: string[] = []
  const files = new Map<string, string>()
  const deps: BackupDeps = {
    now: NIGHT,
    secret: async () => 's3cret',
    readTable: async (t) => {
      calls.push(`read ${t}`)
      return t === 'plan_events' ? null : t === 'time_slots' ? [{ id: 1 }, { id: 2 }] : []
    },
    upload: async (path, json) => {
      calls.push(`upload ${path}`)
      files.set(path, json)
    },
    list: async () => ['2026-12-09.json', '2026-12-03.json', '2026-12-02.json', '2026-11-30.json', '2026-11-16.json', '2026-11-09.json', 'notes.txt'],
    remove: async (paths) => {
      calls.push(`remove ${paths.join(',')}`)
    },
    ...x,
  }
  return { deps, calls, files }
}

describe('매일 백업 (2026-12-08)', () => {
  it('names the copy by the date in Seoul', () => {
    expect(seoulDate(NIGHT)).toBe('2026-12-09')
    expect(seoulDate(new Date('2026-12-08T14:59:00Z'))).toBe('2026-12-08')
  })

  it('keeps the last 7 days and Mondays for 4 weeks; leaves other names and later dates alone', () => {
    const names = ['2026-12-09.json', '2026-12-03.json', '2026-12-02.json', '2026-11-30.json', '2026-11-23.json', '2026-11-16.json', '2026-11-12.json', '2026-11-09.json', '2026-12-10.json', 'notes.txt', '2026-11-01.txt']
    // on Wed 12-09: 12-03 … 12-09 stay; 12-02 (Wed) goes; Mondays 11-30, 11-23, 11-16 stay; 11-09 (4 weeks) goes
    expect(backupsToDelete(names, '2026-12-09')).toEqual(['2026-12-02.json', '2026-11-12.json', '2026-11-09.json'])
    // a month of nightly copies leaves 7 days + 3 older Mondays (one Monday is inside the 7 days)
    const month = Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10) + '.json')
    const kept = month.filter((n) => !backupsToDelete(month, '2026-12-10').includes(n))
    expect(kept).toEqual(['2026-11-16.json', '2026-11-23.json', '2026-11-30.json', '2026-12-04.json', '2026-12-05.json', '2026-12-06.json', '2026-12-07.json', '2026-12-08.json', '2026-12-09.json', '2026-12-10.json'])
  })

  it('refuses without the schedule secret and reads nothing', async () => {
    for (const given of ['', 'wrong']) {
      const { deps, calls } = fakeDeps()
      expect((await backupRunCore(given, deps)).status).toBe(401)
      expect(calls).toEqual([])
    }
    const { deps, calls } = fakeDeps({ secret: async () => null })
    expect((await backupRunCore('', deps)).status).toBe(401)
    expect(calls).toEqual([])
  })

  it('writes every table as the admin backup JSON, then deletes the old copies', async () => {
    const { deps, calls, files } = fakeDeps()
    const out = await backupRunCore('s3cret', deps)
    expect(out.status).toBe(200)
    expect(out.body).toMatchObject({ file: 'daily/2026-12-09.json', tables: BACKUP_TABLES.length - 1, rows: 2, deleted: ['2026-12-02.json', '2026-11-09.json'] })
    const saved = JSON.parse(files.get('daily/2026-12-09.json')!)
    expect(saved).toMatchObject({ app: 'TeamEmbedded', mode: 'supabase', exported_at: '2026-12-08T18:00:00.000Z' })
    expect(Object.keys(saved.tables)).toEqual(BACKUP_TABLES.filter((t) => t !== 'plan_events'))
    expect(saved.tables.time_slots).toEqual([{ id: 1 }, { id: 2 }])
    expect(calls.slice(-2)).toEqual(['upload daily/2026-12-09.json', 'remove daily/2026-12-02.json,daily/2026-11-09.json'])
  })

  it('deletes nothing when the copy could not be made', async () => {
    const { deps, calls } = fakeDeps({ readTable: async (t) => { if (t === 'kanban_cards') throw new Error('kanban_cards: timeout'); return [] } })
    await expect(backupRunCore('s3cret', deps)).rejects.toThrow('timeout')
    expect(calls.some((c) => c.startsWith('upload') || c.startsWith('remove'))).toBe(false)
    const failedUpload = fakeDeps({ upload: async () => { throw new Error('upload: full') } })
    await expect(backupRunCore('s3cret', failedUpload.deps)).rejects.toThrow('full')
    expect(failedUpload.calls.some((c) => c.startsWith('remove'))).toBe(false)
  })
})
