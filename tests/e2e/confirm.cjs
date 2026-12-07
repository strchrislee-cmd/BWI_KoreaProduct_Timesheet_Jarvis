/**
 * The app asks in its own confirm window (src/components/confirm.tsx, 2026-12-07), not the browser's confirm().
 * autoConfirm(page) answers it the way page.on('dialog', (d) => d.accept()) answered the browser's: it presses
 * the confirm button as soon as the window shows. Options, like the old dialog handlers:
 *   log: an array that gets "title\nmessage" of each window, in order
 *   answer: () => boolean — false presses 취소 instead
 * Suites that check the window itself click its buttons (getByTestId('confirm-dialog')).
 */
function install() {
  if (window.__confirmsInstalled) return
  window.__confirmsInstalled = true
  const seen = new WeakSet()
  new MutationObserver(() => {
    const d = document.querySelector('[data-testid="confirm-dialog"]')
    if (!d || seen.has(d)) return
    seen.add(d)
    const text = `${d.getAttribute('aria-label')}\n${d.querySelector('h2 + div')?.textContent ?? ''}`
    void Promise.all([window.__confirmLog?.(text), window.__confirmAnswer?.()]).then(([, yes]) => {
      const buttons = d.querySelectorAll('button')
      buttons[yes === false ? 0 : buttons.length - 1]?.click()
    })
  }).observe(document, { childList: true, subtree: true })
}

async function autoConfirm(page, { log, answer } = {}) {
  if (log) await page.exposeFunction('__confirmLog', (text) => void log.push(text))
  if (answer) await page.exposeFunction('__confirmAnswer', () => answer())
  await page.addInitScript(install)
  await page.evaluate(install).catch(() => {})
}

module.exports = { autoConfirm }
