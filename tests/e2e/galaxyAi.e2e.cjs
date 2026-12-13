// 2026-12-13: 관리 → Galaxy AI (DB 0044 · 0045). The admin turns the night job on (02:30: AI tags on new or changed
// moments, moment texts into the project wiki) and sets the monthly cost limit (default US$10); the card shows this
// month's cost and requests and what the last night did. Demo mode (no server: nothing has run) and the Supabase
// build against a fake Supabase (page.route) with a night already recorded.
// REPORT=1 writes docs/test-reports/<date>-galaxy-ai/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const DEMO = process.env.DEMO || 'http://localhost:4173'
const MOCK = process.env.BASE || 'http://localhost:4174'
const SB = 'https://mock.supabase.test'

const report = createReport({
  id: 'galaxy-ai',
  title: '관리 → Galaxy AI: 켜기 · 한 달 한도 · 이번 달 비용 · 지난 밤',
  suite: 'tests/e2e/galaxyAi.e2e.cjs',
  request: 'B로 해볼까요? 한달 총 10$ 로 해봅시다. 모멘트 기능과 위키 기능을 만듭시다. (계획) 관리자가 Galaxy AI를 켜고 한 달 비용 한도를 정합니다. 처음에는 꺼져 있습니다. 켜기 전에는 데이터를 보내지 않습니다. 넘으면 새 작업을 시작하지 않습니다.',
  criteria: [
    '관리 화면에 Galaxy AI 칸: 처음에는 꺼져 있고 한 달 한도는 US$10.',
    '켜기와 한도를 저장하면 다시 열어도 그대로. 한도는 0~100.',
    '이번 달(한국 시간 1일부터) 비용 · AI 요청 수 · 모멘트 수, 지난 밤에 한 일(태그 · 위키 파일 · 멈춘 까닭 · 오류)이 보임. 기록이 없으면 "아직 실행 기록이 없습니다."',
    '기존 AI 정리 칸의 "설정 저장"과 따로 저장됨.',
  ],
})

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const now = Math.floor(Date.now() / 1000)
const USER = { id: 'u-admin', aud: 'authenticated', role: 'authenticated', email: 'boss@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-11-01T00:00:00Z' }
const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', aud: 'authenticated', exp: now + 3600, iat: now, email: USER.email })}.sig`
const PROFILE = {
  id: USER.id, email: USER.email, name: 'Boss', engineer_code: 'B1', role: 'admin', can_export: true, timezone: 'Asia/Seoul',
  work_start: '09:00', work_end: '18:00', lunch_start: '12:00', lunch_end: '13:00', daily_target_hours: 8, template_style: 'simple', preferences: {},
}
const monthStart = new Date(`${new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 7)}-01T00:00:00+09:00`)
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString()
const RUNS = [
  { id: 3, kind: 'night', group_project_id: null, model: null, moments: 0, input_tokens: 0, output_tokens: 0, cost_usd: 0, summary: { projects: 1, tagged: 6, written: 3, deleted: 1, stopped: null, errors: [], month_usd: 0.0123 }, created_at: ago(60) },
  { id: 2, kind: 'tags', group_project_id: 'p1', model: 'm', moments: 6, input_tokens: 9000, output_tokens: 600, cost_usd: '0.001200', summary: {}, created_at: ago(61) },
  { id: 1, kind: 'tags', group_project_id: 'p1', model: 'm', moments: 25, input_tokens: 90000, output_tokens: 6000, cost_usd: '0.011100', summary: {}, created_at: ago(24 * 60) },
  // the month before: not counted
  { id: 0, kind: 'tags', group_project_id: 'p1', model: 'm', moments: 4, input_tokens: 1, output_tokens: 1, cost_usd: '5', summary: {}, created_at: new Date(monthStart.getTime() - 60_000).toISOString() },
]

;(async () => {
  const browser = await chromium.launch()
  const errors = []

  // ── Demo: off at first, US$10; save, open again ──
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  page.on('pageerror', (e) => errors.push(e.message))
  report.env(`Chromium ${browser.version()}`, '1440×1000, 데모 모드(밤 작업 없음) + Supabase 빌드(가짜 Supabase)')
  await page.goto(DEMO + '/admin')
  const card = page.getByTestId('admin-galaxy-ai')
  await card.waitFor()
  const enabled0 = await page.getByLabel('Enable Galaxy AI').isChecked()
  const limit0 = await page.getByLabel('Galaxy AI monthly limit (US$)').inputValue()
  const month0 = (await page.getByTestId('galaxy-ai-month').innerText()).trim()
  const night0 = (await page.getByTestId('galaxy-ai-night').innerText()).trim()
  const c1 = report.check({
    name: '처음에는 꺼져 있고 한 달 한도는 US$10, 기록 없음',
    expected: '켜기 안 됨 · 한도 10 · "US$0.0000 / 10 · AI 요청 0회 · 모멘트 0개" · "아직 실행 기록이 없습니다."',
    actual: `켜기 ${enabled0} · 한도 ${limit0} · "${month0}" · "${night0}"`,
    how: 'Enable Galaxy AI 체크 · 한도 칸 값 · galaxy-ai-month · galaxy-ai-night',
    pass: !enabled0 && limit0 === '10' && month0 === 'US$0.0000 / 10 · AI 요청 0회 · 모멘트 0개' && night0 === '아직 실행 기록이 없습니다.',
  })
  await report.shot(page, { caption: '관리 → Galaxy AI (데모, 처음)', marks: [{ target: card, n: c1, label: 'Galaxy AI' }] })

  await page.getByLabel('Enable Galaxy AI').check()
  await page.getByLabel('Galaxy AI monthly limit (US$)').fill('250')
  const clamped = await page.getByLabel('Galaxy AI monthly limit (US$)').inputValue()
  await page.getByLabel('Galaxy AI monthly limit (US$)').fill('25')
  await page.getByRole('button', { name: 'Galaxy AI 저장' }).click()
  await card.getByRole('status').waitFor()
  const saved = (await card.getByRole('status').innerText()).trim()
  await page.reload()
  await card.waitFor()
  const org = await page.evaluate(() => JSON.parse(localStorage.getItem('timecrumbs-demo-v1')).org)
  const enabled1 = await page.getByLabel('Enable Galaxy AI').isChecked()
  const limit1 = await page.getByLabel('Galaxy AI monthly limit (US$)').inputValue()
  const aiOff = !(await page.getByLabel('Enable AI cleanup').isChecked())
  report.check({
    name: '켜기와 한도를 저장하면 다시 열어도 그대로 (한도는 100까지), AI 정리 설정은 그대로',
    expected: '250 → 100, "Galaxy AI 설정을 저장했습니다", 다시 열면 켜짐 · 25, 저장 값 galaxy_ai_enabled true · 25, AI 정리는 꺼진 채',
    actual: `250 → ${clamped}, "${saved}", 다시 열면 ${enabled1} · ${limit1}, 저장 값 ${org.galaxy_ai_enabled} · ${org.galaxy_ai_monthly_usd}, AI 정리 꺼짐 ${aiOff}`,
    how: '한도 칸 값, role=status, 새로 고침 뒤 체크 · 값, localStorage org',
    pass: clamped === '100' && saved === 'Galaxy AI 설정을 저장했습니다' && enabled1 && limit1 === '25' && org.galaxy_ai_enabled === true && org.galaxy_ai_monthly_usd === 25 && aiOff,
  })
  await page.close()

  // ── Supabase build: a night already ran ──
  const mock = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  mock.on('pageerror', (e) => errors.push(e.message))
  const patches = []
  let runsQuery = ''
  await mock.route(SB + '/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (url.pathname === '/auth/v1/token') return json(200, { access_token: JWT, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r1', user: USER })
    if (url.pathname === '/auth/v1/user') return json(200, USER)
    if (url.pathname.startsWith('/rest/v1/')) {
      const table = url.pathname.slice('/rest/v1/'.length)
      const single = (req.headers()['accept'] || '').includes('vnd.pgrst.object')
      if (table === 'profiles') return json(200, single ? PROFILE : [PROFILE])
      if (table === 'org_settings') {
        if (req.method() === 'PATCH') {
          patches.push(req.postDataJSON())
          return json(200, [])
        }
        const s = { ai_enabled: false, ai_model: 'm', ai_daily_limit: 10, chip_chars: 8, galaxy_ai_enabled: true, galaxy_ai_monthly_usd: 10 }
        return json(200, single ? s : [s])
      }
      if (table === 'galaxy_ai_runs') {
        runsQuery = url.search
        const since = decodeURIComponent(url.searchParams.get('created_at') || '').replace(/^gte\./, '')
        return json(200, RUNS.filter((r) => r.created_at >= since))
      }
      return json(200, single ? null : [])
    }
    return json(404, { msg: 'not mocked: ' + url.pathname })
  })
  await mock.goto(MOCK + '/')
  await mock.getByLabel('Work e-mail').fill(USER.email)
  await mock.getByLabel('Password').fill('right-pass-1')
  await mock.getByRole('button', { name: 'Sign in', exact: true }).click()
  await mock.getByRole('link', { name: 'Settings' }).first().waitFor()
  await mock.goto(MOCK + '/admin')
  const mcard = mock.getByTestId('admin-galaxy-ai')
  await mcard.waitFor()
  await mock.getByTestId('galaxy-ai-night').getByText('위키 파일').waitFor()
  const month1 = (await mock.getByTestId('galaxy-ai-month').innerText()).trim()
  const night1 = (await mock.getByTestId('galaxy-ai-night').innerText()).trim()
  const c3 = report.check({
    name: '이번 달(한국 시간 1일부터) 비용 · 요청 · 모멘트, 지난 밤에 한 일',
    expected: '"US$0.0123 / 10 · AI 요청 2회 · 모멘트 31개" (지난달 US$5 빼고), 지난 밤 "… · 모멘트 6개 태그 · 위키 파일 3개 씀 · 1개 지움", 켜짐',
    actual: `"${month1}", "${night1}", 켜짐 ${await mock.getByLabel('Enable Galaxy AI').isChecked()}, 조회 ${decodeURIComponent(runsQuery).slice(0, 60)}…`,
    how: 'galaxy_ai_runs (가짜 Supabase) → galaxy-ai-month · galaxy-ai-night',
    pass: month1 === 'US$0.0123 / 10 · AI 요청 2회 · 모멘트 31개' && /^\d{2}-\d{2} \d{2}:\d{2} · 모멘트 6개 태그 · 위키 파일 3개 씀 · 1개 지움$/.test(night1) && (await mock.getByLabel('Enable Galaxy AI').isChecked()),
  })
  await report.shot(mock, { caption: '관리 → Galaxy AI (Supabase, 지난 밤 기록)', marks: [{ target: mcard, n: c3, label: '이번 달 · 지난 밤' }] })

  await mock.getByLabel('Galaxy AI monthly limit (US$)').fill('8')
  await mock.getByRole('button', { name: 'Galaxy AI 저장' }).click()
  await mcard.getByRole('status').waitFor()
  report.check({
    name: 'Galaxy AI 저장은 Galaxy AI 두 값만 보냄 (AI 정리 칸의 "설정 저장"과 따로)',
    expected: 'PATCH org_settings 1번, 본문 {"galaxy_ai_enabled":true,"galaxy_ai_monthly_usd":8}',
    actual: `PATCH ${patches.length}번, 본문 ${JSON.stringify(patches[0])}`,
    how: '가짜 Supabase가 받은 PATCH 본문',
    pass: patches.length === 1 && JSON.stringify(patches[0]) === '{"galaxy_ai_enabled":true,"galaxy_ai_monthly_usd":8}',
  })
  await mock.close()

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('galaxyAi: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
