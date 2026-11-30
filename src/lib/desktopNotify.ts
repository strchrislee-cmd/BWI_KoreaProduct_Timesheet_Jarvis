// Desktop (system) notifications (2026-11-30): shown through the service worker (public/sw.js) so they
// can stay on screen until clicked or closed, like an installed program's; clicking one brings the
// TeamEmbedded window forward. Falls back to a plain page notification where there is no service worker.

export { REMINDER_TAG } from '../domain/reminders'

export const notifySupported = () => typeof Notification !== 'undefined'

let registration: Promise<ServiceWorkerRegistration | null> | null = null

/** register the notification worker once (no caching; it only handles notification clicks) */
export function registerNotifyWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!registration) {
    registration =
      typeof navigator !== 'undefined' && 'serviceWorker' in navigator
        ? navigator.serviceWorker.register('/sw.js').then(
            () => navigator.serviceWorker.ready,
            () => null,
          )
        : Promise.resolve(null)
  }
  return registration
}

/**
 * Show a system notification. `url` (an app path) opens when it is clicked; `sticky` keeps it until it
 * is clicked or closed (where the system allows); `key` (e.g. 2026-11-30:27) is not shown twice — the
 * server's push (public/sw.js) may already have shown that half hour. Returns false when not allowed.
 */
export async function showDesktopNotification(title: string, o: { body: string; tag: string; url: string; sticky?: boolean; key?: string; onOpen?: (url: string) => void }): Promise<boolean> {
  if (!notifySupported() || Notification.permission !== 'granted') return false
  const options: NotificationOptions & { renotify?: boolean } = {
    body: o.body,
    tag: o.tag,
    renotify: true, // a new reminder with the same tag replaces the old one and alerts again
    requireInteraction: !!o.sticky,
    icon: '/favicon.svg',
    data: { url: o.url, key: o.key ?? null },
  }
  const reg = await registerNotifyWorker()
  if (reg) {
    if (o.key && (await reg.getNotifications({ tag: o.tag })).some((n) => (n.data as { key?: string } | null)?.key === o.key)) return true
    await reg.showNotification(title, options)
    return true
  }
  const n = new Notification(title, options)
  n.onclick = () => {
    window.focus()
    o.onOpen?.(o.url)
    n.close()
  }
  return true
}

/** close the notifications with this tag (e.g. the reminder once it is answered in the app) */
export async function closeDesktopNotifications(tag: string) {
  const reg = await registerNotifyWorker()
  if (!reg) return
  for (const n of await reg.getNotifications({ tag })) n.close()
}

/** a notification was clicked: the worker asks this window to open its page */
export function onNotificationOpen(cb: (url: string) => void): () => void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return () => {}
  const listener = (e: MessageEvent) => {
    if (e.data && e.data.type === 'te-open' && typeof e.data.url === 'string') cb(e.data.url)
  }
  navigator.serviceWorker.addEventListener('message', listener)
  return () => navigator.serviceWorker.removeEventListener('message', listener)
}
