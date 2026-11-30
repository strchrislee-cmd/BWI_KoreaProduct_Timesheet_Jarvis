// Headless Chromium never grants notifications. For the browser tests: a fake Notification (the
// permission is kept per site in localStorage, like a browser), and the service worker's
// showNotification / getNotifications recorded in window.__notes (with their data, e.g. the reminder's
// date:slot key). window.__focus = true puts TeamEmbedded in front (default: behind).
module.exports.fakeNotifications = () => {
  window.__notes = []
  window.__asked = 0
  const keep = (title, opts) => window.__notes.push({ title, body: opts?.body, tag: opts?.tag, sticky: !!opts?.requireInteraction, url: opts?.data?.url, key: opts?.data?.key ?? null, data: opts?.data ?? null, closed: false })
  class FakeNotification {
    static get permission() {
      return localStorage.getItem('__notification_permission') || 'default'
    }
    static async requestPermission() {
      window.__asked++
      localStorage.setItem('__notification_permission', 'granted')
      return 'granted'
    }
    constructor(title, opts) {
      keep(title, opts)
    }
    close() {}
  }
  window.Notification = FakeNotification
  if (typeof ServiceWorkerRegistration !== 'undefined') {
    ServiceWorkerRegistration.prototype.showNotification = function (title, opts) {
      keep(title, opts)
      return Promise.resolve()
    }
    ServiceWorkerRegistration.prototype.getNotifications = function (filter) {
      return Promise.resolve(window.__notes.filter((n) => !n.closed && (!filter || !filter.tag || n.tag === filter.tag)).map((n) => ({ ...n, close: () => (n.closed = true) })))
    }
  }
  document.hasFocus = () => !!window.__focus
}

/** in the page: as if the newest notification were clicked (the service worker tells the window which page to open) */
module.exports.clickLastNotification = () => {
  const n = window.__notes[window.__notes.length - 1]
  navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'te-open', url: n.url } }))
}

