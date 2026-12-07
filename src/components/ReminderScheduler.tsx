import { Bell } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { readPrefs } from '../data/preferences'
import { useStore, useUser } from '../data/StoreContext'
import { msUntilNextBoundary, reminderFor, reminderNotice } from '../domain/reminders'
import { SLOT_MINUTES, timeToSlot, todayLocal } from '../domain/time'
import { ReminderToast, SHOW_REMINDER_TOAST } from './ReminderToast'
import { DoingLogToast } from './DoingLogToast'
import { REMINDER_TAG, closeDesktopNotifications, notifySupported, onNotificationOpen, registerNotifyWorker, showDesktopNotification } from '../lib/desktopNotify'
import { ensurePush } from '../lib/push'
import { Button } from './ui'

/**
 * Every :00 / :30, asks to log the half hour that just ended (weekdays, inside the day's working
 * hours, not lunch, not already logged): an input toast in the app (ReminderToast) and, when allowed, a
 * system notification that stays until it is clicked or closed and brings the window forward on that
 * day's page — also while you look at TeamEmbedded (2026-11-30). The server sends the same reminder as a
 * push (api/push.ts, public/sw.js) so it comes even while the tab sleeps; one half hour alerts once.
 * A bar asks once per session to allow notifications.
 * Set to "Doing 카드로 기록" (Daily Kanban → Log Enable), the toast asks to log the card in Doing instead (DoingLogToast).
 */
export function ReminderScheduler() {
  const { store } = useStore()
  const user = useUser()
  const navigate = useNavigate()
  const prefs = readPrefs(user.preferences)
  const enabled = prefs.reminder !== 'off'
  const kanbanLog = prefs.reminder === 'doing'
  const [toast, setToast] = useState<{ date: string; slot: number } | null>(null)

  // the notification worker, and clicks on its notifications: open the page they are about
  useEffect(() => {
    void registerNotifyWorker()
    return onNotificationOpen((url) => navigate(url))
  }, [navigate])

  // the server's push reminders for this browser (needs the permission; Supabase only)
  useEffect(() => {
    if (enabled && notifySupported() && Notification.permission === 'granted') void ensurePush(store)
  }, [enabled, store])

  useEffect(() => {
    if (!enabled) return
    let timer = 0
    let cancelled = false

    const fire = async () => {
      try {
        const now = new Date()
        const date = todayLocal(now)
        const [day, slots] = await Promise.all([store.getWorkDay(user.id, date), store.listSlots(user.id, date, date)])
        const lunch = new Set<number>()
        for (let i = timeToSlot(user.lunch_start); i < timeToSlot(user.lunch_end); i++) lunch.add(i)
        const r = reminderFor(now, {
          start: day?.start_time ?? user.work_start,
          end: day?.end_time ?? user.work_end,
          lunch,
          filled: new Set(slots.map((s) => s.slot_index)),
        })
        if (r && !cancelled) setToast({ date, slot: r.slot }) // a newer reminder replaces an unanswered one
        // the PC notification too, wherever you are looking (not again if the server's push showed it)
        if (r && !cancelled) {
          const n = reminderNotice(kanbanLog ? 'doing' : 'input', r, date)
          await showDesktopNotification(n.title, { body: n.body, tag: n.tag, url: n.url, key: n.key, sticky: true, onOpen: (url) => navigate(url) })
        }
      } catch {
        // a failed check just skips this reminder
      }
      if (!cancelled) schedule()
    }
    const schedule = () => {
      timer = window.setTimeout(() => void fire(), msUntilNextBoundary(new Date()))
    }

    // Settings' try-it button: the half hour that just ended, whether or not it is logged
    const showNow = () => {
      const now = new Date()
      setToast({ date: todayLocal(now), slot: Math.max(0, Math.floor((now.getHours() * 60 + now.getMinutes()) / SLOT_MINUTES) - 1) })
    }
    window.addEventListener(SHOW_REMINDER_TOAST, showNow)

    schedule()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      window.removeEventListener(SHOW_REMINDER_TOAST, showNow)
    }
  }, [enabled, kanbanLog, store, user.id, user.work_start, user.work_end, user.lunch_start, user.lunch_end, navigate])

  // answered (or put off) in the app: the system notification goes too
  const close = () => {
    setToast(null)
    void closeDesktopNotifications(REMINDER_TAG)
  }
  const key = toast ? `${toast.date}:${toast.slot}` : ''
  return (
    <>
      {enabled && <NotifyPermissionBar />}
      {toast &&
        (kanbanLog ? (
          <DoingLogToast key={key} date={toast.date} slot={toast.slot} onClose={close} />
        ) : (
          <ReminderToast key={key} date={toast.date} slot={toast.slot} onClose={close} />
        ))}
    </>
  )
}

const LATER_KEY = 'te-notify-later'

/**
 * Reminders are on but the browser has not been asked about notifications on this address yet
 * (each address asks on its own, e.g. after moving to a new domain): ask in one click. 나중에 hides it
 * for this browser session.
 */
function NotifyPermissionBar() {
  const { store } = useStore()
  const [permission, setPermission] = useState(() => (notifySupported() ? Notification.permission : 'unsupported'))
  const [later, setLater] = useState(() => {
    try {
      return sessionStorage.getItem(LATER_KEY) === '1'
    } catch {
      return false
    }
  })
  if (permission !== 'default' || later) return null
  async function allow() {
    const p = await Notification.requestPermission()
    setPermission(p)
    if (p === 'granted') {
      await showDesktopNotification('TeamEmbedded · PC 알림이 켜졌습니다', { body: '30분마다 기록할 시간이면 이렇게 화면 구석에 알려 드립니다.', tag: 'te-notify-on', url: '/work' })
      void ensurePush(store)
    }
  }
  return (
    <div
      role="dialog"
      aria-label="Allow desktop notifications"
      data-testid="notify-permission"
      className="glass-strong fixed left-1/2 top-3 z-50 flex w-[min(42rem,calc(100vw-16px))] -translate-x-1/2 items-center gap-3 rounded-card px-4 py-2.5 text-sm shadow-xl"
    >
      <Bell size={16} className="shrink-0 text-primary" />
      <span className="min-w-0 flex-1">
        <b>30분 기록 알림을 PC 알림으로 받을까요?</b>
        <span className="block text-xs text-muted">브라우저에 TeamEmbedded가 열려 있으면, 다른 프로그램을 쓰는 중에도 화면 구석에 떠서 누르거나 닫을 때까지 남아 있습니다.</span>
      </span>
      <span className="flex shrink-0 gap-1">
        <Button className="!px-3 !py-1 text-xs" onClick={() => void allow()}>
          PC 알림 켜기
        </Button>
        <Button
          variant="neutral"
          className="!px-3 !py-1 text-xs"
          onClick={() => {
            setLater(true)
            try {
              sessionStorage.setItem(LATER_KEY, '1')
            } catch {
              // fine: it shows again on the next page load
            }
          }}
        >
          나중에
        </Button>
      </span>
    </div>
  )
}
