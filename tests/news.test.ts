import { describe, expect, it } from 'vitest'
import { NEWS_MAX, isUnreadNews, newsCounts, newsOfTab, newsTabOf, newsWhen, type TeamNews } from '../src/domain/news'
import { canShareQuickLink } from '../src/domain/quickLinks'

const now = new Date('2026-12-01T10:30:00')
const at = (iso: string) => new Date(iso).toISOString()
const news = (id: string, p: Partial<TeamNews>): TeamNews => ({ id, tab: 'team', kind: 'notice', team: null, actor_id: 'other', title: id, detail: '', ref_id: null, card_id: null, created_at: at('2026-12-01T09:00:00'), ...p })

describe('새로운 소식 (2026-12-01)', () => {
  it('two tabs: 팀공지 (공지사항 · team links) and 업무 (Done · DoneCheck · new task · requests)', () => {
    expect((['notice', 'link', 'shared'] as const).map(newsTabOf)).toEqual(['team', 'team', 'team'])
    expect((['done', 'donecheck', 'start', 'request', 'answer'] as const).map(newsTabOf)).toEqual(['work', 'work', 'work', 'work', 'work'])
    // 0046: a new wiki page
    expect(newsTabOf('wiki')).toBe('wiki')
  })

  it('unread = not read and not my own; a count per tab, 0 when none', () => {
    const list = [
      news('n1', {}),
      news('n2', { kind: 'link' }),
      news('mine', { kind: 'shared', actor_id: 'me' }),
      news('w1', { tab: 'work', kind: 'done' }),
      news('old', { tab: 'work', kind: 'start', created_at: at('2026-10-01T09:00:00') }),
    ]
    const reads = new Set(['n2'])
    expect(isUnreadNews(list[0], 'me', reads)).toBe(true)
    expect(isUnreadNews(list[1], 'me', reads)).toBe(false)
    expect(isUnreadNews(list[2], 'me', reads)).toBe(false)
    // 30 days back only: the old one does not count
    expect(newsCounts(list, 'me', reads, now)).toEqual({ team: 1, work: 1, wiki: 0 })
    expect(newsCounts([], 'me', reads, now)).toEqual({ team: 0, work: 0, wiki: 0 })
  })

  it('a tab lists its news newest first, within 30 days, at most 50', () => {
    const list = [news('a', { created_at: at('2026-11-30T09:00:00') }), news('b', { created_at: at('2026-12-01T08:00:00') }), news('w', { tab: 'work', kind: 'done' })]
    expect(newsOfTab(list, 'team', now).map((n) => n.id)).toEqual(['b', 'a'])
    const many = Array.from({ length: 60 }, (_, i) => news(`m${i}`, { created_at: at(`2026-11-2${i % 9}T09:00:00`) }))
    expect(newsOfTab(many, 'team', now)).toHaveLength(NEWS_MAX)
  })

  it('when: the time today, else month/day', () => {
    expect(newsWhen(at('2026-12-01T09:05:00'), now)).toBe('09:05')
    expect(newsWhen(at('2026-11-28T09:05:00'), now)).toBe('11/28')
  })

  it('내 링크 → 팀 링크: only the maker, only their own link, only with a team in the Org Chart', () => {
    const me = { id: 'me', team: '설계팀' }
    expect(canShareQuickLink({ user_id: 'me', team: null }, me)).toBe(true)
    expect(canShareQuickLink({ user_id: 'me', team: '설계팀' }, me)).toBe(false)
    expect(canShareQuickLink({ user_id: 'other', team: null }, me)).toBe(false)
    expect(canShareQuickLink({ user_id: 'me', team: null }, { id: 'me', team: '  ' })).toBe(false)
  })
})
