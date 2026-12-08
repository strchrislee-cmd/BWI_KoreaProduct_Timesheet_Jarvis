// The demo store writes 새로운 소식 → 업무 like the database (0041): Done news per task (Project · Type · Task).
import { beforeAll, describe, expect, it } from 'vitest'
import type { LocalStore as Store } from '../src/data/localStore'

const mem = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
}

let LocalStore: typeof Store
beforeAll(async () => {
  ;({ LocalStore } = await import('../src/data/localStore'))
})

describe('demo 새로운 소식 → 업무 (0041)', () => {
  it('two Tasks of one Project · Type moved to Done: a news each; the same task again within 2 minutes: none', async () => {
    const first = new LocalStore()
    const me = (await first.currentUser())!
    await first.addKanbanCard({ user_id: me.id, group_project_id: null, label: '품질', work_type_id: null, description: '_', status: 'backlog', sort_order: 0 }, 'manual')
    // the demo user in a team (Org Chart), as teammates see their news
    const saved = JSON.parse(mem.get('timecrumbs-demo-v1')!)
    saved.profiles.find((p: { id: string }) => p.id === me.id).team = '설계팀'
    mem.set('timecrumbs-demo-v1', JSON.stringify(saved))

    const store = new LocalStore()
    const card = (description: string) => ({ user_id: me.id, group_project_id: null, label: '품질', work_type_id: null, description, status: 'doing' as const, sort_order: 0 })
    await store.addKanbanCard(card('시험 보고서'), 'manual')
    await store.addKanbanCard(card('시험 성적서'), 'manual')
    const cards = (await store.listKanban(me.id)).filter((c) => c.label === '품질' && c.status === 'doing')
    const byName = (name: string) => cards.find((c) => c.description === name)!
    await store.moveKanbanCard(byName('시험 보고서'), 'done', 0, 'manual')
    await store.moveKanbanCard(byName('시험 성적서'), 'done', 0, 'manual')
    const again = (await store.listKanban(me.id)).find((c) => c.description === '시험 보고서')!
    await store.moveKanbanCard(again, 'doing', 0, 'manual')
    await store.moveKanbanCard({ ...again, status: 'doing' }, 'done', 0, 'manual')

    const done = (await store.listTeamNews('2000-01-01')).filter((n) => n.kind === 'done')
    expect(done.map((n) => n.title).sort()).toEqual(['시험 보고서', '시험 성적서'])
  })
})
