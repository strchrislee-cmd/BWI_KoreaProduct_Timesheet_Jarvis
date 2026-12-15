// 2026-12-02: Home 휴가 — how long (whole days in weekdays, 반차 in hours), the person as a coloured block (나-설정이름
// for yourself), the reason for everyone; Parental leave · Gemba walk as leave kinds. And Home's title line: the date
// and time now in Melbourne · Korea · North Carolina, kept per person. Demo mode, made-up names.
// REPORT=1 writes docs/test-reports/<date>-leave-clock/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-02'
const NOW = `${DAY}T10:40:00`
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'leave-clock',
  title: 'Home 휴가(일수 · 사람 색 블록 · 사유 · Parental leave · Gemba walk) · Home 시계(멜버른 · 한국 · 노스캐롤라이나)',
  suite: 'tests/e2e/leaveclock.e2e.cjs',
  request:
    '휴가에 표시되는 정보: 1) 날짜 옆에 며칠 떠나는지, 반차는 시간 단위 2) 담당자를 색상 있는 카드처럼 블록으로, 본인은 나-설정이름 3) 사유를 모두에게 4) Parental leave, 옵션에 Gemba walk 추가. 5) Home 글자와 비슷한 높이로 가운데에 현재 날짜와 시간, 작은 버튼으로 호주 멜버른 · 한국 · 미국 노스캐롤라이나 시간 바꾸기. (결정) 이미 적힌 사유도 모두 공개.',
  criteria: [
    '휴가 줄: 날짜 · 일수(평일만 → 2026-12-04부터 주말 포함 모든 날, 하루 8시간 미만은 시간) · 사람 블록(그 사람 색, 나는 내 이름 — 2026-12-04부터 "나-" 없이) · 사유 · 종류.',
    'Leave 신청의 종류에 Parental leave · Gemba walk, 사유 칸 안내는 "모두에게 보입니다". Gemba walk로 신청하면 Home에 그대로.',
    'Home 제목 줄 가운데 날짜 · 시간(기본 한국), 멜버른 · 노스캐롤라이나 버튼으로 바뀌고 새로 고쳐도 유지.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 수 10:40, 브라우저 시간대 그대로), 데모 모드(나는 L2) + 데모 팀원(가상 이름)`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const press = async (locator) => {
    await page.mouse.move(700, 10)
    await locator.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(300)
    await locator.click()
  }

  await page.clock.setFixedTime(new Date(NOW))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  const s0 = await state()
  const me = s0.profiles.find((p) => p.id === 'demo-admin')
  const jia = s0.profiles.find((p) => p.name === '서지아')
  await page.evaluate(
    ([key, jiaId]) => {
      const s = JSON.parse(localStorage.getItem(key))
      s.leaves.push({ id: 'lv-me', user_id: 'demo-admin', leave_type: 'annual', start_date: '2026-12-08', end_date: '2027-01-07', hours_per_day: 8, note: '가족 여행' })
      s.leaves.push({ id: 'lv-jia', user_id: jiaId, leave_type: 'half_am', start_date: '2026-12-03', end_date: '2026-12-03', hours_per_day: 4, note: '병원 진료' })
      s.profiles.find((p) => p.id === 'demo-admin').preferences.leaveTeam = [jiaId]
      // 2026-12-04: an admin's leave is not shown (admins are not on the team), so "me" is L2 here
      s.profiles.find((p) => p.id === 'demo-admin').role = 'l2'
      localStorage.setItem(key, JSON.stringify(s))
    },
    [STORE, jia.id],
  )

  // ── 1. the 휴가 widget ──
  await page.goto(BASE + '/')
  await page.getByTestId('home-grid').waitFor()
  const leaveRow = (id) => page.locator(`[data-testid="leave-row"][data-person="${id}"]`)
  await leaveRow('demo-admin').first().waitFor()
  const rowText = async (id) => (await leaveRow(id).first().innerText()).replace(/\s+/g, ' ').trim()
  const mine = await rowText('demo-admin')
  const theirs = await rowText(jia.id)
  const chipMe = leaveRow('demo-admin').first().getByTestId('leave-person')
  const chipBg = await chipMe.evaluate((e) => getComputedStyle(e).backgroundColor)
  const c1 = report.check({
    name: '휴가 줄: 날짜 · 일수(주말 포함, 반차는 시간) · 사람 블록(내 이름, 나- 없이) · 사유 · 종류',
    // since 2026-12-02 an item card: reason · D-n / person · kind · dates · length
    expected: `내 줄 '가족 여행 6일 후 시작 ${me.name} Annual leave 12/08–01/07 · 31일', 서지아 줄 '병원 진료 내일 시작 서지아 Half-day AM 12/03 · 4시간', 사람 블록에 색 있음`,
    actual: `내 줄 '${mine}', 서지아 줄 '${theirs}', 블록 배경 ${chipBg}`,
    how: 'leave-row 글자, leave-length · leave-person · leave-note, 블록 background-color',
    pass:
      mine.startsWith('가족 여행 6일 후 시작') &&
      mine.includes(`6일 후 시작 ${me.name} Annual`) && !mine.includes('나-') &&
      mine.includes('Annual leave') &&
      mine.endsWith('12/08–01/07 · 31일') &&
      theirs.startsWith('병원 진료 내일 시작') &&
      theirs.includes('서지아') &&
      theirs.includes('Half-day AM') &&
      theirs.endsWith('12/03 · 4시간') &&
      chipBg !== 'rgba(0, 0, 0, 0)',
  })
  await report.shot(page, { caption: 'Home 휴가: 일수 · 사람 색 블록 · 사유', marks: [{ target: page.locator('[data-widget="leave"]'), n: c1, label: '휴가' }] })

  // ── 2. Parental leave · Gemba walk; the reason is for everyone ──
  await page.goto(BASE + `/team/leave?date=${DAY}`)
  const typeSelect = page.locator('select').filter({ has: page.locator('option[value="gemba_walk"]') })
  await typeSelect.waitFor()
  // Request calendar is folded until opened (2026-12-07)
  await page.getByTestId('request-toggle').click()
  await page.waitForTimeout(400)
  const types = await typeSelect.locator('option').allInnerTexts()
  const notePlaceholder = await page.getByPlaceholder(/사유/).getAttribute('placeholder')
  await typeSelect.selectOption('gemba_walk')
  // the form's From · To (the first date box on the page is the page's own date)
  await page.getByLabel('From', { exact: true }).fill('2026-12-04')
  await page.getByLabel('To', { exact: true }).fill('2026-12-04')
  await page.getByPlaceholder(/사유/).fill('2라인 점검')
  await page.getByRole('button', { name: 'Submit' }).click()
  await page.waitForTimeout(500)
  await page.goto(BASE + '/')
  await page.getByTestId('home-grid').waitFor()
  await page.waitForTimeout(500)
  const gemba = (await page.locator('[data-testid="leave-row"]', { hasText: 'Gemba walk' }).first().innerText()).replace(/\s+/g, ' ').trim()
  report.check({
    name: 'Leave 신청 종류에 Parental leave · Gemba walk, 사유는 모두에게 — Gemba walk로 신청하면 Home에 그대로',
    expected: "종류에 'Parental leave' · 'Gemba walk', 사유 칸 '… 모두에게 보입니다', Home 줄 '2라인 점검 2일 후 시작 (내 이름) Gemba walk 12/04 · 1일'",
    actual: `종류 [${types.join(', ')}], 사유 칸 '${notePlaceholder}', Home 줄 '${gemba}'`,
    how: 'Team → Leave 종류 select · 사유 placeholder, Gemba walk 신청 → Home leave-row',
    pass: types.includes('Parental leave') && types.includes('Gemba walk') && /모두에게/.test(notePlaceholder ?? '') && gemba.startsWith('2라인 점검 2일 후 시작') && gemba.includes('Gemba walk') && gemba.endsWith('12/04 · 1일'),
  })

  // ── 3. the clock ──
  const expect = (zone) => {
    const now = new Date(NOW)
    const parts = new Intl.DateTimeFormat('ko-KR', { timeZone: zone, month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now)
    const get = (t) => parts.find((p) => p.type === t)?.value ?? ''
    return `${get('hour')}:${get('minute')} ${get('month')}월 ${get('day')}일 (${get('weekday')})`
  }
  const clock = page.getByTestId('home-clock')
  const read = async () => `${await clock.getByTestId('home-clock-time').innerText()} ${await clock.getByTestId('home-clock-date').innerText()}`
  const korea = await read()
  const titleBox = await page.locator('main h1').first().boundingBox()
  const clockBox = await clock.boundingBox()
  const mainBox = await page.locator('main').first().boundingBox()
  const centered = Math.abs(clockBox.x + clockBox.width / 2 - (mainBox.x + mainBox.width / 2)) < 40
  const sameLine = Math.abs(clockBox.y + clockBox.height / 2 - (titleBox.y + titleBox.height / 2)) < 20
  await press(clock.getByRole('button', { name: '멜버른' }))
  await page.waitForTimeout(400)
  const melbourne = await read()
  const c3 = report.check({
    name: 'Home 제목 줄 가운데에 날짜 · 시간(기본 한국), 멜버른 버튼 → 멜버른 시간',
    expected: `한국 '${expect('Asia/Seoul')}', 멜버른 '${expect('Australia/Melbourne')}', 제목과 같은 줄 · 가운데`,
    actual: `한국 '${korea}', 멜버른 '${melbourne}', 같은 줄 ${sameLine}, 가운데 ${centered}`,
    how: 'home-clock 글자, Clock time zone 버튼, 제목 h1 · main과 위치 비교',
    pass: korea === expect('Asia/Seoul') && melbourne === expect('Australia/Melbourne') && sameLine && centered,
  })
  await report.shot(page, { caption: 'Home 제목 줄 가운데 시계: 멜버른 · 한국 · 노스캐롤라이나', marks: [{ target: clock, n: c3, label: '시계' }] })
  await press(clock.getByRole('button', { name: '노스캐롤라이나' }))
  await page.waitForTimeout(500)
  await page.reload()
  await page.getByTestId('home-clock').waitFor()
  const kept = await page.getByTestId('home-clock').getAttribute('data-zone')
  const nc = await read()
  report.check({
    name: '노스캐롤라이나로 바꾸면 새로 고쳐도 그대로(내 설정)',
    expected: `data-zone=America/New_York, '${expect('America/New_York')}', 설정 homeClockZone 같음`,
    actual: `data-zone=${kept}, '${nc}', 설정 ${(await state()).profiles.find((p) => p.id === 'demo-admin').preferences.homeClockZone}`,
    how: '노스캐롤라이나 → 새로 고침, profiles.preferences.homeClockZone',
    pass: kept === 'America/New_York' && nc === expect('America/New_York') && (await state()).profiles.find((p) => p.id === 'demo-admin').preferences.homeClockZone === 'America/New_York',
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('leaveclock: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
