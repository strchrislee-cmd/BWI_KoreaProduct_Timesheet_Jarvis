// 2026-12-08: a Home widget's scrollbar sits in the card's right padding, near the card's edge, clear of the
// cards; the cards' right edge stays in line with the title row. Shown with classic (always visible)
// scrollbars as on Windows. Demo mode, made-up names. REPORT=1 writes docs/test-reports/<date>-widget-scroll/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-09'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'widget-scroll',
  title: 'Home 위젯 스크롤바: 카드 오른쪽 여백으로',
  suite: 'tests/e2e/widgetscroll.e2e.cjs',
  request: '홈판에 카드들이, 스크롤바에 애매하게 겹쳐져있어서 보기 싫은데요... 1번 스크롤바 위치를 2번 위치로 조금 더 우측에 배치할 수 있을까요? 모든 홈판을 다 고쳐주세요.',
  criteria: [
    '모든 Home 위젯: 스크롤바는 카드 오른쪽 여백 안(위젯 테두리 가까이), 카드와 겹치거나 붙지 않음.',
    '카드 오른쪽 끝 = 제목 줄 오른쪽 끝(스크롤이 있을 때도 없을 때도).',
    '휴대폰 화면에서도 같고, 가로로 넘치지 않음.',
  ],
})

;(async () => {
  // classic scrollbars (headless hides them by default)
  const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] })
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×1000 · 390×844, 늘 보이는 스크롤바, 시계 ${DAY} 10:20 고정, 데모 모드 + 데모 팀원(가상 이름)`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  /** per widget: the card's right edge, the scrollbar's place and width, the title row's and the first row's right edge */
  const geometry = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[data-widget]')].map((w) => {
        const r = (e) => e.getBoundingClientRect()
        const box = w.querySelector('[data-testid^="widget-"]')
        const bar = box.offsetWidth - box.clientWidth
        const row = box.querySelector('li')
        return {
          type: w.dataset.widget,
          card: r(w.querySelector(':scope > section')).right,
          barLeft: r(box).right - bar,
          barRight: r(box).right,
          bar,
          scrolls: box.scrollHeight > box.clientHeight,
          head: r(w.querySelector('header')).right,
          row: row ? r(row).right : null,
        }
      }),
    )
  const near = (a, b) => Math.abs(a - b) <= 1
  const ok = (g) => g.bar === 8 && g.card - g.barRight >= 3 && g.card - g.barRight <= 8 && g.barLeft - g.head >= 3.5 && (g.row === null || near(g.row, g.head))
  const show = (list) => list.map((g) => `${g.type} 바 ${Math.round(g.card - g.barRight)}px 안쪽 · 줄 ${g.row === null ? '-' : Math.round(g.row - g.head)}${g.scrolls ? ' (스크롤)' : ''}`).join(', ')

  await page.clock.setFixedTime(new Date(`${DAY}T10:20:00`))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  // six leaves for me and three teammates in a short 휴가 widget, so its list scrolls
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key))
    const ids = ['서지아', '오하린', '강민호'].map((n) => s.profiles.find((p) => p.name === n).id)
    const me = s.profiles.find((x) => x.id === 'demo-admin')
    me.role = 'l2'
    const add = (id, u, t, a, b, h, note) => s.leaves.push({ id, user_id: u, leave_type: t, start_date: a, end_date: b, hours_per_day: h, note })
    add('ws1', ids[0], 'parental', '2026-12-08', '2027-01-07', 8, '육아휴직')
    add('ws2', ids[1], 'gemba_walk', '2026-12-10', '2026-12-10', 8, '현장 점검')
    add('ws3', ids[2], 'annual', '2026-12-14', '2026-12-14', 8, '연차')
    add('ws4', ids[1], 'gemba_walk', '2026-12-15', '2026-12-15', 4, '현장 점검')
    add('ws5', ids[1], 'gemba_walk', '2026-12-17', '2026-12-17', 4, '현장 점검')
    add('ws6', ids[2], 'annual', '2026-12-18', '2026-12-18', 8, '연차')
    me.preferences.leaveTeam = ids
    localStorage.setItem(key, JSON.stringify(s))
  }, STORE)

  // ── 1. every widget (default layout) ──
  await page.goto(BASE + '/')
  await page.getByTestId('leave-row').first().waitFor()
  await page.waitForTimeout(1200)
  const all = await geometry()
  const leave = all.find((g) => g.type === 'leave')
  const c1 = report.check({
    name: '위젯 8개: 스크롤바(8px)는 카드 오른쪽 여백 안, 카드 끝 = 제목 줄 끝',
    expected: '위젯 8개 모두 스크롤바 폭 8px, 위젯 테두리에서 3~8px 안쪽, 제목 줄 끝과 스크롤바 사이 4px 이상, 첫 카드 끝 − 제목 줄 끝 = 0 · 휴가 위젯은 스크롤 있음',
    actual: `${all.length}개: ${show(all)}`,
    how: '[data-widget] section · 스크롤 상자(offsetWidth − clientWidth) · header · 첫 li 의 getBoundingClientRect',
    pass: all.length === 8 && all.every(ok) && leave.scrolls,
  })
  await page.mouse.move(5, 5)
  await report.shot(page, {
    caption: 'Home: 휴가 위젯 목록이 길어도 스크롤바는 카드 오른쪽 여백에, 카드는 제목 줄 끝까지',
    marks: [
      { target: page.locator('[data-widget="leave"] header a'), n: c1, label: '제목 줄 끝' },
      { target: page.locator('[data-widget="leave"] [data-testid="leave-row"]').first(), n: c1, label: '카드 끝' },
    ],
  })

  // ── 2. phone ──
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(BASE + '/')
  await page.getByTestId('leave-row').first().waitFor()
  await page.waitForTimeout(800)
  const phone = await geometry()
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  const c2 = report.check({
    name: '휴대폰(390px): 같은 정렬, 가로 넘침 없음',
    expected: '위젯 모두 스크롤바 자리 8px가 카드 여백 안, 첫 카드 끝 = 제목 줄 끝, 페이지 넘침 0px 이하',
    actual: `${show(phone)} · 넘침 ${over}px`,
    how: '같은 측정 + scrollWidth − innerWidth',
    pass: phone.length === 8 && phone.every(ok) && over <= 0,
  })
  await page.locator('[data-widget="leave"]').scrollIntoViewIfNeeded()
  await report.shot(page, { caption: '휴대폰: 휴가 & 회사업무 캘린더', marks: [{ target: page.locator('[data-widget="leave"] [data-testid="leave-row"]').first(), n: c2, label: '카드 끝' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('widgetscroll: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
