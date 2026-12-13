// 새로운 소식 (2026-12-01, 0029): what changed for the team, in two tabs like the quick links' 내 링크 / 팀 링크 —
// 팀공지 (a new 공지사항 post, a team link added or turned from a link of mine) and 업무 (a teammate's card to
// Done / DoneCheck, a new task, an urgent request sent or accepted / scheduled). The database writes the news
// (triggers); each person marks what they have read: unread = not read and not their own.
// 위키 (2026-12-13, 0046): a new page in a project's wiki, for everyone.

export type NewsTab = 'team' | 'work' | 'wiki'
export type NewsKind = 'notice' | 'link' | 'shared' | 'done' | 'donecheck' | 'start' | 'request' | 'answer' | 'leave' | 'wiki'

export interface TeamNews {
  id: string
  tab: NewsTab
  kind: NewsKind
  /** null: for everyone; else the Org Chart team */
  team: string | null
  actor_id: string | null
  title: string
  /** a second line: a card's Project · Type, the person a request went to, a link's description, a wiki page's project */
  detail: string
  /** the board post, quick link, request, card or wiki page it is about */
  ref_id: string | null
  card_id: string | null
  created_at: string
}

export const NEWS_TABS: { tab: NewsTab; label: string }[] = [
  { tab: 'team', label: '팀공지' },
  { tab: 'work', label: '업무' },
  { tab: 'wiki', label: '위키' },
]

/** how far back the widget looks */
export const NEWS_DAYS = 30
/** at most this many per tab */
export const NEWS_MAX = 50

export const NEWS_KIND_LABEL: Record<NewsKind, string> = {
  notice: '공지',
  link: '팀 링크 추가',
  shared: '팀 링크로 전환',
  done: 'Done',
  donecheck: 'DoneCheck',
  start: '새 업무',
  request: '긴급 요청',
  answer: '요청 답',
  // 0032: someone put a leave in for a teammate
  leave: '일정 등록',
  wiki: '위키 글',
}

export const newsTabOf = (kind: NewsKind): NewsTab => (kind === 'notice' || kind === 'link' || kind === 'shared' ? 'team' : kind === 'wiki' ? 'wiki' : 'work')

/** your own news is never unread (you know it already) */
export const isUnreadNews = (n: Pick<TeamNews, 'id' | 'actor_id'>, me: string, reads: ReadonlySet<string>) => n.actor_id !== me && !reads.has(n.id)

/** the news of a tab, newest first, within NEWS_DAYS of `now` */
export function newsOfTab(list: TeamNews[], tab: NewsTab, now: Date): TeamNews[] {
  const from = new Date(now.getTime() - NEWS_DAYS * 86_400_000).toISOString()
  return list
    .filter((n) => n.tab === tab && n.created_at >= from)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, NEWS_MAX)
}

/** unread per tab (0 when none) */
export function newsCounts(list: TeamNews[], me: string, reads: ReadonlySet<string>, now: Date): Record<NewsTab, number> {
  const out: Record<NewsTab, number> = { team: 0, work: 0, wiki: 0 }
  for (const t of NEWS_TABS) out[t.tab] = newsOfTab(list, t.tab, now).filter((n) => isUnreadNews(n, me, reads)).length
  return out
}

/** when a news item happened: the time today, else the date */
export function newsWhen(iso: string, now: Date): string {
  const d = new Date(iso)
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  return sameDay ? d.toTimeString().slice(0, 5) : `${d.getMonth() + 1}/${d.getDate()}`
}
