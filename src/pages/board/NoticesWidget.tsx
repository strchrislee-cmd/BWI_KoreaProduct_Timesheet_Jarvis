import { Pin } from 'lucide-react'
import { Link } from 'react-router'
import { Loading, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { NOTICE_TAG, isUnread, sortPosts } from '../../domain/board'
import { BOARD_CHANGED } from '../../lib/boardUnread'
import { useAsync } from '../../lib/hooks'
import { useEffect } from 'react'

/** Home 최근 공지 (2026-12-01): the latest 공지사항 posts (pinned first), unread marked N */
export function NoticesWidget() {
  const { store } = useStore()
  const user = useUser()
  const q = useAsync(() => Promise.all([store.listBoardPosts(), store.listBoardReads()]), [store])
  useEffect(() => {
    window.addEventListener(BOARD_CHANGED, q.reload)
    return () => window.removeEventListener(BOARD_CHANGED, q.reload)
  }, [q.reload])
  if (!q.data) return <Loading />
  const [posts, reads] = q.data
  const read = new Set(reads)
  const notices = sortPosts(posts.filter((p) => p.tags.includes(NOTICE_TAG))).slice(0, 4)
  if (!notices.length) return <p className="text-sm text-muted">공지사항이 없습니다.</p>
  return (
    <ul className="space-y-1" aria-label="최근 공지">
      {notices.map((p) => (
        <li key={p.id} data-testid="notice-row" data-title={p.title}>
          <Link to={`/board/${p.id}`} className="flex items-center gap-1.5 rounded-control bg-white/80 px-3 py-1.5 text-sm hover:bg-white">
            {p.pinned && <Pin size={13} className="shrink-0 text-[#D92D20]" aria-label="상단 고정" />}
            <span className={cx('min-w-0 flex-1 truncate', isUnread(p, read, user.id) ? 'font-bold' : 'font-medium')}>{p.title}</span>
            {isUnread(p, read, user.id) && <span className="rounded-full bg-[#D92D20] px-1.5 text-[10px] font-bold text-white">N</span>}
            <span className="shrink-0 font-mono text-[11px] text-muted">{p.created_at.slice(5, 10).replace('-', '/')}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
