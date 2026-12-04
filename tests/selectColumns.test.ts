import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Every `.from('table').select('columns')` written in the code must name columns the table has
// (2026-12-04: taskHasSlots asked time_slots for `id`, which it does not have; the request failed every
// time in production — the demo store never runs these queries, so no other test saw it).
// The columns come from the read-only snapshot supabase/schema-current.sql (SNAPSHOT=1 npm run test:db).

const schema = readFileSync('supabase/schema-current.sql', 'utf8')

function columnsOf(table: string): Set<string> | null {
  const m = new RegExp(`CREATE (?:TABLE|VIEW) public\\.${table} (?:\\(([\\s\\S]*?)\\n\\);|AS)`).exec(schema)
  if (!m) return null
  if (!m[1]) return new Set(['*']) // a view: not checked
  return new Set(m[1].split('\n').map((l) => /^\s+(\w+) /.exec(l)?.[1]).filter((c): c is string => !!c && c !== 'CONSTRAINT'))
}

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : []
  })

/** the literal select lists in a file (a constant like SLOT_COLUMNS is looked up in the same file) */
function selects(file: string) {
  const src = readFileSync(file, 'utf8')
  const out: { file: string; table: string; columns: string }[] = []
  const re = /from\(\s*'(\w+)'\s*\)\s*\.select\(\s*(?:'([^']*)'|`([^`]*)`|([A-Z_]+)\b)/g
  for (let m; (m = re.exec(src)); ) {
    const constant = m[4] && new RegExp(`const ${m[4]} = '([^']*)'`).exec(src)?.[1]
    const columns = m[2] ?? m[3] ?? constant
    if (columns === undefined || columns.includes('${')) continue
    out.push({ file, table: m[1], columns })
  }
  return out
}

describe('select columns exist in the database (schema-current.sql)', () => {
  const all = [...files('src/data'), ...files('api')].flatMap(selects)

  it('finds the selects to check (taskHasSlots among them)', () => {
    expect(all.length).toBeGreaterThan(20)
    expect(all.some((s) => s.table === 'time_slots' && s.columns === 'slot_index')).toBe(true)
  })

  it('every selected column is a column of its table', () => {
    const missing: string[] = []
    for (const s of all) {
      const cols = columnsOf(s.table)
      if (!cols) {
        missing.push(`${s.file}: table ${s.table} not in schema-current.sql`)
        continue
      }
      if (cols.has('*')) continue
      for (const raw of s.columns.split(',')) {
        const c = raw.trim()
        // * and embedded / aliased / counted selects are left to PostgREST
        if (!c || c === '*' || /[(:!.]/.test(c)) continue
        if (!cols.has(c)) missing.push(`${s.file}: ${s.table}.${c}`)
      }
    }
    expect(missing).toEqual([])
  })
})
