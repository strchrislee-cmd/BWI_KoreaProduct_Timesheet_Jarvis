import { CalendarDays, CheckCircle2, ClipboardCheck, Link2, Megaphone, PlayCircle, Zap } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ErrorNote, Loading, cx } from '../components/ui'
import { useStore, useUser } from '../data/StoreContext'
import { NEWS_DAYS, NEWS_KIND_LABEL, NEWS_TABS, isUnreadNews, newsCounts, newsOfTab, newsWhen, type NewsKind, type NewsTab, type TeamNews } from '../domain/news'
import type { Profile } from '../domain/types'
import { BOARD_CHANGED } from '../lib/boardUnread'
import { useAsync } from '../lib/hooks'

/** something the news is about changed here (a link turned into a team link, …): read the news again */
export const NEWS_CHANGED = 'te-news-changed'
export const newsChanged = () => window.dispatchEvent(new Event(NEWS_CHANGED))

const ICON: Record<NewsKind, ReactNode> = {
  notice: <Megaphone size={14} />,
  link: <Link2 size={14} />,
  shared: <Link2 size={14} />,
  done: <CheckCircle2 size={14} />,
  donecheck: <ClipboardCheck size={14} />,
  start: <PlayCircle size={14} />,
  request: <Zap size={14} />,
  answer: <Zap size={14} />,
  leave: <CalendarDays size={14} />,
}

/**
 * Home 새로운 소식 (2026-12-01): 팀공지 (공지사항 posts, team links added or turned) and 업무 (teammates' cards to
 * Done / DoneCheck, new tasks, urgent requests), each tab with its unread number (0 when none). Opening an item
 * marks it read (a notice opens the post, a team link the link, a request the requests page); 모두 읽음 per tab.
 */
export function NewsWidget({ profiles }: { profiles: Profile[] }) {
  const { store } = useStore()
  const user = useUser()
  const [tab, setTab] = useState<NewsTab>('team')
  const [error, setError] = useState<Error | null>(null)
  const since = useMemo(() => new Date(Date.now() - NEWS_DAYS * 86_400_000).toISOString(), [])
  const q = useAsync(() => Promise.all([store.listTeamNews(since), store.listNewsReads(since), store.listQuickLinks().catch(() => [])]), [store, since])
  useEffect(() => {
    let last = Date.now()
    const again = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 60_000) {
        last = Date.now()
        q.reload()
      }
    }
    window.addEventListener(NEWS_CHANGED, q.reload)
    window.addEventListener(BOARD_CHANGED, q.reload)
    window.addEventListener('focus', again)
    return () => {
      window.removeEventListener(NEWS_CHANGED, q.reload)
      window.removeEventListener(BOARD_CHANGED, q.reload)
      window.removeEventListener('focus', again)
    }
  }, [q.reload])

  if (!q.data) return q.error ? <ErrorNote error={q.error} /> : <Loading />
  const [news, readList, links] = q.data
  const reads = new Set(readList)
  const now = new Date()
  const counts = newsCounts(news, user.id, reads, now)
  const list = newsOfTab(news, tab, now)
  const unread = list.filter((n) => isUnreadNews(n, user.id, reads))
  const urlOf = new Map(links.map((l) => [l.id, l.url]))
  const nameOf = (id: string | null) => (id === user.id ? '나' : (profiles.find((p) => p.id === id)?.name ?? '알 수 없음'))

  const markRead = (ids: string[]) => {
    if (!ids.length) return
    setError(null)
    store
      .markNewsRead(ids)
      .then(q.reload)
      .catch((e) => setError(e as Error))
  }
  const read = (n: TeamNews) => isUnreadNews(n, user.id, reads) && markRead([n.id])

  const body = (n: TeamNews) => {
    const fresh = isUnreadNews(n, user.id, reads)
    return (
      <>
        <span className={cx('mt-0.5 shrink-0', fresh ? 'text-primary' : 'text-muted')}>{ICON[n.kind]}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[11px] text-muted">
            <b className="font-semibold text-ink">{nameOf(n.actor_id)}</b> · {NEWS_KIND_LABEL[n.kind]}
          </span>
          <span className={cx('block truncate', fresh ? 'font-bold' : 'font-medium')} title={n.title}>
            {n.title}
          </span>
          {n.detail && <span className="block truncate text-[11px] text-muted">{n.detail}</span>}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="font-mono text-[11px] text-muted">{newsWhen(n.created_at, now)}</span>
          {fresh && <span className="h-2 w-2 rounded-full bg-[#D92D20]" aria-label="안 읽음" />}
        </span>
      </>
    )
  }
  const row = 'flex w-full items-start gap-2 rounded-control bg-white/80 px-3 py-1.5 text-left text-sm hover:bg-white'
  const item = (n: TeamNews) => {
    const url = n.ref_id ? urlOf.get(n.ref_id) : undefined
    if (n.kind === 'notice' && n.ref_id)
      return (
        <Link to={`/board/${n.ref_id}`} className={row} onClick={() => read(n)}>
          {body(n)}
        </Link>
      )
    if ((n.kind === 'link' || n.kind === 'shared') && url)
      return (
        <a href={url} target="_blank" rel="noopener noreferrer" className={row} onClick={() => read(n)}>
          {body(n)}
        </a>
      )
    if (n.kind === 'request' || n.kind === 'answer')
      return (
        <Link to="/team/requests" className={row} onClick={() => read(n)}>
          {body(n)}
        </Link>
      )
    if (n.kind === 'leave')
      return (
        <Link to="/team/calendar" className={row} onClick={() => read(n)}>
          {body(n)}
        </Link>
      )
    return (
      <button type="button" className={row} onClick={() => read(n)}>
        {body(n)}
      </button>
    )
  }

  return (
    <div className="flex flex-col gap-2" data-testid="news">
      {/* the tabs and their numbers stay in view while the list scrolls */}
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1 rounded-control bg-white/85 px-1 py-1 backdrop-blur-sm">
        <div role="tablist" aria-label="새로운 소식" className="flex flex-wrap items-center gap-1">
          {NEWS_TABS.map((t) => (
            <button
              key={t.tab}
              type="button"
              role="tab"
              aria-selected={tab === t.tab}
              data-tab={t.tab}
              className={cx('flex items-center gap-1 rounded-chip px-2.5 py-0.5 text-xs font-semibold', tab === t.tab ? 'bg-primary text-white' : 'bg-black/5 text-muted hover:bg-black/10')}
              onClick={() => setTab(t.tab)}
            >
              {t.label}
              <span data-testid={`news-count-${t.tab}`} className={cx('min-w-4 rounded-full px-1 text-center text-[10px] font-bold', counts[t.tab] ? 'bg-[#D92D20] text-white' : tab === t.tab ? 'bg-white/30' : 'bg-black/10')}>
                {counts[t.tab]}
              </span>
            </button>
          ))}
        </div>
        <button type="button" className="ml-auto text-xs font-semibold text-primary hover:underline disabled:text-muted disabled:no-underline" disabled={!unread.length} onClick={() => markRead(unread.map((n) => n.id))}>
          모두 읽음
        </button>
      </div>
      <ErrorNote error={error} />
      {list.length ? (
        <ul className="space-y-1" aria-label={`새로운 소식 ${NEWS_TABS.find((t) => t.tab === tab)?.label}`}>
          {list.map((n) => (
            <li key={n.id} data-testid="news-item" data-kind={n.kind} data-unread={isUnreadNews(n, user.id, reads) ? 'true' : 'false'} data-title={n.title}>
              {item(n)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{tab === 'team' ? `최근 ${NEWS_DAYS}일 동안 팀공지가 없습니다. 공지사항 글이나 팀 링크가 생기면 여기에 올라옵니다.` : `최근 ${NEWS_DAYS}일 동안 팀원의 업무 소식이 없습니다.`}</p>
      )}
    </div>
  )
}
