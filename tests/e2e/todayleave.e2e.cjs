// 2026-12-08: the Home 휴가 widget is now 휴가 & 회사업무 캘린더, and a leave card on today (starts today or is under
// way) has a blue frame with 오늘 / 진행 중 as a blue badge — on Home and in Calendar → Upcoming (the same card).
// Demo mode, made-up names. REPORT=1 writes docs/test-reports/<date>-today-leave/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-08'
const STORE = 'timecrumbs-demo-v1'
const BLUE = 'rgb(48, 110, 255)'

const report = createReport({
  id: 'today-leave',
  title: '휴가 & 회사업무 캘린더: 이름 바꾸기 · 오늘 해당 카드 파랑 테두리 + 배지',
  suite: 'tests/e2e/todayleave.e2e.cjs',
  request:
    '휴가 & 회사 지정일 이라는곳 이름을, 휴가 & 회사업무 캘린더 로 이름을 바꿔주세요. 오늘 해당되는 카드는, 배경색을 조금 눈에 띄게 바꿀 수 있을까요? (결정) 비교 화면 A~D 중 C. 파랑 테두리 + 배지, 오늘 + 진행 중 모두.',
  criteria: [
    'Home 위젯 제목이 "휴가 & 회사업무 캘린더".',
    '오늘이 기간 안에 드는 카드(오늘 시작 · 진행 중)는 안쪽 2px 파랑(#306EFF) 테두리, 오늘 / 진행 중은 파랑 배지(흰 글자).',
    '앞으로의 카드(내일 · D-n)는 지금 그대로(테두리 · 배지 없음).',
    'Calendar → Upcoming의 같은 카드도 같은 모양. 휴대폰 화면에서 가로로 넘치지 않음.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×1000 · 390×844, 시계 ${DAY} 10:20 고정, 데모 모드 + 데모 팀원(가상 이름)`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const patch = (src, arg) =>
    page.evaluate(
      ([key, code, a]) => {
        const s = JSON.parse(localStorage.getItem(key))
        new Function('s', 'a', code)(s, a)
        localStorage.setItem(key, JSON.stringify(s))
      },
      [STORE, src, arg],
    )
  /** per card: its title, whether it is marked today, the frame and the badge */
  const cards = (testId) =>
    page.getByTestId(testId).evaluateAll((els) =>
      els.map((li) => {
        const badge = li.querySelector('[data-testid="leave-now"]')
        return {
          title: li.querySelector('span[title]')?.textContent ?? '',
          today: li.dataset.today === 'true',
          frame: getComputedStyle(li).boxShadow,
          badge: badge ? { text: badge.textContent, bg: getComputedStyle(badge).backgroundColor, color: getComputedStyle(badge).color } : null,
        }
      }),
    )
  const framed = (c) => c.frame.includes('inset') && c.frame.includes('48, 110, 255')
  const plain = (c) => !c.today && !c.badge && !c.frame.includes('48, 110, 255')
  const blueBadge = (c, text) => c.badge && c.badge.text === text && c.badge.bg === BLUE && c.badge.color === 'rgb(255, 255, 255)'

  await page.clock.setFixedTime(new Date(`${DAY}T10:20:00`))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  const s0 = await state()
  const ids = ['서지아', '오하린', '강민호'].map((n) => s0.profiles.find((p) => p.name === n).id)
  // under way (12/07–12/09), two that start today, and three ahead; a tall 휴가 widget so every card shows
  await patch(
    `const p = (id) => s.profiles.find((x) => x.id === id)
    p('demo-admin').role = 'l2'
    const add = (id, user_id, leave_type, start_date, end_date, hours_per_day, note, created_by) => s.leaves.push({ id, user_id, leave_type, start_date, end_date, hours_per_day, note, created_by })
    add('t1', a[1], 'gemba_walk', '2026-12-07', '2026-12-09', 8, '현장 점검')
    add('t2', 'demo-admin', 'gemba_walk', '2026-12-08', '2026-12-08', 4, '라인 점검')
    add('t3', a[0], 'parental', '2026-12-08', '2027-01-07', 8, '육아휴직', a[2])
    add('t4', a[1], 'gemba_walk', '2026-12-09', '2026-12-09', 8, '내일 점검')
    add('t5', a[2], 'annual', '2026-12-14', '2026-12-14', 8, '연차')
    add('t6', 'demo-admin', 'gemba_walk', '2026-12-15', '2026-12-15', 4, '다음 주 점검')
    p('demo-admin').preferences.leaveTeam = a
    p('demo-admin').preferences.home = [{ type: 'leave', w: 2, h: 3 }, { type: 'today', w: 1, h: 2 }]
    delete p('demo-admin').preferences.homeKnown`,
    ids,
  )

  // ── 1. Home: the new title, today's cards framed with a badge, the rest as before ──
  await page.goto(BASE + '/')
  await page.getByTestId('leave-row').first().waitFor()
  await page.waitForTimeout(800)
  const title = (await page.locator('[data-widget="leave"]').innerText()).split('\n')[0]
  const dateText = (await page.getByTestId('leave-today').innerText()).trim()
  const home = await cards('leave-row')
  const byTitle = (list, t) => list.find((c) => c.title === t)
  const todayHome = home.filter((c) => c.today).map((c) => c.title)
  const c1 = report.check({
    name: 'Home: 제목 "휴가 & 회사업무 캘린더"',
    expected: "제목 '휴가 & 회사업무 캘린더'로 시작(옆에 오늘 날짜 26-12-08)",
    actual: `'${title}' · 날짜 '${dateText}'`,
    how: '[data-widget=leave] 첫 줄 글자, leave-today 글자',
    pass: title.startsWith('휴가 & 회사업무 캘린더') && dateText === '26-12-08',
  })
  const c2 = report.check({
    name: 'Home: 오늘 해당 카드(진행 중 · 오늘) = 파랑 테두리 + 파랑 배지',
    expected: "표시된 카드 [현장 점검, 라인 점검, 육아휴직], 각각 안쪽 파랑 테두리, 배지 '2일째 · 1일 남음' · '오늘' · '오늘 시작 · 30일 남음'(파랑 바탕, 흰 글자)",
    actual: `[${todayHome}] · 테두리 ${['현장 점검', '라인 점검', '육아휴직'].map((t) => framed(byTitle(home, t) ?? { frame: '' })).join('/')} · 배지 ${['현장 점검', '라인 점검', '육아휴직'].map((t) => byTitle(home, t)?.badge?.text ?? '없음').join('/')} (${byTitle(home, '라인 점검')?.badge?.bg})`,
    how: 'leave-row data-today, box-shadow(inset · 48,110,255), leave-now 글자 · backgroundColor · color',
    pass:
      todayHome.join() === '현장 점검,라인 점검,육아휴직' &&
      ['현장 점검', '라인 점검', '육아휴직'].every((t) => framed(byTitle(home, t))) &&
      blueBadge(byTitle(home, '현장 점검'), '2일째 · 1일 남음') &&
      blueBadge(byTitle(home, '라인 점검'), '오늘') &&
      blueBadge(byTitle(home, '육아휴직'), '오늘 시작 · 30일 남음'),
  })
  const ahead = ['내일 점검', '연차', '다음 주 점검'].map((t) => byTitle(home, t))
  const c3 = report.check({
    name: 'Home: 앞으로의 카드(내일 · D-n)는 그대로',
    expected: '내일 점검 · 연차 · 다음 주 점검: 표시 · 테두리 · 배지 없음',
    actual: ahead.map((c) => (c ? `${c.title} ${plain(c) ? '그대로' : `바뀜(${c.frame})`}` : '없음')).join(', '),
    how: 'leave-row data-today 없음, leave-now 없음, box-shadow에 파랑 없음',
    pass: ahead.every((c) => c && plain(c)),
  })
  await page.mouse.move(5, 5)
  const widget = page.locator('[data-widget="leave"]')
  await report.shot(page, {
    caption: 'Home 휴가 & 회사업무 캘린더: 오늘 해당 카드 3장에 파랑 테두리 + 배지',
    marks: [
      { target: widget.locator('h2').first(), n: c1, label: '새 이름' },
      { target: page.locator('[data-testid="leave-row"][data-today]').first(), n: c2, label: '2일째 · 1일 남음' },
      { target: page.getByTestId('leave-row').filter({ hasText: '연차' }), n: c3, label: '그대로' },
    ],
  })

  // ── 2. Calendar → Upcoming: the same card, the same look ──
  await page.goto(BASE + `/team/calendar?date=${DAY}`)
  await page.getByTestId('leave-item').first().waitFor()
  await page.waitForTimeout(300)
  const cal = await cards('leave-item')
  const todayCal = cal.filter((c) => c.today)
  const c4 = report.check({
    name: 'Calendar → Upcoming: 같은 카드도 오늘 해당이면 파랑 테두리 + 배지',
    expected: '표시된 카드 3장(현장 점검 · 라인 점검 · 육아휴직) 모두 파랑 테두리 + 파랑 배지, 나머지는 그대로',
    actual: `[${todayCal.map((c) => `${c.title} ${framed(c) ? '테두리' : '-'} ${c.badge?.text ?? '-'}`).join(', ')}] · 나머지 ${cal.filter((c) => !c.today).map((c) => `${c.title} ${plain(c) ? '그대로' : '바뀜'}`).join(', ')}`,
    how: 'leave-item data-today, box-shadow, leave-now',
    pass:
      todayCal.map((c) => c.title).sort().join() === ['현장 점검', '라인 점검', '육아휴직'].sort().join() &&
      todayCal.every((c) => framed(c) && c.badge && c.badge.bg === BLUE) &&
      cal.filter((c) => !c.today).every(plain),
  })
  await report.shot(page, { caption: 'Calendar → Upcoming: 오늘 해당 카드도 같은 모양', marks: [{ target: page.locator('[data-testid="leave-item"][data-today]').first(), n: c4, label: '오늘 해당' }] })

  // ── 3. phone: nothing spills sideways ──
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(BASE + '/')
  await page.getByTestId('leave-row').first().waitFor()
  await page.waitForTimeout(500)
  const phone = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-testid="leave-row"][data-today]')]
    return {
      over: document.documentElement.scrollWidth - innerWidth,
      inside: rows.every((li) => {
        const b = li.querySelector('[data-testid="leave-now"]').getBoundingClientRect()
        const r = li.getBoundingClientRect()
        return b.right <= r.right + 0.5 && b.left >= r.left
      }),
      n: rows.length,
    }
  })
  const c5 = report.check({
    name: '휴대폰(390px): 가로 넘침 없음, 배지는 카드 안',
    expected: '넘침 0px, 오늘 해당 카드 3장의 배지가 카드 안',
    actual: `넘침 ${phone.over}px, ${phone.n}장, 카드 안 ${phone.inside}`,
    how: 'scrollWidth − innerWidth, leave-now 위치 ⊂ leave-row',
    pass: phone.over <= 0 && phone.n === 3 && phone.inside,
  })
  await page.locator('[data-widget="leave"]').scrollIntoViewIfNeeded()
  await report.shot(page, { caption: '휴대폰: 휴가 & 회사업무 캘린더', marks: [{ target: page.locator('[data-testid="leave-row"][data-today]').first(), n: c5, label: '카드 안' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('todayleave: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
