import { Pin } from 'lucide-react'
import { Suspense, lazy, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useStore, useUser } from '../data/StoreContext'
import { NOTICE_POPUP_DAYS, isUnread, noticesHiddenToday, popupNotices, type BoardPost } from '../domain/board'
import { todayLocal } from '../domain/time'
import { boardChanged } from '../lib/boardUnread'
import { Button, Loading, Modal } from './ui'

// the post's body is drawn by the board's editor, loaded only when there is a notice to show
const RichView = lazy(() => import('../pages/board/RichEditor').then((m) => ({ default: m.RichView })))

/** how often, at most, the notices are looked for again when the app comes back into view */
const AGAIN_MS = 60_000
const hideKey = (userId: string) => `te-notice-hide:${userId}`

const readHidden = (userId: string, today: string): string[] => {
  try {
    return noticesHiddenToday(localStorage.getItem(hideKey(userId)), today)
  } catch {
    return []
  }
}

/**
 * 공지 팝업 (2026-12-06), anywhere in the app: when the app is opened (and when it comes back into view), the
 * 공지사항 posts of the last 7 days, one at a time — 닫기 shows the next one. 오늘은 그만보기 hides every notice
 * there is now until tomorrow (kept in this browser); one written after that still pops up. A notice shown here
 * is read on the board. 게시판에서 보기 opens the post and closes the rest until the app is opened again.
 * 다시 알림 (0037): a notice its author, an admin or an L3 sent again pops up for 7 more days for those who have not read it.
 */
export function NoticePopup() {
  const { store } = useStore()
  const user = useUser()
  const [posts, setPosts] = useState<BoardPost[]>([])
  const [reads, setReads] = useState<Set<string>>(new Set())
  // the posts I had not read when the notices were looked for: a notice sent again (다시 알림) pops up for them
  // (kept as it was, so the notice stays up after the popup marks it read)
  const [unreadThen, setUnreadThen] = useState<Set<string>>(new Set())
  const [names, setNames] = useState<Map<string, string>>(new Map())
  const [now, setNow] = useState(() => new Date())
  // closed since the app was opened (a new day starts over)
  const [closed, setClosed] = useState<{ day: string; ids: string[] }>({ day: todayLocal(), ids: [] })
  const [hidden, setHidden] = useState<string[]>(() => readHidden(user.id, todayLocal()))

  useEffect(() => {
    let alive = true
    let last = 0
    const look = () => {
      last = Date.now()
      Promise.all([store.listBoardPosts(), store.listBoardReads(), store.listProfiles()]).then(
        ([list, read, people]) => {
          if (!alive) return
          const today = todayLocal()
          const readSet = new Set(read)
          setPosts(list)
          setReads(readSet)
          setUnreadThen(new Set(list.filter((p) => isUnread(p, readSet, user.id)).map((p) => p.id)))
          setNames(new Map(people.map((p) => [p.id, p.name])))
          setNow(new Date())
          setClosed((c) => (c.day === today ? c : { day: today, ids: [] }))
          setHidden(readHidden(user.id, today))
        },
        () => {
          // before the board's migration, or offline: nothing to show
        },
      )
    }
    const again = () => document.visibilityState === 'visible' && Date.now() - last > AGAIN_MS && look()
    look()
    window.addEventListener('focus', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      alive = false
      window.removeEventListener('focus', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [store, user.id])

  const today = popupNotices(posts, now, hidden, (p) => unreadThen.has(p.id))
  const queue = today.filter((p) => !closed.ids.includes(p.id))
  const open = queue[0]
  const openId = open?.id
  const unread = !!open && isUnread(open, reads, user.id)
  useEffect(() => {
    if (!openId || !unread) return
    setReads((r) => new Set(r).add(openId))
    void store.markBoardRead(openId).then(boardChanged, () => {})
  }, [store, openId, unread])

  if (!open) return null
  const close = () => setClosed((c) => ({ ...c, ids: [...c.ids, open.id] }))
  // going to the board to read it: the other notices wait for the next time the app is opened
  const closeAll = () => setClosed((c) => ({ ...c, ids: [...c.ids, ...queue.map((p) => p.id)] }))
  const hideToday = () => {
    const ids = [...new Set([...hidden, ...today.map((p) => p.id)])]
    try {
      localStorage.setItem(hideKey(user.id), JSON.stringify({ day: closed.day, ids }))
    } catch {
      // private mode: hidden until the app is opened again
    }
    setHidden(ids)
  }
  return (
    <Modal title={`공지사항 ${today.length > 1 ? `${today.length - queue.length + 1}/${today.length}` : ''}`.trim()} onClose={close} wide>
      <div data-testid="notice-popup" data-post={open.id}>
        <h3 className="text-xl font-extrabold [overflow-wrap:anywhere]" data-testid="notice-popup-title">
          {open.pinned && <Pin size={15} className="mr-1 inline align-[-1px] text-[#D92D20]" aria-label="상단 고정" />}
          {open.title}
        </h3>
        <p className="mb-3 mt-0.5 text-sm text-muted">
          {names.get(open.author_id) ?? '(알 수 없음)'} · {open.created_at.slice(0, 10)}
        </p>
        <div className="max-h-[55vh] overflow-auto rounded-control bg-white/70 px-3 py-2">
          <Suspense fallback={<Loading />}>
            <RichView doc={open.body} />
          </Suspense>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <label className="flex cursor-pointer items-center gap-1.5 font-semibold" title={`오늘은 지금 있는 공지를 더 띄우지 않습니다. 공지는 등록 후 ${NOTICE_POPUP_DAYS}일 동안 접속할 때 뜹니다.`}>
            <input type="checkbox" checked={false} onChange={hideToday} />
            오늘은 그만보기
          </label>
          <Link to={`/board/${open.id}`} className="ml-auto font-semibold text-primary hover:underline" onClick={closeAll}>
            게시판에서 보기
          </Link>
          <Button variant="neutral" onClick={close}>{queue.length > 1 ? `닫기 (다음 공지 ${queue.length - 1}개)` : '닫기'}</Button>
        </div>
      </div>
    </Modal>
  )
}
