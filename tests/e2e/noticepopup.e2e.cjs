// 2026-12-06: 공지 팝업 — when the app is opened, the 공지사항 posts of the last 7 days pop up one at a time
// (pinned first, then the newest); 닫기 shows the next one; 오늘은 그만보기 hides every notice there is now until
// tomorrow (one written after that still pops up); after a week a notice no longer pops up. Other tags never do.
// Demo mode, made-up names and posts. REPORT=1 writes docs/test-reports/<date>-notice-popup/ (see report.cjs).
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'
const HIDE = 'te-notice-hide:demo-admin'
const DAY = '2026-12-07'

const report = createReport({
  id: 'notice-popup',
  title: '공지 팝업: 접속하면 1주일 안의 공지사항 · 닫으면 다음 공지 · 오늘은 그만보기',
  suite: 'tests/e2e/noticepopup.e2e.cjs',
  request:
    '게시판에 공지사항이 등록되면 접속하자마자 공지사항을 화면에 출력. 등록된 공지사항은 최소 1주일간 출력. 2개 이상이면 닫기를 눌러도 다음 공지사항이 출력. 다만 "오늘은 그만보기" 체크박스를 누르면 더 이상 표시 안 함. (결정) 오늘은 그만보기 = 지금 있는 공지 전부를 오늘 하루 숨김, 그 뒤 새로 등록된 공지는 오늘이라도 뜸.',
  criteria: [
    '공지사항이 없으면 팝업 없음. 1주일 안에 등록된 공지사항이 있으면 접속하자마자 팝업(제목 · 작성자 · 날짜 · 본문).',
    '2개 이상이면 닫기를 누를 때마다 다음 공지(상단 고정 먼저, 그다음 최신순), 제목 줄에 1/2 · 2/2.',
    '다시 접속하면(새로고침) 1주일 동안은 다시 뜸. 팝업으로 본 공지는 게시판에서 읽음.',
    '오늘은 그만보기를 체크하면 바로 닫히고 남은 공지도 오늘은 안 뜸. 그 뒤 새로 등록된 공지는 뜸. 다음 날에는 다시 뜸.',
    '등록 후 1주일이 지난 공지와 공지사항이 아닌 글(일반 등)은 뜨지 않음.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 월 09:10부터), 데모 모드(관리자) + 데모 팀원(가상 이름), 가상의 글`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const patch = (fn, arg) =>
    page.evaluate(
      ([key, src, a]) => {
        const s = JSON.parse(localStorage.getItem(key))
        new Function('s', 'a', src)(s, a)
        localStorage.setItem(key, JSON.stringify(s))
      },
      [STORE, fn, arg],
    )
  const popup = page.getByTestId('notice-popup')
  const dialog = page.getByRole('dialog', { name: /^공지사항/ })
  const heading = async () => (await dialog.getByRole('heading', { level: 2 }).innerText()).trim()
  const title = async () => (await page.getByTestId('notice-popup-title').innerText()).trim()
  // open the app at a time, wait for Home, and say what the popup shows (null: no popup)
  const seen = []
  const open = async (at, path = '/') => {
    await page.clock.setFixedTime(new Date(at))
    await page.goto(BASE + path)
    await page.getByTestId('dock').waitFor()
    await page.waitForTimeout(700)
    if (!(await popup.count())) return null
    const t = await title()
    seen.push(t)
    return t
  }
  const close = async () => {
    await dialog.getByRole('button', { name: /^닫기/ }).click()
    await page.waitForTimeout(300)
    if (!(await popup.count())) return null
    const t = await title()
    seen.push(t)
    return t
  }
  const doc = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })
  const ago = (days) => new Date(new Date(`${DAY}T09:10:00`).getTime() - days * 86_400_000).toISOString()

  // ── 0. no notices: no popup ──
  const none = await open(`${DAY}T09:10:00`, `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  const lead = (await state()).profiles.find((p) => p.name === '한서윤')
  report.check({ name: '공지사항이 없으면 팝업 없음', expected: '팝업 0개', actual: none === null ? '팝업 0개' : `팝업: ${none}`, how: 'notice-popup 수', pass: none === null })

  // two notices of this week (one pinned), one of 8 days ago, and a 일반 post of today
  const post = (id, title, days, tags, extra = {}) => ({ id, author_id: lead.id, title, body: doc(`${title} — 본문입니다.`), body_text: `${title} — 본문입니다.`, tags, pinned: false, created_at: ago(days), updated_at: ago(days), ...extra })
  await patch('s.boardPosts.push(...a)', [
    post('n-new', '12월 보안 점검 안내', 1, ['공지사항']),
    post('n-pin', '연말 휴무 일정', 3, ['공지사항'], { pinned: true }),
    post('n-old', '11월 정기 점검 결과', 8, ['공지사항']),
    post('g-talk', '점심 메뉴 이야기', 0.01, ['일반']),
  ])

  // ── 1. opening the app: the pinned notice first ──
  const first = await open(`${DAY}T09:10:00`)
  const head1 = first ? await heading() : ''
  const text1 = first ? (await popup.innerText()).replace(/\s+/g, ' ') : ''
  const c1 = report.check({
    name: '접속하자마자 공지 팝업: 상단 고정 공지가 먼저, 제목 · 작성자 · 날짜 · 본문',
    expected: "제목 줄 '공지사항 1/2', 글 '연말 휴무 일정', 한서윤 · 2026-12-04, 본문 보임",
    actual: `제목 줄 '${head1}', 글 '${first}', ${text1.includes('한서윤 · 2026-12-04') ? '한서윤 · 2026-12-04' : '작성자 · 날짜 없음'}, ${text1.includes('연말 휴무 일정 — 본문입니다.') ? '본문 보임' : '본문 없음'}`,
    how: 'Home을 열고 role=dialog 공지사항, notice-popup-title, 본문 글자',
    pass: head1 === '공지사항 1/2' && first === '연말 휴무 일정' && text1.includes('한서윤 · 2026-12-04') && text1.includes('연말 휴무 일정 — 본문입니다.'),
  })
  await report.shot(page, { caption: '접속하자마자 뜨는 공지 팝업 (1/2): 오늘은 그만보기 · 게시판에서 보기 · 닫기', marks: [{ target: dialog.locator('> div'), n: c1, label: '공지 팝업' }] })

  // ── 2. 닫기 → the next notice → 닫기 → none ──
  const second = await close()
  const head2 = second ? await heading() : ''
  const third = await close()
  const reads = (await state()).boardReads.filter((r) => r.user_id === 'demo-admin').map((r) => r.post_id).sort()
  report.check({
    name: '닫기를 누르면 다음 공지, 마지막 공지를 닫으면 끝. 팝업으로 본 공지는 게시판에서 읽음',
    expected: "두 번째 '12월 보안 점검 안내'(공지사항 2/2) → 닫으면 팝업 없음, 읽음 n-new · n-pin",
    actual: `두 번째 '${second}'(${head2}) → ${third === null ? '팝업 없음' : `또 뜸: ${third}`}, 읽음 ${reads.join(' · ')}`,
    how: '닫기 버튼 두 번, localStorage boardReads',
    pass: second === '12월 보안 점검 안내' && head2 === '공지사항 2/2' && third === null && reads.join() === 'n-new,n-pin',
  })

  // ── 3. opening the app again: they pop up again (for a week) ──
  const again = await open(`${DAY}T11:00:00`)
  const c3 = report.check({
    name: '다시 접속하면(새로고침) 다시 뜸 — 등록 후 1주일 동안',
    expected: "'연말 휴무 일정'이 다시 뜸 (공지사항 1/2)",
    actual: again ? `'${again}' (${await heading()})` : '팝업 없음',
    how: '11:00에 Home을 다시 열기',
    pass: again === '연말 휴무 일정' && (await heading()) === '공지사항 1/2',
  })

  // ── 4. 오늘은 그만보기: closes at once, the rest too, and nothing when the app is opened again today ──
  await report.shot(page, { caption: '오늘은 그만보기 체크박스', marks: [{ target: dialog.getByText('오늘은 그만보기'), n: c3 + 1, label: '오늘은 그만보기' }] })
  await dialog.getByLabel('오늘은 그만보기').click() // it closes at once (no checked state to wait for)
  await page.waitForTimeout(300)
  const afterHide = await popup.count()
  const kept = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), HIDE)
  const sameDay = await open(`${DAY}T15:00:00`)
  report.check({
    name: '오늘은 그만보기: 바로 닫히고 남은 공지도 안 뜸, 오늘 다시 접속해도 안 뜸',
    expected: `체크 뒤 팝업 0개, 저장 ${DAY} · n-new · n-pin, 15:00 접속 팝업 없음`,
    actual: `체크 뒤 팝업 ${afterHide}개, 저장 ${kept ? `${kept.day} · ${[...kept.ids].sort().join(' · ')}` : '없음'}, 15:00 접속 ${sameDay === null ? '팝업 없음' : `팝업: ${sameDay}`}`,
    how: `체크박스 → notice-popup 수, localStorage ${HIDE}, 다시 열기`,
    pass: afterHide === 0 && kept?.day === DAY && [...kept.ids].sort().join() === 'n-new,n-pin' && sameDay === null,
  })

  // ── 5. a notice written after that still pops up today (my own too) ──
  await patch('s.boardPosts.push(a)', { ...post('n-mine', '오후 3시 서버 점검', 0, ['공지사항']), author_id: 'demo-admin', created_at: new Date(`${DAY}T15:30:00`).toISOString(), updated_at: new Date(`${DAY}T15:30:00`).toISOString() })
  const fresh = await open(`${DAY}T16:00:00`)
  const headFresh = fresh ? await heading() : ''
  const c5 = report.check({
    name: '그 뒤 새로 등록된 공지는 오늘이라도 뜸 (내가 쓴 공지도)',
    expected: "'오후 3시 서버 점검'만 뜸 (제목 줄 '공지사항')",
    actual: fresh ? `'${fresh}' (제목 줄 '${headFresh}')` : '팝업 없음',
    how: '15:30에 쓴 공지를 넣고 16:00에 다시 열기',
    pass: fresh === '오후 3시 서버 점검' && headFresh === '공지사항',
  })
  await report.shot(page, { caption: '오늘은 그만보기 뒤에 새로 등록된 공지는 뜸', marks: [{ target: page.getByTestId('notice-popup-title'), n: c5, label: '새 공지' }] })

  // ── 6. 게시판에서 보기: opens the post, the popup is gone ──
  await dialog.getByRole('link', { name: '게시판에서 보기' }).click()
  await page.getByTestId('post-title').waitFor()
  const onBoard = { url: new URL(page.url()).pathname, popups: await popup.count(), title: (await page.getByTestId('post-title').innerText()).trim() }
  report.check({
    name: '게시판에서 보기: 그 글이 게시판에서 열리고 팝업은 닫힘',
    expected: "/board/n-mine, 글 '오후 3시 서버 점검', 팝업 0개",
    actual: `${onBoard.url}, 글 '${onBoard.title}', 팝업 ${onBoard.popups}개`,
    how: '링크 → 주소, post-title, notice-popup 수',
    pass: onBoard.url === '/board/n-mine' && onBoard.title === '오후 3시 서버 점검' && onBoard.popups === 0,
  })

  // ── 7. the next day: all the notices of the week again ──
  const nextDay = await open('2026-12-08T09:00:00')
  const headNext = nextDay ? await heading() : ''
  const order = [nextDay]
  for (let t = await close(); t; t = await close()) order.push(t)
  report.check({
    name: '다음 날 접속하면 1주일 안의 공지가 다시 뜸 (상단 고정 → 최신순)',
    expected: "'공지사항 1/3': 연말 휴무 일정 → 오후 3시 서버 점검 → 12월 보안 점검 안내",
    actual: `'${headNext}': ${order.join(' → ')}`,
    how: '2026-12-08 09:00에 열고 닫기를 끝까지',
    pass: headNext === '공지사항 1/3' && order.join('|') === '연말 휴무 일정|오후 3시 서버 점검|12월 보안 점검 안내',
  })

  // ── 8. after a week a notice stops, and the old one and the 일반 post never came up ──
  const day7 = await open('2026-12-11T09:00:00') // n-pin (12/04 09:10) is 6 days 23:50 old: still there
  const order7 = [day7]
  for (let t = await close(); t; t = await close()) order7.push(t)
  const day8 = await open('2026-12-14T16:00:00') // n-mine (12/07 15:30) is a week and 30 minutes old
  report.check({
    name: '등록 후 1주일이 지나면 안 뜸. 1주일 넘은 공지와 일반 글은 한 번도 안 뜸',
    expected: '12/11 09:00: 연말 휴무 일정 · 오후 3시 서버 점검 · 12월 보안 점검 안내 → 12/14 16:00: 팝업 없음, 뜬 적 없음: 11월 정기 점검 결과 · 점심 메뉴 이야기',
    actual: `12/11 09:00: ${order7.filter(Boolean).join(' · ') || '없음'} → 12/14 16:00: ${day8 === null ? '팝업 없음' : day8}, 뜬 적 ${seen.includes('11월 정기 점검 결과') || seen.includes('점심 메뉴 이야기') ? '있음' : '없음'}`,
    how: '시계를 12/11 · 12/14로 옮겨 다시 열기, 그동안 뜬 제목 모음',
    pass: order7.join('|') === '연말 휴무 일정|오후 3시 서버 점검|12월 보안 점검 안내' && day8 === null && !seen.includes('11월 정기 점검 결과') && !seen.includes('점심 메뉴 이야기'),
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('noticepopup: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
