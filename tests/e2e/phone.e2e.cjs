// 2026-12-14: the phone round. A phone (iPhone 13, 390px) can now write a moment from Work log: a row of a card with a
// project gets an M+ button and its M chips, the half-hour sheet has "+ 모멘트 쓰기", and the moment popup has
// 사진 추가 (camera or album; it opens 사진 편집 like a pasted picture). Also: fields are 16px on phones (iOS does not
// zoom in), the open tab of a tab row is scrolled into view (Projects → Wiki), Galaxy and Wiki scroll to what you
// tapped, Admin's tables scroll inside their card (the page does not), the board editor has a 사진 넣기 button.
// Demo mode with the made-up example (예시 은하 만들기: project NOVA). REPORT=1 writes docs/test-reports/<date>-phone/.
const { chromium, devices } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'
const DAY = '2026-12-11'

/** a plain grey 1600×1200 PNG, as a phone's camera or album would hand it over */
const photo = (page) =>
  page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1600
    c.height = 1200
    const g = c.getContext('2d')
    g.fillStyle = '#8a8a8a'
    g.fillRect(0, 0, 1600, 1200)
    return c.toDataURL('image/png').split(',')[1]
  })
/** the element's top edge is on the screen */
const onScreen = (loc) => loc.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), h: innerHeight, ok: r.top >= 0 && r.top < innerHeight } })

const report = createReport({
  id: 'phone',
  title: '휴대폰: Work log에서 모멘트 쓰기(M+ · 시트의 모멘트 쓰기 · 사진 추가 → 사진 편집) · 16px 입력칸 · 탭 줄 · Galaxy/Wiki 스크롤 · Admin 표 · 게시판 사진 넣기',
  suite: 'tests/e2e/phone.e2e.cjs',
  request: '스마트폰에서 모멘트를 어떻게 추가할 수 있나요 ?? 스마트폰 UI를 전체적으로 싹 검토하고 문제가 있을만한 부분들을 알아서 고쳐주세요.',
  criteria: [
    '폰 Work log: 프로젝트가 있는 카드의 줄에 M+ 버튼(빈 줄에는 없음). 누르면 "모멘트 쓰기" 팝업에 그 줄의 업무내용.',
    '그 줄의 30분 시트에 "모멘트" 칸과 "+ 모멘트 쓰기". 누르면 시트가 닫히고 같은 팝업.',
    '팝업의 "사진 추가"(카메라 · 앨범)로 고른 사진은 바로 "사진 편집"으로 열리고, 사진 넣기 → 사진 1. 팝업과 편집기는 화면 안에 들어감.',
    '저장하면 그 줄에 M n 칩. 누르면 Projects › Wiki에서 그 모멘트가 화면에 보임(사진 썸네일 1장).',
    '폰에서 입력칸 · 선택칸 · 글 칸 글자는 16px(아이폰이 확대하지 않음). 날짜 막대는 360px에서도 한 줄, 날짜가 잘리지 않음.',
    'Projects 탭 줄: Wiki를 열면 Wiki 탭이 줄 안에 다 보임.',
    'Galaxy에서 별을 누르면 아래 "별 자세히"로 스크롤.',
    'Admin: 사용자 표가 넓어도 화면은 옆으로 넘치지 않음(표만 옆 스크롤).',
    '게시판 새 글: "사진 넣기" 버튼으로 고른 사진이 본문에 들어감.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `iPhone 13 (390×844, 터치), 가짜 시계(${DAY} 금 15:10), 데모 모드(관리자), 가상의 예시 프로젝트`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const time = (i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`
  await page.clock.setFixedTime(new Date(`${DAY}T15:10:00`))

  // ── 0. the example project ──
  await page.goto(BASE + `/projects/galaxy?date=${DAY}`)
  await page.getByRole('button', { name: '예시 은하 만들기' }).click()
  await page.getByRole('group', { name: '별 지도' }).locator('g[role="button"]').first().waitFor()
  const s0 = await state()
  const nova = s0.projects.find((p) => p.id_code === 'NOVA')
  const typeName = s0.workTypes.find((w) => w.id === s0.kanbanCards.find((c) => c.group_project_id === nova.id && c.description === '온도 시험').work_type_id).name
  const used = new Set(s0.slots.filter((x) => x.user_id === 'demo-admin' && x.work_date === DAY).map((x) => x.slot_index))
  const slot = [18, 20, 22, 24, 26].find((i) => !used.has(i))

  // ── 1. Work log: a row of a NOVA card gets M+ ──
  await page.goto(BASE + `/work?date=${DAY}`)
  const row = page.locator(`[role="listitem"][data-slot="${slot}"]`)
  await row.waitFor()
  const mPlus = row.getByRole('button', { name: `Write a moment for ${time(slot)}` })
  const before = await mPlus.count()
  await row.tap()
  const sheet = page.getByRole('dialog', { name: '30-min entry' })
  await sheet.getByLabel('Search category').fill('NOVA')
  await sheet.getByRole('option', { name: /NOVA 센서 모듈/ }).tap()
  await sheet.getByLabel('Type').selectOption(typeName)
  await sheet.getByLabel('Task').fill('온도 시험')
  await sheet.getByLabel('업무내용').fill('챔버 -20℃ 재측정')
  await sheet.getByRole('button', { name: '저장', exact: true }).tap()
  await sheet.waitFor({ state: 'detached' })
  await mPlus.waitFor({ timeout: 8000 })
  const after = await mPlus.count()
  await mPlus.tap()
  const editor = page.getByRole('dialog', { name: '모멘트 쓰기' })
  await editor.waitFor()
  const content1 = (await editor.getByTestId('moment-content').innerText()).replace(/\s+/g, ' ').trim()
  const c1 = report.check({
    name: '폰 Work log: NOVA 카드 줄에 M+ (저장 전에는 없음), 누르면 모멘트 쓰기 팝업에 업무내용',
    expected: `${time(slot)} 줄: 저장 전 M+ 0개 → 저장 후 1개, 팝업 업무내용 '챔버 -20℃ 재측정'`,
    actual: `저장 전 ${before}개 → 저장 후 ${after}개, 팝업 '${content1}'`,
    how: `[role=listitem][data-slot=${slot}] 안 "Write a moment for ${time(slot)}" 버튼 수, dialog 모멘트 쓰기 → moment-content 글`,
    pass: before === 0 && after === 1 && content1.includes('챔버 -20℃ 재측정'),
  })
  await report.shot(page, { caption: '폰: M+에서 연 모멘트 쓰기', marks: [{ target: editor.locator('> div'), n: c1, label: '팝업' }] })
  await editor.getByLabel('Close').tap()
  await editor.waitFor({ state: 'detached' })

  // ── 2. the sheet's 모멘트 쓰기 opens the same popup ──
  await row.tap()
  const sheetBtn = sheet.getByRole('region', { name: '모멘트' }).getByRole('button', { name: '+ 모멘트 쓰기' })
  await sheetBtn.waitFor()
  await report.shot(page, { caption: '폰: 30분 시트의 모멘트 칸', marks: [{ target: sheet.getByRole('region', { name: '모멘트' }), n: c1 + 1, label: '모멘트 쓰기' }] })
  await sheetBtn.tap()
  await editor.waitFor()
  const sheetGone = (await sheet.count()) === 0
  const content2 = (await editor.getByTestId('moment-content').innerText()).replace(/\s+/g, ' ').trim()
  report.check({
    name: '30분 시트의 "+ 모멘트 쓰기" → 시트가 닫히고 같은 모멘트 쓰기 팝업',
    expected: '시트 닫힘, 팝업 업무내용 \'챔버 -20℃ 재측정\'',
    actual: `시트 ${sheetGone ? '닫힘' : '열림'}, 팝업 '${content2}'`,
    how: 'region 모멘트 안 버튼 tap → dialog 30-min entry 수, moment-content 글',
    pass: sheetGone && content2.includes('챔버 -20℃ 재측정'),
  })

  // ── 3. 사진 추가 (file) → 사진 편집 → 사진 1, both fit the screen ──
  await editor.getByPlaceholder('예: RC 필터 값 변경').fill('-20℃에서 오차 0.5℃')
  await editor.getByLabel('모멘트 내용').fill('보정 후 다시 잼')
  const addBtn = editor.getByRole('button', { name: '사진 추가' })
  const png = Buffer.from(await photo(page), 'base64')
  await page.setInputFiles('input[aria-label="모멘트 사진 고르기"]', { name: 'IMG_0001.png', mimeType: 'image/png', buffer: png })
  const markup = page.getByTestId('photo-markup')
  await markup.waitFor()
  await page.waitForFunction(() => document.querySelector('[data-testid="photo-markup"] canvas')?.width > 300)
  const box = (loc) => loc.evaluate((el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: innerWidth, h: innerHeight } })
  const mBox = await box(page.getByRole('dialog', { name: '사진 편집' }).locator('> div'))
  await report.shot(page, { caption: '폰: 앨범에서 고른 사진이 바로 사진 편집으로', marks: [{ target: markup, n: c1 + 2, label: '사진 편집' }] })
  await markup.getByRole('button', { name: '사진 넣기' }).tap()
  await markup.waitFor({ state: 'detached' })
  const pics = await editor.getByRole('list', { name: '사진' }).locator('img').count()
  const eBox = await box(editor.locator('> div'))
  const fits = (b) => b.top >= 0 && b.bottom <= b.h && b.left >= 0 && b.right <= b.w
  report.check({
    name: '모멘트 팝업 "사진 추가"(카메라 · 앨범) → 사진 편집 → 사진 넣기 → 사진 1, 팝업 · 편집기 모두 화면 안',
    expected: '사진 추가 버튼 1개, 사진 편집 열림, 사진 1장, 두 창 모두 390×844 안',
    actual: `버튼 ${await addBtn.count()}개, 사진 ${pics}장, 편집기 ${mBox.left}–${mBox.right} × ${mBox.top}–${mBox.bottom}, 팝업 ${eBox.left}–${eBox.right} × ${eBox.top}–${eBox.bottom}`,
    how: 'setInputFiles(input[aria-label=모멘트 사진 고르기]) → photo-markup → 사진 넣기, list 사진 img 수, 창 getBoundingClientRect',
    pass: (await addBtn.count()) === 1 && pics === 1 && fits(mBox) && fits(eBox),
  })

  // ── 4. save → M n chip on the row → the moment in the wiki, on screen ──
  await editor.getByRole('button', { name: '저장' }).tap()
  await editor.waitFor({ state: 'detached' })
  const chip = row.getByTestId('row-moment')
  await chip.first().waitFor({ timeout: 8000 })
  const s4 = await state()
  const mine = s4.moments.find((m) => m.title === '-20℃에서 오차 0.5℃')
  const chips = await chip.allInnerTexts()
  const c4 = report.check({
    name: '저장 → 그 줄에 M n 칩',
    expected: `칩 [M${mine?.seq}] (새 모멘트의 번호), 사진 1장 저장`,
    actual: `칩 [${chips.map((t) => t.trim()).join(', ')}], 저장된 사진 ${mine?.images?.length ?? 0}장`,
    how: 'row-moment 글, 데모 저장소 moments의 seq · images',
    pass: !!mine && chips.map((t) => t.trim()).includes(`M${mine.seq}`) && mine.images?.length === 1,
  })
  await report.shot(page, { caption: '폰: 줄에 M 칩과 M+', marks: [{ target: row, n: c4, label: '칩' }] })
  await chip.first().tap()
  await page.waitForURL((u) => u.pathname === '/projects/wiki')
  const wm = page.getByTestId('wiki-moment')
  await wm.waitFor()
  await page.waitForTimeout(900)
  const seen = await onScreen(wm)
  const thumbs = await wm.getByRole('button', { name: '사진 크게 보기' }).count()
  const c5 = report.check({
    name: 'M 칩 → Projects › Wiki: 그 모멘트가 화면에 보임(목차 아래로 스크롤), 사진 썸네일',
    expected: '주소 /projects/wiki, wiki-moment 위쪽이 화면 안, 썸네일 1장',
    actual: `주소 ${new URL(page.url()).pathname}, 위쪽 ${seen.top} / 화면 ${seen.h}, 썸네일 ${thumbs}장`,
    how: 'chip tap → URL, wiki-moment getBoundingClientRect().top, 사진 크게 보기 버튼 수',
    pass: seen.ok && thumbs === 1,
  })
  await report.shot(page, { caption: '폰: M 칩에서 연 위키 모멘트', marks: [{ target: wm, n: c5, label: '모멘트' }] })

  // ── 5. the open tab is scrolled into the tab row ──
  const tab = await page.evaluate(() => {
    const on = document.querySelector('main nav [data-on="true"]')
    const n = on.parentElement.getBoundingClientRect()
    const r = on.getBoundingClientRect()
    return { text: on.textContent.trim(), l: Math.round(r.left), r: Math.round(r.right), nl: Math.round(n.left), nr: Math.round(n.right), sl: on.parentElement.scrollLeft }
  })
  report.check({
    name: 'Projects 탭 줄: Wiki를 열면 Wiki 탭이 줄 안에 다 보임(줄이 옆으로 밀림)',
    expected: `열린 탭 Wiki, 탭 ${tab.nl}–${tab.nr} 안, scrollLeft > 0`,
    actual: `열린 탭 ${tab.text}, 탭 ${tab.l}–${tab.r}, scrollLeft ${tab.sl}`,
    how: 'main nav [data-on=true]와 그 줄의 getBoundingClientRect · scrollLeft',
    pass: /Wiki|위키/.test(tab.text) && tab.l >= tab.nl && tab.r <= tab.nr && tab.sl > 0,
  })

  // ── 6. Galaxy: a tapped star scrolls its details into view ──
  await page.goto(BASE + `/projects/galaxy?project=${nova.id}&date=${DAY}`)
  const star = page.getByRole('group', { name: '별 지도' }).locator('g[role="button"]').first()
  await star.waitFor()
  const panel = page.locator('[aria-label="별 자세히"]')
  const panelBefore = await onScreen(panel).catch(() => ({ top: -1, ok: false }))
  await star.tap()
  await page.waitForTimeout(900)
  const panelAfter = await onScreen(panel)
  report.check({
    name: 'Galaxy: 별을 누르면 아래 "별 자세히"로 스크롤',
    expected: '누른 뒤 별 자세히 위쪽이 화면 안',
    actual: `누르기 전 ${panelBefore.top}, 누른 뒤 ${panelAfter.top} / 화면 ${panelAfter.h}`,
    how: '별 tap → [aria-label=별 자세히] getBoundingClientRect().top',
    pass: panelAfter.ok,
  })

  // ── 7. 16px fields (no iOS zoom) ──
  await page.goto(BASE + `/work?date=${DAY}`)
  await row.waitFor()
  await row.tap()
  await sheet.waitFor()
  const sizes = await page.evaluate(() =>
    [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]), select, textarea')]
      .filter((el) => el.getClientRects().length)
      .map((el) => `${el.getAttribute('aria-label') || el.tagName.toLowerCase()} ${getComputedStyle(el).fontSize}`),
  )
  const small = sizes.filter((s) => !s.endsWith(' 16px'))
  report.check({
    name: '폰 입력칸 글자 16px (Work log 날짜 · 30분 시트 칸들) — 아이폰이 확대하지 않음',
    expected: '보이는 입력 · 선택 · 글 칸 모두 16px',
    actual: `${sizes.length}칸 중 16px 아닌 칸 ${small.length}개${small.length ? ': ' + small.join(', ') : ''}`,
    how: '보이는 input · select · textarea의 getComputedStyle().fontSize',
    pass: sizes.length >= 5 && small.length === 0,
  })
  await sheet.getByLabel('Close').tap()

  // ── 8. Admin: wide tables scroll inside their card, not the page ──
  await page.goto(BASE + '/admin')
  await page.locator('table.sheet').first().waitFor()
  const admin = await page.evaluate(() => {
    const t = document.querySelector('table.sheet')
    const wrap = t.parentElement
    return { sw: document.documentElement.scrollWidth, w: innerWidth, table: Math.round(t.getBoundingClientRect().width), wrapOver: getComputedStyle(wrap).overflowX, wrapW: wrap.clientWidth }
  })
  report.check({
    name: 'Admin: 사용자 표가 넓어도 화면은 옆으로 넘치지 않음(표만 옆 스크롤)',
    expected: '문서 너비 = 화면 390, 표를 감싼 칸 overflow-x auto',
    actual: `문서 ${admin.sw} / 화면 ${admin.w}, 표 ${admin.table}px, 감싼 칸 ${admin.wrapOver} · ${admin.wrapW}px`,
    how: 'document scrollWidth · innerWidth, 첫 table.sheet 부모의 overflow-x',
    pass: admin.sw === admin.w && admin.wrapOver === 'auto',
  })

  // ── 9. board editor: 사진 넣기 ──
  await page.goto(BASE + '/board/new')
  const ed = page.getByTestId('post-editor')
  await ed.waitFor()
  await ed.tap()
  const pickBtn = page.getByRole('button', { name: '사진 넣기' })
  await page.setInputFiles('input[aria-label="본문 사진 고르기"]', { name: 'IMG_0002.png', mimeType: 'image/png', buffer: png })
  await ed.locator('img').first().waitFor({ timeout: 8000 })
  const imgs = await ed.locator('img').count()
  const c9 = report.check({
    name: '게시판 새 글: "사진 넣기" 버튼으로 고른 사진이 본문에 들어감',
    expected: '사진 넣기 버튼 1개, 본문 사진 1장',
    actual: `버튼 ${await pickBtn.count()}개, 본문 사진 ${imgs}장`,
    how: 'setInputFiles(input[aria-label=본문 사진 고르기]) → post-editor img 수',
    pass: (await pickBtn.count()) === 1 && imgs === 1,
  })
  await report.shot(page, { caption: '폰: 게시판 편집기의 사진 넣기', marks: [{ target: pickBtn, n: c9, label: '사진 넣기' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('phone: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
