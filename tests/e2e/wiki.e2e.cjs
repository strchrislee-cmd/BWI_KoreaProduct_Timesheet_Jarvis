// 2026-12-13: Projects → Galaxy → 위키 (DB 0046). Work log has a Moment column after Content and an M button right of
// ↵ / ×: M opens the moment popup for the row's card (the row's Content is kept with the moment). A moment gets a
// number in its project (M1, M2 …); a row shows the moments of its card whose Content is the same, like a Type chip,
// with the title on hover; a click opens the moment in the project's wiki. The wiki: pages (one level of sub-pages),
// comments, the writer and admins change and delete; a new page shows in 새로운 소식 → 위키.
// Demo mode with the made-up example (예시 은하 만들기: project NOVA). REPORT=1 writes docs/test-reports/<date>-wiki/.
const { chromium, devices } = require('playwright')
const { createReport } = require('./report.cjs')
const { autoConfirm } = require('./confirm.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'
const DAY = '2026-12-11'

const report = createReport({
  id: 'wiki',
  title: 'Galaxy 위키: Work log Moment 칸 · M 버튼 팝업 · M1 칩(마우스오버 제목 · 클릭하면 위키) · 위키 글 · 하위 글 · 댓글 · 새로운 소식 위키 탭',
  suite: 'tests/e2e/wiki.e2e.cjs',
  request:
    '프로젝트 하위에 갤럭시 페이지에 위키를 생성해주세요 — 프로젝트와 관련 정보를 기록하기 위한 글쓰기 기능(기존 게시판과 유사), 모멘트로 쓴 글은 위키의 해당 프로젝트 하위로. 모멘트 작성 UI는 팝업, 워크로그 가장 우측 버튼 오른쪽에 M. 워크로그에 프로젝트 - 타입 - 타스크 - 콘텐츠 - 모멘트 칸. 같은 프로젝트 · 타입이면 M 넘버링을 공유하고, 콘텐츠가 같은 줄에만 그 모멘트를 타입처럼 표시, 마우스오버로 제목, 클릭하면 위키의 그 모멘트로. (결정) 위키 고치기는 쓴 사람 · 관리자만, 댓글 · 하위 글 · 새로운 소식 아래 위키 탭.',
  criteria: [
    'Work log 머리줄: Project · Type · Task · Content · Moment 순서, 오른쪽 끝에 ↵ / × 칸, 그 오른쪽에 M 칸.',
    '프로젝트가 있는 카드의 줄(내 시트)에만 M 버튼. 누르면 팝업 "모멘트 쓰기"에 그 줄의 업무내용(Content)이 보이고, 저장하면 그 프로젝트의 다음 번호(M n)가 붙음.',
    '같은 카드 · 같은 Content의 줄에는 M n 칩(타입 칩처럼), Content가 다른 줄에는 없음. 칩 위에 마우스를 올리면 "M n · 제목".',
    'M n 칩을 누르면 Projects › Galaxy › 위키(주소 view=wiki&moment=…)에서 그 모멘트(업무내용 줄 포함). 왼쪽 목차에는 프로젝트 → 글 · 모멘트(Task ID → M 번호).',
    '위키 새 글 → 저장하면 글 화면, 하위 글 쓰기 → "← 위 글", 댓글 등록. 새 글은 새로운 소식 → 위키 탭에 뜨고, 누르면 그 글(프로젝트를 몰라도 찾아감).',
    '쓴 사람이 맨 위 글을 지우면 확인 후 지워지고, 하위 글은 맨 위 글이 되며 그 글의 새로운 소식도 사라짐.',
    '은하 | 위키 전환: 은하를 누르면 별 지도로 돌아감. 폰(iPhone 13)에서 위키는 옆 스크롤 없음.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  await autoConfirm(page)
  report.env(`Chromium ${browser.version()}`, `1440×1000 · iPhone 13, 가짜 시계(${DAY} 금 17:30), 데모 모드(관리자), 가상의 예시 프로젝트`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const cell = (i, col) => page.getByTestId('grid-scroll').locator(`[data-cell="${i}:${col}"]`)
  const rowOf = (i) => cell(i, 'category').locator('xpath=..')
  const chipsOf = async (i) => rowOf(i).locator('[data-testid="row-moment"]').allInnerTexts()
  const time = (i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`

  await page.clock.setFixedTime(new Date(`${DAY}T17:30:00`))

  // ── 0. the example project ──
  await page.goto(BASE + `/projects/galaxy?date=${DAY}`)
  await page.getByRole('button', { name: '예시 은하 만들기' }).click()
  await page.getByRole('group', { name: '별 지도' }).locator('g[role="button"]').first().waitFor()
  const s0 = await state()
  const nova = s0.projects.find((p) => p.id_code === 'NOVA')
  const novaCards = new Set(s0.kanbanCards.filter((c) => c.group_project_id === nova.id).map((c) => c.id))
  const seqs = s0.moments.filter((m) => novaCards.has(m.card_id)).map((m) => m.seq)
  const next = Math.max(...seqs) + 1

  // ── 1. Work log: the columns, three rows of the same task (two with the same Content) ──
  await page.goto(BASE + `/work?date=${DAY}`)
  await page.getByTestId('grid-scroll').waitFor()
  const used = new Set(s0.slots.filter((x) => x.user_id === 'demo-admin' && x.work_date === DAY).map((x) => x.slot_index))
  const row = [18, 20, 22, 24, 26, 28, 30, 32].find((i) => !used.has(i) && !used.has(i + 1) && !used.has(i + 2))
  const typeName = s0.workTypes.find((w) => w.id === s0.kanbanCards.find((c) => c.group_project_id === nova.id && c.description === '온도 시험').work_type_id).name
  const line = (content) => ['NOVA 센서 모듈', typeName, '온도 시험', content].join('\t')
  await cell(row, 'category').click()
  await page.evaluate((t) => navigator.clipboard.writeText(t), [line('챔버 -20℃ 재측정'), line('챔버 -20℃ 재측정'), line('챔버 정리')].join('\n'))
  await page.keyboard.press('Control+V')
  await page.waitForTimeout(1200)
  const head = (await page.locator('[aria-label="Resize Time column"]').locator('xpath=../..').innerText()).split('\n').map((t) => t.trim()).filter(Boolean)
  const mBtn = page.getByRole('button', { name: `Write a moment for ${time(row)}` })
  await mBtn.waitFor()
  const order = await page.evaluate((r) => {
    const x = (sel) => document.querySelector(sel)?.getBoundingClientRect().left ?? -1
    const rowEl = document.querySelector(`[data-cell="${r}:category"]`).parentElement
    const left = (sel) => rowEl.querySelector(sel)?.getBoundingClientRect().left ?? -1
    return { details: left(`[data-cell="${r}:details"]`), moments: left('[data-row-moments]'), cont: left('[data-row-continue]'), m: left('[data-row-moment-add]'), w: x('body') }
  }, row)
  const mCount = await page.getByRole('button', { name: /^Write a moment for / }).count()
  const c1 = report.check({
    name: 'Work log: Content 다음 Moment 칸, ↵ / × 칸 오른쪽에 M 칸 — 프로젝트 카드가 있는 줄에만 M',
    expected: `머리줄에 Project · Type · Task · Content · Moment 순서, 줄 안 왼쪽 위치 Content < Moment < ↵/× < M, M 버튼은 붙여 넣은 3줄(${time(row)}–${time(row + 2)}) 이상`,
    actual: `머리줄 [${head.join(', ')}], 위치 ${Math.round(order.details)} < ${Math.round(order.moments)} < ${Math.round(order.cont)} < ${Math.round(order.m)}, M 버튼 ${mCount}개`,
    how: 'columnheader 글, [data-cell=details] · [data-row-moments] · [data-row-continue] · [data-row-moment-add] 왼쪽 x, Write a moment 버튼 수',
    pass: /(Project|프로젝트), (Type|타입), (Task|타스크|업무), (Content|콘텐츠|업무내용), (Moment|모멘트)$/.test(head.join(', ')) && order.details < order.moments && order.moments < order.cont && order.cont < order.m && mCount >= 3,
  })

  // ── 2. M → the popup with the row's Content → M n ──
  await rowOf(row).hover()
  await mBtn.click()
  const dialog = page.getByRole('dialog', { name: '모멘트 쓰기' })
  await dialog.waitFor()
  const contentLine = (await dialog.getByTestId('moment-content').innerText()).replace(/\s+/g, ' ').trim()
  const starLine = (await dialog.locator('p').first().innerText()).replace(/\s+/g, ' ')
  await dialog.getByLabel('제목').fill('챔버 재측정: -20℃ 오차 0.5℃')
  await dialog.getByLabel('모멘트 내용').fill('보정값을 바꾸고 다시 재니 0.5℃ 벗어납니다.')
  await dialog.getByRole('button', { name: '저장' }).click()
  await dialog.waitFor({ state: 'detached' })
  await rowOf(row).locator('[data-testid="row-moment"]').first().waitFor()
  const s2 = await state()
  const mine = s2.moments.find((m) => m.title === '챔버 재측정: -20℃ 오차 0.5℃')
  const chips2 = [await chipsOf(row), await chipsOf(row + 1), await chipsOf(row + 2)]
  const c2 = report.check({
    name: 'M 버튼 → 팝업 "모멘트 쓰기"(그 줄의 업무내용) → 저장하면 프로젝트의 다음 번호',
    expected: `팝업에 'NOVA-… 온도 시험'과 '업무내용 챔버 -20℃ 재측정', 저장된 모멘트 seq ${next}(예시의 M${next - 1} 다음) · content '챔버 -20℃ 재측정'`,
    actual: `팝업 '${starLine.slice(0, 28)}…' · '${contentLine}', 저장 seq ${mine?.seq} · content '${mine?.content}'`,
    how: 'dialog 모멘트 쓰기의 첫 줄 · moment-content, localStorage moments',
    pass: /NOVA-\d{4} 온도 시험/.test(starLine) && contentLine === '업무내용 챔버 -20℃ 재측정' && mine?.seq === next && mine?.content === '챔버 -20℃ 재측정',
  })
  const c3 = report.check({
    name: '같은 카드 · 같은 Content 줄에만 M 칩, Content가 다른 줄에는 없음',
    expected: `${time(row)} [M${next}] · ${time(row + 1)} [M${next}] · ${time(row + 2)}(챔버 정리) []`,
    actual: `${time(row)} [${chips2[0]}] · ${time(row + 1)} [${chips2[1]}] · ${time(row + 2)} [${chips2[2]}]`,
    how: '줄마다 data-testid=row-moment 글',
    pass: chips2[0].join() === `M${next}` && chips2[1].join() === `M${next}` && chips2[2].length === 0,
  })

  // ── 3. hover and click the chip ──
  const chip = rowOf(row).getByTestId('row-moment')
  await chip.hover()
  const tip = await chip.getAttribute('title')
  const chipColor = await chip.evaluate((e) => getComputedStyle(e).backgroundColor)
  const typeChipColor = await cell(row, 'mid').locator('span').first().evaluate((e) => getComputedStyle(e).backgroundColor).catch(() => '')
  const c4 = report.check({
    name: 'M 칩: 타입 칩 모양, 마우스를 올리면 "M n · 제목"',
    expected: `title 'M${next} · 챔버 재측정: -20℃ 오차 0.5℃', 배경색 있음(보라)`,
    actual: `title '${tip}', 배경 ${chipColor} (Type 칩 ${typeChipColor || '-'})`,
    how: 'row-moment hover 후 title · computed backgroundColor',
    pass: tip === `M${next} · 챔버 재측정: -20℃ 오차 0.5℃` && chipColor !== 'rgba(0, 0, 0, 0)',
  })
  await report.shot(page, { caption: `Work log: Moment 칸의 M${next} 칩(같은 Content 두 줄), 오른쪽 끝 M 버튼`, marks: [{ target: rowOf(row).locator('[data-row-moments]'), n: c3, label: 'Moment' }, { target: rowOf(row).locator('[data-row-moment-add]'), n: c1, label: 'M' }] })
  await chip.click()
  await page.waitForURL((u) => u.pathname === '/projects/galaxy' && u.searchParams.get('view') === 'wiki')
  const wm = page.getByTestId('wiki-moment')
  await wm.waitFor()
  const u3 = new URL(page.url())
  const wmText = (await wm.innerText()).replace(/\s+/g, ' ')
  const treeMoment = await page.getByTestId('wiki-moment-link').filter({ hasText: '챔버 재측정' }).innerText()
  const pressed = await page.getByRole('group', { name: '은하 · 위키' }).getByRole('button', { name: '위키' }).getAttribute('aria-pressed')
  const c5 = report.check({
    name: 'M 칩을 누르면 Galaxy › 위키의 그 모멘트(목차: 프로젝트 → 글 · 모멘트)',
    expected: `주소 project=NOVA · view=wiki · moment=그 id, '위키' 눌림, 본문에 M${next} · 제목 · 업무내용 줄, 목차 모멘트에 'M${next} 챔버 재측정…'`,
    actual: `주소 project ${u3.searchParams.get('project') === nova.id ? '= NOVA' : '다름'} · view ${u3.searchParams.get('view')} · moment ${u3.searchParams.get('moment') === mine.id ? '= 그 id' : '다름'}, 위키 눌림 ${pressed}, 본문 '${wmText.slice(0, 70)}', 목차 '${treeMoment.replace(/\s+/g, ' ')}'`,
    how: 'URL, 은하 · 위키 버튼 aria-pressed, wiki-moment 글, wiki-moment-link',
    pass: u3.searchParams.get('project') === nova.id && u3.searchParams.get('moment') === mine.id && pressed === 'true' && wmText.includes(`M${next}`) && wmText.includes('챔버 재측정') && wmText.includes('챔버 -20℃ 재측정') && new RegExp(`^M${next}\\s*챔버 재측정`).test(treeMoment),
  })
  await report.shot(page, { caption: `위키: 왼쪽 목차(글 · 모멘트), 오른쪽에 M${next} 모멘트`, marks: [{ target: page.getByRole('navigation', { name: '위키 목차' }), n: c5, label: '목차' }, { target: wm, n: c5, label: '모멘트' }] })

  // ── 4. a page, a sub-page, a comment ──
  await page.getByTestId('wiki-project').getByRole('button', { name: '새 글' }).click()
  const form = page.getByTestId('wiki-form')
  await form.waitFor()
  await form.getByLabel('위키 글 제목').fill('EMC 시험 메모')
  await form.getByTestId('post-editor').click()
  await page.keyboard.type('사전시험은 30MHz 근처를 먼저 봅니다.')
  await form.getByRole('button', { name: '저장' }).click()
  const art = page.getByTestId('wiki-page')
  await art.waitFor()
  const t4 = (await art.locator('h2').innerText()).trim()
  const b4 = (await art.innerText()).includes('사전시험은 30MHz 근처를 먼저 봅니다.')
  await art.getByRole('button', { name: '하위 글 쓰기' }).click()
  await form.waitFor()
  const parentLine = (await form.innerText()).includes('상위 글: EMC 시험 메모')
  await form.getByLabel('위키 글 제목').fill('접지 경로 확인')
  await form.getByTestId('post-editor').click()
  await page.keyboard.type('전원부 접지를 따로 뺍니다.')
  await form.getByRole('button', { name: '저장' }).click()
  await art.getByRole('button', { name: '← EMC 시험 메모' }).waitFor()
  const subHasSub = await art.getByRole('button', { name: '하위 글 쓰기' }).count()
  await page.getByRole('textbox', { name: '댓글' }).fill('측정 장비 예약했습니다.')
  await page.getByRole('button', { name: '등록' }).click()
  await page.getByTestId('wiki-comment').first().waitFor()
  const comment = (await page.getByTestId('wiki-comment').first().innerText()).replace(/\s+/g, ' ')
  const tree4 = (await page.getByRole('list', { name: '위키 글' }).innerText()).split('\n').map((x) => x.trim()).filter(Boolean)
  const s4 = await state()
  const top = s4.wikiPages.find((p) => p.title === 'EMC 시험 메모')
  const sub = s4.wikiPages.find((p) => p.title === '접지 경로 확인')
  const c6 = report.check({
    name: '위키 글 쓰기 → 하위 글(← 위 글, 하위 글 아래 하위 글 없음) → 댓글',
    expected: "글 'EMC 시험 메모'와 본문, 하위 글 폼에 '상위 글: EMC 시험 메모', 하위 글 화면에 '← EMC 시험 메모' · 하위 글 쓰기 버튼 없음, 댓글 '나 … 측정 장비 예약했습니다.', 목차 글 4개(예시 2 + 새 2), 하위 글 parent = 새 글",
    actual: `글 '${t4}' 본문 ${b4 ? '있음' : '없음'}, 상위 글 줄 ${parentLine ? '있음' : '없음'}, 하위 글 쓰기 버튼 ${subHasSub}개, 댓글 '${comment.slice(0, 40)}', 목차 [${tree4.join(' / ')}], parent ${sub?.parent_id === top?.id ? '= 새 글' : '다름'}`,
    how: 'wiki-form · wiki-page · wiki-comment 글, 위키 글 목록, localStorage wikiPages',
    pass: t4 === 'EMC 시험 메모' && b4 && parentLine && subHasSub === 0 && comment.includes('측정 장비 예약했습니다.') && tree4.length === 4 && sub?.parent_id === top?.id,
  })
  await report.shot(page, { caption: '위키 하위 글과 댓글', marks: [{ target: art, n: c6, label: '하위 글' }, { target: page.getByTestId('wiki-comment').first(), n: c6, label: '댓글' }] })

  // ── 5. 새로운 소식 → 위키 ──
  await page.goto(BASE + `/?date=${DAY}`)
  const news = page.getByTestId('news')
  await news.waitFor()
  await news.getByRole('tab', { name: /위키/ }).click()
  const items = (await news.getByTestId('news-item').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '))
  const tabs = (await news.getByRole('tab').allInnerTexts()).map((t) => t.replace(/\s*\d+$/, '').trim())
  await news.getByTestId('news-item').filter({ hasText: 'EMC 시험 메모' }).first().click()
  await page.getByTestId('wiki-page').waitFor()
  const u5 = new URL(page.url())
  const t5 = (await page.getByTestId('wiki-page').locator('h2').innerText()).trim()
  const c7 = report.check({
    name: '새로운 소식에 위키 탭: 새 글 두 개, 누르면 그 글(주소에 프로젝트가 없어도 찾아감)',
    expected: "탭에 '위키'(TimeLog수정제안 앞), 목록에 'EMC 시험 메모' · '접지 경로 확인'(NOVA 센서 모듈), 누르면 view=wiki · page=그 id · project=NOVA, 제목 'EMC 시험 메모'",
    actual: `탭 [${tabs.join(', ')}], 목록 [${items.map((x) => x.slice(0, 40)).join(' / ')}], 주소 page ${u5.searchParams.get('page') === top.id ? '= 그 id' : '다름'} · project ${u5.searchParams.get('project') === nova.id ? '= NOVA' : u5.searchParams.get('project')}, 제목 '${t5}'`,
    how: 'news 탭 글, news-item 글, 누른 뒤 URL · wiki-page h2',
    pass: tabs.at(-2) === '위키' && items.some((x) => x.includes('EMC 시험 메모')) && items.some((x) => x.includes('접지 경로 확인')) && u5.searchParams.get('page') === top.id && u5.searchParams.get('project') === nova.id && t5 === 'EMC 시험 메모',
  })

  // ── 6. delete the top page: the sub-page becomes a top page ──
  await page.getByTestId('wiki-page').getByRole('button', { name: '지우기' }).click()
  await page.getByTestId('wiki-page').waitFor({ state: 'detached' })
  await page.waitForTimeout(300)
  const s6 = await state()
  const tree6 = await page.getByRole('list', { name: '위키 글' }).evaluate((ul) => [...ul.children].map((li) => li.querySelector('button')?.textContent.trim()))
  const c8 = report.check({
    name: '쓴 사람이 맨 위 글을 지우면(확인 후) 하위 글은 맨 위 글이 되고 그 글의 소식 · 댓글도 사라짐',
    expected: "'EMC 시험 메모' 없음, '접지 경로 확인' parent null · 목차 맨 위 줄에, 위키 소식은 '접지 경로 확인'만, 하위 글 댓글 1개 그대로",
    actual: `글 ${s6.wikiPages.some((p) => p.id === top.id) ? '남음' : '없음'}, parent ${s6.wikiPages.find((p) => p.id === sub.id)?.parent_id}, 목차 맨 위 [${tree6.join(', ')}], 위키 소식 [${s6.teamNews.filter((n) => n.kind === 'wiki').map((n) => n.title).join(', ')}], 댓글 ${s6.wikiComments.filter((c) => c.page_id === sub.id).length}`,
    how: '지우기 + 확인, localStorage wikiPages · teamNews · wikiComments, 위키 글 목록의 맨 위 li',
    pass:
      !s6.wikiPages.some((p) => p.id === top.id) &&
      s6.wikiPages.find((p) => p.id === sub.id)?.parent_id === null &&
      tree6.includes('접지 경로 확인') &&
      s6.teamNews.filter((n) => n.kind === 'wiki').map((n) => n.title).join() === '접지 경로 확인' &&
      s6.wikiComments.filter((c) => c.page_id === sub.id).length === 1,
  })

  // ── 7. back to the galaxy; the phone ──
  await page.getByRole('group', { name: '은하 · 위키' }).getByRole('button', { name: '은하' }).click()
  await page.getByRole('group', { name: '별 지도' }).locator('g[role="button"]').first().waitFor()
  const back = new URL(page.url()).searchParams.get('view')
  const phone = await browser.newContext({ ...devices['iPhone 13'], reducedMotion: 'reduce' })
  const pp = await phone.newPage()
  pp.on('pageerror', (e) => errors.push(e.message))
  await pp.clock.setFixedTime(new Date(`${DAY}T17:30:00`))
  await pp.goto(BASE + `/projects/galaxy?date=${DAY}`)
  await pp.getByRole('button', { name: '예시 은하 만들기' }).click()
  await pp.getByRole('group', { name: '별 지도' }).locator('g[role="button"]').first().waitFor()
  await pp.getByRole('group', { name: '은하 · 위키' }).getByRole('button', { name: '위키' }).click()
  await pp.getByTestId('wiki-page-link').first().click()
  await pp.getByTestId('wiki-page').waitFor()
  const sw = await pp.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  const c9 = report.check({
    name: '은하를 누르면 별 지도로, 폰(iPhone 13)에서 위키는 옆 스크롤 없음',
    expected: '은하 → 주소에 view 없음 · 별 지도, 폰: 문서 너비 = 화면 너비 390, 글이 열림',
    actual: `view ${back ?? '없음'}, 폰 문서 ${sw[0]} / 화면 ${sw[1]}, 글 '${(await pp.getByTestId('wiki-page').locator('h2').innerText()).trim()}'`,
    how: '은하 버튼 뒤 URL, scrollWidth · innerWidth',
    pass: back === null && sw[0] === sw[1] && sw[1] === 390,
  })
  await report.shot(pp, { caption: '폰: 위키 목차 아래에 글', marks: [{ target: pp.getByTestId('wiki-page'), n: c9, label: '글' }] })
  await phone.close()

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('wiki: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
