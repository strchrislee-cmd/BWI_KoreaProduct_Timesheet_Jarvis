// 2026-12-08: the date bar at the top of Work log (Daily Log · Daily Kanban · Weekly Result), Team and Projects:
// ‹ date › by day, a calendar button that opens the date picker, ‹ W50 › by week and Today, all shaped as buttons.
// REPORT=1 writes docs/test-reports/<date>-date-bar/ (see report.cjs).
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const TODAY = '2026-12-08'

const report = createReport({
  id: 'date-bar',
  title: '날짜 칸: ‹ 날짜 › · 달력 버튼 · ‹ W50 › · Today',
  suite: 'tests/e2e/datebar.e2e.cjs',
  request:
    'Weekly Result 에 보면, 맨 앞에 날짜가 있는 부분에 < 2026-12-08 > 로 날짜별로 이동하게 해주시고, 그옆에 달력 버튼을 누르면 날짜를 특정해서 이동할 수 있게 해주시고, < W50 > 으로 주별로 이동할 수 있게해주시고, Today 를 누르면 오늘로 이동할 수 있게 해주세요. 해당 UI 를 조금 더 버튼 스럽게 표현해주세요 클릭할 수 있게끔요',
  criteria: [
    '순서: ‹ 날짜 (요일) › · 달력 · ‹ W주 › · Today. 화살표 · 날짜 · 달력 · Today는 흰 바탕 · 테두리 · 그림자가 있는 28px 버튼.',
    '‹ › 날짜는 하루씩, ‹ › W는 한 주(7일)씩 옮기고 주 번호가 따라 바뀜. 주소(?date=)도 같이 바뀜.',
    '달력 버튼은 날짜 칸의 달력(브라우저 날짜 고르기)을 엶. 날짜 칸 안의 기본 달력 아이콘은 숨김(버튼이 따로 있으니).',
    'Today는 오늘로 가고, 오늘이면 흐리게 꺼짐.',
    '휴대폰(360 · 390px, 글꼴 3개 모두): 한 줄에 들어가고 가로로 넘치지 않음, 날짜도 잘리지 않음(요일 · 달력 버튼은 숨김, 날짜를 누르면 휴대폰 달력이 열림).',
    '(추가 요청 2026-12-08 "날짜 표현한 부분을 해당 칸에 가운데정렬 해주세요. Today 처럼요") 날짜 글자는 칸 가운데, 에이투지체 · Paperlogy · Freesentation 어느 글꼴에서도 잘리지 않음.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900 (휴대폰 360 · 390×844), 시계 ${TODAY} 10:00 고정, 데모 모드`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.clock.setFixedTime(new Date(`${TODAY}T10:00:00`))

  const field = () => page.getByLabel('Date', { exact: true })
  const bar = () => field().locator('..')
  const week = () => page.getByTestId('date-week')
  const at = async (date) => {
    await page.waitForFunction((d) => document.querySelector('input[aria-label="Date"]')?.value === d, date)
    return { value: await field().inputValue(), week: (await week().innerText()).trim(), url: new URL(page.url()).searchParams.get('date') }
  }

  await page.goto(BASE + `/work/weekly?date=${TODAY}`)
  await field().waitFor()
  await page.waitForTimeout(300)

  // ── 1: order and button look ────────────────────────────────────────────────
  const names = ['Previous day', 'Date', 'Next day', 'Open calendar', 'Previous week', 'Next week', 'Go to today']
  const parts = await bar().evaluate((el, names) => {
    const kids = [...el.children]
    const of = (label) => kids.find((k) => k.getAttribute('aria-label') === label)
    return names.map((n) => {
      const k = of(n)
      const cs = getComputedStyle(k)
      return { n, i: kids.indexOf(k), left: Math.round(k.getBoundingClientRect().left), h: Math.round(k.getBoundingClientRect().height), white: /^(rgba\(255, 255, 255|oklab\(0\.99)/.test(cs.backgroundColor), border: cs.borderTopWidth, shadow: cs.boxShadow !== 'none' }
    })
  }, names)
  const weekLeft = Math.round((await week().boundingBox()).x)
  const ordered = parts.every((p, i) => i === 0 || p.left > parts[i - 1].left) && weekLeft > parts[4].left && weekLeft < parts[5].left
  const buttony = parts.filter((p) => p.n !== 'Go to today').every((p) => p.h === 28 && p.border === '1px' && p.shadow && p.white)
  const c1 = report.check({
    name: '순서 ‹ 날짜 › · 달력 · ‹ W › · Today, 버튼 모양',
    expected: '왼쪽부터 이전 날 · 날짜 · 다음 날 · 달력 · 이전 주 · W50 · 다음 주 · Today, 모두 28px · 테두리 1px · 그림자 · 흰 바탕',
    actual: parts.map((p) => `${p.n}@${p.left}(${p.h}px ${p.border}${p.shadow ? ' 그림자' : ''}${p.white ? ' 흰' : ''})`).join(' · ') + ` · W@${weekLeft}`,
    how: '날짜 칸 부모의 자식들 left 오름차순 + getComputedStyle',
    pass: ordered && buttony,
  })
  // getComputedStyle does not read this pseudo-element: check the field has the class and the rule is loaded
  const icon = await field().evaluate((el) => {
    const own = (s) => { try { return [...s.cssRules] } catch { return [] } } // other sites' sheets cannot be read
    const rules = [...document.styleSheets].flatMap(own).filter((r) => r.selectorText === '.date-field::-webkit-calendar-picker-indicator')
    return { cls: el.classList.contains('date-field'), display: rules.map((r) => r.style.display).join(',') }
  })
  report.check({ name: '날짜 칸 안의 기본 달력 아이콘은 숨김', expected: '날짜 칸에 date-field · 규칙 display: none', actual: `date-field=${icon.cls} · display: ${icon.display || '(규칙 없음)'}`, how: '.date-field::-webkit-calendar-picker-indicator 규칙 + 클래스', pass: icon.cls && icon.display === 'none' })
  // the date sits in the browser's own inner part (no box to measure): read the gaps left and right of the dark
  // text pixels in a picture of the field
  const gaps = async () => {
    const png = (await field().screenshot()).toString('base64')
    return page.evaluate(async (png) => {
      const img = new Image()
      img.src = `data:image/png;base64,${png}`
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const g = c.getContext('2d')
      g.drawImage(img, 0, 0)
      const { data } = g.getImageData(0, 0, c.width, c.height)
      const ink = []
      for (let x = 0; x < c.width; x++) {
        for (let y = 0; y < c.height; y++) {
          const k = (y * c.width + x) * 4
          if (data[k] + data[k + 1] + data[k + 2] < 330) { ink.push(x); break } // the text, not the light border
        }
      }
      return { w: c.width, left: ink[0], right: c.width - 1 - ink[ink.length - 1] }
    }, png)
  }
  const fontWas = await page.evaluate(() => document.documentElement.dataset.font ?? '')
  const centred = []
  for (const font of ['a2z', 'paperlogy', 'freesentation']) {
    await page.evaluate(async (f) => {
      document.documentElement.dataset.font = f
      await document.fonts.ready
    }, font)
    await page.waitForTimeout(300)
    centred.push({ font, ...(await gaps()) })
  }
  await page.evaluate((f) => { if (f) document.documentElement.dataset.font = f; else delete document.documentElement.dataset.font }, fontWas)
  await page.waitForTimeout(200)
  const cCentre = report.check({
    name: '날짜는 칸 가운데(Today처럼), 어느 글꼴에서도 잘리지 않음',
    expected: '글꼴 3개 모두 글자 왼쪽 · 오른쪽 여백 차이 2px 이하, 양쪽 여백 4px 이상(잘리지 않음)',
    actual: centred.map((c) => `${c.font}: 칸 ${c.w}px · 왼쪽 ${c.left} / 오른쪽 ${c.right}`).join(' · '),
    how: '날짜 칸 캡처에서 어두운(글자) 픽셀의 왼쪽 · 오른쪽 끝까지 거리, data-font를 바꿔 가며',
    pass: centred.every((c) => Math.abs(c.left - c.right) <= 2 && c.left >= 4 && c.right >= 4),
  })
  await report.shot(page, { caption: '날짜 칸: ‹ 날짜 (요일) › · 달력 · ‹ W50 › · Today (오늘이라 꺼짐) — 날짜는 칸 가운데', marks: [{ target: bar(), n: c1, label: '날짜 칸' }, { target: field(), n: cCentre, label: '가운데' }] })

  // ── 2: by day and by week ───────────────────────────────────────────────────
  await page.getByRole('button', { name: 'Previous day' }).click()
  const d1 = await at('2026-12-07')
  await page.getByRole('button', { name: 'Next day' }).click()
  await page.getByRole('button', { name: 'Next day' }).click()
  const d2 = await at('2026-12-09')
  report.check({ name: '‹ › 날짜: 하루씩', expected: '12-08 → 12-07 → (다음 두 번) 12-09, 주소도 같이', actual: `${d1.value}(주소 ${d1.url}) → ${d2.value}(주소 ${d2.url})`, how: 'Previous day · Next day 누른 뒤 날짜 칸 값과 ?date=', pass: d1.value === '2026-12-07' && d1.url === d1.value && d2.value === '2026-12-09' && d2.url === d2.value })
  await page.getByRole('button', { name: 'Next week' }).click()
  const w1 = await at('2026-12-16')
  await page.getByRole('button', { name: 'Previous week' }).click()
  await page.getByRole('button', { name: 'Previous week' }).click()
  const w2 = await at('2026-12-02')
  const cWeek = report.check({ name: '‹ › W: 한 주씩, 주 번호가 따라 바뀜', expected: '12-09(W50) → 12-16(W51) → (이전 두 번) 12-02(W49)', actual: `${d2.value}(W50) → ${w1.value}(${w1.week}) → ${w2.value}(${w2.week})`, how: 'Next week · Previous week 누른 뒤 날짜 칸 값 · 주 표시', pass: w1.week === 'W51' && w2.week === 'W49' && w2.url === '2026-12-02' })
  await report.shot(page, { caption: '‹ W › 로 한 주씩: 12-02 (W49), Today가 켜짐', marks: [{ target: week(), n: cWeek, label: '주' }] })

  // ── 3: the calendar button opens the field's picker ─────────────────────────
  await page.evaluate(() => {
    window.__pickers = []
    const own = HTMLInputElement.prototype.showPicker
    HTMLInputElement.prototype.showPicker = function () {
      window.__pickers.push(this.getAttribute('aria-label'))
      try {
        own.call(this)
      } catch {
        /* headless: no picker to show */
      }
    }
  })
  await page.getByRole('button', { name: 'Open calendar' }).click()
  const opened = await page.evaluate(() => window.__pickers)
  await page.keyboard.press('Escape')
  await field().fill('2026-11-20')
  const picked = await at('2026-11-20')
  report.check({ name: '달력 버튼 → 날짜 고르기가 열리고, 고른 날짜로 이동', expected: "showPicker 1번(날짜 칸) · 고른 2026-11-20(W47)으로", actual: `showPicker ${JSON.stringify(opened)} · ${picked.value}(${picked.week}, 주소 ${picked.url})`, how: 'HTMLInputElement.showPicker 호출 기록 + 날짜 칸에 값 넣기', pass: opened.length === 1 && opened[0] === 'Date' && picked.week === 'W47' && picked.url === '2026-11-20' })

  // ── 4: Today ────────────────────────────────────────────────────────────────
  const today = page.getByRole('button', { name: 'Go to today' })
  const before = { disabled: await today.isDisabled(), color: await today.evaluate((el) => getComputedStyle(el).color) }
  await today.click()
  const t = await at(TODAY)
  const after = await today.isDisabled()
  report.check({ name: 'Today → 오늘, 오늘이면 꺼짐', expected: `다른 날엔 켜짐(파랑) → 누르면 ${TODAY}(W50) · 꺼짐`, actual: `켜짐=${!before.disabled}(${before.color}) → ${t.value}(${t.week}) · 꺼짐=${after}`, how: 'Go to today 버튼 disabled · 날짜 칸 값', pass: !before.disabled && t.value === TODAY && t.week === 'W50' && after })

  // the same bar on the other tabs (one header for Work log, Team and Projects)
  const other = []
  for (const path of ['/work', '/work/kanban', '/projects/gantt']) {
    await page.goto(BASE + `${path}?date=${TODAY}`)
    await field().waitFor()
    other.push(`${path}:${await page.getByRole('button', { name: 'Open calendar' }).count()}/${await page.getByRole('button', { name: 'Next week' }).count()}`)
  }
  report.check({ name: 'Daily Log · Daily Kanban · Gantt에도 같은 날짜 칸', expected: '세 화면 모두 달력 · 다음 주 버튼 1개씩', actual: other.join(' · '), how: '각 화면에서 버튼 수', pass: other.every((o) => o.endsWith(':1/1')) })

  // ── 5: phones ───────────────────────────────────────────────────────────────
  // 360px too (2026-12-08): the date box now fits its font, so check the narrowest common phone in every font
  const phones = []
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto(BASE + `/work/weekly?date=${TODAY}`)
    await field().waitFor()
    for (const font of ['a2z', 'paperlogy', 'freesentation']) {
      const phone = await bar().evaluate(async (el, font) => {
        const was = document.documentElement.dataset.font
        document.documentElement.dataset.font = font
        await document.fonts.ready
        await new Promise((r) => setTimeout(r, 200))
        const r = el.getBoundingClientRect()
        const shown = [...el.children].filter((k) => k.getBoundingClientRect().width > 0)
        const out = { left: Math.round(r.left), right: Math.round(r.right), last: Math.round(Math.max(...shown.map((k) => k.getBoundingClientRect().right))), tops: new Set(shown.map((k) => Math.round(k.getBoundingClientRect().top + k.getBoundingClientRect().height / 2))).size, page: document.documentElement.scrollWidth, vw: innerWidth, clipped: el.querySelector('input').scrollWidth > el.querySelector('input').clientWidth }
        document.documentElement.dataset.font = was
        return out
      }, font)
      phones.push({ width, font, ...phone })
    }
  }
  const hidden = { cal: await page.getByRole('button', { name: 'Open calendar' }).isVisible(), day: await page.getByTestId('date-weekday').isVisible() }
  const cPhone = report.check({
    name: '휴대폰(360 · 390px, 글꼴 3개): 한 줄, 넘치지 않음',
    expected: '버튼이 모두 한 줄 · 칸 안에서 끝남 · 칸이 화면 안 · 날짜 안 잘림 · 390px에서 페이지 가로 넘침 없음 · 요일과 달력 버튼은 숨김',
    actual: phones.map((p) => `${p.width}px ${p.font}: 칸 ${p.left}–${p.right}, 끝 ${p.last}, 줄 ${p.tops}, 페이지 ${p.page}/${p.vw}${p.clipped ? ', 잘림' : ''}`).join(' · ') + ` · 달력 보임=${hidden.cal} · 요일 보임=${hidden.day}`,
    how: '날짜 칸 자식들의 위치 · scrollWidth (글꼴은 data-font로 바꿔 잼)',
    // the whole page only at 390: at 360 the Weekly Result Export row is wider than the screen (not the date bar)
    pass: phones.every((p) => p.last <= p.right && p.right <= p.vw && p.tops === 1 && (p.width !== 390 || p.page <= p.vw) && !p.clipped) && !hidden.cal && !hidden.day,
  })
  await report.shot(page, { caption: '휴대폰: ‹ 날짜 › · ‹ W50 › · Today 한 줄', marks: [{ target: bar(), n: cPhone, label: '휴대폰' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('datebar: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
