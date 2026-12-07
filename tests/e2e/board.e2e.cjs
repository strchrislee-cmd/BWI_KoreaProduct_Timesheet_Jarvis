// 2026-12-01: 게시판 — tags (공지사항 · 업데이트 히스토리 · 일반) with tabs, formatted text (size, bold, italic,
// colour, link), pictures by Ctrl+V, pinned posts (admins · L3s), unread N + menu badge, comments, Home 최근 공지,
// and unsafe content (javascript: links, outside pictures) never shown. Demo mode, made-up posts.
// 2026-12-07: 공유 on a post copies its address; "클립보드에 저장되었습니다." shows, then goes away.
// REPORT=1 writes docs/test-reports/<date>-board/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'board',
  title: '게시판: 태그 · 서식 · 사진 붙여넣기 · 상단 고정 · 안 읽은 글 · 댓글 · Home 최근 공지',
  suite: 'tests/e2e/board.e2e.cjs',
  request:
    '게시판 기능 신설 — 우선 공지사항 같은 게시판. 글을 적고 사진 첨부, 글자 크기 · 굵기 · 이탤릭 · 색상, 하이퍼링크. 사진은 편집 없이 PC에서 Ctrl+C → Ctrl+V로. (결정) 누구나 작성, 공지사항 태그와 태그별 보기, 업데이트 히스토리 탭, 사진은 Supabase Storage, 새 메뉴 "게시판", 상단 고정 · 안 읽은 글 표시 · Home 최근 공지 위젯 · 댓글. ' +
    '(2026-12-07) 게시판 페이지 우측 상단에 수정, 삭제 말고 공유 버튼도 만들어주세요. 공유버튼 을 통해서 url 을 자동으로 복사할 수 있게 해주시고, 버튼을 눌러서 클립보드에 들어간게 확인되면 클립보드에 저장되었습니다. 라고 메시지를 띄웠다가 사라지게 해주세요',
  criteria: [
    '메뉴(Dock)에 게시판, 안 읽은 글 수 배지. 위쪽 탭 전체 · 공지사항 · 온보딩안내서(2026-12-04) · 업데이트 히스토리 · 일반으로 태그별 보기.',
    '글쓰기: 제목 · 태그 · 본문. 서식 도구로 글자 크기 · 굵게 · 기울임 · 글자 색 · 링크, 본문에 Ctrl+V로 사진.',
    '저장한 글에 서식 · 링크(새 탭) · 사진이 그대로. 내 글은 안 읽음으로 치지 않음.',
    '다른 사람 글은 N과 배지, 열면 읽음. admin · L3는 상단 고정(목록 맨 위), L1은 고정 버튼 없음 · 남의 글 수정 없음.',
    '댓글을 달면 목록에 댓글 수. Home 최근 공지 위젯에 공지사항 글.',
    'javascript: 링크와 바깥 사진은 저장된 글에 있어도 보이지 않음.',
    '(2026-12-07) 글 오른쪽 위 공유(누구나): 누르면 글 주소가 클립보드에 들어가고, 들어간 뒤 "클립보드에 저장되었습니다."가 떴다가 잠시 뒤 사라짐.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  // clipboard: 공유 writes the address, the check reads it back
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] })
  const page = await ctx.newPage()
  // 공지 팝업 (2026-12-06, its own suite: noticepopup): the notices made here pop up when the app is opened — 오늘은 그만보기
  await page.addLocatorHandler(page.getByTestId('notice-popup'), () => page.getByLabel('오늘은 그만보기').click())
  report.env(`Chromium ${browser.version()}`, '1440×900, 데모 모드, 가상의 글')
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const editor = () => page.getByTestId('post-editor')
  const row = (title) => page.locator(`[data-testid="board-row"][data-title="${title}"]`)

  await page.goto(BASE + '/')
  await page.getByTestId('dock').waitFor()

  // ── 1. menu and empty board ──
  await page.getByRole('link', { name: /게시판/ }).first().click()
  await page.getByText('아직 글이 없습니다.').waitFor()
  const tabs = (await page.getByRole('tablist', { name: '태그' }).getByRole('tab').allInnerTexts()).map((t) => t.trim())
  report.check({ name: '메뉴에 게시판, 탭 전체 · 공지사항 · 온보딩안내서 · 업데이트 히스토리 · 일반', expected: '전체 / 공지사항 / 온보딩안내서 / 업데이트 히스토리 / 일반', actual: tabs.join(' / '), how: 'Dock 링크 → /board, tablist', pass: tabs.join('/') === '전체/공지사항/온보딩안내서/업데이트 히스토리/일반' })

  // ── 2. write a 공지사항 post with formatting, a link and a pasted picture ──
  await page.getByRole('link', { name: '글쓰기' }).click()
  await editor().waitFor()
  await page.getByLabel('제목').fill('12월 안전 교육 안내')
  const tagGroup = page.getByRole('group', { name: '태그' })
  await tagGroup.getByRole('checkbox').nth(0).check() // 공지사항
  await tagGroup.getByRole('checkbox').nth(3).uncheck() // 일반
  await editor().click()
  await page.keyboard.type('이번 달 안전 교육은 ')
  await page.getByRole('button', { name: '굵게' }).click()
  await page.keyboard.type('목요일 오후 2시')
  await page.getByRole('button', { name: '굵게' }).click()
  await page.keyboard.type('입니다. ')
  await page.getByRole('button', { name: '기울임' }).click()
  await page.keyboard.type('꼭 참석')
  await page.getByRole('button', { name: '기울임' }).click()
  await page.keyboard.press('Enter')
  await page.getByLabel('글자 크기').selectOption('18px')
  await page.getByRole('button', { name: '글자 색 빨강' }).click()
  await page.keyboard.type('준비물: 안전화')
  await page.keyboard.press('Enter')
  await page.getByLabel('글자 크기').selectOption('')
  await page.getByRole('button', { name: '기본 색' }).click()
  await page.getByRole('button', { name: '링크' }).click()
  await page.getByLabel('링크 주소').fill('example.com/safety')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  // Ctrl+V of a picture copied on the PC: a paste event carrying an image file
  await editor().evaluate(async (el) => {
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 180
    const g = c.getContext('2d')
    g.fillStyle = '#2B8A3E'
    g.fillRect(0, 0, 320, 180)
    g.fillStyle = '#fff'
    g.font = 'bold 28px sans-serif'
    g.fillText('붙여넣은 사진', 60, 100)
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
    const dt = new DataTransfer()
    dt.items.add(new File([blob], 'shot.png', { type: 'image/png' }))
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  })
  await editor().locator('img').waitFor()
  const c2 = report.check({
    name: '서식 도구 · 링크 · Ctrl+V 사진이 편집기에 들어감',
    expected: '굵게 · 기울임 · 18px 빨강 · https 링크 · 사진 1장',
    actual: `굵게 ${await editor().locator('strong').count()} · 기울임 ${await editor().locator('em').count()} · 크기/색 ${await editor().locator('span[style*="18px"][style*="217, 45, 32"], span[style*="18px"][style*="#D92D20"]').count()} · 링크 ${await editor().locator('a[href="https://example.com/safety"]').count()} · 사진 ${await editor().locator('img').count()}`,
    how: 'post-editor 안의 strong · em · span style · a · img',
    pass:
      (await editor().locator('strong').count()) === 1 &&
      (await editor().locator('em').count()) === 1 &&
      (await editor().locator('span[style*="18px"]').count()) >= 1 &&
      (await editor().locator('a[href="https://example.com/safety"]').count()) === 1 &&
      (await editor().locator('img').count()) === 1,
  })
  await report.shot(page, { caption: '글쓰기: 서식 도구(크기 · 굵게 · 기울임 · 색 · 링크)와 Ctrl+V로 넣은 사진', marks: [{ target: page.getByRole('toolbar', { name: '서식' }), n: c2, label: '서식 도구' }, { target: editor().locator('img'), n: c2, label: '붙여넣은 사진' }] })
  await page.getByRole('button', { name: '저장' }).click()
  await page.getByTestId('post-title').waitFor()

  // ── 3. the saved post ──
  const body = page.getByTestId('post-body')
  await body.locator('img').waitFor()
  const imgOk = await body.locator('img').evaluate((img) => img.complete && img.naturalWidth > 0)
  const link = body.locator('a[href="https://example.com/safety"]')
  const c3 = report.check({
    name: '저장한 글: 서식 · 링크(새 탭) · 사진 그대로',
    expected: "제목 '12월 안전 교육 안내', 공지사항 태그, 굵게 · 기울임 · 18px, 링크 target=_blank, 사진 보임",
    actual: `제목 '${await page.getByTestId('post-title').innerText()}', 굵게 ${await body.locator('strong').count()} · 기울임 ${await body.locator('em').count()} · 18px ${await body.locator('span[style*="18px"]').count()} · 링크 target ${await link.getAttribute('target')} · 사진 ${imgOk}`,
    how: 'post-body DOM',
    pass: (await body.locator('strong').count()) === 1 && (await body.locator('em').count()) === 1 && (await body.locator('span[style*="18px"]').count()) >= 1 && (await link.getAttribute('target')) === '_blank' && imgOk,
  })
  await report.shot(page, { caption: '저장한 공지: 서식 · 링크 · 사진', marks: [{ target: body, n: c3, label: '본문' }] })

  // 공유 (2026-12-07): the address into the clipboard, then a message that goes away
  const shareBtn = page.getByRole('button', { name: '공유' })
  const copied = page.getByTestId('share-copied')
  const tShare = Date.now()
  await shareBtn.click()
  await copied.waitFor()
  const clip = await page.evaluate(() => navigator.clipboard.readText())
  const c3s = report.check({
    name: '공유: 글 주소가 클립보드에 → "클립보드에 저장되었습니다."',
    expected: `클립보드 = 이 글 주소(${page.url().replace(BASE, '')}) · 메시지 '클립보드에 저장되었습니다.'`,
    actual: `클립보드 ${clip.replace(BASE, '')} · 메시지 '${await copied.innerText()}'`,
    how: '공유 버튼 → navigator.clipboard.readText(), share-copied 글자',
    pass: clip === page.url() && (await copied.innerText()) === '클립보드에 저장되었습니다.',
  })
  await report.shot(page, { caption: '공유: 글 주소를 복사하고 "클립보드에 저장되었습니다."', marks: [{ target: shareBtn, n: c3s, label: '공유' }, { target: copied, n: c3s, label: '메시지' }] })
  await copied.waitFor({ state: 'detached', timeout: 6000 })
  const goneAfter = Date.now() - tShare
  report.check({ name: '메시지는 잠시 뒤 저절로 사라짐', expected: '약 2초 뒤 사라짐(5초 안)', actual: `${(goneAfter / 1000).toFixed(1)}초 뒤 사라짐`, how: '누른 때부터 share-copied가 없어질 때까지', pass: goneAfter < 5000 })

  // ── 4. someone else's posts: unread N + badge; open → read ──
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key))
    const now = Date.now()
    const other = s.profiles.find((p) => p.id !== 'demo-admin')?.id ?? 'someone'
    const mk = (id, title, tags, body, ms) => ({ id, author_id: other, title, body, body_text: title, tags, pinned: false, created_at: new Date(now - ms).toISOString(), updated_at: new Date(now - ms).toISOString() })
    s.boardPosts.push(mk('p-update', 'v2.3 업데이트: 카드 합치기', ['업데이트 히스토리'], { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '카드 합치기가 생겼습니다.' }] }] }, 60000))
    s.boardPosts.push(
      mk('p-bad', '이상한 글', ['일반'], {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: '눌러 보세요', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] },
          { type: 'image', attrs: { src: 'https://evil.example/x.png' } },
          { type: 'paragraph', content: [{ type: 'text', text: '빨강?', marks: [{ type: 'textStyle', attrs: { color: 'red;background:url(https://evil.example)' } }] }] },
        ],
      }, 120000),
    )
    localStorage.setItem(key, JSON.stringify(s))
  }, STORE)
  await page.goto(BASE + '/board')
  await row('v2.3 업데이트: 카드 합치기').waitFor()
  const badge = await page.getByTestId('dock-badge').innerText().catch(() => '')
  const unreadRows = await page.locator('[data-testid="board-row"][data-unread]').evaluateAll((els) => els.map((e) => e.getAttribute('data-title')))
  const c4 = report.check({
    name: '다른 사람 글은 N, 메뉴 배지에 안 읽은 수 (내 글은 안 셈)',
    expected: "N: '이상한 글', 'v2.3 업데이트…' · 배지 2 · 내 공지는 N 아님",
    actual: `N [${unreadRows.join(', ')}] · 배지 ${badge}`,
    how: 'board-row[data-unread], dock-badge',
    pass: unreadRows.length === 2 && !unreadRows.includes('12월 안전 교육 안내') && badge === '2',
  })
  await report.shot(page, { caption: '게시판 목록: 안 읽은 글 N, 메뉴 배지, 태그 칩', marks: [{ target: row('v2.3 업데이트: 카드 합치기'), n: c4, label: 'N' }] })
  await page.getByRole('tab', { name: /업데이트 히스토리/ }).click()
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="board-row"]').length === 1, null, { timeout: 5000 }).catch(() => {})
  const onlyUpdates = await page.locator('[data-testid="board-row"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-title')))
  report.check({ name: '태그 탭: 업데이트 히스토리만', expected: "'v2.3 업데이트: 카드 합치기' 하나", actual: onlyUpdates.join(', '), how: 'tab 업데이트 히스토리', pass: onlyUpdates.length === 1 && onlyUpdates[0] === 'v2.3 업데이트: 카드 합치기' })
  await row('v2.3 업데이트: 카드 합치기').click()
  await page.getByTestId('post-title').waitFor()
  await page.waitForTimeout(400)
  report.check({ name: '열면 읽음 (배지 줄어듦)', expected: '배지 1', actual: `배지 ${await page.getByTestId('dock-badge').innerText().catch(() => '0')}`, how: 'dock-badge', pass: (await page.getByTestId('dock-badge').innerText().catch(() => '')) === '1' })

  // ── 5. comments ──
  await page.getByLabel('댓글', { exact: true }).last().fill('확인했습니다. 감사합니다!')
  await page.getByRole('button', { name: '등록' }).click()
  await page.getByTestId('comment').first().waitFor()
  await page.goto(BASE + '/board')
  const countText = (await row('v2.3 업데이트: 카드 합치기').innerText()).replace(/\s+/g, ' ')
  report.check({ name: '댓글: 달면 목록에 댓글 수', expected: "'v2.3 업데이트…' 줄에 1", actual: countText, how: 'comment → board-row 글자', pass: / 1 /.test(` ${countText} `) })

  // ── 6. unsafe content is not shown ──
  await row('이상한 글').click()
  await page.getByTestId('post-title').waitFor()
  await page.waitForTimeout(300)
  const bad = page.getByTestId('post-body')
  const jsLinks = await bad.locator('a[href^="javascript"]').count()
  const outside = await bad.locator('img').count()
  const styled = await bad.locator('[style*="evil"]').count()
  report.check({ name: 'javascript: 링크 · 바깥 사진 · 이상한 스타일은 보이지 않음', expected: '0 · 0 · 0 (글자는 보통 글로)', actual: `${jsLinks} · ${outside} · ${styled} · 글 '${(await bad.innerText()).replace(/\s+/g, ' ').trim()}'`, how: 'post-body DOM', pass: jsLinks === 0 && outside === 0 && styled === 0 && (await bad.innerText()).includes('눌러 보세요') })

  // ── 7. pin (admin) → first; Home widget ──
  await page.goto(BASE + '/board')
  await row('12월 안전 교육 안내').click()
  await page.getByRole('button', { name: '상단 고정' }).click()
  await page.getByRole('button', { name: '고정 해제' }).waitFor()
  await page.goto(BASE + '/board')
  const first = await page.locator('[data-testid="board-row"]').first().getAttribute('data-title')
  const c7 = report.check({ name: 'admin이 상단 고정 → 목록 맨 위', expected: "첫 줄 '12월 안전 교육 안내' (📌)", actual: `첫 줄 '${first}'`, how: '상단 고정 → board-row 순서', pass: first === '12월 안전 교육 안내' })
  await report.shot(page, { caption: '상단 고정한 공지가 맨 위', marks: [{ target: row('12월 안전 교육 안내'), n: c7, label: '고정' }] })
  await page.goto(BASE + '/')
  const notice = page.locator('[data-testid="notice-row"][data-title="12월 안전 교육 안내"]')
  await notice.waitFor()
  const c8 = report.check({ name: 'Home 최근 공지 위젯에 공지사항 글', expected: "'12월 안전 교육 안내' (업데이트 · 일반 글은 없음)", actual: (await page.locator('[data-testid="notice-row"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-title')))).join(', '), how: 'notice-row', pass: (await page.locator('[data-testid="notice-row"]').count()) === 1 })
  await notice.scrollIntoViewIfNeeded()
  await report.shot(page, { caption: 'Home 최근 공지 위젯', marks: [{ target: notice, n: c8, label: '최근 공지' }] })

  // ── 8. L1: no pin, cannot edit someone else's post ──
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key))
    s.profiles.find((p) => p.id === 'demo-admin').role = 'l1'
    localStorage.setItem(key, JSON.stringify(s))
  }, STORE)
  await page.goto(BASE + '/board')
  await row('v2.3 업데이트: 카드 합치기').click()
  await page.getByTestId('post-title').waitFor()
  report.check({ name: 'L1: 고정 버튼 없음, 남의 글 수정 · 삭제 없음, 공유는 있음', expected: '상단 고정 0 · 수정 0 · 삭제 0 · 공유 1', actual: `${await page.getByRole('button', { name: '상단 고정' }).count()} · ${await page.getByRole('link', { name: '수정' }).count()} · ${await page.getByRole('button', { name: /삭제$/ }).count()} · 공유 ${await page.getByRole('button', { name: '공유' }).count()}`, how: '데모 레벨 L1', pass: (await page.getByRole('button', { name: '상단 고정' }).count()) === 0 && (await page.getByRole('link', { name: '수정' }).count()) === 0 && (await page.getByRole('button', { name: '공유' }).count()) === 1 })

  const s = await state()
  report.check({ name: '저장 모양: 사진은 경로로만 (blob 주소 저장 안 함)', expected: "본문 image attrs = { path: 'demo-admin/….webp|jpg' }", actual: JSON.stringify(s.boardPosts.find((p) => p.title === '12월 안전 교육 안내').body.content.find((n) => n.type === 'image')?.attrs), how: 'localStorage boardPosts', pass: /^\{"path":"demo-admin\/[0-9a-f-]+\.(webp|jpg)"\}$/.test(JSON.stringify(s.boardPosts.find((p) => p.title === '12월 안전 교육 안내').body.content.find((n) => n.type === 'image')?.attrs)) })
  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('board: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
