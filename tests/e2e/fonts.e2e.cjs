// 2026-12-08: three bundled fonts — 에이투지체 (A2Z, now everyone's default), Paperlogy, Freesentation — in Settings →
// 화면 스타일 → 글꼴, next to the old four. REPORT=1 writes docs/test-reports/<date>-fonts/ (see report.cjs).
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-08'

const report = createReport({
  id: 'fonts',
  title: '글꼴 3개 추가 (에이투지체 기본 · Paperlogy · Freesentation)',
  suite: 'tests/e2e/fonts.e2e.cjs',
  request: '폰트를 3가지 추가 했습니다. 해당 폰트를 우리 서비스에서 선택할 수 있도록 해주세요. 기본 디폴트 설정은 에이투지체로 해주세요. 다른 계정도 모두 동일하게 해주세요.',
  criteria: [
    'Settings → 화면 스타일 → 글꼴에 에이투지체 · Paperlogy · Freesentation이 추가되고, 각 보기는 그 글꼴로 미리 보임.',
    '글꼴을 고른 적 없는 계정은 에이투지체(기본). 앱 전체 글자가 에이투지체로 보이고, 굵기(보통 ~ 아주 굵게)도 그 글꼴로.',
    '다른 글꼴을 고르면 바로 바뀌고, 다시 열어도 그대로.',
    '글꼴 파일은 앱에 들어 있음(외부 주소 없이), 쓰는 굵기만 내려받음.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 시계 ${DAY} 10:10 고정, 데모 모드(새 계정)`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const fontFiles = []
  page.on('response', (r) => /\.woff2(\?|$)/.test(r.url()) && /A2Z|Paperlogy|Freesentation/.test(r.url()) && fontFiles.push(`${r.url().split('/').pop().replace(/-[\w-]{8}\.woff2$/, '')}:${r.status()}`))
  await page.clock.setFixedTime(new Date(`${DAY}T10:10:00`))

  const bodyFont = () => page.evaluate(() => getComputedStyle(document.body).fontFamily)
  const ready = () => page.evaluate(() => document.fonts.ready.then(() => true))
  const loaded = (spec) => page.evaluate((s) => document.fonts.check(s), spec)

  // ── 1: a new account reads in 에이투지체 ──────────────────────────────────────
  await page.goto(BASE + `/work?date=${DAY}`)
  await page.getByTestId('grid-scroll').waitFor()
  await ready()
  const fam1 = await bodyFont()
  const weights = await page.evaluate(() => [...document.fonts].filter((f) => /A2Z|Paperlogy|Freesentation/.test(f.family)).map((f) => `${f.family.replace(/"/g, '')} ${f.weight}`))
  const a2zOk = (await loaded('400 16px A2Z')) && (await loaded('600 16px A2Z'))
  const firstFiles = [...new Set(fontFiles)]
  const c1 = report.check({
    name: '새 계정: 앱 글자가 에이투지체, 쓰는 굵기만 내려받음',
    expected: "body 글꼴 맨 앞 A2Z · A2Z 400/600 불러옴 · 3 글꼴 × 5 굵기(400–800) 선언 · 내려받은 파일은 A2Z만",
    actual: `body '${fam1.split(',')[0]}' · 불러옴 ${a2zOk} · 선언 ${weights.length}개 · 내려받음 [${firstFiles}]`,
    how: 'getComputedStyle(body).fontFamily, document.fonts.check, document.fonts 목록, woff2 응답',
    pass: /^"?A2Z"?$/.test(fam1.split(',')[0].trim()) && a2zOk && weights.length === 15 && firstFiles.length > 0 && firstFiles.every((f) => /^A2Z-\d00:200$/.test(f)),
  })
  await report.shot(page, { caption: 'Daily Log: 기본 글꼴 에이투지체', marks: [{ target: page.getByText('30-min Log').first(), n: c1, label: '에이투지체' }] })

  // ── 2: the font list ─────────────────────────────────────────────────────────
  await page.goto(BASE + '/settings')
  const group = page.getByRole('radiogroup', { name: 'Font' })
  await group.waitFor()
  await group.scrollIntoViewIfNeeded()
  const options = await group.getByRole('radio').evaluateAll((els) => els.map((e) => `${e.getAttribute('aria-label')}${e.checked ? '✓' : ''}`))
  await ready()
  await page.waitForTimeout(800)
  const samples = await Promise.all(['a2z', 'paperlogy', 'freesentation'].map((v) => page.getByTestId(`font-sample-${v}`).evaluate((el) => getComputedStyle(el).fontFamily.split(',')[0])))
  const sampleLoaded = [await loaded('400 15px A2Z'), await loaded('400 15px Paperlogy'), await loaded('400 15px Freesentation')]
  const desc = (await group.locator('label').first().innerText()).replace(/\n/g, ' / ')
  const c2 = report.check({
    name: '글꼴 목록: 에이투지체(기본) 맨 앞 + Paperlogy · Freesentation, 보기는 각자 글꼴',
    expected: '[에이투지체✓, Pretendard, Paperlogy, Freesentation, IBM Plex Sans KR, 고운돋움, 나눔명조] · 보기 A2Z / Paperlogy / Freesentation 모두 불러옴',
    actual: `[${options}] · 보기 ${samples.join(' / ')} · 불러옴 ${sampleLoaded} · 첫 칸 '${desc}'`,
    how: "radiogroup 'Font'의 radio 순서 · checked, font-sample-* 의 fontFamily, document.fonts.check",
    pass: options.join() === '에이투지체✓,Pretendard,Paperlogy,Freesentation,IBM Plex Sans KR,고운돋움,나눔명조' && samples.join() === 'A2Z,Paperlogy,Freesentation' && sampleLoaded.every(Boolean) && desc.includes('(기본)'),
  })
  await report.shot(page, { caption: 'Settings → 화면 스타일 → 글꼴', marks: [{ target: group, n: c2, label: '글꼴 7개' }] })

  // ── 3: pick Paperlogy, then Freesentation; both stay after a reload ─────────────
  const pick = async (label, fam) => {
    await group.getByRole('radio', { name: label, exact: true }).check()
    await page.waitForTimeout(400)
    const now = [await page.evaluate(() => document.documentElement.dataset.font), (await bodyFont()).split(',')[0]]
    await page.reload()
    await page.getByRole('radiogroup', { name: 'Font' }).waitFor()
    await ready()
    const after = [await page.evaluate(() => document.documentElement.dataset.font), (await bodyFont()).split(',')[0], await loaded(`700 16px ${fam}`)]
    return { now, after }
  }
  const p = await pick('Paperlogy', 'Paperlogy')
  const f = await pick('Freesentation', 'Freesentation')
  report.check({
    name: 'Paperlogy · Freesentation을 고르면 바로 바뀌고 다시 열어도 그대로',
    expected: 'paperlogy / Paperlogy → 다시 열어도 같음(굵게 700도 불러옴), freesentation / Freesentation → 같음',
    actual: `${p.now.join(' / ')} → ${p.after.join(' / ')}; ${f.now.join(' / ')} → ${f.after.join(' / ')}`,
    how: 'html data-font, body fontFamily 첫 글꼴, 새로고침 뒤 다시 확인, document.fonts.check(700)',
    pass: p.now.join() === 'paperlogy,Paperlogy' && p.after.join() === 'paperlogy,Paperlogy,true' && f.now.join() === 'freesentation,Freesentation' && f.after.join() === 'freesentation,Freesentation,true',
  })

  // ── 4: back to 에이투지체 and to Pretendard ─────────────────────────────────────
  await page.getByRole('radiogroup', { name: 'Font' }).getByRole('radio', { name: 'Pretendard', exact: true }).check()
  await page.waitForTimeout(300)
  const pre = (await bodyFont()).split(',')[0]
  await page.getByRole('radiogroup', { name: 'Font' }).getByRole('radio', { name: '에이투지체', exact: true }).check()
  await page.waitForTimeout(300)
  const back = [await page.evaluate(() => document.documentElement.dataset.font), (await bodyFont()).split(',')[0]]
  report.check({
    name: 'Pretendard · 에이투지체로 다시 바꾸기',
    expected: "Pretendard → 'Pretendard Variable', 에이투지체 → a2z / A2Z",
    actual: `${pre}; ${back.join(' / ')}`,
    how: 'radio 고르기 → body fontFamily 첫 글꼴 · html data-font',
    pass: pre === '"Pretendard Variable"' && back.join() === 'a2z,A2Z',
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('fonts: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
