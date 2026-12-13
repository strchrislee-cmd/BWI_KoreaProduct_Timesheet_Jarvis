import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Vercel runs api/ as plain Node ES modules: a relative import that the server reaches must end in .js
// ('./time' works in Vite and Vitest but not there: the function fails to start).
const root = resolve(__dirname, '..')

function apiEntries(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? apiEntries(join(dir, d.name)) : d.name.endsWith('.ts') ? [join(dir, d.name)] : [],
  )
}

function missingJs(): string[] {
  const bad: string[] = []
  const seen = new Set<string>()
  const todo = apiEntries(join(root, 'api'))
  while (todo.length) {
    const file = todo.pop()!
    if (seen.has(file)) continue
    seen.add(file)
    const text = readFileSync(file, 'utf8')
    for (const m of text.matchAll(/^(import|export)\s+(type\s+)?[^;]*?from\s+'(\.{1,2}\/[^']+)'/gms)) {
      if (m[2]) continue // type-only: removed when compiled
      const spec = m[3]
      if (!spec.endsWith('.js')) bad.push(`${file.slice(root.length + 1)} → ${spec}`)
      else todo.push(resolve(dirname(file), spec.replace(/\.js$/, '.ts')))
    }
  }
  return bad
}

describe('api imports', () => {
  it('every relative import the server reaches ends in .js', () => {
    expect(missingJs()).toEqual([])
  })
})
