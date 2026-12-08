// 2026-12-04: 휴가 — admins are not on the team (their leave is not shown on the Calendar or the Home 휴가 widget,
// not in the lists), a leave counts every day from the first to the last (weekends too), and Home 휴가 shows today
// as YY-MM-DD. Home cards: line 2 in invisible columns that meet from card to card (휴가 이름 | 종류 | 날짜 · 일수,
// 팀 진행 업무 이름 | Project | Type | 마지막 기록, 업무 기록 Project | Type | 상태 | 시간, 새로운 소식 사람 | 종류 | 내용),
// what does not fit ends in "…"; '등록: 이름' on the first line. Demo mode, made-up names.
// REPORT=1 writes docs/test-reports/<date>-home-grid/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-02'
const STORE = 'timecrumbs-demo-v1'
const LONG = '오하린 알렉산드라 크리스티나'

const report = createReport({
  id: 'home-grid',
  title: '휴가: 관리자 제외 · 주말 포함 일수 · 오늘 날짜(YY-MM-DD) · Home 카드 칸 맞춤(보이지 않는 그리드 · …)',
  suite: 'tests/e2e/homegrid.e2e.cjs',
  request:
    'Calendar에 관리자 휴가가 표시되는데 관리자는 제외(팀은 L1 · L2 · L3, 관리자는 서비스 제공자). 휴가 일정은 평일만 세지 말고 전체를 카운트. 홈 휴가 옆에 오늘 날짜를 YY-MM-DD로. 홈 카드 모두 시인성 — 보이지 않는 그리드 선을 두고 넘어가면 … 으로(긴 이름도 있고 짧은 이름도 있음), 기능 + 디자인. (결정) 휴가만(Calendar · Home 휴가), 칸은 제안대로: 휴가 이름 | 종류 | 날짜·일수, 팀 진행 업무 이름 | Project | Type | 마지막 기록, 업무 기록 Project | Type | 상태 | 시간, 새로운 소식 사람 | 종류 | 내용, 등록: 이름은 제목 줄로.',
  criteria: [
    '관리자의 휴가는 Calendar(달력 · Upcoming)와 Home 휴가에 안 나옴 — 관리자 본인이 볼 때도. 팀원 휴가 체크 목록과 Person 선택에도 관리자 없음. 휴가 기록은 그대로.',
    '일수는 첫날부터 끝날까지 모든 날(주말 포함): 금~월 4일, 12/08–01/07 31일.',
    'Home 휴가 제목 옆에 오늘 날짜 YY-MM-DD.',
    'Home 휴가 · 팀 진행 업무 · 업무 기록 · 새로운 소식: 둘째 줄의 칸이 카드마다 같은 자리(세로선이 맞음), 칸보다 긴 글자는 …(전체는 마우스를 올리면).',
    '넓은 위젯은 칸이 고정 너비, 좁은 위젯은 비율 — 좁은 팀 진행 업무는 "마지막 기록" 없이 시간만, 넓히면 "마지막 기록 n분 전".',
    "'등록: 이름'은 첫 줄(제목 줄)에.",
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×1000, 가짜 시계(${DAY} 수 13:40), 데모 모드 + 데모 팀원(가상 이름, 한 명은 아주 긴 이름)`)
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
  const text = (s) => s.replace(/\s+/g, ' ').trim()
  /** per card, the left edge of each grid cell, and whether every column meets from card to card */
  const columns = (testId) =>
    page.getByTestId(testId).evaluateAll((els) => {
      const rows = els.map((li) => [...li.querySelectorAll('.te-cell')].map((c) => Math.round(c.getBoundingClientRect().left)))
      const n = Math.max(0, ...rows.map((r) => r.length))
      const meet = rows.length >= 2 && Array.from({ length: n }, (_, i) => new Set(rows.map((r) => r[i])).size === 1).every(Boolean)
      return { rows, n, meet }
    })

  await page.clock.setFixedTime(new Date(`${DAY}T13:40:00`))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  const s0 = await state()
  const me = s0.profiles.find((p) => p.id === 'demo-admin')
  const byName = (n) => s0.profiles.find((p) => p.name === n)
  const [jia, harin, kang] = ['서지아', '오하린', '강민호'].map(byName)
  const projects = s0.projects.filter((p) => p.kind === 'timelog' && !p.hidden)
  const types = s0.workTypes
  // 강민호 is a second admin; 오하린 gets a very long name; my leave, theirs, and three cards of mine this week
  await patch(
    `const p = (id) => s.profiles.find((x) => x.id === id)
    p(a.kang).role = 'admin'
    p(a.harin).name = a.long
    const add = (id, user_id, leave_type, start_date, end_date, hours_per_day, note, created_by) => s.leaves.push({ id, user_id, leave_type, start_date, end_date, hours_per_day, note, created_by })
    add('lv-me', 'demo-admin', 'annual', '2026-12-04', '2026-12-07', 8, '주말 낀 휴가')
    add('lv-long', 'demo-admin', 'annual', '2026-12-08', '2027-01-07', 8, '긴 여행')
    add('lv-jia', a.jia, 'half_am', '2026-12-03', '2026-12-03', 4, '병원', 'demo-admin')
    add('lv-harin', a.harin, 'parental', '2026-12-10', '2026-12-10', 8, '')
    add('lv-kang', a.kang, 'annual', '2026-12-03', '2026-12-03', 8, '관리자 휴가')
    p('demo-admin').preferences.leaveTeam = [a.kang, a.jia, a.harin]
    const card = (id, q) => ({ id, user_id: 'demo-admin', label: '', sort_order: 1, updated_at: '2026-12-02T00:00:00.000Z', done_at: null, task_no: null, created_at: '2026-11-30T00:00:00.000Z', ...q })
    s.kanbanCards = s.kanbanCards.filter((c) => c.user_id !== 'demo-admin')
    s.kanbanCards.push(
      card('hg-a', { group_project_id: a.p[0], work_type_id: a.t[0], description: '도면 검토', status: 'doing' }),
      card('hg-b', { group_project_id: a.p[1], work_type_id: a.t[1], description: '시험 계획', status: 'todo' }),
      card('hg-c', { group_project_id: a.p[2], work_type_id: null, description: '회의록 정리', status: 'wait' }),
    )
    const slot = (i, q) => ({ user_id: 'demo-admin', work_date: '2026-12-01', slot_index: i, kind: 'work', label: '', details: '', focus: null, ...q })
    s.slots.push(slot(18, { group_project_id: a.p[0], work_type_id: a.t[0], description: '도면 검토' }), slot(19, { group_project_id: a.p[1], work_type_id: a.t[1], description: '시험 계획' }))`,
    { kang: kang.id, harin: harin.id, jia: jia.id, long: LONG, p: projects.slice(0, 3).map((p) => p.id), t: types.slice(0, 2).map((t) => t.id) },
  )

  // ── 1. as an admin: no admin's leave anywhere, not even my own ──
  await page.goto(BASE + `/team/calendar?date=${DAY}`)
  const items = page.getByTestId('leave-item')
  await items.first().waitFor()
  await page.waitForTimeout(300)
  const chipsOf = (id) => page.locator(`[data-testid="leave-chip"][data-person="${id}"]`).count()
  const listed = text(await page.locator('section', { hasText: '팀원 휴가' }).innerText())
  const person = page.getByRole('combobox', { name: 'Person' })
  const options = (await person.locator('option').allInnerTexts()).map(text)
  const upcomingPeople = await items.evaluateAll((els) => els.map((e) => e.dataset.person))
  const a1 = {
    myChips: await chipsOf('demo-admin'),
    kangChips: await chipsOf(kang.id),
    jiaChips: await chipsOf(jia.id),
    upcomingAdmins: upcomingPeople.filter((id) => id === 'demo-admin' || id === kang.id).length,
    kangListed: listed.includes('강민호'),
    optMe: options.some((o) => o.startsWith('나-')),
    optKang: options.includes('강민호'),
  }
  await page.goto(BASE + '/')
  await page.getByTestId('home-grid').waitFor()
  await page.getByTestId('leave-row').first().waitFor()
  const homeAdmins = await page.getByTestId('leave-row').evaluateAll((els, ids) => els.filter((e) => ids.includes(e.dataset.person)).length, ['demo-admin', kang.id])
  const kept = (await state()).leaves.filter((l) => ['lv-me', 'lv-long', 'lv-kang'].includes(l.id)).length
  const c1 = report.check({
    name: '관리자의 휴가는 안 나옴(나 = 관리자일 때도): 달력 · Upcoming · Home 휴가, 팀원 휴가 목록 · Person에도 관리자 없음, 기록은 그대로',
    expected: '달력 칩: 나 0 · 강민호(관리자) 0 · 서지아 1 이상, Upcoming에 관리자 0, 팀원 휴가에 강민호 없음, Person에 나- · 강민호 없음, Home 휴가에 관리자 0, 저장소의 관리자 휴가 3건 그대로',
    actual: `달력 칩: 나 ${a1.myChips} · 강민호 ${a1.kangChips} · 서지아 ${a1.jiaChips}, Upcoming에 관리자 ${a1.upcomingAdmins}, 팀원 휴가에 강민호 ${a1.kangListed ? '있음' : '없음'}, Person [${options.join(', ')}], Home 휴가에 관리자 ${homeAdmins}, 저장소 ${kept}건`,
    how: 'leave-chip[data-person] 수, leave-item data-person, 팀원 휴가 카드 글자, Person option, Home leave-row data-person, localStorage leaves',
    pass: a1.myChips === 0 && a1.kangChips === 0 && a1.jiaChips >= 1 && a1.upcomingAdmins === 0 && !a1.kangListed && !a1.optMe && !a1.optKang && homeAdmins === 0 && kept === 3,
  })

  // ── 2. as L2: my leave is back; every day counts ──
  await patch("s.profiles.find((p) => p.id === 'demo-admin').role = 'l2'")
  await page.goto(BASE + `/team/calendar?date=${DAY}`)
  await items.first().waitFor()
  await page.locator('[data-testid="leave-item"][data-person="demo-admin"]').first().waitFor()
  const cardOf = (note) => items.filter({ hasText: note }).first()
  const weekend = text(await cardOf('주말 낀 휴가').getByTestId('leave-when').innerText())
  const weekendHint = await cardOf('주말 낀 휴가').getByTestId('leave-when').getAttribute('title')
  const long = text(await cardOf('긴 여행').getByTestId('leave-when').innerText())
  const myChips = await chipsOf('demo-admin')
  const c2 = report.check({
    name: '일수는 주말 포함 모든 날: 금~월 4일, 12/08–01/07 31일 · 달력에도 주말까지',
    expected: "'12/04–12/07 · 4일'(마우스: 2026-12-04 ~ 2026-12-07 · 주말 포함), '12/08–01/07 · 31일', 달력(11/30 ~ 01/10, 6주)에 내 칩 4 + 31 = 35개(주말 칸에도)",
    actual: `'${weekend}'(${weekendHint}), '${long}', 내 칩 ${myChips}개`,
    how: 'Upcoming leave-when 글자 · title, leave-chip[data-person=나] 수',
    pass: weekend === '12/04–12/07 · 4일' && weekendHint === '2026-12-04 ~ 2026-12-07 · 주말 포함' && long === '12/08–01/07 · 31일' && myChips === 35,
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: 'Calendar: 관리자(강민호) 휴가 없음 · 일수는 주말 포함 · Upcoming 카드 칸 맞춤', marks: [{ target: cardOf('주말 낀 휴가'), n: c2, label: '4일' }, { target: page.locator('section', { hasText: '팀원 휴가' }).locator('h2'), n: c1, label: '관리자 없음' }] })

  // ── 3. Home 휴가: today's date, columns, "…", 등록 on the first line ──
  await page.goto(BASE + '/')
  await page.getByTestId('home-grid').waitFor()
  await page.locator('[data-testid="leave-row"][data-person="demo-admin"]').first().waitFor()
  await page.getByTestId('team-doing').first().waitFor()
  await page.getByTestId('work-record').first().waitFor()
  await page.waitForTimeout(400)
  const todayText = text(await page.getByTestId('leave-today').innerText())
  const c3 = report.check({
    name: 'Home 휴가 제목 옆 오늘 날짜 YY-MM-DD',
    expected: "'26-12-02'",
    actual: `'${todayText}'`,
    how: 'leave-today 글자',
    pass: todayText === '26-12-02',
  })
  const leaveCols = await columns('leave-row')
  const harinChip = page.locator(`[data-testid="leave-row"][data-person="${harin.id}"]`).getByTestId('leave-person')
  const clipped = await harinChip.evaluate((e) => ({ over: e.scrollWidth > e.clientWidth, ellipsis: getComputedStyle(e).textOverflow, title: e.getAttribute('title') }))
  const jiaRow = page.locator(`[data-testid="leave-row"][data-person="${jia.id}"]`)
  const byOnTop = await jiaRow.evaluate((li) => {
    const by = li.querySelector('[data-testid="leave-by"]')
    const top = li.querySelector('div.flex.items-center')
    return { onTop: !!by && top.contains(by), text: by?.textContent?.trim() ?? '' }
  })
  const c4 = report.check({
    name: 'Home 휴가: 이름 | 종류 | 날짜·일수 칸이 카드마다 같은 자리, 긴 이름은 …(전체는 마우스), 등록: 이름은 첫 줄',
    expected: `카드 2장 이상 · 칸 3(이름 · 종류 · 날짜) 모두 같은 x, '${LONG}' 칩은 넘쳐서 … (title에 전체), 서지아 카드의 '등록: 나'는 첫 줄`,
    actual: `카드 ${leaveCols.rows.length}장 · 칸 x [${leaveCols.rows.map((r) => r.join('/')).join(' | ')}] → ${leaveCols.meet ? '맞음' : '어긋남'}, 긴 이름 넘침 ${clipped.over} · text-overflow ${clipped.ellipsis} · title '${clipped.title}', '${byOnTop.text}' 첫 줄 ${byOnTop.onTop}`,
    how: 'leave-row 안 .te-cell 의 left, leave-person scrollWidth > clientWidth · text-overflow · title, leave-by 가 첫 줄(div.flex.items-center) 안',
    pass: leaveCols.meet && leaveCols.n === 3 && clipped.over && clipped.ellipsis === 'ellipsis' && clipped.title === LONG && byOnTop.onTop && byOnTop.text === '등록: 나',
  })

  // ── 4. 팀 진행 업무 · 업무 기록 · 새로운 소식 ──
  const teamCols = await columns('team-doing')
  const teamText = (await page.getByTestId('team-doing').allInnerTexts()).map(text)
  const teamWide = await page.locator('[data-testid="team-doing"] .te-wide').first().evaluate((e) => getComputedStyle(e).display)
  const workCols = await columns('work-record')
  const workText = (await page.getByTestId('work-record').allInnerTexts()).map(text)
  const news = page.getByTestId('news')
  await news.getByRole('tab', { name: /업무/ }).click()
  await news.getByTestId('news-item').first().waitFor()
  await page.waitForTimeout(300)
  const newsCols = await columns('news-item')
  const c5 = report.check({
    name: '팀 진행 업무(이름 | Project | Type | 마지막 기록) · 업무 기록(Project | Type | 상태 | 시간) · 새로운 소식(사람 | 종류 | 내용): 칸이 카드마다 같은 자리',
    expected: '세 위젯 모두 카드 2장 이상, 칸 수 4 · 4 · 3, 칸마다 x가 같음. 좁은 팀 진행 업무(1칸 너비)는 "마지막 기록" 없이 "n분 전"',
    actual: `팀 ${teamCols.rows.length}장 칸 ${teamCols.n} ${teamCols.meet ? '맞음' : '어긋남'} [${teamCols.rows.map((r) => r.join('/')).join(' | ')}] · 업무 기록 ${workCols.rows.length}장 칸 ${workCols.n} ${workCols.meet ? '맞음' : '어긋남'} [${workCols.rows.map((r) => r.join('/')).join(' | ')}] · 소식 ${newsCols.rows.length}장 칸 ${newsCols.n} ${newsCols.meet ? '맞음' : '어긋남'}, "마지막 기록 " display ${teamWide}, 팀 첫 카드 '${teamText[0]}'`,
    how: 'team-doing · work-record · news-item 안 .te-cell 의 left, .te-wide display',
    pass: teamCols.meet && teamCols.n === 4 && workCols.meet && workCols.n === 4 && newsCols.meet && newsCols.n === 3 && teamWide === 'none' && teamText.some((t) => /\d+분 전$/.test(t)) && !teamText.some((t) => t.includes('마지막 기록')),
  })
  await page.mouse.move(700, 10)
  await report.shot(page, {
    caption: 'Home: 휴가 · 팀 진행 업무 · 업무 기록 · 새로운 소식 — 둘째 줄의 칸이 카드마다 같은 자리, 넘치면 …',
    marks: [
      { target: page.locator('[data-widget="leave"]'), n: c4, label: '휴가' },
      { target: page.locator('[data-widget="team"]'), n: c5, label: '팀 진행 업무' },
      { target: page.locator('[data-widget="worklog"]'), n: c5, label: '업무 기록' },
      { target: page.locator('[data-widget="news"]'), n: c5, label: '새로운 소식' },
    ],
  })

  // ── 5. a wide 팀 진행 업무: fixed columns, "마지막 기록 n분 전" ──
  await patch(
    "const me = s.profiles.find((p) => p.id === 'demo-admin'); me.preferences.home = a; delete me.preferences.homeKnown",
    [{ type: 'team', w: 2, h: 2 }, { type: 'today', w: 1, h: 2 }, { type: 'worklog', w: 1, h: 2 }, { type: 'leave', w: 2, h: 1 }, { type: 'quicklinks', w: 2, h: 2 }, { type: 'notices', w: 2, h: 1 }, { type: 'news', w: 2, h: 2 }],
  )
  await page.reload()
  await page.getByTestId('team-doing').first().waitFor()
  await page.getByTestId('work-record').first().waitFor()
  await page.waitForTimeout(400)
  const wideCols = await columns('team-doing')
  const wideText = (await page.getByTestId('team-doing').allInnerTexts()).map(text)
  const narrowWork = await columns('work-record')
  const c6 = report.check({
    name: '넓힌 팀 진행 업무(2칸)는 "마지막 기록 n분 전", 칸은 그대로 맞음 · 좁힌 업무 기록(1칸)도 칸이 맞음',
    expected: '팀 진행 업무 카드에 "마지막 기록 n분 전", 칸 x 같음 · 1칸 업무 기록도 칸 x 같음',
    actual: `팀 첫 카드 '${wideText[0]}', 칸 ${wideCols.meet ? '맞음' : '어긋남'} [${wideCols.rows.map((r) => r.join('/')).join(' | ')}] · 업무 기록 ${narrowWork.meet ? '맞음' : '어긋남'} [${narrowWork.rows.map((r) => r.join('/')).join(' | ')}]`,
    how: '내 설정 home: team 2×2 · worklog 1×2, team-doing 글자 · .te-cell left',
    pass: wideCols.meet && wideText.some((t) => /마지막 기록 \d+(분|시간 \d+분) 전$/.test(t)) && narrowWork.meet,
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '팀 진행 업무를 2칸으로 넓히면 "마지막 기록 n분 전", 업무 기록을 1칸으로 좁혀도 칸은 맞음', marks: [{ target: page.locator('[data-widget="team"]'), n: c6, label: '넓힘' }, { target: page.locator('[data-widget="worklog"]'), n: c6, label: '좁힘' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('home-grid: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
