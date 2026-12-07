// 2026-12-07: 기본 디자인 색 (design/tokens.css, 파랑 #306EFF) · 버튼은 하는 일을 색으로 · 지우기 전에 앱 안 확인 창,
// and the board editor: Enter = 새 문단 / Shift+Enter = 같은 문단에서 줄 바꾸기 (shown under the editor), • and 1. 2.
// lists, a text background colour. Demo mode, made-up posts. REPORT=1 writes docs/test-reports/<date>-design-colors/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'
const TITLE = '장비 점검 순서 안내'

const report = createReport({
  id: 'design-colors',
  title: '기본 디자인 색(파랑) · 버튼 색 · 앱 안 확인 창 · 게시판 편집기(문단 · 목록 · 글자 배경색)',
  suite: 'tests/e2e/design.e2e.cjs',
  request:
    '버튼 색 정리: 녹색 기준을 파랑(#306EFF) 기준으로, 기본 디자인 색을 만들고 design 폴더로 git에 추가. 브라우저 확인 창 → 앱 안 확인 창, 확인 없이 지워지던 곳에 확인, 취소 · 나중에 · 닫기는 회색. 게시판: 문단은 Enter, 이어 쓰기는 Shift+Enter를 잘 보이게 안내, Bullet · 숫자 목록, 글자 배경색.',
  criteria: [
    '앱 기본색이 파랑: --te-primary #306EFF, 파랑 버튼 바탕 rgb(48, 110, 255), 브라우저 탭 색(theme-color) #306eff.',
    '버튼 색: 수정 = 아주 연한 파랑 바탕 + 진한 파랑 글자, 삭제 = 연한 빨강 바탕 + 빨강 글자, 확인 창의 삭제 = 빨강 바탕 + 흰 글자, 취소 = 회색 글자(바탕 없음).',
    '편집기 아래에 Enter / Shift+Enter 안내가 보이고, Enter는 새 문단, Shift+Enter는 같은 문단 안 줄 바꿈.',
    '서식 도구의 글머리 기호 목록 · 번호 목록 버튼으로 목록을 만들고, 목록 안에서는 버튼이 눌린 상태. 저장한 글에도 그대로.',
    '글자 배경색: 고른 색이 글자 뒤에 칠해지고 저장 후에도 남음(#색만 저장).',
    '댓글 삭제는 앱 안 확인 창으로 묻고, 취소하면 그대로, 삭제하면 사라짐. 흐름 내내 브라우저 확인 창은 0번.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.addLocatorHandler(page.getByTestId('notice-popup'), () => page.getByLabel('오늘은 그만보기').click())
  report.env(`Chromium ${browser.version()}`, '1440×900, 데모 모드, 가상의 글')
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  // the app should not use the browser's confirm any more: count it (and say no) if it does
  const browserDialogs = []
  page.on('dialog', (d) => (browserDialogs.push(d.message()), d.dismiss()))
  const style = (loc) => loc.evaluate((el) => { const s = getComputedStyle(el); return { bg: s.backgroundColor, color: s.color } })
  const editor = () => page.getByTestId('post-editor')
  const shot = async (opts) => { await page.mouse.move(700, 10); await page.waitForTimeout(400); await report.shot(page, opts) }

  // ── 1. the base colour ──
  await page.goto(BASE + '/board')
  const write = page.getByRole('link', { name: '글쓰기' })
  await write.waitFor()
  const token = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--te-primary').trim().toLowerCase())
  const theme = await page.locator('meta[name="theme-color"]').getAttribute('content')
  const writeBg = (await style(write)).bg
  const c1 = report.check({
    name: '앱 기본색이 파랑 #306EFF (토큰 · 파랑 버튼 · 탭 색)',
    expected: '--te-primary #306eff, 글쓰기 바탕 rgb(48, 110, 255), theme-color #306eff',
    actual: `--te-primary ${token}, 글쓰기 바탕 ${writeBg}, theme-color ${theme}`,
    how: 'getComputedStyle(:root) --te-primary, 글쓰기 링크 backgroundColor, meta theme-color',
    pass: token === '#306eff' && writeBg === 'rgb(48, 110, 255)' && theme?.toLowerCase() === '#306eff',
  })

  // ── 2. the editor: Enter / Shift+Enter, shown under it ──
  await write.click()
  await editor().waitFor()
  await page.getByLabel('제목').fill(TITLE)
  await editor().click()
  await page.keyboard.type('점검은 아래 순서로 합니다.')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('같은 문단의 둘째 줄입니다.')
  await page.keyboard.press('Enter')
  await page.keyboard.type('여기부터 새 문단입니다.')
  await page.keyboard.press('Enter')
  const keys = page.getByTestId('editor-keys')
  const keysText = (await keys.innerText()).replace(/\s+/g, ' ')
  const paras = await editor().locator('p').evaluateAll((ps) => ps.map((p) => ({ text: p.textContent, br: p.querySelectorAll('br:not(.ProseMirror-trailingBreak)').length })))
  const c2 = report.check({
    name: '편집기 아래 Enter / Shift+Enter 안내가 보이고, Enter는 새 문단 · Shift+Enter는 같은 문단 안 줄 바꿈',
    expected: "안내에 'Enter 새 문단' · 'Shift + Enter 같은 문단에서 줄 바꾸기', 첫 문단에 줄 바꿈 1개, 둘째 문단은 따로",
    actual: `안내 '${keysText}', 문단 ${paras.length}개: ${paras.map((p) => `'${p.text}'(줄바꿈 ${p.br})`).join(' / ')}`,
    how: 'editor-keys 글자 · 보임, post-editor p 와 br',
    pass: (await keys.isVisible()) && /Enter 새 문단/.test(keysText) && /Shift \+ Enter 같은 문단에서 줄 바꾸기/.test(keysText) && paras[0]?.br === 1 && paras[0].text === '점검은 아래 순서로 합니다.같은 문단의 둘째 줄입니다.' && paras[1]?.text === '여기부터 새 문단입니다.',
  })

  // ── 3. • and 1. 2. lists ──
  const bulletBtn = page.getByRole('button', { name: '글머리 기호 목록' })
  const orderedBtn = page.getByRole('button', { name: '번호 목록' })
  await bulletBtn.click()
  await page.keyboard.type('전원 차단')
  const bulletOn = await bulletBtn.getAttribute('aria-pressed')
  await page.keyboard.press('Enter')
  await page.keyboard.type('커버 열기')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter') // an empty item ends the list
  await orderedBtn.click()
  await page.keyboard.type('필터 확인')
  const orderedOn = await orderedBtn.getAttribute('aria-pressed')
  await page.keyboard.press('Enter')
  await page.keyboard.type('결과 기록')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  const ul = await editor().locator('ul > li').allInnerTexts()
  const ol = await editor().locator('ol > li').allInnerTexts()
  const c3 = report.check({
    name: '서식 도구로 글머리 기호 목록 · 번호 목록 (목록 안에서는 버튼이 눌린 상태)',
    expected: "• 전원 차단 / 커버 열기, 1. 필터 확인 / 2. 결과 기록, 목록 안 aria-pressed true",
    actual: `• ${ul.join(' / ')}, 1. ${ol.join(' / ')}, 눌림 ${bulletOn} · ${orderedOn}`,
    how: '글머리 기호 목록 · 번호 목록 버튼 → 입력, post-editor ul/ol li, aria-pressed',
    pass: ul.join('/') === '전원 차단/커버 열기' && ol.join('/') === '필터 확인/결과 기록' && bulletOn === 'true' && orderedOn === 'true',
  })

  // ── 4. text background colour ──
  await page.getByRole('button', { name: '글자 배경색 노랑' }).click()
  await page.keyboard.type('안전화 필수')
  await page.getByRole('button', { name: '배경색 없음' }).click()
  await page.keyboard.type(' 입니다.')
  const marked = editor().locator('span[style*="background-color"]')
  const markedText = await marked.allInnerTexts()
  const markedBg = (await marked.count()) ? (await style(marked.first())).bg : ''
  const c4 = report.check({
    name: '글자 배경색: 고른 글자에만 노랑 배경',
    expected: "'안전화 필수'만 배경 rgb(255, 243, 191)",
    actual: `배경 칠한 글자 [${markedText.join(', ')}], ${markedBg}`,
    how: '글자 배경색 노랑 → 입력 → 배경색 없음 → 입력, span style background-color',
    pass: markedText.join('|') === '안전화 필수' && markedBg === 'rgb(255, 243, 191)',
  })
  await shot({
    caption: '글쓰기: 목록 버튼 · 글자 배경색, 편집기 아래 Enter / Shift+Enter 안내',
    marks: [
      { target: page.getByRole('group', { name: '글자 배경색' }), n: c4, label: '글자 배경색' },
      { target: bulletBtn, n: c3, label: '목록' },
      { target: keys, n: c2, label: 'Enter 안내' },
    ],
  })
  await page.getByRole('button', { name: '저장' }).click()
  await page.getByTestId('post-title').waitFor()

  // ── 5. the saved post keeps it ──
  const body = page.getByTestId('post-body')
  const saved = (await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), STORE)).boardPosts.find((p) => p.title === TITLE)
  const json = JSON.stringify(saved?.body ?? {})
  const c5 = report.check({
    name: '저장한 글: 줄 바꿈 · 목록 · 글자 배경색 그대로 (저장에는 #색)',
    expected: '본문 br 1 · ul li 2 · ol li 2 · 배경 span 1, 저장된 본문에 backgroundColor #FFF3BF',
    actual: `br ${await body.locator('p br:not(.ProseMirror-trailingBreak)').count()} · ul li ${await body.locator('ul > li').count()} · ol li ${await body.locator('ol > li').count()} · 배경 ${await body.locator('span[style*="background-color"]').count()}, 저장 ${/"backgroundColor":"#FFF3BF"/.test(json) ? 'backgroundColor #FFF3BF' : json.slice(0, 80)}`,
    how: 'post-body DOM, localStorage boardPosts body',
    pass:
      (await body.locator('p br:not(.ProseMirror-trailingBreak)').count()) === 1 &&
      (await body.locator('ul > li').count()) === 2 &&
      (await body.locator('ol > li').count()) === 2 &&
      (await body.locator('span[style*="background-color"]').count()) === 1 &&
      /"backgroundColor":"#FFF3BF"/.test(json),
  })

  // ── 6. action colours on the post ──
  const edit = await style(page.getByRole('link', { name: '수정' }))
  const del = await style(page.getByRole('button', { name: '삭제' }).first())
  const c6 = report.check({
    name: '버튼 색: 수정은 연한 파랑, 삭제는 연한 빨강',
    expected: '수정 바탕 rgb(238, 244, 255) · 글자 rgb(31, 91, 230), 삭제 바탕 rgb(254, 226, 226) · 글자 rgb(185, 28, 28)',
    actual: `수정 ${edit.bg} · ${edit.color}, 삭제 ${del.bg} · ${del.color}`,
    how: '글 화면 수정 링크 · 삭제 버튼 getComputedStyle',
    pass: edit.bg === 'rgb(238, 244, 255)' && edit.color === 'rgb(31, 91, 230)' && del.bg === 'rgb(254, 226, 226)' && del.color === 'rgb(185, 28, 28)',
  })
  await shot({ caption: '저장한 글: 줄 바꿈 · 목록 · 글자 배경색, 수정(연한 파랑) · 삭제(연한 빨강)', marks: [{ target: body, n: c5, label: '본문' }, { target: page.getByRole('link', { name: '수정' }), n: c6, label: '수정' }, { target: page.getByRole('button', { name: '삭제' }).first(), n: c6, label: '삭제' }] })

  // ── 7. a comment is deleted only after the app's confirm ──
  await page.getByLabel('댓글', { exact: true }).last().fill('순서 확인했습니다.')
  await page.getByRole('button', { name: '등록' }).click()
  await page.getByTestId('comment').first().waitFor()
  await page.getByRole('button', { name: '댓글 삭제' }).click()
  const ask = page.getByTestId('confirm-dialog')
  await ask.waitFor()
  const title = await ask.getAttribute('aria-label')
  const cancel = await style(ask.getByRole('button', { name: '취소' }))
  const sure = await style(ask.getByRole('button', { name: '삭제' }))
  const c7 = report.check({
    name: '댓글 삭제 → 앱 안 확인 창: 취소는 회색 글자, 삭제는 빨강 바탕 흰 글자',
    expected: "제목 '댓글을 삭제할까요?', 취소 바탕 없음 · 글자 rgb(107, 107, 107), 삭제 바탕 rgb(220, 38, 38) · 흰 글자",
    actual: `제목 '${title}', 취소 ${cancel.bg} · ${cancel.color}, 삭제 ${sure.bg} · ${sure.color}`,
    how: '댓글 삭제 → confirm-dialog aria-label, 버튼 getComputedStyle',
    pass: title === '댓글을 삭제할까요?' && cancel.bg === 'rgba(0, 0, 0, 0)' && cancel.color === 'rgb(107, 107, 107)' && sure.bg === 'rgb(220, 38, 38)' && sure.color === 'rgb(255, 255, 255)',
  })
  await shot({ caption: '앱 안 확인 창: 취소(회색) · 삭제(빨강)', marks: [{ target: ask, n: c7, label: '확인 창' }] })
  await ask.getByRole('button', { name: '취소' }).click()
  await ask.waitFor({ state: 'detached' })
  const keptAfterCancel = await page.getByTestId('comment').count()
  await page.getByRole('button', { name: '댓글 삭제' }).click()
  await ask.getByRole('button', { name: '삭제' }).click()
  await page.getByTestId('comment').waitFor({ state: 'detached' })
  report.check({
    name: '취소하면 댓글이 그대로, 삭제하면 사라짐 · 브라우저 확인 창은 0번',
    expected: '취소 후 댓글 1개, 삭제 후 0개, 브라우저 dialog 0번',
    actual: `취소 후 ${keptAfterCancel}개, 삭제 후 ${await page.getByTestId('comment').count()}개, 브라우저 dialog ${browserDialogs.length}번`,
    how: 'comment 수, page.on(dialog) 수',
    pass: keptAfterCancel === 1 && (await page.getByTestId('comment').count()) === 0 && browserDialogs.length === 0,
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('design: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
