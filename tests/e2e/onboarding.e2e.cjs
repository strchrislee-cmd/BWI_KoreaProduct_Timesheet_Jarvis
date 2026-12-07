// 2026-12-04: 게시판 온보딩안내서 — a tab after 공지사항; everyone writes and edits these posts (an L1 edits
// someone else's), only the author or an admin deletes; someone else's post keeps the tag; each edit is kept
// (날짜 · 수정자 · 바뀐 곳 · 수정 내용), newest first. Demo mode as an L1, made-up posts.
// 2026-12-07: saving such an edit with no 수정 내용 asks first (YES saves, NO goes back to the 수정 내용 field).
// REPORT=1 writes docs/test-reports/<date>-onboarding/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'onboarding',
  title: '게시판 온보딩안내서: 새 탭 · 누구나 쓰고 수정 · 수정 이력(날짜 · 수정자 · 수정 내용)',
  suite: 'tests/e2e/onboarding.e2e.cjs',
  request:
    "게시판에 '온보딩안내서'라는 게시판을 신설. (결정) 게시판 안의 새 탭. 모두가 쓰고 수정할 수 있게, 수정할 때는 수정내역을 남길 수 있게 — 내역은 날짜, 수정자, 수정내역. 글 순서는 최신 글부터. " +
    '(2026-12-07) 게시판에, 수정내용 없이 작성 할때에는 수정 내용을 기록하지 않고 수정하시겠습니까 ? 하고 YES / NO 하게 해서 수정내용을 추가할 수 있게 해주세요. 매번 까먹게되네요',
  criteria: [
    '탭이 전체 · 공지사항 · 온보딩안내서 · 업데이트 히스토리 · 일반 순서. 온보딩안내서 탭에서 글쓰기를 누르면 그 태그가 골라져 있음.',
    '온보딩안내서 글에는 수정 이력 칸. 수정할 때 수정 내용(선택)을 적으면 날짜 · 수정자 · 바뀐 곳(제목 · 본문 · 태그)과 함께 남음.',
    'L1도 다른 사람의 온보딩안내서 글을 수정(삭제 버튼은 없음). 그때 온보딩안내서 태그는 뺄 수 없고, 작성자는 그대로.',
    '수정 내용을 비우면 (수정 내용 없음)으로 남음. 이력은 최신 수정부터, 목록은 최신 글부터, 탭은 그 태그 글만.',
    '(2026-12-07) 수정 내용 없이 저장하면 "수정 내용을 기록하지 않고 수정하시겠습니까?" YES / NO. NO: 저장 안 됨, 수정 내용 칸으로 돌아감. YES: 저장. 수정 내용을 적으면 묻지 않음.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, '1440×900, 데모 모드(L1), 가상의 글')
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const editor = () => page.getByTestId('post-editor')
  const tagBox = (t) => page.getByRole('group', { name: '태그' }).locator('label', { hasText: t }).getByRole('checkbox')
  const edits = () => page.locator('[data-testid="post-edit"]')
  const editTexts = () => edits().evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()))
  const listTitles = () => page.locator('[data-testid="board-row"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-title')))

  await page.goto(BASE + '/')
  await page.getByTestId('dock').waitFor()
  // the demo user as an L1 (not the author of others' posts, not an admin)
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key))
    s.profiles.find((p) => p.id === 'demo-admin').role = 'l1'
    localStorage.setItem(key, JSON.stringify(s))
  }, STORE)

  // ── 1. the tab ──
  await page.goto(BASE + '/board')
  await page.getByText('아직 글이 없습니다.').waitFor()
  const tabs = (await page.getByRole('tablist', { name: '태그' }).getByRole('tab').allInnerTexts()).map((t) => t.trim())
  const c1 = report.check({ name: '탭: 공지사항 다음에 온보딩안내서', expected: '전체 / 공지사항 / 온보딩안내서 / 업데이트 히스토리 / 일반', actual: tabs.join(' / '), how: "tablist '태그'의 tab 글자", pass: tabs.join('/') === '전체/공지사항/온보딩안내서/업데이트 히스토리/일반' })
  await page.getByRole('tab', { name: '온보딩안내서' }).click()
  await report.shot(page, { caption: '게시판: 새 탭 온보딩안내서', marks: [{ target: page.getByRole('tab', { name: '온보딩안내서' }), n: c1, label: '온보딩안내서' }] })

  // ── 2. write one from the tab: the tag is picked ──
  await page.getByRole('link', { name: '글쓰기' }).click()
  await editor().waitFor()
  const picked = await tagBox('온보딩안내서').isChecked()
  const others = await Promise.all(['공지사항', '업데이트 히스토리', '일반'].map((t) => tagBox(t).isChecked()))
  report.check({ name: '온보딩안내서 탭에서 글쓰기 → 그 태그가 골라져 있음', expected: '온보딩안내서 ✓, 나머지 ✗', actual: `온보딩안내서 ${picked} · 나머지 ${others.join(',')}`, how: '태그 체크박스', pass: picked && others.every((x) => !x) })
  await page.getByLabel('제목').fill('첫 출근 안내')
  await editor().click()
  await page.keyboard.type('사원증은 1층 안내데스크에서 받습니다.')
  const noNoteOnNew = await page.getByLabel('수정 내용').count()
  report.check({ name: '새 글에는 수정 내용 칸 없음', expected: '0', actual: String(noNoteOnNew), how: "getByLabel('수정 내용') 수", pass: noNoteOnNew === 0 })
  await page.getByRole('button', { name: '저장' }).click()
  await page.getByTestId('post-title').waitFor()
  await page.getByText('아직 수정한 사람이 없습니다.', { exact: false }).waitFor()
  const historyCard = page.getByText(/^수정 이력/).locator('xpath=ancestor::section[1]')
  const c3 = report.check({ name: '온보딩안내서 글에는 수정 이력 칸(처음엔 비어 있음)', expected: "'수정 이력' · '아직 수정한 사람이 없습니다…'", actual: `수정 이력 칸 ${await page.getByText(/^수정 이력/).count()} · 이력 ${await edits().count()}개`, how: '글 화면', pass: (await page.getByText(/^수정 이력/).count()) === 1 && (await edits().count()) === 0 })
  await report.shot(page, { caption: '내가 쓴 온보딩안내서 글: 수정 이력 칸', marks: [{ target: (await historyCard.count()) ? historyCard : page.getByText(/^수정 이력/), n: c3, label: '수정 이력' }] })

  // ── 3. edit my own with a 수정 내용 ──
  await page.getByRole('link', { name: '수정' }).click()
  await editor().waitFor()
  await page.getByLabel('수정 내용').waitFor()
  await editor().click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' 노트북은 IT팀에서 받습니다.')
  await page.getByLabel('수정 내용').fill('노트북 받는 곳 추가')
  const c4a = report.check({ name: '수정할 때 수정 내용 칸(선택)', expected: "'수정 내용' 입력 칸", actual: `${await page.getByLabel('수정 내용').count()}개`, how: "getByLabel('수정 내용')", pass: (await page.getByLabel('수정 내용').count()) === 1 })
  await report.shot(page, { caption: '글 수정: 수정 내용을 적으면 날짜 · 수정자와 함께 수정 이력에 남음', marks: [{ target: page.getByLabel('수정 내용'), n: c4a, label: '수정 내용' }] })
  await page.getByRole('button', { name: '저장' }).click()
  await page.getByTestId('post-title').waitFor()
  await edits().first().waitFor()
  const today = await page.evaluate(() => new Date().toLocaleDateString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' }))
  const e1 = await editTexts()
  const c4 = report.check({ name: '수정 이력: 수정 내용 · 수정자 · 바뀐 곳 · 날짜', expected: `1개: '노트북 받는 곳 추가' · Demo User · 본문 · ${today}`, actual: e1.join(' | '), how: 'post-edit 카드 글자', pass: e1.length === 1 && e1[0].includes('노트북 받는 곳 추가') && e1[0].includes('Demo User') && e1[0].includes('본문') && e1[0].includes(today) && !e1[0].includes('제목') })
  await report.shot(page, { caption: '수정 이력: 수정 내용 · 수정자 · 바뀐 곳(본문) · 날짜', marks: [{ target: edits().first(), n: c4, label: '수정 1' }] })

  // ── 4. someone else's posts ──
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key))
    const now = Date.now()
    if (!s.profiles.some((p) => p.id === 'demo-guide-author')) s.profiles.push({ ...s.profiles.find((p) => p.id === 'demo-admin'), id: 'demo-guide-author', name: '한도윤', email: 'guide@example.com', role: 'l2' })
    const doc = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
    const mk = (id, title, tags, ms) => ({ id, author_id: 'demo-guide-author', title, body: doc(title + ' 내용'), body_text: title + ' 내용', tags, pinned: false, created_at: new Date(now - ms).toISOString(), updated_at: new Date(now - ms).toISOString() })
    s.boardPosts.push(mk('p-guide', '사내 시스템 계정 만들기', ['온보딩안내서'], 3600000))
    s.boardPosts.push(mk('p-lunch', '점심 메뉴', ['일반'], 1800000))
    localStorage.setItem(key, JSON.stringify(s))
  }, STORE)
  await page.goto(BASE + '/board?tag=' + encodeURIComponent('온보딩안내서'))
  await page.locator('[data-testid="board-row"][data-title="사내 시스템 계정 만들기"]').waitFor()
  const titles = await listTitles()
  const c5 = report.check({ name: '온보딩안내서 탭: 그 태그 글만, 최신 글부터', expected: '첫 출근 안내 → 사내 시스템 계정 만들기 (점심 메뉴 없음)', actual: titles.join(' → '), how: 'board-row data-title 순서', pass: titles.join('|') === '첫 출근 안내|사내 시스템 계정 만들기' })
  await report.shot(page, { caption: '온보딩안내서 탭: 최신 글부터, 다른 태그 글은 없음', marks: [{ target: page.locator('[aria-label="글 목록"]'), n: c5, label: '최신 글부터' }] })

  await page.locator('[data-testid="board-row"][data-title="사내 시스템 계정 만들기"]').click()
  await page.getByTestId('post-title').waitFor()
  const canEdit = await page.getByRole('link', { name: '수정' }).count()
  const canDelete = await page.getByRole('button', { name: /삭제$/ }).count()
  const c6 = report.check({ name: 'L1이 다른 사람의 온보딩안내서 글: 수정 있음, 삭제 없음', expected: '수정 1 · 삭제 0', actual: `수정 ${canEdit} · 삭제 ${canDelete}`, how: '데모 레벨 L1, 작성자 한도윤', pass: canEdit === 1 && canDelete === 0 })
  await report.shot(page, { caption: '다른 사람의 온보딩안내서 글(L1): 수정 버튼만', marks: [{ target: page.getByRole('link', { name: '수정' }), n: c6, label: '누구나 수정' }] })

  await page.getByRole('link', { name: '수정' }).click()
  await editor().waitFor()
  const locked = (await tagBox('온보딩안내서').isChecked()) && (await tagBox('온보딩안내서').isDisabled())
  const c7 = report.check({ name: '다른 사람 글은 온보딩안내서 태그를 뺄 수 없음', expected: '체크됨 · 비활성', actual: `체크 ${await tagBox('온보딩안내서').isChecked()} · 비활성 ${await tagBox('온보딩안내서').isDisabled()}`, how: '태그 체크박스', pass: locked })
  await report.shot(page, { caption: '다른 사람의 글 수정: 온보딩안내서 태그는 고정', marks: [{ target: page.getByRole('group', { name: '태그' }).locator('label', { hasText: '온보딩안내서' }), n: c7, label: '고정' }] })
  await page.getByLabel('제목').fill('사내 시스템 계정 만들기 (12월)')
  // no 수정 내용 → asked first; NO goes back to the field without saving, YES saves
  const ask = page.getByRole('dialog', { name: '수정 내용 없음' })
  await page.getByRole('button', { name: '저장' }).click()
  await ask.waitFor()
  const askText = (await ask.innerText()).replace(/\s+/g, ' ')
  const c8a = report.check({ name: '수정 내용 없이 저장 → YES / NO로 물음', expected: "'수정 내용을 기록하지 않고 수정하시겠습니까?' · YES · NO", actual: askText, how: "role=dialog '수정 내용 없음' 글자 · 버튼", pass: askText.includes('수정 내용을 기록하지 않고 수정하시겠습니까?') && (await ask.getByRole('button', { name: 'YES' }).count()) === 1 && (await ask.getByRole('button', { name: 'NO' }).count()) === 1 })
  await report.shot(page, { caption: '수정 내용 없이 저장: 기록하지 않고 수정할지 YES / NO', marks: [{ target: ask.locator('.glass-strong'), n: c8a, label: 'YES / NO' }] })
  await ask.getByRole('button', { name: 'NO' }).click()
  await ask.waitFor({ state: 'detached' })
  const focused = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))
  const untouched = (await state()).boardPosts.find((p) => p.id === 'p-guide')
  const c8b = report.check({ name: 'NO: 저장 안 됨, 수정 내용 칸으로', expected: "창 닫힘 · 글 화면 그대로 · 포커스 '수정 내용' · 제목 안 바뀜", actual: `창 ${await ask.count()} · 편집기 ${await editor().count()} · 포커스 ${focused} · 제목 ${untouched.title}`, how: 'dialog 수 · document.activeElement · localStorage', pass: (await ask.count()) === 0 && (await editor().count()) === 1 && focused === '수정 내용' && untouched.title === '사내 시스템 계정 만들기' })
  await report.shot(page, { caption: 'NO를 누르면 저장하지 않고 수정 내용 칸으로 돌아감', marks: [{ target: page.getByLabel('수정 내용'), n: c8b, label: '여기에 입력' }] })
  await page.getByRole('button', { name: '저장' }).click()
  await ask.getByRole('button', { name: 'YES' }).click()
  await page.getByTestId('post-title').filter({ hasText: '(12월)' }).waitFor()
  await edits().first().waitFor()
  const e2 = await editTexts()
  const s = await state()
  const guide = s.boardPosts.find((p) => p.id === 'p-guide')
  const c8 = report.check({ name: '다른 사람이 고침: 작성자 그대로, 이력에 (수정 내용 없음) · 수정자 · 제목', expected: "작성자 한도윤 · 1개: '(수정 내용 없음)' · Demo User · 제목", actual: `작성자 ${guide.author_id === 'demo-guide-author' ? '한도윤' : guide.author_id} · ${e2.join(' | ')}`, how: 'localStorage boardPosts · post-edit 글자', pass: guide.author_id === 'demo-guide-author' && guide.tags.includes('온보딩안내서') && e2.length === 1 && e2[0].includes('(수정 내용 없음)') && e2[0].includes('Demo User') && e2[0].includes('제목') })
  await report.shot(page, { caption: '다른 사람의 글을 L1이 고친 뒤: 작성자는 그대로, 수정 이력에 수정자', marks: [{ target: edits().first(), n: c8, label: '수정 1' }] })

  // ── 5. a second edit: newest first ──
  await page.getByRole('link', { name: '수정' }).click()
  await editor().waitFor()
  await editor().click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' 비밀번호는 첫 로그인 때 바꿉니다.')
  await page.getByLabel('수정 내용').fill('비밀번호 안내 추가')
  await page.getByRole('button', { name: '저장' }).click()
  await page.getByTestId('post-title').waitFor()
  await page.locator('[data-testid="post-edit"]').nth(1).waitFor()
  report.check({ name: '수정 내용을 적으면 묻지 않고 저장', expected: '확인 창 0', actual: `확인 창 ${await page.getByRole('dialog', { name: '수정 내용 없음' }).count()}`, how: "저장 뒤 role=dialog '수정 내용 없음' 수", pass: (await page.getByRole('dialog', { name: '수정 내용 없음' }).count()) === 0 })
  const e3 = await editTexts()
  report.check({ name: '수정 이력은 최신 수정부터', expected: "'비밀번호 안내 추가'(본문) → '(수정 내용 없음)'(제목)", actual: e3.join(' | '), how: 'post-edit 순서', pass: e3.length === 2 && e3[0].includes('비밀번호 안내 추가') && e3[0].includes('본문') && e3[1].includes('(수정 내용 없음)') })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('onboarding: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
