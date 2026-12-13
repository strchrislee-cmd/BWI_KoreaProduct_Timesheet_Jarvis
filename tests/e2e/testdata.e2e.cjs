// 11-28: test accounts (@teamembedded.test) in Supabase mode — hidden by default; an admin's
// "테스트 데이터 보기" shows them in the Org Chart and both team rows, also on a page that was already
// open in another tab (it picks the setting up when you come back to it).
// Supabase build (dist-mock, port 4174) against a fake Supabase served by context.route.
const { chromium } = require('playwright')
const { openTile } = require('./settingsTile.cjs')
const BASE = process.env.BASE || 'http://localhost:4174'
const SB = 'https://mock.supabase.test'
let step = 0
const ok = (m) => console.log(`  ✓ ${++step}. ${m}`)
const expect = (c, m) => {
  if (!c) throw new Error('FAILED: ' + m)
  ok(m)
}

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const now = Math.floor(Date.now() / 1000)
const USER = { id: 'u-admin', aud: 'authenticated', role: 'authenticated', email: 'boss@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-11-01T00:00:00Z' }
const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', aud: 'authenticated', exp: now + 3600, iat: now, email: USER.email })}.sig`
const base = { engineer_code: '', can_export: true, timezone: 'Asia/Seoul', work_start: '09:00', work_end: '18:00', lunch_start: '12:00', lunch_end: '13:00', daily_target_hours: 8, template_style: 'simple', preferences: {}, manager_id: null, team: '' }
const ME = { ...base, id: USER.id, email: USER.email, name: 'Boss', role: 'admin' }
const team = [
  ME,
  { ...base, id: 't1', email: 'lead.l3@teamembedded.test', name: '한서윤 (테스트)', role: 'l3' },
  { ...base, id: 't2', email: 'member.l1@teamembedded.test', name: '윤도현 (테스트)', role: 'l1', manager_id: 't1' },
  { ...base, id: 'r1', email: 'colleague@example.com', name: 'colleague', role: 'l2' },
]
const TEST = ['한서윤 (테스트)', '윤도현 (테스트)']

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const errors = []
  await ctx.route(SB + '/**', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const single = (req.headers()['accept'] || '').includes('vnd.pgrst.object')
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (url.pathname === '/auth/v1/token') return json(200, { access_token: JWT, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r1', user: USER })
    if (url.pathname === '/auth/v1/user') return json(200, USER)
    if (url.pathname === '/rest/v1/profiles') {
      if (req.method() === 'PATCH') {
        Object.assign(ME, req.postDataJSON())
        return json(200, single ? ME : [ME])
      }
      return json(200, url.searchParams.get('id') ? (single ? ME : [ME]) : team)
    }
    if (url.pathname === '/rest/v1/org_settings') return json(200, single ? { ai_enabled: false, ai_model: 'm' } : [{ ai_enabled: false, ai_model: 'm' }])
    return json(200, single ? null : [])
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  const people = {
    org: async (p) => {
      await p.goto(BASE + '/timesheets/org')
      await p.getByTestId('org-row').first().waitFor()
      return p.getByTestId('org-row').evaluateAll((els) => els.map((e) => e.dataset.person))
    },
    kanban: (p) => p.getByTestId('kanban-team').locator('input[type="checkbox"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label'))),
    log: async (p) => {
      await p.goto(BASE + '/timesheets')
      await p.getByTestId('team-panel').waitFor()
      return p.getByTestId('team-panel').innerText()
    },
  }
  const toKanban = async (p) => {
    await p.goto(BASE + '/timesheets/kanban')
    await p.getByTestId('kanban-team').waitFor()
  }
  const hasTest = (list) => TEST.every((n) => list.includes(n))
  const noTest = (list) => TEST.every((n) => !list.includes(n))

  await page.goto(BASE + '/')
  await page.getByLabel('Work e-mail').fill('boss@example.com')
  await page.getByLabel('Password').fill('right-pass-1')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('link', { name: 'Admin' }).first().waitFor()

  const hiddenOrg = await people.org(page)
  await toKanban(page)
  const hiddenKanban = await people.kanban(page)
  expect(noTest(hiddenOrg) && hiddenOrg.includes('colleague') && noTest(hiddenKanban) && hiddenKanban.includes('colleague'), `switch off: no test accounts in the Org Chart [${hiddenOrg}] or the Kanban team row [${hiddenKanban}]`)

  // a second tab keeps the board open while Settings changes in the first
  const other = await ctx.newPage()
  other.on('pageerror', (e) => errors.push(e.message))
  await toKanban(other)
  expect(noTest(await people.kanban(other)), 'second tab: Kanban open with the switch off')

  await page.bringToFront()
  await page.goto(BASE + '/settings')
  await openTile(page, 'testdata')
  const box = page.getByRole('checkbox', { name: 'Show test data' })
  await box.click()
  await page.waitForFunction(() => document.querySelector('input[aria-label="Show test data"]')?.checked)
  expect(ME.preferences.showTestData === true, 'switch on: saved to the profile')
  const shownOrg = await people.org(page)
  await toKanban(page)
  const shownKanban = await people.kanban(page)
  const shownLog = await people.log(page)
  expect(hasTest(shownOrg) && hasTest(shownKanban) && hasTest(shownLog), `switch on: test accounts in the Org Chart [${shownOrg}], Kanban team row [${shownKanban}] and Daily Log team panel`)

  // back to the second tab (as if returning from the phone or another window): it picks the setting up
  await other.bringToFront()
  await other.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await other.waitForFunction((names) => {
    const labels = [...document.querySelectorAll('[data-testid="kanban-team"] input[type="checkbox"]')].map((e) => e.getAttribute('aria-label'))
    return names.every((n) => labels.includes(n))
  }, TEST, { timeout: 5000 }).catch(() => {})
  const returned = await people.kanban(other)
  expect(hasTest(returned), `already-open tab shows them once you come back to it, without reloading [${returned}]`)

  expect(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''))
  await browser.close()
  console.log('testdata: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
