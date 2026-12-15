// 2026-12-02: Team → Leave is now Calendar (/team/calendar; the old address still opens it), "Request calendar",
// and Upcoming — the next five that have not ended — as item cards (the shape of Home 업무 기록: reason · D-n · "…"
// only on what you can delete / person · kind chips · dates · length). Home 휴가 uses the same card.
// 2026-12-15: the bold note in words — n일째 · n일 남음 while it runs, 내일 시작 · n일 후 시작 before (was 진행 중 · 내일 · D-n).
// Demo mode, made-up names. REPORT=1 writes docs/test-reports/<date>-calendar/.
const { chromium } = require('playwright')
const { autoConfirm } = require('./confirm.cjs')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-02'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'calendar',
  title: 'Team → Calendar · Request calendar · Upcoming 5개(카드) · Home 휴가도 같은 카드',
  suite: 'tests/e2e/calendar.e2e.cjs',
  request:
    '1) team > leave를 Calendar로 2) 오른쪽 Request leave도 Request calendar로 3) 오른쪽 아래 this month를 upcoming으로, 앞으로 있을 5가지만 4) 그 목록도 5번의 기본형(카드)으로 5) UI의 기본 단위를 첨부한 카드처럼 — 설정 바꿀 게 없으면 … 없이. (결정) 카드 제목 = 사유, Home 휴가 위젯도 같은 카드로.',
  criteria: [
    'Team 메뉴 탭이 Calendar(주소 /team/calendar), 예전 주소 /team/leave?date=…는 날짜 그대로 Calendar로. Home 휴가 위젯의 바로가기도 Calendar.',
    '오른쪽 카드 제목 Request calendar · Upcoming. Upcoming은 오늘 기준 아직 안 끝난 일정 중 가까운 5개(지난 것 · 6번째는 없음).',
    '카드: 1줄 사유(없으면 종류) · 오늘 / n일째 · n일 남음 / 내일 시작 / n일 후 시작(2026-12-15, 전에는 진행 중 · 내일 · D-n) · 지울 수 있는 일정에만 …(본인 · 넣은 사람 · 관리자, 0032), 2줄 사람 칩(내 이름 — 2026-12-04부터 "나-" 없이) · 종류 칩 · 날짜 · 일수.',
    '… → 삭제 → 그 일정이 빠지고 다음 일정이 5번째로 올라옴.',
    'Home 휴가 위젯도 같은 카드(사람 · 종류 칩, 날짜 · 일수, 지울 수 있는 일정에만 …).',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await autoConfirm(page)
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 수 10:40), 데모 모드(나는 L2) + 데모 팀원(가상 이름)`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const press = async (locator) => {
    await page.mouse.move(700, 10)
    await locator.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(300)
    await locator.click()
  }
  const text = (s) => s.replace(/\s+/g, ' ').trim()

  await page.clock.setFixedTime(new Date(`${DAY}T10:40:00`))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  const s0 = await state()
  const me = s0.profiles.find((p) => p.id === 'demo-admin')
  const jia = s0.profiles.find((p) => p.name === '서지아')
  await page.evaluate(
    ([key, jiaId]) => {
      const s = JSON.parse(localStorage.getItem(key))
      const add = (id, user_id, leave_type, start_date, end_date, hours_per_day, note) => s.leaves.push({ id, user_id, leave_type, start_date, end_date, hours_per_day, note })
      add('lv-past', 'demo-admin', 'annual', '2026-11-20', '2026-11-25', 8, '지난 휴가')
      add('lv-now', 'demo-admin', 'sick', '2026-11-30', '2026-12-03', 8, '감기')
      add('lv-jia1', jiaId, 'half_am', '2026-12-03', '2026-12-03', 4, '병원 진료')
      add('lv-trip', 'demo-admin', 'annual', '2026-12-08', '2027-01-07', 8, '가족 여행')
      add('lv-jia2', jiaId, 'gemba_walk', '2026-12-15', '2026-12-15', 8, '2라인 점검')
      add('lv-par', 'demo-admin', 'parental', '2027-01-20', '2027-01-20', 8, '')
      add('lv-6th', 'demo-admin', 'annual', '2027-03-02', '2027-03-02', 8, '여섯째')
      s.profiles.find((p) => p.id === 'demo-admin').preferences.leaveTeam = [jiaId]
      // 2026-12-04: an admin's leave is not shown (admins are not on the team), so "me" is L2 here
      s.profiles.find((p) => p.id === 'demo-admin').role = 'l2'
      localStorage.setItem(key, JSON.stringify(s))
    },
    [STORE, jia.id],
  )

  // ── 1. the tab and the address ──
  await page.goto(BASE + `/team/leave?date=${DAY}`)
  const items = page.getByTestId('leave-item')
  await items.first().waitFor()
  const url = page.url().replace(BASE, '')
  const tab = page.locator('a[href^="/team/calendar"]').first()
  const tabText = text(await tab.innerText())
  const tabCurrent = await tab.getAttribute('aria-current')
  const leaveTabs = await page.locator('a[href^="/team/leave"]').count()
  const headings = (await page.locator('main h2').allInnerTexts()).map(text)
  report.check({
    name: 'Team 탭이 Calendar(/team/calendar), 예전 주소는 날짜 그대로 Calendar로 · 오른쪽 카드 제목 Request calendar · Upcoming',
    expected: `/team/leave?date=${DAY} → /team/calendar?date=${DAY}, 탭 'Calendar'(현재 탭), Leave 탭 없음, 카드 제목에 'Request calendar' · 'Upcoming'`,
    actual: `주소 ${url}, 탭 '${tabText}' aria-current=${tabCurrent}, Leave 탭 ${leaveTabs}개, 카드 제목 [${headings.join(', ')}]`,
    how: '예전 주소로 열기 → page.url, a[href^="/team/calendar"], main h2',
    pass: url === `/team/calendar?date=${DAY}` && /^(Calendar|캘린더)$/.test(tabText) && tabCurrent === 'page' && leaveTabs === 0 && headings.some((h) => /Request calendar|일정 신청/.test(h)) && headings.some((h) => /Upcoming|다가오는 일정/.test(h)),
  })

  // ── 2. Upcoming: the next five that have not ended ──
  const titles = async () => (await items.evaluateAll((els) => els.map((e) => e.querySelector('span[title]')?.textContent?.trim() ?? '')))
  const asides = async () => (await items.evaluateAll((els) => els.map((e) => e.querySelector('b')?.textContent?.trim() ?? '')))
  const t1 = await titles()
  const a1 = await asides()
  const c2 = report.check({
    name: 'Upcoming: 오늘 기준 아직 안 끝난 일정 중 가까운 5개(지난 휴가 · 6번째 없음), 오른쪽 굵은 글자 n일째 · n일 남음 · 내일 시작 · n일 후 시작',
    expected: "제목 [감기, 병원 진료, 가족 여행, 2라인 점검, Parental leave(사유 없음 → 종류)], 굵은 글자 [3일째 · 1일 남음, 내일 시작, 6일 후 시작, 13일 후 시작, 49일 후 시작]",
    actual: `제목 [${t1.join(', ')}], 굵은 글자 [${a1.join(', ')}]`,
    how: 'leave-item 카드의 제목 · 굵은 글자(가짜 시계 12/02)',
    pass: t1.join('|') === '감기|병원 진료|가족 여행|2라인 점검|Parental leave' && a1.join('|') === '3일째 · 1일 남음|내일 시작|6일 후 시작|13일 후 시작|49일 후 시작',
  })

  // ── 3. the card ──
  const first = items.first()
  const firstText = text(await first.innerText())
  const personBg = await first.getByTestId('leave-person').evaluate((e) => getComputedStyle(e).backgroundColor)
  const jiaCard = items.filter({ hasText: '병원 진료' })
  const jiaText = text(await jiaCard.innerText())
  const menus = await items.evaluateAll((els) => els.map((e) => (e.querySelector('button[aria-label^="More for"]') ? 'O' : '-')).join(''))
  report.check({
    name: '카드: 사유 · n일째 · n일 남음 · …(지울 수 있는 내 일정에만) / 사람 칩(내 이름, 나- 없이) · 종류 칩 · 날짜 · 일수',
    expected: `첫 카드 '감기 3일째 · 1일 남음 ${me.name} Sick leave 11/30–12/03 · 4일', 서지아 카드 '병원 진료 내일 시작 서지아 Half-day AM 12/03 · 4시간', … 있는 카드 O---O---O(내 일정만, 나는 L2), 사람 칩에 색`,
    actual: `첫 카드 '${firstText}', 서지아 카드 '${jiaText}', … ${menus.split('').join('-')}, 사람 칩 ${personBg}`,
    how: 'leave-item 글자, button[aria-label^="More for"], leave-person background-color',
    pass:
      firstText === `감기 3일째 · 1일 남음 ${me.name} Sick leave 11/30–12/03 · 4일` &&
      jiaText === '병원 진료 내일 시작 서지아 Half-day AM 12/03 · 4시간' &&
      menus === 'O-O-O' &&
      personBg !== 'rgba(0, 0, 0, 0)',
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: 'Calendar: 탭 이름 · Request calendar', marks: [{ target: tab, n: 1, label: 'Calendar 탭' }, { target: page.locator('section', { hasText: /Request calendar|일정 신청/ }).locator('h2'), n: 1, label: 'Request calendar' }] })
  const upcoming = page.locator('section', { has: page.getByTestId('leave-item') })
  await upcoming.evaluate((e) => e.scrollIntoView({ block: 'end' }))
  await page.waitForTimeout(300)
  await report.shot(page, { caption: 'Calendar → Upcoming: 가까운 5개를 카드로(내 일정에만 …)', marks: [{ target: upcoming, n: c2, label: 'Upcoming' }] })

  // ── 4. … → delete ──
  await press(first.getByRole('button', { name: /^More for/ }))
  const del = first.getByRole('button', { name: 'Delete leave' })
  await del.waitFor()
  await press(del)
  await page.waitForFunction(() => document.querySelector('[data-testid="leave-item"] span[title]')?.textContent?.trim() !== '감기')
  await page.waitForTimeout(300)
  const t2 = await titles()
  const gone = !(await state()).leaves.some((l) => l.id === 'lv-now')
  report.check({
    name: '… → 삭제 → 그 일정이 빠지고 6번째가 5번째로',
    expected: '제목 [병원 진료, 가족 여행, 2라인 점검, Parental leave, 여섯째], 저장소에서 감기 없음',
    actual: `제목 [${t2.join(', ')}], 감기 ${gone ? '없음' : '남음'}`,
    how: '첫 카드 … → Delete leave, localStorage leaves',
    pass: t2.join('|') === '병원 진료|가족 여행|2라인 점검|Parental leave|여섯째' && gone,
  })

  // ── 5. Home 휴가: the same card ──
  await page.goto(BASE + '/')
  await page.getByTestId('home-grid').waitFor()
  const rows = page.getByTestId('leave-row')
  await rows.first().waitFor()
  const homeRows = (await rows.allInnerTexts()).map(text)
  const homeMenus = await rows.evaluateAll((els) => els.map((e) => (e.querySelector('button[aria-label^="More for"]') ? 'O' : '-')).join(''))
  const chipsOk = await rows.evaluateAll((els) => els.every((e) => e.querySelector('[data-testid="leave-person"]') && e.querySelector('[data-testid="leave-type"]') && e.querySelector('[data-testid="leave-when"]')))
  const link = page.locator('[data-widget="leave"] a[href^="/team/calendar"]')
  const linkText = (await link.count()) ? text(await link.innerText()) : '(없음)'
  const c5 = report.check({
    name: 'Home 휴가 위젯도 같은 카드(앞으로 2주), 지울 수 있는 일정에만 …(내 일정), 바로가기는 Calendar',
    expected: `[병원 진료 내일 시작 서지아 Half-day AM 12/03 · 4시간 / 가족 여행 6일 후 시작 ${me.name} Annual leave 12/08–01/07 · 31일 / 2라인 점검 13일 후 시작 서지아 Gemba walk 12/15 · 1일], … ---O---, 칩 · 날짜 모두 있음, 바로가기 'Calendar'`,
    actual: `[${homeRows.join(' / ')}], … ${homeMenus.split('').join('-')}, 칩 · 날짜 ${chipsOk}, 바로가기 '${linkText}'`,
    how: 'Home leave-row 글자 · More for 버튼 · leave-person/type/when, 위젯 머리의 Calendar 링크',
    pass:
      homeRows.join('|') === `병원 진료 내일 시작 서지아 Half-day AM 12/03 · 4시간|가족 여행 6일 후 시작 ${me.name} Annual leave 12/08–01/07 · 31일|2라인 점검 13일 후 시작 서지아 Gemba walk 12/15 · 1일` &&
      homeMenus === '-O-' &&
      chipsOk &&
      linkText === 'Calendar',
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: 'Home 휴가: Upcoming과 같은 카드', marks: [{ target: page.locator('[data-widget="leave"]'), n: c5, label: '휴가' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('calendar: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
