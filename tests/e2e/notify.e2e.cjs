// 2026-11-30: PC (system) notifications for the 30-minute reminder — the app asks to allow them, they
// go through the service worker, stay until clicked or closed, show also while you look at TeamEmbedded
// (2nd round), not twice for a half hour the server's push already showed, close once answered in the
// app, and a click opens that day's page. Demo mode, fake clock
// (Mon 2026-11-16; demo hours 07:30–16:30). REPORT=1 writes docs/test-reports/<date>-pc-notify/.
const { chromium } = require('playwright')
const { openTile } = require('./settingsTile.cjs')
const { createReport } = require('./report.cjs')
const { fakeNotifications } = require('./fakeNotify.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'pc-notify',
  title: '30분 기록 알림을 PC 알림으로 (허용 묻기 · 남아 있는 알림 · 누르면 앱으로)',
  suite: 'tests/e2e/notify.e2e.cjs',
  request:
    '알람이 팝업으로 따로 뜨지 않아 브라우저를 켜지 않으면 보이지 않음. 다른 서비스처럼 알림 허용을 물어본 뒤 브라우저에 서비스가 켜져만 있으면 응용프로그램처럼 알려 주게. (결정) 회사 PC는 프로그램 설치가 막혀 있어 앱 설치는 하지 않고 PC 알림만, 알림은 누르거나 닫을 때까지 남게. (2차) 30분이 지나 빈 칸이면 실제로 알람이 오게 — 화면을 보고 있어도 PC 알림, 서버에서도 보냄(웹 푸시).',
  criteria: [
    '30분 알림이 켜져 있고 이 주소에서 아직 알림을 묻지 않았으면 앱 위쪽에 "PC 알림 켜기" — 누르면 허용을 묻고, 허용되면 확인 알림.',
    'TeamEmbedded를 보고 있지 않을 때(최소화 · 다른 탭 · 다른 프로그램) 정각 · 30분에 시스템 알림: 누르거나 닫을 때까지 남음(requireInteraction), 같은 종류는 새 알림이 바꿔 씀.',
    '알림을 누르면 TeamEmbedded 창이 앞으로 나오고 그날 Daily Log로. 앱 안 입력 창에서 답하면(나중에 · 저장) 시스템 알림도 닫힘.',
    'TeamEmbedded를 보고 있을 때도 빈 칸이면 시스템 알림(2차) — 서버 푸시가 이미 보여 준 30분(같은 날짜:칸)은 다시 띄우지 않음.',
    '설정 → 알림: 차단되어 있으면 다시 허용하는 방법 안내. 서비스 워커(/sw.js)는 캐시 없이 알림 누르기만 처리.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await ctx.addInitScript(fakeNotifications)
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, '1440×900, 가짜 시계(2026-11-16 월 10:29:30), 데모 모드, 알림은 기록용 가짜(헤드리스 크로미움은 알림을 허용하지 않음)')
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const notes = () => page.evaluate(() => window.__notes)
  const waitNotes = async (n) => {
    for (let k = 0; k < 60; k++) {
      if ((await notes()).length >= n) return
      await new Promise((r) => setTimeout(r, 100))
    }
    throw new Error(`expected ${n} notifications, got ${JSON.stringify(await notes())}`)
  }
  await page.clock.install({ time: new Date('2026-11-16T10:29:30') })

  // reminders on (saved before, so the browser has not been asked on this address yet)
  await page.goto(BASE + '/')
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key))
    s.profiles[0].preferences = { ...(s.profiles[0].preferences ?? {}), reminder: 'input' }
    localStorage.setItem(key, JSON.stringify(s))
  }, STORE)
  await page.goto(BASE + '/work?date=2026-11-16')
  const bar = page.getByTestId('notify-permission')
  await bar.waitFor()
  await page.mouse.move(700, 400)
  const c1 = report.check({ name: '알림을 아직 묻지 않았으면 앱 위쪽에 "PC 알림 켜기"', expected: "권한 '아직 묻지 않음'에서 'PC 알림으로 받을까요?' 막대와 'PC 알림 켜기' · '나중에'", actual: `권한 ${await page.evaluate(() => Notification.permission)}, 막대 '${(await bar.innerText()).split('\n')[0]}'`, how: 'notify-permission 막대, Notification.permission', pass: (await bar.innerText()).includes('PC 알림으로 받을까요') && (await bar.getByRole('button', { name: 'PC 알림 켜기' }).count()) === 1 })
  await report.shot(page, { caption: '30분 알림이 켜져 있고 아직 알림을 묻지 않았을 때: 앱 위쪽 "PC 알림 켜기"', marks: [{ target: bar, n: c1, label: 'PC 알림 켜기' }] })
  await bar.getByRole('button', { name: 'PC 알림 켜기' }).click()
  await waitNotes(1)
  const afterAllow = { perm: await page.evaluate(() => Notification.permission), bar: await bar.count(), first: (await notes())[0] }
  report.check({ name: 'PC 알림 켜기 → 허용, 확인 알림, 막대 사라짐', expected: "권한 granted, 'PC 알림이 켜졌습니다' 알림, 막대 없음", actual: `권한 ${afterAllow.perm}, 알림 '${afterAllow.first?.title}', 막대 ${afterAllow.bar}개`, how: 'PC 알림 켜기 → Notification.requestPermission, window.__notes', pass: afterAllow.perm === 'granted' && afterAllow.first?.title.includes('PC 알림이 켜졌습니다') && afterAllow.bar === 0 })

  // 10:30 while TeamEmbedded is behind other windows: a system notification that stays
  await page.clock.runFor(40_000)
  await waitNotes(2)
  const toast = page.getByRole('dialog', { name: '30-min reminder' })
  await toast.waitFor()
  const r1 = (await notes())[1]
  const c3 = report.check({
    name: '다른 창을 보고 있을 때 정각 · 30분: 남아 있는 시스템 알림 + 앱 안 입력 창',
    expected: "'TeamEmbedded · 30분 기록' · '10:00–10:30 업무를 기록해 주세요', 누르거나 닫을 때까지 남음(requireInteraction), tag timecrumbs-reminder, 누르면 /work?date=2026-11-16 · 앱 안 입력 창도",
    actual: `'${r1.title}' · '${r1.body}', 남음 ${r1.sticky}, tag ${r1.tag}, url ${r1.url} · 입력 창 ${await toast.count()}개`,
    how: 'clock.runFor 40초(10:30), 서비스 워커 showNotification 기록, 30-min reminder dialog',
    pass: r1.title === 'TeamEmbedded · 30분 기록' && r1.body === '10:00–10:30 업무를 기록해 주세요' && r1.sticky && r1.tag === 'timecrumbs-reminder' && r1.url === '/work?date=2026-11-16' && (await toast.count()) === 1,
  })
  await page.mouse.move(700, 400)
  await report.shot(page, { caption: '다른 창을 보는 동안 10:30: 시스템 알림(화면 구석, 남아 있음)과 앱 안 입력 창이 함께', marks: [{ target: toast, n: c3, label: '앱 안 입력 창' }] })

  // clicking the notification: the window comes forward on that day's page (from another page here;
  // loading it starts a new notification record in the page, so the address is passed along)
  await page.goto(BASE + '/team?date=2026-11-16')
  await page.getByRole('link', { name: 'Org Chart' }).waitFor()
  await page.evaluate((url) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'te-open', url } })), r1.url)
  await page.waitForURL((u) => u.pathname === '/work' && u.searchParams.get('date') === '2026-11-16')
  report.check({ name: '알림을 누르면 TeamEmbedded가 그날 Daily Log로', expected: '/team 에서 알림 누름 → /work?date=2026-11-16', actual: new URL(page.url()).pathname + new URL(page.url()).search, how: "서비스 워커가 보내는 'te-open' 메시지, 주소", pass: new URL(page.url()).pathname === '/work' })

  // answered in the app (나중에): the system notification closes too
  const n11 = (await notes()).length
  await page.clock.runFor(30 * 60_000) // → 11:00: another reminder (10:30–11:00)
  await waitNotes(n11 + 1)
  await toast.waitFor()
  await toast.getByRole('button', { name: '나중에' }).click()
  await page.waitForTimeout(400)
  const closed = (await notes()).filter((n) => n.tag === 'timecrumbs-reminder').map((n) => n.closed)
  report.check({ name: '앱 안에서 답하면(나중에) 시스템 알림도 닫힘', expected: '열려 있던 30분 기록 알림 모두 닫힘', actual: `[${closed.join(', ')}]`, how: '나중에 → getNotifications({tag}) → close', pass: closed.length >= 1 && closed.every(Boolean) })

  // in front: the PC notification too (2nd round), with the date:slot key
  await page.evaluate(() => (window.__focus = true))
  const before = (await notes()).length
  await page.clock.runFor(30 * 60_000) // → 11:30
  await toast.waitFor()
  await waitNotes(before + 1)
  const front = (await notes()).at(-1)
  report.check({ name: 'TeamEmbedded를 보고 있을 때도 빈 칸이면 PC 알림 + 앱 안 입력 창', expected: "11:30 입력 창, 새 시스템 알림 1건 '11:00–11:30 업무를 기록해 주세요'(key 2026-11-16:22)", actual: `입력 창 ${await toast.count()}개, 새 알림 ${(await notes()).length - before}건 '${front.body}' (key ${front.key})`, how: 'window.__focus = true(document.hasFocus), clock.runFor 30분', pass: (await toast.count()) === 1 && (await notes()).length === before + 1 && front.body === '11:00–11:30 업무를 기록해 주세요' && front.key === '2026-11-16:22' })

  // the server's push already showed 11:30–12:00 (same key): the app does not alert again
  await toast.getByRole('button', { name: '나중에' }).click()
  await page.evaluate(() => window.__notes.push({ title: 'TeamEmbedded · 30분 기록', body: '11:30–12:00 업무를 기록해 주세요', tag: 'timecrumbs-reminder', sticky: true, url: '/work?date=2026-11-16', key: '2026-11-16:23', data: { url: '/work?date=2026-11-16', key: '2026-11-16:23' }, closed: false }))
  const withPush = (await notes()).length
  await page.clock.runFor(30 * 60_000) // → 12:00
  await toast.waitFor()
  await new Promise((r) => setTimeout(r, 500))
  report.check({ name: '서버 푸시가 이미 보여 준 30분은 앱이 다시 띄우지 않음', expected: '12:00 입력 창은 뜨고, 같은 key(2026-11-16:23)의 시스템 알림은 새로 안 생김', actual: `입력 창 ${await toast.count()}개, 새 알림 ${(await notes()).length - withPush}건`, how: '서버 푸시처럼 key 2026-11-16:23 알림을 먼저 넣고 clock.runFor 30분', pass: (await toast.count()) === 1 && (await notes()).length === withPush })

  // Settings: blocked → how to allow again; the worker is served
  await page.evaluate(() => localStorage.setItem('__notification_permission', 'denied'))
  await page.goto(BASE + '/settings')
  await openTile(page, 'notifications')
  const help = page.getByTestId('notification-denied-help')
  await help.waitFor()
  const sw = await page.evaluate(async () => {
    const r = await fetch('/sw.js')
    const t = await r.text()
    return { status: r.status, type: r.headers.get('content-type'), click: t.includes('notificationclick'), cache: /caches\./.test(t) }
  })
  await help.scrollIntoViewIfNeeded()
  const c7 = report.check({ name: '차단되어 있으면 다시 허용하는 방법 · 서비스 워커는 알림 누르기만', expected: "설정 → 알림에 '자물쇠 → 알림 → 허용 … Windows 설정 → 알림' 안내 · /sw.js 200, notificationclick 처리, 캐시 안 씀", actual: `안내 '${(await help.innerText()).slice(0, 40)}…' · /sw.js ${sw.status} ${sw.type}, 누르기 ${sw.click}, 캐시 ${sw.cache}`, how: 'notification-denied-help, fetch /sw.js', pass: (await help.innerText()).includes('알림') && sw.status === 200 && sw.click && !sw.cache })
  await report.shot(page, { caption: '설정 → 알림: 차단되어 있을 때 다시 허용하는 방법', marks: [{ target: help, n: c7, label: '허용 방법' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('notify: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
