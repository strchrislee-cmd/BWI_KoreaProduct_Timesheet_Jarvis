// 2026-12-01: 퀵링크 내 링크 → 팀 링크로 전환, and the Home 새로운 소식 widget — 팀공지 (공지사항 posts, team links
// added or turned) and 업무 (teammates' Done / DoneCheck, new tasks, urgent requests), each tab with its unread
// number (0 when none); opening an item marks it read, 모두 읽음 per tab. Demo mode (the demo store writes the
// news the database triggers of 0029 would), made-up names. REPORT=1 writes docs/test-reports/<date>-news/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const { autoConfirm } = require('./confirm.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'news',
  title: '퀵링크 팀 링크로 전환 · 새로운 소식 (팀공지 · 업무, 안 읽은 수, 모두 읽음)',
  suite: 'tests/e2e/news.e2e.cjs',
  request:
    '홈 퀵링크를 팀 링크로 전환하는 기능. 팀 링크로 전환하면 다른 사람에게는 새로운 정보이니 "새로운 소식" 칸: 공지사항 · 퀵링크 등 공용 정보는 새로운 소식-팀공지, 누군가 업무를 완료하면 새로운 소식-업무로 묶어 구분. 퀵링크의 내 링크 / 팀 링크처럼 탭, 안 읽은 내용이 있으면 숫자, 없으면 0. (결정) 팀공지 = 공지사항 새 글 · 팀 링크 추가 · 전환, 업무 = Done · DoneCheck · 긴급 요청 · 새 업무 시작, 업무 소식은 같은 팀(조직도 팀 이름)에게, 누르면 읽음 + 모두 읽음.',
  criteria: [
    'Home에 새로운 소식 위젯(기본 위젯, 예전 배치에도 맨 아래에): 탭 "팀공지 N" · "업무 N", 읽을 것이 없으면 0.',
    '링크 상세의 "팀 링크로 전환" → 확인 → 그 링크가 내 팀의 팀 링크가 되고, 히스토리에 "팀 링크로 전환", 새로운 소식 팀공지에 올라감(내가 한 것은 안 읽은 수에 안 셈).',
    '팀원의 소식(새 업무, 팀 링크, 공지)은 안 읽은 수에 셈. 누르면 그 하나가 읽음(공지는 글로 이동), "모두 읽음"이면 그 탭이 0.',
    '읽음은 새로 고쳐도 유지. 다른 팀의 업무 소식은 보이지 않음.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  // 공지 팝업 (2026-12-06, its own suite: noticepopup): the notices made here pop up when the app is opened — 오늘은 그만보기
  await page.addLocatorHandler(page.getByTestId('notice-popup'), () => page.getByLabel('오늘은 그만보기').click())
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 금 10:40), 데모 모드(관리자) + 데모 팀원(가상 이름)`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  await autoConfirm(page)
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
  const news = page.getByTestId('news')
  const count = async (tab) => (await news.getByTestId(`news-count-${tab}`).innerText()).trim()
  const items = () => news.getByTestId('news-item').evaluateAll((els) => els.map((e) => `${e.dataset.kind}:${e.dataset.unread === 'true' ? '안읽음' : '읽음'}:${e.dataset.title}`))
  const tab = (label) => news.getByRole('tab', { name: new RegExp(`^${label}`) })
  // the Dock comes up when the pointer is near the bottom: move away and bring the target to the middle first
  const press = async (locator) => {
    await page.mouse.move(700, 10)
    await locator.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(450)
    await locator.click()
  }
  const home = async () => {
    await page.goto(BASE + '/')
    await news.waitFor()
    await page.waitForTimeout(300)
  }

  await page.clock.setFixedTime(new Date(`${DAY}T10:40:00`))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  const s0 = await state()
  const me = s0.profiles.find((p) => p.id === 'demo-admin')
  const nameOf = (id) => s0.profiles.find((p) => p.id === id)?.name
  const teamWork = s0.teamNews.filter((n) => n.tab === 'work' && n.team === me.team && n.actor_id !== 'demo-admin')
  const otherTeam = s0.teamNews.filter((n) => n.team && n.team !== me.team)

  // ── 1. the widget, two tabs with their unread numbers ──
  await home()
  const widgets = await page.$$eval('[data-widget]', (els) => els.map((e) => e.dataset.widget))
  const tabs0 = (await news.getByRole('tab').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
  await press(tab('업무'))
  const work0 = await items()
  const c1 = report.check({
    name: 'Home 새로운 소식: 탭 팀공지 · 업무(· TimeLog수정제안, 2026-12-04)와 안 읽은 수(없으면 0), 업무 = 같은 팀 팀원의 새 업무',
    expected: `위젯 끝에 news, 탭 ['팀공지 0', '업무 ${teamWork.length}', '위키 0', 'TimeLog수정제안 0'] (위키 탭은 2026-12-13), 업무 목록 = ${me.team} 팀원의 새 업무 ${teamWork.length}개(모두 안 읽음), 다른 팀(${otherTeam.length}개)은 없음`,
    actual: `위젯 [${widgets.join(', ')}], 탭 [${tabs0.join(', ')}], 업무 [${work0.join(' / ')}]`,
    how: "data-widget 순서, role=tab 글자, news-item data-kind · data-unread, localStorage teamNews(team = 내 팀, 다른 사람)",
    pass:
      widgets.at(-1) === 'news' &&
      tabs0.join('|') === `팀공지 0|업무 ${teamWork.length}|위키 0|TimeLog수정제안 0` &&
      teamWork.length > 0 &&
      work0.length === teamWork.length &&
      work0.every((t) => t.startsWith('start:안읽음')) &&
      otherTeam.length > 0,
  })
  await report.shot(page, { caption: '새로운 소식: 업무 탭 — 같은 팀 팀원의 새 업무, 안 읽은 수', marks: [{ target: page.locator('[data-widget="news"]'), n: c1, label: '새로운 소식' }] })

  // ── 2. 내 링크 → 팀 링크 ──
  const ql = page.getByTestId('quicklinks')
  await ql.getByRole('textbox', { name: 'New quick link' }).fill('설계 표준 폴더 https://example.com/design-standard 설계 표준 문서')
  await ql.getByRole('button', { name: 'Add quick link' }).click()
  await press(ql.getByRole('button', { name: 'More 설계 표준 폴더' }))
  const detail = page.getByTestId('quick-detail')
  await detail.waitFor()
  await report.shot(page, { caption: '링크 상세: 팀 링크로 전환 버튼', marks: [{ target: detail.getByRole('button', { name: /팀 링크로 전환/ }), n: c1 + 1, label: '팀 링크로 전환' }] })
  await detail.getByRole('button', { name: /팀 링크로 전환/ }).click()
  await page.waitForTimeout(500)
  const history = await detail.getByTestId('quick-history-item').allInnerTexts()
  const shareBtnLeft = await detail.getByRole('button', { name: /팀 링크로 전환/ }).count()
  await detail.getByRole('button', { name: '닫기' }).click()
  const s2 = await state()
  const link = s2.quickLinks.find((l) => l.title === '설계 표준 폴더')
  const qlTabs = (await ql.getByRole('tab').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
  await press(tab('팀공지'))
  const team2 = await items()
  report.check({
    name: '팀 링크로 전환: 내 팀의 팀 링크가 되고 히스토리에 남음, 새로운 소식 팀공지에 올라감(내 것은 안 읽은 수 0)',
    expected: `링크 team = '${me.team}', 히스토리에 '팀 링크로 전환', 전환 버튼 사라짐, 퀵링크 탭 '팀 링크 · ${me.team} 1', 팀공지 [shared:읽음:설계 표준 폴더], 팀공지 수 0`,
    actual: `team = '${link?.team}', 히스토리 [${history.map((h) => h.replace(/\s+/g, ' ')).join(' / ')}], 버튼 ${shareBtnLeft}개, 퀵링크 탭 [${qlTabs.join(', ')}], 팀공지 [${team2.join(' / ')}], 수 ${await count('team')}`,
    how: 'New quick link 입력 → More → 팀 링크로 전환 → 확인, localStorage quickLinks · quickLinkNotes, news-item',
    pass:
      link?.team === me.team &&
      history.some((h) => h.includes('팀 링크로 전환')) &&
      shareBtnLeft === 0 &&
      qlTabs.some((t) => t === `팀 링크 · ${me.team} 1`) &&
      team2.length === 1 &&
      team2[0] === 'shared:읽음:설계 표준 폴더' &&
      (await count('team')) === '0',
  })

  // ── 3. teammates' news count; opening one marks it read; 모두 읽음 ──
  const mate = s0.profiles.find((p) => p.team === me.team && p.id !== 'demo-admin')
  const lead = s0.profiles.find((p) => p.team !== me.team && p.id !== 'demo-admin')
  await patch(
    `const now = new Date().toISOString()
     s.boardPosts.push({ id: 'post-1', author_id: a.lead, title: '12월 정기 점검 안내', body: { type: 'doc', content: [] }, body_text: '', tags: ['공지사항'], pinned: false, created_at: now, updated_at: now })
     s.quickLinks.push({ id: 'ql-mate', user_id: a.mate, team: a.team, title: '시험 장비 예약', description: '', url: 'https://booking.example.com', source_link_id: null, sort_order: 9, created_at: now, updated_at: now })
     s.teamNews.push({ id: 'n-notice', tab: 'team', kind: 'notice', team: null, actor_id: a.lead, title: '12월 정기 점검 안내', detail: '', ref_id: 'post-1', card_id: null, created_at: now })
     s.teamNews.push({ id: 'n-link', tab: 'team', kind: 'link', team: a.team, actor_id: a.mate, title: '시험 장비 예약', detail: '', ref_id: 'ql-mate', card_id: null, created_at: now })
     s.teamNews.push({ id: 'n-done', tab: 'work', kind: 'done', team: a.team, actor_id: a.mate, title: '도면 검토', detail: '회의 · 개발-설계변경', ref_id: null, card_id: null, created_at: now })`,
    { lead: lead.id, mate: mate.id, team: me.team },
  )
  await home()
  const before = { team: await count('team'), work: await count('work') }
  await press(tab('업무'))
  await press(news.locator('[data-testid="news-item"][data-kind="done"] button'))
  await page.waitForTimeout(400)
  const afterOne = await count('work')
  const doneRow = await news.locator('[data-testid="news-item"][data-kind="done"]').getAttribute('data-unread')
  const doneText = (await news.locator('[data-testid="news-item"][data-kind="done"]').innerText()).replace(/\s+/g, ' ')
  const c3 = report.check({
    name: '팀원의 소식은 안 읽은 수에 셈, 누르면 그 하나가 읽음',
    expected: `팀공지 2(공지 · ${nameOf(mate.id)}의 팀 링크), 업무 ${teamWork.length + 1} → 누른 뒤 ${teamWork.length}, 누른 'Done · 도면 검토'는 읽음, 줄에 이름 · Done · Project · Type`,
    actual: `팀공지 ${before.team}, 업무 ${before.work} → ${afterOne}, done 안읽음=${doneRow}, "${doneText}"`,
    how: '다른 사람의 소식 3개를 저장소에 넣고 Home, 업무 탭의 done 항목 누르기, news-count-work · data-unread',
    pass: before.team === '2' && before.work === String(teamWork.length + 1) && afterOne === String(teamWork.length) && doneRow === 'false' && doneText.includes(nameOf(mate.id)) && doneText.includes('Done') && doneText.includes('도면 검토'),
  })
  await report.shot(page, { caption: '업무 탭: 누른 Done 소식은 읽음(빨간 점 없음), 나머지는 안 읽음', marks: [{ target: news.locator('[data-testid="news-item"][data-kind="done"]'), n: c3, label: '읽음' }, { target: news.getByTestId('news-count-work'), n: c3, label: '안 읽은 수' }] })
  await press(news.getByRole('button', { name: '모두 읽음' }))
  await page.waitForTimeout(400)
  const workAll = await count('work')
  const workDisabled = await news.getByRole('button', { name: '모두 읽음' }).isDisabled()
  await press(tab('팀공지'))
  await press(news.locator('[data-testid="news-item"][data-kind="notice"] a'))
  await page.waitForURL(/\/board\/post-1/)
  const boardUrl = new URL(page.url()).pathname
  await home()
  const teamAfterNotice = await count('team')
  await press(news.getByRole('button', { name: '모두 읽음' }))
  await page.waitForTimeout(400)
  const teamAll = await count('team')
  await page.reload()
  await news.waitFor()
  await page.waitForTimeout(300)
  const kept = { team: await count('team'), work: await count('work') }
  report.check({
    name: '모두 읽음 → 그 탭 0, 공지를 누르면 글로 이동하고 읽음, 새로 고쳐도 그대로',
    expected: "업무 모두 읽음 → '0'(버튼 꺼짐), 공지 누름 → /board/post-1, 팀공지 2 → 1, 모두 읽음 → 0, 새로 고침 뒤 팀공지 0 · 업무 0",
    actual: `업무 '${workAll}'(꺼짐 ${workDisabled}), ${boardUrl}, 팀공지 ${before.team} → ${teamAfterNotice} → ${teamAll}, 새로 고침 뒤 ${kept.team} · ${kept.work}`,
    how: '업무 탭 모두 읽음, 팀공지 탭 notice 항목 누르기, 모두 읽음, page.reload',
    pass: workAll === '0' && workDisabled && boardUrl === '/board/post-1' && teamAfterNotice === '1' && teamAll === '0' && kept.team === '0' && kept.work === '0',
  })
  await report.shot(page, { caption: '모두 읽음 뒤: 팀공지 0 · 업무 0', marks: [{ target: page.locator('[data-widget="news"]'), n: c3 + 1, label: '0' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('news: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
