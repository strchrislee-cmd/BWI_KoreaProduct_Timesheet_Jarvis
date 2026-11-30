// TeamEmbedded service worker (2026-11-30): only for desktop notifications — the 30-minute reminder
// shows as a system notification that stays until it is clicked or closed, and clicking it brings the
// TeamEmbedded window forward on the right page. The server pushes the same reminder (api/push.ts), so it
// comes even while the tab sleeps or is closed. It caches nothing (the app always loads fresh).
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

// a push from the server: show it — once per half hour (the app may have shown it already: same key, no
// second alert; a push always shows something, as browsers require)
self.addEventListener('push', (event) => {
  let p = {}
  try {
    p = event.data ? event.data.json() : {}
  } catch {
    p = { body: event.data ? event.data.text() : '' }
  }
  event.waitUntil(
    (async () => {
      const tag = p.tag || 'timecrumbs-reminder'
      const shown = await self.registration.getNotifications({ tag })
      const again = !!p.key && shown.some((n) => n.data && n.data.key === p.key)
      await self.registration.showNotification(p.title || 'TeamEmbedded', {
        body: p.body || '',
        tag,
        renotify: !again,
        silent: again,
        requireInteraction: p.sticky !== false,
        icon: '/favicon.svg',
        data: { url: p.url || '/', key: p.key || null },
      })
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const path = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const win = windows.find((w) => new URL(w.url).origin === self.location.origin)
      if (win) {
        await win.focus()
        win.postMessage({ type: 'te-open', url: path })
        return
      }
      await self.clients.openWindow(new URL(path, self.location.origin).href)
    })(),
  )
})
