// 게시판 unread count for the menu badge (2026-12-01): my unread posts, refreshed when a post is read or
// written (BOARD_CHANGED) and when the app comes back into view (at most once a minute).
import { useEffect, useState } from 'react'
import { useStore, useUser } from '../data/StoreContext'
import { isUnread } from '../domain/board'

export const BOARD_CHANGED = 'te-board-changed'
export const boardChanged = () => window.dispatchEvent(new Event(BOARD_CHANGED))

export function useBoardUnread(): number {
  const { store } = useStore()
  const user = useUser()
  const [count, setCount] = useState(0)
  useEffect(() => {
    let alive = true
    let last = 0
    const load = () => {
      last = Date.now()
      Promise.all([store.listBoardPosts(), store.listBoardReads()])
        .then(([posts, reads]) => {
          const read = new Set(reads)
          if (alive) setCount(posts.filter((p) => isUnread(p, read, user.id)).length)
        })
        .catch(() => {})
    }
    const again = () => document.visibilityState === 'visible' && Date.now() - last > 60_000 && load()
    load()
    window.addEventListener(BOARD_CHANGED, load)
    window.addEventListener('focus', again)
    return () => {
      alive = false
      window.removeEventListener(BOARD_CHANGED, load)
      window.removeEventListener('focus', again)
    }
  }, [store, user.id])
  return count
}
