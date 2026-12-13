import { describe, expect, it } from 'vitest'
import { canChangeWiki, wikiHref, wikiPageProblem, wikiTree } from '../src/domain/wiki'

const page = (id: string, at: string, parent: string | null = null) => ({ id, parent_id: parent, created_at: `2026-12-${at}T01:00:00Z` })

describe('위키 (0046)', () => {
  it('top pages and their sub-pages, oldest first; a sub-page whose top page is gone is a top page', () => {
    const tree = wikiTree([page('b', '03'), page('a1', '04', 'a'), page('a', '01'), page('a0', '02', 'a'), page('lost', '05', 'gone')])
    expect(tree.map((t) => [t.page.id, t.children.map((c) => c.id)])).toEqual([
      ['a', ['a0', 'a1']],
      ['b', []],
      ['lost', []],
    ])
  })
  it('a page needs a title, as the database', () => {
    expect(wikiPageProblem({ title: '  ', body_text: '' })).toBe('제목을 써 주세요.')
    expect(wikiPageProblem({ title: 'x'.repeat(201), body_text: '' })).toMatch('200자')
    expect(wikiPageProblem({ title: '시험 계획', body_text: 'x'.repeat(20001) })).toMatch('20000자')
    expect(wikiPageProblem({ title: '시험 계획', body_text: '순서' })).toBeNull()
  })
  it('the writer and admins change a page or a comment', () => {
    expect(canChangeWiki({ author_id: 'u1' }, { id: 'u1', role: 'l1' })).toBe(true)
    expect(canChangeWiki({ author_id: 'u1' }, { id: 'u2', role: 'l3' })).toBe(false)
    expect(canChangeWiki({ author_id: 'u1' }, { id: 'u2', role: 'admin' })).toBe(true)
  })
  it('a page or a moment opens in Projects › Galaxy, 위키', () => {
    expect(wikiHref({ project: 'p1', moment: 'm1' })).toBe('/projects/galaxy?project=p1&view=wiki&moment=m1')
    expect(wikiHref({ page: 'w1' })).toBe('/projects/galaxy?view=wiki&page=w1')
  })
})
