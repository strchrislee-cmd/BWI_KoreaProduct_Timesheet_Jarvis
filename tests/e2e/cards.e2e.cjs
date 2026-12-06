// 2026-12-02: the item card (ItemCard) as the basic unit of lists — Home 팀 진행 업무 · 새로운 소식 · 최근 공지 and
// the 게시판 list (the other converted lists are read by their own suites: pm, batchU, batchY, hub, myprojects,
// quicklinks). Each item: row 1 title + bold note on the right (+ … only where there is something to change), row 2
// small chips + a number on the right. Demo mode, made-up names. REPORT=1 writes docs/test-reports/<date>-cards/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-02'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'cards',
  title: '목록 카드(기본 단위): Home 팀 진행 업무 · 새로운 소식 · 최근 공지, 게시판',
  suite: 'tests/e2e/cards.e2e.cjs',
  request: '카드로 바꿀 만한 곳 중 추천 11곳을 모두 카드(1줄 제목 · 오른쪽 굵은 글자 · 필요할 때만 …, 2줄 칩 · 오른쪽 숫자)로.',
  criteria: [
    '각 목록의 한 줄이 카드: 둥근 흰 바탕, 1줄 굵은 제목 + 오른쪽 굵은 글자, 2줄 작은 칩 + 오른쪽 숫자.',
    'Home 팀 진행 업무: 지금 하는 일 · HH:MM부터 / 사람 색 칩 · 프로젝트 · 마지막 기록.',
    'Home 새로운 소식: 종류 아이콘 · 제목 · 시간(안 읽음 빨간 점) / 누가 · 종류 · 내용, 누르면 읽음 · 그 화면으로.',
    'Home 최근 공지 · 게시판: 제목(고정 핀 · 안 읽음 N) / 태그 · 쓴 사람 · 댓글 수 · 날짜.',
    '바꿀 것이 없는 카드에는 … 없음.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  // 공지 팝업 (2026-12-06, its own suite: noticepopup): the notices made here pop up when the app is opened — 오늘은 그만보기
  await page.addLocatorHandler(page.getByTestId('notice-popup'), () => page.getByLabel('오늘은 그만보기').click())
  report.env(`Chromium ${browser.version()}`, `1440×1000, 가짜 시계(${DAY} 수 13:40), 데모 모드(관리자) + 데모 팀원(가상 이름)`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const text = (s) => s.replace(/\s+/g, ' ').trim()
  // a card: rounded white li whose first row has a bold title span and (maybe) a bold note
  const shape = (loc) =>
    loc.evaluateAll((els) =>
      els.map((li) => {
        const row = li.querySelector('div.flex.items-center')
        const title = row?.querySelector('span.truncate')
        return {
          card: li.tagName === 'LI' && /rounded-control/.test(li.className) && /bg-white\/80/.test(li.className),
          title: title?.textContent?.trim() ?? '',
          aside: row?.querySelector(':scope > b')?.textContent?.trim() ?? '',
          chips: li.querySelector('div.text-\\[11px\\]') ? 'O' : '-',
          menu: li.querySelector('button[aria-label^="More for"], button[aria-label^="Options for"]') ? 'O' : '-',
        }
      }),
    )

  await page.clock.setFixedTime(new Date(`${DAY}T13:40:00`))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  await page.evaluate(
    ([key, day]) => {
      const s = JSON.parse(localStorage.getItem(key))
      const mate = (n) => s.profiles.find((p) => p.name === n).id
      const at = (h) => new Date(`${day}T${h}:00`).toISOString()
      const post = (id, author_id, title, tags, pinned, h) => s.boardPosts.push({ id, author_id, title, body: null, body_text: title, tags, pinned, created_at: at(h), updated_at: at(h) })
      post('bp-1', mate('한서윤'), '12월 설비 점검 일정', ['공지사항'], true, '09:00')
      post('bp-2', mate('서지아'), '시험 장비 예약 방법', ['일반'], false, '10:00')
      post('bp-3', 'demo-admin', '화면 바뀐 점 정리', ['업데이트 히스토리'], false, '11:00')
      s.boardComments.push({ id: 'bc-1', post_id: 'bp-2', author_id: mate('윤도현'), body: '감사합니다', created_at: at('10:30') })
      s.boardReads.push({ user_id: 'demo-admin', post_id: 'bp-3' })
      const news = (id, tab, kind, actor, title, detail, ref_id, h) => s.teamNews.push({ id, tab, kind, team: '설계팀', actor_id: mate(actor), title, detail, ref_id, card_id: null, created_at: at(h) })
      news('tn-1', 'team', 'notice', '한서윤', '12월 설비 점검 일정', '공지사항', 'bp-1', '09:00')
      news('tn-2', 'work', 'done', '서지아', '도면 검토', '회의 · 개발-설계변경', null, '12:10')
      news('tn-3', 'work', 'leave', '윤도현', '서지아 · Annual leave', '12/10–12/11 · 이사', null, '13:20')
      localStorage.setItem(key, JSON.stringify(s))
    },
    [STORE, DAY],
  )

  // ── 1. Home 팀 진행 업무 ──
  await page.goto(BASE + '/')
  await page.getByTestId('home-grid').waitFor()
  const doing = page.getByTestId('team-doing')
  await doing.first().waitFor()
  const d = await shape(doing)
  const doingText = (await doing.allInnerTexts()).map(text)
  const c1 = report.check({
    name: 'Home 팀 진행 업무: 카드(지금 하는 일 · HH:MM부터 / 사람 칩 · 프로젝트 · 마지막 기록), … 없음',
    expected: '모든 줄이 카드, 굵은 글자는 "HH:MM부터"(기록 없으면 비어 있음), 2줄 있음, … 없음',
    actual: `${d.length}줄, 카드 ${d.filter((x) => x.card).length}, 굵은 글자 [${d.map((x) => x.aside || '—').join(', ')}], 2줄 ${d.map((x) => x.chips).join('')}, … ${d.map((x) => x.menu).join('')} · 첫 줄 '${doingText[0]}'`,
    how: 'team-doing li의 모양(둥근 흰 바탕 · 1줄 제목 · b · 2줄) 확인',
    pass: d.length > 0 && d.every((x) => x.card && x.chips === 'O' && x.menu === '-' && (x.aside === '' || /^\d\d:\d\d부터$/.test(x.aside))) && d.some((x) => x.aside),
  })

  // ── 2. 새로운 소식 ──
  const widget = page.getByTestId('news')
  await widget.getByRole('tab', { name: /업무/ }).click()
  const items = widget.getByTestId('news-item')
  await items.first().waitFor()
  const n = await shape(items)
  const leaveItem = widget.locator('[data-kind="leave"]')
  const leaveHref = await leaveItem.locator('a').getAttribute('href')
  const unreadDot = await leaveItem.locator('[aria-label="안 읽음"]').count()
  const c2 = report.check({
    name: '새로운 소식 → 업무: 카드(제목 · 시간 · 빨간 점 / 누가 · 종류 · 내용), 일정 등록은 Calendar로',
    expected: "모든 소식이 카드(데모 팀원이 만든 새 업무 · Done 소식 + 넣어 둔 일정 등록), 2줄 있음, … 없음, 일정 등록 링크 /team/calendar, 그 카드에 안 읽음 점 1",
    actual: `제목 [${n.map((x) => x.title).join(', ')}], 카드 ${n.filter((x) => x.card).length}/${n.length}, 2줄 ${n.map((x) => x.chips).join('')}, … ${n.map((x) => x.menu).join('')}, 링크 ${leaveHref}, 점 ${unreadDot}`,
    how: 'news-item li 모양 · a[href] · aria-label 안 읽음',
    pass: n.length >= 2 && n.some((x) => x.title === '서지아 · Annual leave') && n.every((x) => x.card && x.chips === 'O' && x.menu === '-') && leaveHref === '/team/calendar' && unreadDot === 1,
  })

  // ── 3. 최근 공지 ──
  const notices = page.getByTestId('notice-row')
  await notices.first().waitFor()
  const no = await shape(notices)
  const pin = await notices.first().locator('[aria-label="상단 고정"]').count()
  const c3 = report.check({
    name: 'Home 최근 공지: 한 줄 카드(고정 핀 · 제목 · 안 읽음 N · 날짜)',
    expected: '첫 줄 12월 설비 점검 일정(핀), 모든 줄이 카드, … 없음',
    actual: `제목 [${no.map((x) => x.title).join(', ')}], 핀 ${pin}, 카드 ${no.filter((x) => x.card).length}/${no.length}, … ${no.map((x) => x.menu).join('')}`,
    how: 'notice-row li 모양 · 핀 aria-label',
    pass: no.length > 0 && /12월 설비 점검 일정/.test(no[0].title) && pin === 1 && no.every((x) => x.card && x.menu === '-'),
  })
  await page.mouse.move(700, 10)
  await report.shot(page, {
    caption: 'Home: 팀 진행 업무 · 최근 공지 · 새로운 소식이 같은 카드 모양',
    marks: [
      { target: page.locator('[data-widget="team"]'), n: c1, label: '팀 진행 업무' },
      { target: page.locator('[data-widget="notices"]'), n: c3, label: '최근 공지' },
      { target: page.locator('[data-widget="news"]'), n: c2, label: '새로운 소식' },
    ],
  })

  // ── 4. 게시판 ──
  await page.goto(BASE + '/board')
  const rows = page.getByTestId('board-row')
  await rows.first().waitFor()
  const b = await shape(rows)
  const rowText = (await rows.allInnerTexts()).map(text)
  const c4 = report.check({
    name: '게시판 목록: 카드(핀 · 제목 · 안 읽음 N / 태그 · 쓴 사람 · 댓글 수 · 날짜)',
    expected: '고정 글 먼저, 모든 줄이 카드 · 2줄 있음 · … 없음, 댓글 1개 글에 1, 날짜 2026-12-02',
    actual: `[${rowText.join(' / ')}], 카드 ${b.filter((x) => x.card).length}/${b.length}, 2줄 ${b.map((x) => x.chips).join('')}, … ${b.map((x) => x.menu).join('')}`,
    how: 'board-row li 모양 · 글자',
    pass: b.length === 3 && /12월 설비 점검 일정/.test(b[0].title) && b.every((x) => x.card && x.chips === 'O' && x.menu === '-') && rowText.some((t) => /시험 장비 예약 방법/.test(t) && / 1 /.test(` ${t} `)) && rowText.every((t) => t.includes('2026-12-02')),
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '게시판 목록: 한 글 = 카드 한 장', marks: [{ target: rows.first().locator('xpath=..'), n: c4, label: '게시판' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('cards: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
