import { describe, expect, it } from 'vitest'
import { canDeleteQuickNote, canEditQuickLink, linkHost, parseQuickLine, quickLinkProblem, splitQuickLinks, type QuickLink } from '../src/domain/quickLinks'

const link = (x: Partial<QuickLink>): QuickLink => ({
  id: 'l',
  user_id: 'me',
  team: null,
  title: 't',
  description: '',
  url: 'https://example.com',
  source_link_id: null,
  sort_order: 0,
  created_at: '2026-11-30T01:00:00Z',
  updated_at: '2026-11-30T01:00:00Z',
  ...x,
})

describe('Home 퀵링크 (0021)', () => {
  it('one line: the name before the address, the description after it', () => {
    expect(parseQuickLine('Atlas Sharepoint https://example.sharepoint.com/sites/demo 아틀라스 개발을 위한 프로젝트 전체폴더')).toEqual({
      title: 'Atlas Sharepoint',
      url: 'https://example.sharepoint.com/sites/demo',
      description: '아틀라스 개발을 위한 프로젝트 전체폴더',
    })
  })

  it('only an address: the site is the name; www. gets https://', () => {
    expect(parseQuickLine('  https://www.example.com/a?b=1  ')).toEqual({ title: 'example.com', url: 'https://www.example.com/a?b=1', description: '' })
    expect(parseQuickLine('사내 위키 www.wiki.example.com')).toEqual({ title: '사내 위키', url: 'https://www.wiki.example.com', description: '' })
  })

  it('no address, or a bad one, is refused', () => {
    expect(parseQuickLine('Atlas 폴더')).toEqual({ error: '주소(https://…)를 넣어 주세요' })
    expect(parseQuickLine('ftp://example.com')).toHaveProperty('error')
    expect(quickLinkProblem({ title: '', description: '', url: 'https://x.example.com' })).toBe('이름을 적어 주세요')
    expect(quickLinkProblem({ title: 'x', description: '', url: 'javascript:alert(1)' })).toContain('http')
    expect(quickLinkProblem({ title: 'x', description: 'd'.repeat(201), url: 'https://x.example.com' })).toContain('200')
  })

  it('the site name of an address', () => {
    expect(linkHost('https://www.example.sharepoint.com/sites/demo')).toBe('example.sharepoint.com')
    expect(linkHost('not a url')).toBe('not a url')
  })

  it('my links and my team’s links (Org Chart team name)', () => {
    const list = [
      link({ id: 'a', sort_order: 2 }),
      link({ id: 'b', sort_order: 1 }),
      link({ id: 'c', user_id: 'other' }), // someone else's own (admins never get these from the database anyway)
      link({ id: 't1', team: '설계팀', user_id: 'other' }),
      link({ id: 't2', team: '시험팀', user_id: 'other' }),
    ]
    const ids = (xs: QuickLink[]) => xs.map((x) => x.id)
    expect(ids(splitQuickLinks(list, { id: 'me', team: ' 설계팀 ' }).mine)).toEqual(['b', 'a'])
    expect(ids(splitQuickLinks(list, { id: 'me', team: '설계팀' }).team)).toEqual(['t1'])
    expect(splitQuickLinks(list, { id: 'me', team: '' }).team).toEqual([])
  })

  it('who changes a link and removes a memo', () => {
    const team = link({ team: '설계팀', user_id: 'maker' })
    expect([canEditQuickLink(team, { id: 'maker', role: 'l1' }), canEditQuickLink(team, { id: 'mate', role: 'l3' }), canEditQuickLink(team, { id: 'boss', role: 'admin' })]).toEqual([true, false, true])
    expect(canEditQuickLink(link({ user_id: 'x' }), { id: 'boss', role: 'admin' })).toBe(false) // someone's own link
    const note = { user_id: 'mate' }
    expect([canDeleteQuickNote(note, team, { id: 'mate', role: 'l1' }), canDeleteQuickNote(note, team, { id: 'maker', role: 'l1' }), canDeleteQuickNote(note, team, { id: 'x', role: 'l2' })]).toEqual([true, true, false])
  })
})
