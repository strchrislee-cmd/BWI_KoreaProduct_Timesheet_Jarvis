// 2026-12-04: 칩 글자 수 — every chip on the Home cards (Project · Type · 휴가 종류 · 소식 종류) and the Quick add Task
// chips is as wide as N 한글 characters (default 8; admins change it in 관리 with − / ＋, 5–12, for the whole team):
// shorter names leave the rest empty, longer ones end in "…", so Project and Type sit right next to each other at the
// same place on every card. Name chips are always 5 characters, without "나-". Demo mode, made-up names and tasks.
// REPORT=1 writes docs/test-reports/<date>-chip-width/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-02'
const STORE = 'timecrumbs-demo-v1'
const FIVE = '선우하늘빛' // a five-character name: fits the name chip
const LONG = '오하린 알렉산드라' // longer than five: ends in …
// chip widths at the Home card font (11px, px-1.5) and the Quick add font (13px, px-2)
const homeW = (n) => 11 * n + 12
const quickW = (n) => 13 * n + 16
const near = (a, b) => Math.abs(a - b) <= 1

const report = createReport({
  id: 'chip-width',
  title: '칩 글자 수: Home 카드 · Quick add 칩을 같은 너비로(기본 8글자, 관리에서 − / ＋) · Project · Type 붙이기 · 이름 칩 5글자',
  suite: 'tests/e2e/chipwidth.e2e.cjs',
  request:
    '카드 그리드 방향은 만족, 다만 칸 사이가 너무 떨어져 보기 안 좋음. 글자 수를 8글자로 제한하고, 이전처럼 Project · Type이 붙어 있게. 짧은 이름은 빈칸으로 채워 크기를 고정(통일성). Quick add에도 적용. (결정) 기본 8글자 + 관리자가 설정에서 − / ＋로 조정(팀 전체), 이름 칩은 "나-" 없이 다섯 글자 최대, Quick add도 같은 글자 수.',
  criteria: [
    'Home 업무 기록 · 휴가 · 새로운 소식: Project · Type · 휴가 종류 · 소식 종류 칩이 모두 같은 너비(8글자), 이름 칩은 5글자 너비. 짧은 이름도 같은 너비(남는 칸은 빈칸), 긴 이름은 …(전체는 마우스).',
    'Project 칩 바로 옆에 Type 칩(칸 사이 6px), 카드마다 같은 자리.',
    '이름 칩: 다섯 글자 이름은 다 보이고, 더 긴 이름은 …. 내 휴가 카드는 "나-" 없이 내 이름.',
    '좁은 위젯(1칸)은 Project · Type 칩이 함께 줄어들되 카드마다 같은 너비, 이름 칩은 그대로 5글자(다섯 글자 이름이 다 보임).',
    'Quick add Task 칩도 모두 같은 너비(같은 글자 수), 긴 이름은 ….',
    '관리 → 칩 글자 수: − / ＋로 5~12, 누르면 바로 저장(팀 설정), 미리보기 칩도 바뀜. 10글자로 바꾸면 Home · Quick add 칩이 10글자 너비 — 다시 열어도 그대로.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×1000, 가짜 시계(${DAY} 수 13:40), 데모 모드 + 데모 팀원(가상 이름)`)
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
  /** per card: each grid cell's chip (or text) — left, right, width, cut off or not */
  const chips = (testId) =>
    page.getByTestId(testId).evaluateAll((els) =>
      els.map((li) =>
        [...li.querySelectorAll('.te-cell')].map((c) => {
          const e = c.firstElementChild
          if (!e) return null
          const r = e.getBoundingClientRect()
          return { text: e.textContent.trim(), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), cut: e.scrollWidth > e.clientWidth, title: e.getAttribute('title') }
        }),
      ),
    )
  const col = (rows, i) => rows.map((r) => r[i]).filter(Boolean)
  const widths = (cells) => [...new Set(cells.map((c) => c.w))]
  const quickChips = () =>
    page
      .getByTestId('templates-panel')
      .locator('[data-testid="template-row"] td:nth-child(2) button')
      .evaluateAll((els) => els.map((e) => ({ text: e.textContent.trim(), w: Math.round(e.getBoundingClientRect().width), cut: e.scrollWidth > e.clientWidth, title: e.getAttribute('title') })))
  const openHome = async () => {
    await page.goto(BASE + '/')
    await page.getByTestId('home-grid').waitFor()
    await page.getByTestId('work-record').first().waitFor()
    await page.getByTestId('leave-row').first().waitFor()
    await page.getByTestId('team-doing').first().waitFor()
    await page.waitForTimeout(400)
  }
  const openQuick = async () => {
    await page.goto(BASE + `/work?date=${DAY}`)
    await page.getByTestId('templates-panel').getByTestId('template-row').first().waitFor()
    await page.waitForTimeout(300)
  }

  await page.clock.setFixedTime(new Date(`${DAY}T13:40:00`))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  const s0 = await state()
  const byName = (n) => s0.profiles.find((p) => p.name === n)
  const [jia, harin, kang] = ['서지아', '오하린', '강민호'].map(byName)
  const projects = s0.projects.filter((p) => p.kind === 'timelog' && !p.hidden)
  const types = s0.workTypes
  // I am an L2 (an admin's leave is not shown); 강민호 gets a five-character name, 오하린 a long one; leave, cards, Quick add
  await patch(
    `const p = (id) => s.profiles.find((x) => x.id === id)
    p('demo-admin').role = 'l2'
    p(a.kang).name = a.five
    p(a.harin).name = a.long
    const add = (id, user_id, leave_type, start_date, end_date, note) => s.leaves.push({ id, user_id, leave_type, start_date, end_date, hours_per_day: 8, note })
    add('cw-me', 'demo-admin', 'annual', '2026-12-04', '2026-12-07', '')
    add('cw-jia', a.jia, 'half_am', '2026-12-03', '2026-12-03', '')
    add('cw-kang', a.kang, 'gemba_walk', '2026-12-09', '2026-12-09', '')
    add('cw-harin', a.harin, 'parental', '2026-12-10', '2026-12-10', '')
    p('demo-admin').preferences.leaveTeam = [a.jia, a.kang, a.harin]
    const card = (id, q) => ({ id, user_id: 'demo-admin', label: '', sort_order: 1, updated_at: '2026-12-02T00:00:00.000Z', done_at: null, task_no: null, created_at: '2026-11-30T00:00:00.000Z', ...q })
    s.kanbanCards = s.kanbanCards.filter((c) => c.user_id !== 'demo-admin')
    s.kanbanCards.push(
      card('cw-a', { group_project_id: a.p[0], work_type_id: a.t[0], description: '도면 검토', status: 'doing' }),
      card('cw-b', { group_project_id: a.p[1], work_type_id: a.t[1], description: '시험 계획', status: 'todo' }),
      card('cw-c', { group_project_id: a.p[2], work_type_id: a.t[2], description: '회의록 정리', status: 'wait' }), // open (2026-12-08: a done card is only under 완료)
    )
    const now = new Date().toISOString()
    const tpl = (id, description, color, n) => ({ id, user_id: 'demo-admin', kind: 'work', group_project_id: a.p[0], label: '', description, work_type_id: null, sort_order: n, color, created_at: now })
    s.templates = [tpl('cw-q1', '회의', '#2BB5C9', 1), tpl('cw-q2', '도면 검토', '#E8736C', 2), tpl('cw-q3', '이메일 및 일반업무', '#9065B0', 3), tpl('cw-q4', '신제품 시험 장비 설계 검토', '#7FB069', 4)]`,
    { kang: kang.id, harin: harin.id, jia: jia.id, five: FIVE, long: LONG, p: projects.slice(0, 3).map((p) => p.id), t: types.slice(0, 3).map((t) => t.id) },
  )

  // ── 1. Home 업무 기록: Project | Type chips all 8 characters wide, right next to each other ──
  await openHome()
  const work = await chips('work-record')
  const wp = col(work, 0)
  const wt = col(work, 1)
  const ws = col(work, 2)
  const gaps = work.map((r) => r[1].left - r[0].right)
  const c1 = report.check({
    name: '업무 기록: Project · Type 칩이 모두 8글자 너비, Project 바로 옆에 Type(6px), 상태 칩도 같은 너비',
    expected: `카드 3장, Project · Type 칩 너비 모두 ${homeW(8)}px(11px × 8 + 여백), Type 왼쪽 − Project 오른쪽 = 6px, 상태 칩 너비 하나`,
    actual: `카드 ${work.length}장, Project [${widths(wp)}] · Type [${widths(wt)}], 칸 사이 [${gaps}], 상태 [${widths(ws)}], 칩 '${wp.map((c) => c.text).join("' '")}'`,
    how: 'work-record 안 .te-cell 첫 칩의 getBoundingClientRect 너비 · left · right',
    pass: work.length === 3 && [...wp, ...wt].every((c) => near(c.w, homeW(8))) && gaps.every((g) => near(g, 6)) && widths(ws).length === 1,
  })

  // ── 2. 휴가 · 새로운 소식: name chips 5 characters (no 나-), kind chips 8 ──
  const leave = await chips('leave-row')
  const ln = col(leave, 0)
  const lk = col(leave, 1)
  const five = ln.find((c) => c.text === FIVE)
  const long = ln.find((c) => c.title === LONG)
  const mine = await page.locator('[data-testid="leave-row"][data-person="demo-admin"]').getByTestId('leave-person').innerText()
  const news = page.getByTestId('news')
  await news.getByRole('tab', { name: /업무/ }).click()
  await news.getByTestId('news-item').first().waitFor()
  await page.waitForTimeout(300)
  const items = await chips('news-item')
  const nn = col(items, 0)
  const nk = col(items, 1)
  const c2 = report.check({
    name: '휴가 · 새로운 소식: 이름 칩 5글자 너비(다섯 글자는 다 보이고 더 길면 …, "나-" 없음), 종류 칩 8글자 너비',
    expected: `휴가 카드 4장 — 이름 칩 ${homeW(5)}px · 종류 칩 ${homeW(8)}px, '${FIVE}' 안 잘림, '${LONG}' …(title에 전체), 내 카드 이름 '${s0.profiles.find((p) => p.id === 'demo-admin').name}'; 소식 이름 칩 ${homeW(5)}px · 종류 칩 ${homeW(8)}px`,
    actual: `휴가 ${leave.length}장 — 이름 [${widths(ln)}] · 종류 [${widths(lk)}], '${FIVE}' 잘림 ${five?.cut}, 긴 이름 잘림 ${long?.cut} title '${long?.title}', 내 카드 '${mine}'; 소식 ${items.length}장 이름 [${widths(nn)}] · 종류 [${widths(nk)}]`,
    how: 'leave-row · news-item 안 .te-cell 첫 칩 너비, scrollWidth > clientWidth, title, 내 leave-person 글자',
    pass:
      leave.length === 4 && ln.every((c) => near(c.w, homeW(5))) && lk.every((c) => near(c.w, homeW(8))) && five && !five.cut && long && long.cut &&
      mine === s0.profiles.find((p) => p.id === 'demo-admin').name && !mine.startsWith('나-') &&
      items.length >= 2 && nn.every((c) => near(c.w, homeW(5))) && nk.every((c) => near(c.w, homeW(8))),
  })

  // ── 3. a narrow 팀 진행 업무 (1칸): the chips shrink together, the same width on every card ──
  const team = await chips('team-doing')
  const teamCols = [0, 1, 2].map((i) => widths(col(team, i)))
  const teamFive = col(team, 0).find((c) => c.text === FIVE)
  const c3 = report.check({
    name: '좁은 팀 진행 업무(1칸): Project · Type 칩이 함께 줄어들되 카드마다 같은 너비, 이름 칩은 그대로 5글자',
    expected: `카드 2장 이상, 칸마다 너비 하나, 이름 칩 ${homeW(5)}px · '${FIVE}' 안 잘림, Project · Type 칩은 ${homeW(8)}px 이하`,
    actual: `카드 ${team.length}장, 너비 이름 [${teamCols[0]}] · Project [${teamCols[1]}] · Type [${teamCols[2]}], '${FIVE}' 잘림 ${teamFive?.cut}`,
    how: 'team-doing 안 .te-cell 첫 칩 너비, scrollWidth > clientWidth',
    pass: team.length >= 2 && teamCols.every((w) => w.length === 1) && near(teamCols[0][0], homeW(5)) && teamFive && !teamFive.cut && teamCols[1][0] <= homeW(8) + 1 && teamCols[2][0] <= homeW(8) + 1,
  })
  await page.mouse.move(700, 10)
  await report.shot(page, {
    caption: 'Home (8글자): Project · Type · 휴가 종류 · 소식 종류 칩이 모두 같은 너비로 붙어 있고, 이름 칩은 5글자',
    marks: [
      { target: page.locator('[data-widget="worklog"]'), n: c1, label: '업무 기록' },
      { target: page.locator('[data-widget="leave"]'), n: c2, label: '휴가' },
      { target: page.locator('[data-widget="news"]'), n: c2, label: '새로운 소식' },
      { target: page.locator('[data-widget="team"]'), n: c3, label: '좁은 위젯' },
    ],
  })

  // ── 4. Quick add: every Task chip the same width ──
  await openQuick()
  const q8 = await quickChips()
  const c4 = report.check({
    name: 'Quick add Task 칩: 모두 8글자 너비, 짧은 이름도 같은 너비 · 긴 이름은 …',
    expected: `칩 4개 모두 ${quickW(8)}px(13px × 8 + 여백), '회의' · '도면 검토' 안 잘림, '이메일 및 일반업무'(10자) · '신제품 시험 장비 설계 검토' … (title에 전체)`,
    actual: q8.map((c) => `'${c.text}' ${c.w}px${c.cut ? ' …' : ''}`).join(', '),
    how: 'templates-panel 의 Task 칩 버튼 너비, scrollWidth > clientWidth, title',
    pass: q8.length === 4 && q8.every((c) => near(c.w, quickW(8)) && c.title === c.text) && !q8[0].cut && !q8[1].cut && q8[2].cut && q8[3].cut,
  })
  await report.shot(page, { caption: 'Quick add (8글자): Task 칩이 모두 같은 너비, 긴 이름은 …', marks: [{ target: page.getByTestId('templates-panel').locator('tbody'), n: c4, label: '같은 너비' }] })

  // ── 5. 관리 → 칩 글자 수: − / ＋, 5–12, saved at once ──
  await patch("s.profiles.find((p) => p.id === 'demo-admin').role = 'admin'")
  await page.goto(BASE + '/admin')
  const box = page.getByTestId('admin-chips')
  await box.waitFor()
  const minus = box.getByRole('button', { name: '칩 글자 수 줄이기' })
  const plus = box.getByRole('button', { name: '칩 글자 수 늘리기' })
  const shown = () => box.getByTestId('chip-chars').innerText()
  const start = await shown()
  for (let i = 0; i < 3; i++) await minus.click()
  const atMin = { n: await shown(), disabled: await minus.isDisabled() }
  for (let i = 0; i < 7; i++) await plus.click()
  const atMax = { n: await shown(), disabled: await plus.isDisabled() }
  await minus.click()
  await minus.click()
  await page.waitForTimeout(200)
  const ten = { n: await shown(), saved: (await state()).org.chip_chars, preview: await box.getByTestId('chip-preview').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width))) }
  const c5 = report.check({
    name: '관리 → 칩 글자 수: 처음 8글자, − / ＋로 5~12(끝에서는 버튼이 꺼짐), 누르면 바로 저장, 미리보기 칩도 바뀜',
    expected: `'8글자' → − 3번 '5글자'(− 꺼짐) → ＋ 7번 '12글자'(＋ 꺼짐) → − 2번 '10글자', 저장된 값 10, 미리보기 칩 ${quickW(10)}px`,
    actual: `'${start}' → '${atMin.n}'(− 꺼짐 ${atMin.disabled}) → '${atMax.n}'(＋ 꺼짐 ${atMax.disabled}) → '${ten.n}', 저장된 값 ${ten.saved}, 미리보기 [${ten.preview}]`,
    how: 'admin-chips 의 − / ＋ 버튼, chip-chars 글자, localStorage org.chip_chars, chip-preview 너비',
    pass: start === '8글자' && atMin.n === '5글자' && atMin.disabled && atMax.n === '12글자' && atMax.disabled && ten.n === '10글자' && ten.saved === 10 && ten.preview.every((w) => near(w, quickW(10))),
  })
  await box.scrollIntoViewIfNeeded()
  await report.shot(page, { caption: '관리 → 칩 글자 수: − / ＋ (팀 전체, 바로 저장) · 미리보기', marks: [{ target: box, n: c5, label: '10글자' }] })

  // ── 6. 10 characters everywhere, and still so after opening again ──
  await openHome()
  const work10 = await chips('work-record')
  const leave10 = await chips('leave-row')
  await openQuick()
  await page.reload()
  await page.getByTestId('templates-panel').getByTestId('template-row').first().waitFor()
  await page.waitForTimeout(300)
  const q10 = await quickChips()
  const c6 = report.check({
    name: '10글자로 바꾸면 Home 칩 · Quick add 칩이 10글자 너비(이름 칩은 그대로 5글자), 다시 열어도 그대로',
    expected: `업무 기록 Project · Type ${homeW(10)}px, 휴가 이름 ${homeW(5)}px · 종류 ${homeW(10)}px, Quick add ${quickW(10)}px — '이메일 및 일반업무'(10자)는 이제 다 보임`,
    actual: `업무 기록 [${widths([...col(work10, 0), ...col(work10, 1)])}], 휴가 이름 [${widths(col(leave10, 0))}] · 종류 [${widths(col(leave10, 1))}], Quick add ${q10.map((c) => `'${c.text}' ${c.w}px${c.cut ? ' …' : ''}`).join(', ')}`,
    how: '관리에서 10글자 → Home · Daily Log(새로고침 후) 칩 너비',
    pass:
      [...col(work10, 0), ...col(work10, 1)].every((c) => near(c.w, homeW(10))) && col(leave10, 0).every((c) => near(c.w, homeW(5))) && col(leave10, 1).every((c) => near(c.w, homeW(10))) &&
      q10.every((c) => near(c.w, quickW(10))) && !q10[2].cut && q10[3].cut,
  })
  await report.shot(page, { caption: 'Quick add (10글자): 칩이 모두 10글자 너비 — "이메일 및 일반업무"가 다 보임', marks: [{ target: page.getByTestId('templates-panel').locator('tbody'), n: c6, label: '10글자' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('chip-width: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
