// 2026-12-08: Team → Calendar shows 대한민국 공휴일 (domain/holidays): the day number in red, the name beside it, the
// cell shaded like the weekend. REPORT=1 writes docs/test-reports/<date>-holidays/ (see report.cjs).
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-08'

const report = createReport({
  id: 'holidays',
  title: 'Calendar에 대한민국 공휴일',
  suite: 'tests/e2e/holidays.e2e.cjs',
  request: 'Calendar 에, 대한민국 공휴일을 표기해주세요. 크리스마스나 이런것들이 표시가 안되어있어서 좀 답답하네요',
  criteria: [
    'Team → Calendar의 달력에 공휴일 이름이 보임(크리스마스, 신정, 설날 · 추석 연휴, 대체공휴일, 선거일 등).',
    '공휴일은 날짜 숫자가 일요일처럼 빨강이고, 칸은 주말처럼 옅은 회색(쉬는 날이 한눈에).',
    '공휴일이 아닌 날은 그대로. 휴대폰 화면에서도 가로로 넘치지 않음(긴 이름은 … 로 자르고 마우스를 올리면 전체).',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900 · 390×844, 시계 ${DAY} 10:10 고정, 데모 모드`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.clock.setFixedTime(new Date(`${DAY}T10:10:00`))

  const day = (d) => page.locator(`[data-day="${d}"]`)
  const look = (d) =>
    day(d).evaluate((el) => ({
      holiday: el.dataset.holiday ?? '',
      name: el.querySelector('[data-testid="holiday-name"]')?.textContent ?? '',
      color: getComputedStyle(el.firstElementChild).color,
      bg: getComputedStyle(el).backgroundColor,
    }))
  const open = async (date) => {
    await page.goto(BASE + `/team/calendar?date=${date}`)
    await page.getByTestId('month-grid').waitFor()
  }

  // ── 1: December 2026 — 크리스마스 ──────────────────────────────────────────────
  await open(DAY)
  const xmas = await look('2026-12-25')
  const eve = await look('2026-12-24')
  const sun = await look('2026-12-27')
  const names = await page.getByTestId('holiday-name').allInnerTexts()
  const c1 = report.check({
    name: '2026년 12월: 25일 크리스마스 — 빨간 숫자 · 이름 · 주말 같은 칸',
    expected: "25일 '크리스마스', 숫자 색 = 일요일(27일) 색, 칸 색 = 일요일 칸 색 / 24일은 평일 그대로 / 달력 칸의 공휴일 이름 [크리스마스, 신정(다음 달 1일, 흐리게)]",
    actual: `25일 '${xmas.name}' ${xmas.color} · ${xmas.bg} / 27일 ${sun.color} · ${sun.bg} / 24일 '${eve.holiday}' ${eve.color} · ${eve.bg} / [${names}]`,
    how: 'data-day 칸의 data-holiday · holiday-name 글자 · 숫자 color · 칸 backgroundColor',
    pass: xmas.name === '크리스마스' && xmas.color === sun.color && xmas.bg === sun.bg && eve.holiday === '' && eve.color !== sun.color && eve.bg !== sun.bg && names.join() === '크리스마스,신정',
  })
  await report.shot(page, { caption: 'Calendar 2026년 12월: 25일 크리스마스', marks: [{ target: day('2026-12-25'), n: c1, label: '크리스마스' }] })

  // ── 2: February 2027 — 설날 연휴 + 대체공휴일, Saturday turns red ─────────────────
  await open('2027-02-08')
  const feb = await page.locator('[data-holiday]').evaluateAll((els) => els.filter((e) => e.dataset.day.startsWith('2027-02')).map((e) => `${e.dataset.day.slice(8)} ${e.dataset.holiday}`))
  const sat = await look('2027-02-06')
  const sunFeb = await look('2027-02-07')
  const c2 = report.check({
    name: '2027년 2월: 설날 연휴 3일 + 대체공휴일, 토요일(6일)도 빨강',
    expected: '[06 설날 전날, 07 설날, 08 설날 다음 날, 09 대체공휴일(설날)] · 6일(토) 숫자 = 7일(일) 숫자 색',
    actual: `[${feb.join(', ')}] · 6일 ${sat.color} / 7일 ${sunFeb.color}`,
    how: 'data-holiday가 있는 2월 칸, 숫자 color',
    pass: feb.join() === '06 설날 전날,07 설날,08 설날 다음 날,09 대체공휴일(설날)' && sat.color === sunFeb.color,
  })
  await report.shot(page, { caption: 'Calendar 2027년 2월: 설날 연휴와 대체공휴일', marks: [{ target: day('2027-02-09'), n: c2, label: '대체공휴일' }] })

  // ── 3: other months — 신정 · 추석 · 개천절/한글날 · 선거일 ────────────────────────
  const monthNames = async (date) => {
    await open(date)
    return page.locator('[data-holiday]').evaluateAll((els, m) => els.filter((e) => e.dataset.day.startsWith(m)).map((e) => `${e.dataset.day.slice(5)} ${e.dataset.holiday}`), date.slice(0, 7))
  }
  const jan = await monthNames('2027-01-04')
  const sep = await monthNames('2026-09-01')
  const oct = await monthNames('2026-10-01')
  const jun = await monthNames('2026-06-01')
  report.check({
    name: '신정 · 추석 · 개천절 · 한글날 · 지방선거',
    expected: '2027-01 [01-01 신정] / 2026-09 [09-24 추석 전날, 09-25 추석, 09-26 추석 다음 날] / 2026-10 [10-03 개천절, 10-05 대체공휴일(개천절), 10-09 한글날] / 2026-06 [06-03 전국동시지방선거, 06-06 현충일]',
    actual: `[${jan}] / [${sep}] / [${oct}] / [${jun}]`,
    how: '그 달의 data-holiday 칸',
    pass:
      jan.join() === '01-01 신정' &&
      sep.join() === '09-24 추석 전날,09-25 추석,09-26 추석 다음 날' &&
      oct.join() === '10-03 개천절,10-05 대체공휴일(개천절),10-09 한글날' &&
      jun.join() === '06-03 전국동시지방선거,06-06 현충일',
  })

  // ── 4: phone ─────────────────────────────────────────────────────────────────
  await page.setViewportSize({ width: 390, height: 844 })
  await open('2026-10-01')
  const phone = await page.evaluate(() => {
    const cell = document.querySelector('[data-day="2026-10-05"]')
    const name = cell.querySelector('[data-testid="holiday-name"]')
    return { over: document.documentElement.scrollWidth - innerWidth, cut: name.scrollWidth > name.clientWidth, inside: name.getBoundingClientRect().right <= cell.getBoundingClientRect().right + 0.5, title: name.title }
  })
  const c4 = report.check({
    name: '휴대폰(390px): 가로 넘침 없음, 긴 이름은 칸 안에서 잘림(마우스를 올리면 전체)',
    expected: "넘침 0px · 10월 5일 이름 잘림 · 칸 안 · title '대체공휴일(개천절)'",
    actual: `넘침 ${phone.over}px · 잘림 ${phone.cut} · 칸 안 ${phone.inside} · title '${phone.title}'`,
    how: 'scrollWidth − innerWidth, holiday-name scrollWidth > clientWidth, 위치, title',
    pass: phone.over <= 0 && phone.cut && phone.inside && phone.title === '대체공휴일(개천절)',
  })
  await report.shot(page, { caption: '휴대폰 2026년 10월', marks: [{ target: day('2026-10-05'), n: c4, label: '잘림' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('holidays: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
