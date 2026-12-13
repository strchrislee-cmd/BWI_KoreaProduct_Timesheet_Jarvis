// The demo store numbers moments and keeps the wiki like the database (0046).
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

const doc = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

describe('demo 모멘트 번호 · 위키 (0046)', () => {
  it('moments get M numbers per project and keep the Content they were written with', async () => {
    mem.clear()
    const store = new LocalStore()
    const me = (await store.currentUser())!
    const [a, b] = await store.listProjects()
    const add = async (projectId: string, description: string) => {
      await store.addKanbanCard({ user_id: me.id, group_project_id: projectId, label: '', work_type_id: null, description, status: 'doing', sort_order: 0 }, 'manual')
      return (await store.listKanban(me.id)).find((c) => c.description === description)!.id
    }
    const c1 = await add(a.id, '센서 보정')
    const c2 = await add(b.id, '회의록')
    const m1 = await store.saveMoment(c1, { title: '첫 측정', body: '', images: [], tags: [], content: ' 측정 셋업 ' })
    const m2 = await store.saveMoment(c1, { title: '둘째 측정', body: '', images: [], tags: [] })
    const m3 = await store.saveMoment(c2, { title: '회의 결정', body: '', images: [], tags: [] })
    await store.saveMoment(c1, { title: '첫 측정 (고침)', body: '', images: [], tags: [], content: '바꾼 내용' }, m1)
    const list = await store.listMomentsOfCards([c1, c2])
    const of = (id: string) => list.find((m) => m.id === id)!
    expect([of(m1).seq, of(m2).seq, of(m3).seq]).toEqual([1, 2, 1])
    expect([of(m1).content, of(m2).content, of(m1).title]).toEqual(['측정 셋업', null, '첫 측정 (고침)'])
  })

  it('pages, one level of sub-pages, comments and 새로운 소식 → 위키', async () => {
    mem.clear()
    const store = new LocalStore()
    const [p, other] = await store.listProjects()
    const top = await store.saveWikiPage({ group_project_id: p.id, title: '시험 계획', body: doc('순서'), body_text: '순서' })
    const sub = await store.saveWikiPage({ group_project_id: p.id, parent_id: top, title: 'EMC 장비', body: doc('장비'), body_text: '장비' })
    await expect(store.saveWikiPage({ group_project_id: p.id, parent_id: sub, title: '셋째 단계', body: doc(''), body_text: '' })).rejects.toThrow('맨 위 글')
    await expect(store.saveWikiPage({ group_project_id: other.id, parent_id: top, title: '다른 프로젝트', body: doc(''), body_text: '' })).rejects.toThrow('맨 위 글')
    const news = (await store.listTeamNews('2000-01-01')).filter((n) => n.kind === 'wiki')
    // (both in the same moment: by title)
    expect(news.map((n) => [n.tab, n.title, n.detail, n.ref_id, n.team]).sort((x, y) => String(x[1]).localeCompare(String(y[1])))).toEqual([
      ['wiki', 'EMC 장비', p.name, sub, null],
      ['wiki', '시험 계획', p.name, top, null],
    ])
    await store.addWikiComment(top, '장비 예약은 화요일')
    expect((await store.listWikiComments(top)).map((c) => c.body)).toEqual(['장비 예약은 화요일'])
    await store.deleteWikiPage(top)
    expect((await store.getWikiPage(sub))?.parent_id).toBeNull()
    expect(await store.listWikiComments(top)).toEqual([])
    expect((await store.listTeamNews('2000-01-01')).filter((n) => n.kind === 'wiki').map((n) => n.ref_id)).toEqual([sub])
  })
})
