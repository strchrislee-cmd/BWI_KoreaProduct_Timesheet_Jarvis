import { BookOpen, CalendarDays, CheckCircle2, ClipboardCheck, Link2, Megaphone, PlayCircle, Zap } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { CHIP_W, COL_REST, ErrorNote, ItemCard, Loading, NAME_W, col, cx } from '../components/ui'
import { useStore, useUser } from '../data/StoreContext'
import { NEWS_DAYS, NEWS_KIND_LABEL, NEWS_TABS, isUnreadNews, newsCounts, newsOfTab, newsWhen, type NewsKind, type NewsTab, type TeamNews } from '../domain/news'
import type { Profile } from '../domain/types'
import { BOARD_CHANGED } from '../lib/boardUnread'
import { wikiHref } from '../domain/wiki'
import { useAsync } from '../lib/hooks'
import { myProposals, proposalUnread } from '../domain/proposals'
import { ProposalCards, proposalsChanged, useProposals } from './timesheets/TimeLogProposals'

/** the tabs (2026-12-04): 팀공지 · 업무 (· 위키, 0046) from the team news, TimeLog수정제안 from the correction proposals to me and by me */
type Tab = NewsTab | 'timelog'
const TABS: { tab: Tab; label: string }[] = [...NEWS_TABS, { tab: 'timelog', label: 'TimeLog수정제안' }]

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
  wiki: <BookOpen size={14} />,
}

/**
 * Home 새로운 소식 (2026-12-01): 팀공지 (공지사항 posts, team links added or turned) and 업무 (teammates' cards to
 * Done / DoneCheck, new tasks, urgent requests), each tab with its unread number (0 when none). Opening an item
 * marks it read (a notice opens the post, a team link the link, a request the requests page); 모두 읽음 per tab.
 * TimeLog수정제안 (2026-12-04): proposals to my Daily Log (open one → apply or decline with a reason) and the answers
 * to mine (open one → read; 다시 요청 with a reason); its number is what needs a look.
 */
export function NewsWidget({ profiles }: { profiles: Profile[] }) {
  const { store } = useStore()
  const user = useUser()
  const [tab, setTab] = useState<Tab>('team')
  const [error, setError] = useState<Error | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const proposals = useProposals()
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
  const from = new Date(now.getTime() - NEWS_DAYS * 86_400_000).toISOString()
  // TimeLog수정제안: what needs a look, and the rest of the last NEWS_DAYS
  const timelog = myProposals(proposals.data ?? [], user.id)
    .filter((p) => proposalUnread(p, user.id) || (p.answered_at ?? p.created_at) >= from)
    .slice(0, 50)
  const counts: Record<Tab, number> = { ...newsCounts(news, user.id, reads, now), timelog: timelog.filter((p) => proposalUnread(p, user.id)).length }
  const list = tab === 'timelog' ? [] : newsOfTab(news, tab, now)
  const unread = list.filter((n) => isUnreadNews(n, user.id, reads))
  // 모두 읽음 on TimeLog수정제안: the answers to mine (one sent to me is done by answering it)
  const unreadAnswers = timelog.filter((p) => p.author_id === user.id && proposalUnread(p, user.id)).map((p) => p.id)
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

  /** where opening an item goes (a notice the post, a team link the link, …); every one marks it read */
  const target = (n: TeamNews): { to?: string; href?: string } => {
    const url = n.ref_id ? urlOf.get(n.ref_id) : undefined
    if (n.kind === 'notice' && n.ref_id) return { to: `/board/${n.ref_id}` }
    if ((n.kind === 'link' || n.kind === 'shared') && url) return { href: url }
    if (n.kind === 'request' || n.kind === 'answer') return { to: '/team/requests' }
    if (n.kind === 'leave') return { to: '/team/calendar' }
    // 위키 (0046): the page in its project's wiki (the wiki finds the project from the page)
    if (n.kind === 'wiki' && n.ref_id) return { to: wikiHref({ page: n.ref_id }) }
    return {}
  }
  /** one news item as an item card (2026-12-03): the kind's icon · title · time and the red unread dot; who · what · detail */
  const item = (n: TeamNews) => {
    const fresh = isUnreadNews(n, user.id, reads)
    return (
      <ItemCard
        key={n.id}
        data-testid="news-item"
        data-kind={n.kind}
        data-unread={fresh ? 'true' : 'false'}
        data-title={n.title}
        {...target(n)}
        onOpen={() => read(n)}
        lead={<span className={cx('block', fresh ? 'text-primary' : 'text-muted')}>{ICON[n.kind]}</span>}
        title={n.title}
        titleHint={n.title}
        titleClass={fresh ? 'font-bold' : 'font-medium'}
        aside={
          <span className="inline-flex items-center gap-1">
            {newsWhen(n.created_at, now)}
            {fresh && <span className="h-2 w-2 rounded-full bg-[#D92D20]" aria-label="안 읽음" />}
          </span>
        }
        asideClass="text-muted"
        grid={{
          // 사람 | 종류 | 내용 (2026-12-04): columns that meet from card to card
          cols: [NAME_W, col(CHIP_W, 30), COL_REST],
          cells: [
            <span key="a" className="te-clip rounded-chip bg-black/5 px-1.5 py-0.5 font-semibold text-ink" title={nameOf(n.actor_id)}>
              {nameOf(n.actor_id)}
            </span>,
            <span key="k" className="te-clip rounded-chip bg-black/[0.06] px-1.5 py-0.5">
              {NEWS_KIND_LABEL[n.kind]}
            </span>,
            n.detail && (
              <span key="d" className="truncate" title={n.detail}>
                {n.detail}
              </span>
            ),
          ],
        }}
      />
    )
  }

  return (
    <div className="flex flex-col gap-2" data-testid="news">
      {/* the tabs and their numbers stay in view while the list scrolls */}
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1 rounded-control bg-white/85 px-1 py-1 backdrop-blur-sm">
        <div role="tablist" aria-label="새로운 소식" className="flex flex-wrap items-center gap-1">
          {TABS.map((t) => (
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
        <button
          type="button"
          className="ml-auto text-xs font-semibold text-primary hover:underline disabled:text-muted disabled:no-underline"
          disabled={tab === 'timelog' ? !unreadAnswers.length : !unread.length}
          onClick={() =>
            tab === 'timelog'
              ? void store
                  .markProposalsRead(unreadAnswers)
                  .then(proposalsChanged)
                  .catch((e) => setError(e as Error))
              : markRead(unread.map((n) => n.id))
          }
        >
          모두 읽음
        </button>
      </div>
      <ErrorNote error={error} />
      {tab === 'timelog' ? (
        <div data-testid="news-timelog">
          {notice && (
            <p className="mb-1 rounded-control bg-primary/10 px-2 py-1 text-xs" role="status" data-testid="proposal-notice">
              {notice}
            </p>
          )}
          <ProposalCards list={timelog} all={proposals.data ?? []} profiles={profiles} onNotice={setNotice} empty={`최근 ${NEWS_DAYS}일 동안 TimeLog 수정 제안이 없습니다. 상위자가 내 Daily Log에 수정 제안을 보내면 여기서 바로 적용하거나 거절할 수 있습니다.`} />
        </div>
      ) : list.length ? (
        <ul className="space-y-1" aria-label={`새로운 소식 ${TABS.find((t) => t.tab === tab)?.label}`}>
          {list.map(item)}
        </ul>
      ) : (
        <p className="text-sm text-muted">{tab === 'team' ? `최근 ${NEWS_DAYS}일 동안 팀공지가 없습니다. 공지사항 글이나 팀 링크가 생기면 여기에 올라옵니다.` : `최근 ${NEWS_DAYS}일 동안 팀원의 업무 소식이 없습니다.`}</p>
      )}
    </div>
  )
}
