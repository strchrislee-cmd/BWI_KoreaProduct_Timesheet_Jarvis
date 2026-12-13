// 2026-12-14: one font for everyone — 에이투지체 (A2Z), nine weights from Thin (100) to Black (900). Settings has
// no font picker any more (2026-12-08 had seven). REPORT=1 writes docs/test-reports/<date>-fonts/ (see report.cjs).
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-08'

const report = createReport({
  id: 'fonts',
  title: '글꼴: 에이투지체 하나로 고정 · Thin ~ Black 굵기',
  suite: 'tests/e2e/fonts.e2e.cjs',
  request: '전체 프로젝트에서, 이제는 글꼴을 선택할 수 없도록 수정해주시고 기본 글꼴을 에이투지체 로 고정해주세요. 에이투지체 를 추가했을때 분명 thin 부터 bold 까지 다양한 글꼴을 추가하였습니다. 글꼴을 다양하게 시스템에 녹여주세요.',
  criteria: [
    '앱 전체 글자가 에이투지체. 예전에 다른 글꼴을 골라 둔 계정도 에이투지체.',
    'Settings에 글꼴 고르기가 없음.',
    '에이투지체 9개 굵기(100 ~ 900)가 선언되고, 화면이 쓰는 굵기만 내려받음. 다른 글꼴 파일은 없음.',
    '굵기를 화면에 나눠 씀: 페이지 제목 900 · 카드 제목 700 · Home 시계 200 · Settings 타일 안내 300.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 시계 ${DAY} 10:10 고정, 데모 모드`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const fontFiles = []
  page.on('response', (r) => /\.woff2(\?|$)/.test(r.url()) && /A2Z|Paperlogy|Freesentation|bricolage|gowun|plex|nanum/i.test(r.url()) && fontFiles.push(`${r.url().split('/').pop().replace(/-[\w-]{8}\.woff2$/, '')}:${r.status()}`))
  await page.clock.setFixedTime(new Date(`${DAY}T10:10:00`))

  const bodyFont = () => page.evaluate(() => getComputedStyle(document.body).fontFamily)
  const ready = () => page.evaluate(() => document.fonts.ready.then(() => true))
  const loaded = (spec) => page.evaluate((s) => document.fonts.check(s), spec)
  const weightOf = (loc) => loc.first().evaluate((el) => `${getComputedStyle(el).fontWeight} ${getComputedStyle(el).fontFamily.split(',')[0].replace(/"/g, '')}`)

  // ── 1: the whole app reads in 에이투지체 ─────────────────────────────────────────
  await page.goto(BASE + `/work?date=${DAY}`)
  await page.getByTestId('grid-scroll').waitFor()
  await ready()
  const fam1 = await bodyFont()
  const declared = await page.evaluate(() => [...document.fonts].map((f) => `${f.family.replace(/"/g, '')} ${f.weight}`))
  const a2z = declared.filter((d) => d.startsWith('A2Z ')).map((d) => d.split(' ')[1])
  const others = declared.filter((d) => /Paperlogy|Freesentation|Bricolage|Gowun|Plex|Nanum/i.test(d))
  const a2zOk = (await loaded('400 16px A2Z')) && (await loaded('600 16px A2Z'))
  const firstFiles = [...new Set(fontFiles)]
  const c1 = report.check({
    name: '앱 글자는 에이투지체, 9개 굵기 선언, 쓰는 굵기만 내려받음',
    expected: 'body 글꼴 맨 앞 A2Z · A2Z 100–900 선언 9개 · 다른 글꼴 선언 0개 · 내려받은 파일은 A2Z만',
    actual: `body '${fam1.split(',')[0]}' · A2Z [${a2z.join(',')}] · 다른 글꼴 ${others.length}개 · 400/600 불러옴 ${a2zOk} · 내려받음 [${firstFiles}]`,
    how: 'getComputedStyle(body).fontFamily, document.fonts 목록, document.fonts.check, woff2 응답',
    pass:
      /^"?A2Z"?$/.test(fam1.split(',')[0].trim()) &&
      a2z.join() === '100,200,300,400,500,600,700,800,900' &&
      others.length === 0 &&
      a2zOk &&
      firstFiles.length > 0 &&
      firstFiles.every((f) => /^A2Z-\d00:200$/.test(f)),
  })
  await report.shot(page, { caption: 'Daily Log: 에이투지체', marks: [{ target: page.getByText('30-min Log').first(), n: c1, label: '에이투지체' }] })

  // ── 2: no font picker; a font chosen before is ignored ──────────────────────────
  await page.evaluate(() => {
    const st = JSON.parse(localStorage.getItem('timecrumbs-demo-v1'))
    st.profiles[0].preferences = { ...(st.profiles[0].preferences || {}), font: 'paperlogy' }
    localStorage.setItem('timecrumbs-demo-v1', JSON.stringify(st))
  })
  await page.goto(BASE + '/settings')
  await page.getByTestId('settings-tiles').waitFor()
  await page.getByTestId('settings-tile-ui-style').click()
  await page.getByRole('dialog', { name: '화면 스타일' }).waitFor()
  await ready()
  const picker = (await page.getByRole('radiogroup', { name: 'Font' }).count()) + (await page.getByText('글꼴', { exact: true }).count())
  const dataFont = await page.evaluate(() => document.documentElement.dataset.font ?? null)
  const fam2 = (await bodyFont()).split(',')[0]
  const c2 = report.check({
    name: 'Settings에 글꼴 고르기 없음, 예전에 Paperlogy를 고른 계정도 에이투지체',
    expected: "글꼴 고르기 0개 · html data-font 없음 · body A2Z",
    actual: `글꼴 고르기 ${picker}개 · data-font ${dataFont} · body ${fam2}`,
    how: "radiogroup 'Font' · '글꼴' 제목 수, html data-font, body fontFamily (저장된 preferences.font = 'paperlogy')",
    pass: picker === 0 && dataFont === null && /^"?A2Z"?$/.test(fam2),
  })
  await report.shot(page, { caption: 'Settings → 화면 스타일: 글꼴 고르기 없음', marks: [{ target: page.getByRole('dialog', { name: '화면 스타일' }), n: c2, label: '글꼴 칸 없음' }] })
  await page.getByRole('button', { name: 'Close', exact: true }).click()

  // ── 3: the weights in use ─────────────────────────────────────────────────────
  const title = await weightOf(page.locator('h1'))
  const tileTitle = await weightOf(page.getByTestId('settings-tile-profile').locator('span.font-display'))
  const tileHint = await weightOf(page.getByTestId('settings-tile-profile').getByText('눌러서 바꾸기'))
  // a weight is loaded only on a page that uses it, so each one is checked where it is used
  const used = [await loaded('900 16px A2Z'), await loaded('700 16px A2Z'), await loaded('300 16px A2Z')]
  await page.goto(BASE + '/')
  await page.getByTestId('home-grid').waitFor()
  await ready()
  const clock = await weightOf(page.getByTestId('home-clock-time'))
  await page.waitForTimeout(300)
  used.push(await loaded('200 16px A2Z'))
  const c3 = report.check({
    name: '굵기를 나눠 씀: 페이지 제목 900 · 타일 제목 700 · 타일 안내 300 · Home 시계 200',
    expected: '900 A2Z · 700 A2Z · 300 A2Z · 200 A2Z, 네 굵기 모두 불러옴(900 · 700 · 300은 Settings, 200은 Home에서)',
    actual: `${title} · ${tileTitle} · ${tileHint} · ${clock} · 불러옴 ${used}`,
    how: 'getComputedStyle(el).fontWeight / fontFamily, document.fonts.check',
    pass: title === '900 A2Z' && tileTitle === '700 A2Z' && tileHint === '300 A2Z' && clock === '200 A2Z' && used.every(Boolean),
  })
  await report.shot(page, { caption: 'Home: 제목 900 · 시계 200', marks: [{ target: page.getByTestId('home-clock'), n: c3, label: '200' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('fonts: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
