// 2026-11-29: Home widgets (add · remove · move · resize, 업무 기록 · 휴가), Team → Leave teammates,
// Non-Work items in Mapping (admins add; colour per item), Type colours as my own, Work log name,
// Group Timesheet switched off. 2026-12-01: widgets added to Home later join a saved layout at the end,
// one the person removed stays removed. Demo mode. REPORT=1 writes docs/test-reports/<date>-home-widgets/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27'
const STORE = 'timecrumbs-demo-v1'
const PURPLE = 'rgb(144, 101, 176)'

const report = createReport({
  id: 'home-widgets',
  title: 'Home 위젯 · Leave 팀원 · Non-Work 추가 · Type 색 · Work log · Group Timesheet 끄기',
  suite: 'tests/e2e/home.e2e.cjs',
  request:
    '1) Group Timesheet 탭 삭제(목적을 가늠하기 어려움). 2) Home을 초기 설계처럼 위젯을 추가하는 형태로, 위젯 크기 조절, 배치 편집: 오늘 내 업무(좋음) · 팀 진행 업무 · 오래 머문 카드 → 업무 기록 · Leave 정보 위젯. 3) My Work → Work log. 4) Team > Leave에 팀원을 체크박스로. 5) Mapping에서 Non-Work 추가, Non-Work 색, Type 색. (결정) 그룹 시트 내보내기는 지우지 않고 비활성화, 휴가는 모두에게 공개(메모는 본인 · 관리자), 업무 기록은 7일 넘지 않아도 기간별로 오래 걸린 일이 위로(걸린 날수 n일째), Non-Work · Type은 Project와 같게(관리자가 추가, 색은 각자), 휴가 위젯은 나 + Leave에서 체크한 팀원.',
  criteria: [
    'Dock과 제목은 Work log, 팀 묶음에 Group Timesheet 탭이 없고 예전 주소는 Org Chart로(코드는 남김).',
    'Home 기본 위젯 4개(오늘 내 업무 · 팀 진행 업무 · 업무 기록 · 휴가). 배치 편집: 모서리를 끌면 칸 단위로 크기, 손잡이를 끌면 순서, × 로 빼고 + 로 넣기, 저장하면 새로 고쳐도 유지, 취소하면 그대로.',
    '업무 기록: 이번 주 · 이번 달 · 전체 중 고른 기간에 진행한 카드, 걸린 날수가 많은 순(7일 아래도), 그 기간의 시간. 끝난 카드는 완료 탭에만 "n일 걸림"으로(2026-12-08).',
    '휴가 위젯: 나와 Team → Leave에서 체크한 팀원의 앞으로 2주 휴가만.',
    'Team → Leave: 팀원 체크박스(모두 공개), 체크한 사람의 휴가가 이름 · 색과 함께 달력에.',
    'Mapping: 관리자가 Non-Work를 추가 · 삭제, 항목마다 내 색, Daily Log에서 그 이름은 Non-Work로 저장되고 칩은 그 색. Type 목록의 색은 각자 내 색(팀 기본 색은 그대로).',
    '(2026-12-01) 예전에 저장한 배치에도 그 뒤에 생긴 위젯(퀵링크 · 최근 공지)이 맨 아래에 기본 크기로 들어오고, 사람이 직접 빼고 저장한 위젯은 다시 들어오지 않음.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  // reduced motion: widgets jiggle while editing, which Playwright would wait out forever
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 금 10:40), 데모 모드(관리자) + 데모 팀원(가상 이름)`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const patch = (fn, arg) => page.evaluate(([key, src, a]) => {
    const s = JSON.parse(localStorage.getItem(key))
    new Function('s', 'a', src)(s, a)
    localStorage.setItem(key, JSON.stringify(s))
  }, [STORE, fn, arg])
  const tabsOf = () => page.locator('main nav').first().getByRole('link').allInnerTexts()
  const heading = () => page.locator('main h1').first().innerText()
  const sameBg = (locator, cssExpr) =>
    locator.evaluate((el, expr) => {
      const probe = document.createElement('span')
      probe.style.backgroundColor = expr
      document.body.append(probe)
      const want = getComputedStyle(probe).backgroundColor
      probe.remove()
      return getComputedStyle(el).backgroundColor === want
    }, cssExpr)
  const cell = (i, col) => page.getByTestId('grid-scroll').locator(`[data-cell="${i}:${col}"]`)
  const sizes = () => page.$$eval('[data-widget]', (els) => els.map((e) => `${e.dataset.widget} ${e.dataset.w}×${e.dataset.h}`))

  await page.clock.setFixedTime(new Date(`${DAY}T10:40:00`))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  const s0 = await state()
  const jia = s0.profiles.find((p) => p.name === '서지아')
  const seo = s0.profiles.find((p) => p.name === '한서윤')
  const meeting = s0.projects.find((p) => p.system_key === 'meeting')
  const general = s0.projects.find((p) => p.system_key === 'general')
  const proj = s0.projects.find((p) => p.kind === 'timelog' && !p.system_key && !p.hidden)

  // ── 1. Work log, Group Timesheet off ──
  await page.goto(BASE + `/work?date=${DAY}`)
  await page.getByTestId('grid-scroll').waitFor()
  const work = { title: await heading(), dock: await page.locator('[aria-label="Work log · Chronos"]').count() }
  await page.goto(BASE + `/team?date=${DAY}`)
  await page.getByRole('link', { name: 'Org Chart' }).waitFor()
  const teamTabs = await tabsOf()
  await page.goto(BASE + `/team/group?date=${DAY}`)
  await page.waitForURL((u) => u.pathname === '/team/calendar')
  report.check({
    name: 'My Work → Work log, Group Timesheet 꺼짐(탭 없음, 예전 주소는 Calendar)',
    expected: "제목 'Work log', Dock 'Work log · Chronos', 팀 탭 [Calendar, Requests, Org Chart], /team/group → /team/calendar",
    actual: `제목 '${work.title}', Dock ${work.dock}개, 팀 탭 [${teamTabs.join(', ')}], ${new URL(page.url()).pathname}`,
    how: 'main h1, Dock aria-label, 팀 묶음 탭, /team/group 주소 이동',
    pass: work.title === 'Work log' && work.dock === 1 && teamTabs.join('|') === 'Calendar|Requests|Org Chart' && new URL(page.url()).pathname === '/team/calendar',
  })

  // ── 2. Mapping: add a Non-Work item, its own colour, Daily Log uses it ──
  await page.goto(BASE + `/projects/mapping?date=${DAY}`)
  await page.getByTestId('group-nonwork').waitFor()
  await page.getByLabel('New Non-Work').fill('교육')
  await page.getByRole('button', { name: 'Non-Work 추가' }).click()
  await page.locator('[data-testid="nonwork-row"][data-name="교육"]').waitFor()
  const names = await page.getByTestId('nonwork-row').evaluateAll((els) => els.map((e) => e.dataset.name))
  await page.locator('[data-testid="nonwork-row"][data-name="교육"]').getByLabel('Color of 교육').click()
  const menu = page.getByRole('dialog', { name: 'Option menu' })
  await menu.waitFor()
  await menu.getByRole('button', { name: '보라색' }).click()
  await page.waitForTimeout(300)
  const swatch = async (name) => page.locator(`[data-testid="nonwork-row"][data-name="${name}"]`).getByLabel(`Color of ${name}`).evaluate((e) => getComputedStyle(e).backgroundColor)
  const sw = { edu: await swatch('교육'), lunch: await swatch('점심') }
  await page.mouse.move(700, 10)
  const c2 = report.check({
    name: 'Mapping: 관리자가 Non-Work 추가, 항목마다 내 색',
    expected: "NON-WORK [점심, 휴식, 퇴근, 교육], 교육만 보라색(점심은 그대로)",
    actual: `[${names.join(', ')}], 교육 ${sw.edu}, 점심 ${sw.lunch}`,
    how: 'New Non-Work → Non-Work 추가, nonwork-row, Color of 교육 → 보라색',
    pass: names.join('|') === '점심|휴식|퇴근|교육' && sw.edu === PURPLE && sw.lunch !== PURPLE,
  })
  await report.shot(page, { caption: 'Mapping 맨 아래 NON-WORK: 교육 추가(관리자), 항목마다 내 색', marks: [{ target: page.locator('[data-testid="nonwork-row"][data-name="교육"]'), n: c2, label: '교육 · 보라색' }, { target: page.getByLabel('New Non-Work'), n: c2, label: 'Non-Work 추가' }] })
  await page.keyboard.press('Escape')
  await page.mouse.click(5, 5)

  // Type colour from the Mapping Type list is my own (the team colour stays)
  const typeSwatch = page.getByRole('table', { name: 'Type list' }).getByLabel('Color of 지원-8D')
  await typeSwatch.click()
  await menu.waitFor()
  await menu.getByRole('button', { name: '파란색' }).click()
  await page.waitForTimeout(400)
  const sType = await state()
  const w8d = sType.workTypes.find((w) => w.name === '지원-8D')
  const myType = sType.profiles.find((p) => p.id === 'demo-admin').preferences.categoryColors?.[`type:${w8d.id}`]
  const listBlue = await sameBg(typeSwatch, '#337EA9')
  report.check({
    name: 'Mapping의 Type 색은 각자 내 색 (팀 기본 색은 그대로)',
    expected: "지원-8D 견본 파란색, 내 설정 type:<id> = #337EA9, 저장된 팀 색 #E5534B 그대로",
    actual: `견본 ${listBlue ? '파란색' : '다른 색'}, 내 설정 ${myType}, 팀 색 ${w8d.color}`,
    how: 'Type list → Color of 지원-8D → 파란색, profiles.preferences.categoryColors, workTypes.color',
    pass: listBlue && myType === '#337EA9' && w8d.color === '#E5534B',
  })
  await page.keyboard.press('Escape')
  await page.mouse.click(5, 5)

  // typed in the Daily Log, 교육 is Non-Work and its chip has the item colour
  await page.goto(BASE + `/work?date=${DAY}`)
  await cell(20, 'category').click()
  await page.evaluate((t) => navigator.clipboard.writeText(t), '교육')
  await page.keyboard.press('Control+V')
  await page.waitForTimeout(700)
  const slot20 = (await state()).slots.find((s) => s.user_id === 'demo-admin' && s.work_date === DAY && s.slot_index === 20)
  const eduChip = page.locator('[role="row"][data-slot="20"]').getByTestId('project-chip')
  const eduPurple = await sameBg(eduChip, 'color-mix(in srgb, #9065B0 42%, white)')
  await cell(22, 'category').click()
  await page.keyboard.type('교')
  const listed = await page.getByRole('option', { name: /교육/ }).count()
  await page.keyboard.press('Escape')
  const c3 = report.check({
    name: 'Daily Log: 추가한 Non-Work는 드롭다운에 나오고 Non-Work로 저장, 칩은 그 색',
    expected: "10:00 행 '교육' → kind nonwork, 칩 보라색, '교' 입력 시 드롭다운에 교육",
    actual: `${slot20 ? `${slot20.kind} '${slot20.label}'` : '저장 없음'}, 칩 ${eduPurple ? '보라색' : '다른 색'}, 드롭다운 ${listed}개`,
    how: 'Project 칸에 붙여넣기, localStorage slots, project-chip 색, 입력 중 option',
    pass: slot20?.kind === 'nonwork' && slot20.label === '교육' && eduPurple && listed >= 1,
  })
  await page.mouse.move(700, 120)
  await report.shot(page, { caption: 'Daily Log: 교육은 Non-Work, 칩은 교육의 색', marks: [{ target: page.locator('[role="row"][data-slot="20"]'), n: c3, label: '교육 (Non-Work)' }] })

  // removing the item takes it out of the list; the log keeps its text
  await page.goto(BASE + `/projects/mapping?date=${DAY}`)
  await page.getByRole('button', { name: 'Remove 교육' }).click()
  await page.getByTestId('confirm-dialog').getByRole('button', { name: '지우기' }).click()
  await page.locator('[data-testid="nonwork-row"][data-name="교육"]').waitFor({ state: 'detached' })
  const after = await state()
  report.check({
    name: 'Non-Work 지우기: 목록에서만 빠지고 적은 기록은 그대로',
    expected: 'nonworkItems에 교육 없음, 10:00 기록은 nonwork 교육 그대로',
    actual: `목록 [${after.nonworkItems.map((x) => x.name).join(', ')}], 기록 ${after.slots.find((s) => s.user_id === 'demo-admin' && s.work_date === DAY && s.slot_index === 20)?.label}`,
    how: 'Remove 교육 → 확인, localStorage nonworkItems · slots',
    pass: !after.nonworkItems.some((x) => x.name === '교육') && after.slots.some((s) => s.user_id === 'demo-admin' && s.work_date === DAY && s.slot_index === 20 && s.kind === 'nonwork' && s.label === '교육'),
  })

  // ── 3. Leave: teammates by checkbox ──
  const card = (id, p) => ({ id, user_id: 'demo-admin', label: '', work_type_id: null, sort_order: 1, updated_at: `${DAY}T00:00:00.000Z`, done_at: null, task_no: null, ...p })
  await patch(
    `s.leaves.push(
      { id: 'lv-me', user_id: 'demo-admin', leave_type: 'annual', start_date: '2026-11-30', end_date: '2026-12-01', hours_per_day: 8, note: '' },
      { id: 'lv-jia', user_id: a.jia, leave_type: 'sick', start_date: '2026-12-02', end_date: '2026-12-02', hours_per_day: 8, note: '병원' },
      { id: 'lv-seo', user_id: a.seo, leave_type: 'annual', start_date: '2026-11-28', end_date: '2026-11-28', hours_per_day: 8, note: '' },
    )
    s.kanbanCards = s.kanbanCards.filter((c) => c.user_id !== 'demo-admin')
    s.kanbanCards.push(...a.cards)
    s.slots.push(...a.slots)`,
    {
      jia: jia.id,
      seo: seo.id,
      cards: [
        card('wc-a', { group_project_id: meeting.id, description: '설계 검토', status: 'doing', created_at: '2026-11-10T00:00:00.000Z' }),
        card('wc-b', { group_project_id: general.id, description: '도면 정리', status: 'todo', created_at: '2026-11-25T00:00:00.000Z' }),
        card('wc-c', { group_project_id: proj.id, description: '시험 보고서', status: 'done', created_at: '2026-11-03T00:00:00.000Z', done_at: '2026-11-12T00:00:00.000Z' }),
      ],
      slots: [18, 19].map((i) => ({ user_id: 'demo-admin', work_date: '2026-11-25', slot_index: i, kind: 'work', group_project_id: meeting.id, label: '회의', description: '설계 검토', details: '', focus: null, work_type_id: null })),
    },
  )
  await page.goto(BASE + `/team/leave?date=2026-12-01`)
  await page.getByRole('list', { name: 'Other people' }).getByRole('checkbox', { name: '서지아', exact: true }).click()
  await page.getByTestId('team-shown').first().waitFor()
  await page.locator('[data-testid="leave-chip"][data-person="' + jia.id + '"]').first().waitFor()
  const chips = await page.getByTestId('leave-chip').evaluateAll((els) => els.map((e) => e.innerText.trim()))
  const jiaChip = chips.find((t) => t.includes('서지아')) ?? ''
  const seoShown = chips.some((t) => t.includes('한서윤'))
  const leaveTeam = (await state()).profiles.find((p) => p.id === 'demo-admin').preferences.leaveTeam
  await page.mouse.move(700, 10)
  const c5 = report.check({
    name: 'Team → Leave: 팀원 체크박스, 체크한 사람의 휴가가 이름과 함께 달력에',
    expected: "서지아를 체크하면 '서지아 · Sick leave' 칩, 체크 안 한 한서윤은 안 나옴, 설정 leaveTeam = [서지아]",
    actual: `칩 '${jiaChip}', 한서윤 ${seoShown ? '나옴' : '안 나옴'}, leaveTeam ${JSON.stringify(leaveTeam)}`,
    how: 'Other people → 서지아 체크, leave-chip 글자, profiles.preferences.leaveTeam',
    pass: jiaChip.includes('서지아') && jiaChip.includes('Sick leave') && !seoShown && JSON.stringify(leaveTeam) === JSON.stringify([jia.id]),
  })
  await report.shot(page, { caption: 'Team → Leave: 팀원 휴가 체크박스, 달력에 서지아의 휴가', marks: [{ target: page.getByTestId('team-shown').first(), n: c5, label: '체크한 팀원' }, { target: page.locator('[data-testid="leave-chip"][data-person="' + jia.id + '"]').first(), n: c5, label: '서지아 휴가' }] })

  // ── 4. Home widgets ──
  // 2026-12-04: an admin's leave is not shown (admins are not on the team), so "me" is L2 from here
  await patch("s.profiles.find((p) => p.id === 'demo-admin').role = 'l2'")
  await page.goto(BASE + '/')
  await page.getByTestId('home-grid').waitFor()
  await page.getByTestId('work-record').first().waitFor()
  const records = () => page.getByTestId('work-record').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()))
  const week = await records()
  const leaveRows = await page.getByTestId('leave-row').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()))
  const home = { widgets: await sizes(), week, leave: leaveRows }
  const c6 = report.check({
    name: 'Home 기본 위젯 8개 · 업무 기록(이번 주, 오래 걸린 순) · 휴가(나 + 체크한 팀원, 2주)',
    expected: "위젯 [오늘 내 업무 2×2, 팀 진행 업무 2×2, 업무 기록 4×2, 휴가 4×1, 다가오는 일정 4×1, 퀵링크 4×2, 최근 공지 4×1, 새로운 소식 4×2](2026-12-14부터 8칸 격자라 너비가 두 배) · 이번 주: '설계 검토 18일째 … 1h', '도면 정리 3일째' (끝난 시험 보고서는 이번 주에 없음) · 휴가: 나 11/30–12/01, 서지아 12/02 (한서윤 없음)",
    actual: `위젯 [${home.widgets.join(', ')}] · 이번 주 [${week.join(' / ')}] · 휴가 [${leaveRows.join(' / ')}]`,
    how: 'data-widget · data-w · data-h, work-record 글자 순서, leave-row 글자',
    pass:
      home.widgets.join('|') === 'today 2×2|team 2×2|worklog 4×2|leave 4×1|plans 4×1|quicklinks 4×2|notices 4×1|news 4×2' &&
      week.length === 2 && week[0].startsWith('설계 검토') && week[0].includes('18일째') && week[0].includes('1h') && week[1].startsWith('도면 정리') && week[1].includes('3일째') &&
      leaveRows.length === 2 && leaveRows[0].includes('Demo User') && !leaveRows[0].includes('나-') && leaveRows[1].includes('서지아') && !leaveRows.some((t) => t.includes('한서윤')),
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: 'Home: 기본 위젯 — 오늘 내 업무 · 팀 진행 업무 · 업무 기록(이번 주) · 휴가 · 퀵링크', marks: [{ target: page.locator('[data-widget="worklog"]'), n: c6, label: '업무 기록' }, { target: page.locator('[data-widget="leave"]'), n: c6, label: '휴가' }] })
  await page.getByRole('group', { name: 'Work period' }).getByRole('button', { name: '이번 달' }).click()
  await page.waitForFunction(() => document.querySelector('[aria-label="Work period"] [aria-pressed="true"]')?.textContent === '이번 달')
  await page.getByTestId('work-record').first().waitFor()
  const month = await records()
  // 2026-12-08: done cards only under 완료
  await page.getByRole('group', { name: 'Work period' }).getByRole('button', { name: '완료' }).click()
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="work-record"]').length === 1)
  const done = await records()
  report.check({
    name: '업무 기록: 이번 달은 안 끝난 카드만(7일 아래도 함께), 끝난 카드는 완료 탭에 걸린 날수로',
    expected: "이번 달 [설계 검토 18일째, 도면 정리 3일째] · 완료 [시험 보고서 10일 걸림]",
    actual: `이번 달 [${month.map((t) => t.split(' ').slice(0, 3).join(' ')).join(' / ')}] · 완료 [${done.map((t) => t.split(' ').slice(0, 3).join(' ')).join(' / ')}]`,
    how: 'Work period → 이번 달 · 완료, work-record 순서와 글자',
    pass: month.length === 2 && month[0].startsWith('설계 검토') && month[0].includes('18일째') && month[1].startsWith('도면 정리') && done.length === 1 && done[0].startsWith('시험 보고서') && done[0].includes('10일 걸림'),
  })

  // edit: resize, move, remove, add, save; cancel leaves it as it was
  await page.getByRole('button', { name: 'Edit home layout' }).click()
  await page.getByTestId('home-layout-toast').waitFor()
  const corner = await page.getByRole('button', { name: 'Resize 업무 기록', exact: true }).boundingBox()
  await page.mouse.move(corner.x + 10, corner.y + 10)
  await page.mouse.down()
  await page.mouse.move(corner.x + 10 + 360, corner.y + 10 + 170, { steps: 8 })
  await page.mouse.up()
  const grip = await page.getByRole('button', { name: 'Move 휴가 & 회사업무 캘린더', exact: true }).boundingBox()
  const first = await page.locator('[data-widget="today"]').boundingBox()
  await page.mouse.move(grip.x + 5, grip.y + 5)
  await page.mouse.down()
  await page.mouse.move(first.x + 80, first.y + 80, { steps: 10 })
  await page.mouse.up()
  await page.getByRole('button', { name: 'Remove 팀 진행 업무', exact: true }).click()
  const offered = await page.getByTestId('widget-add').getByRole('button').allInnerTexts()
  const editing = await sizes()
  await page.mouse.move(700, 10)
  const c8 = report.check({
    name: '배치 편집: 모서리로 크기(칸 단위) · 손잡이로 순서 · × 로 빼기 · + 에 다시 넣을 위젯',
    expected: "업무 기록 4×2 → 6×3(8칸 격자: 예전 2×2 → 3×3과 같은 모양), 휴가가 맨 앞, 팀 진행 업무 빠짐 (다가오는 일정 · 퀵링크 · 최근 공지는 그대로 끝에), + 에 '+ 팀 진행 업무'",
    actual: `[${editing.join(', ')}], + [${offered.join(', ')}]`,
    how: 'Resize 업무 기록 끌기(+360px, +170px), Move 휴가를 오늘 내 업무 위로, Remove 팀 진행 업무, widget-add 버튼',
    pass: editing.join('|') === 'leave 4×1|today 2×2|worklog 6×3|plans 4×1|quicklinks 4×2|notices 4×1|news 4×2' && offered.join('|') === '+ 팀 진행 업무',
  })
  await report.shot(page, { caption: '배치 편집: 점 격자, 손잡이 · 크기 · ×, + 위젯 추가, 저장 / 취소 / 기본 설정으로', marks: [{ target: page.locator('[data-widget="worklog"]'), n: c8, label: '6×3' }, { target: page.getByTestId('widget-add'), n: c8, label: '+ 위젯 추가' }, { target: page.getByTestId('home-layout-toast'), n: c8, label: '저장' }] })
  await page.getByTestId('widget-add').getByRole('button', { name: '+ 팀 진행 업무' }).click()
  await page.getByTestId('home-layout-toast').getByRole('button', { name: '저장' }).click()
  await page.getByTestId('home-layout-toast').waitFor({ state: 'detached' })
  await page.waitForTimeout(500)
  await page.reload()
  await page.getByTestId('home-grid').waitFor()
  const saved = await sizes()
  const savedPref = (await state()).profiles.find((p) => p.id === 'demo-admin').preferences.home
  const savedCols = (await state()).profiles.find((p) => p.id === 'demo-admin').preferences.homeCols
  await page.getByRole('button', { name: 'Edit home layout' }).click()
  await page.getByRole('button', { name: 'Remove 휴가 & 회사업무 캘린더', exact: true }).click()
  await page.getByTestId('home-layout-toast').getByRole('button', { name: '취소' }).click()
  const cancelled = await sizes()
  report.check({
    name: '저장하면 새로 고쳐도 유지(사람마다), 취소하면 그대로',
    expected: "[휴가 4×1, 오늘 내 업무 2×2, 업무 기록 6×3, 다가오는 일정 4×1, 퀵링크 4×2, 최근 공지 4×1, 새로운 소식 4×2, 팀 진행 업무 2×2], preferences.home 8개 · homeCols 8, 취소 후에도 같음",
    actual: `저장 후 [${saved.join(', ')}], home ${savedPref?.length}개 · homeCols ${savedCols}, 취소 후 [${cancelled.join(', ')}]`,
    how: '+ 팀 진행 업무 → 저장 → 새로 고침, profiles.preferences.home, 배치 편집 → Remove 휴가 & 회사업무 캘린더 → 취소',
    pass: saved.join('|') === 'leave 4×1|today 2×2|worklog 6×3|plans 4×1|quicklinks 4×2|notices 4×1|news 4×2|team 2×2' && savedPref?.length === 8 && savedCols === 8 && cancelled.join('|') === saved.join('|'),
  })

  // ── widgets added to Home later join a saved layout at the end; one the person removed stays removed (2026-12-01) ──
  await patch("const me = s.profiles.find((p) => p.id === 'demo-admin'); me.preferences.home = a; delete me.preferences.homeKnown; delete me.preferences.homeCols", [{ type: 'today', w: 1, h: 2 }, { type: 'worklog', w: 3, h: 2 }])
  await page.reload()
  await page.getByTestId('home-grid').waitFor()
  const legacy = await sizes()
  await page.mouse.move(700, 10)
  const c10 = report.check({
    name: '예전에 저장한 배치(다가오는 일정 · 퀵링크 · 최근 공지 · 새로운 소식이 생기기 전)에도 새 위젯이 맨 아래에',
    expected: '[오늘 내 업무 2×2, 업무 기록 6×2, 다가오는 일정 4×1, 퀵링크 4×2, 최근 공지 4×1, 새로운 소식 4×2] — 저장해 둔 두 개는 그대로(4칸 때 저장이라 너비 두 배로 읽음), 새 위젯 네 개가 기본 크기로 끝에 (그때 빼 둔 팀 진행 업무 · 휴가는 안 들어옴)',
    actual: `[${legacy.join(', ')}]`,
    how: "localStorage profiles.preferences.home = [today 1×2, worklog 3×2], homeKnown · homeCols 없음(4칸 때 저장) → 새로 고침, data-widget 순서 · 크기",
    pass: legacy.join('|') === 'today 2×2|worklog 6×2|plans 4×1|quicklinks 4×2|notices 4×1|news 4×2',
  })
  await report.shot(page, { caption: '예전 배치에 새 위젯(퀵링크 · 최근 공지)이 맨 아래에 들어옴', marks: [{ target: page.locator('[data-widget="quicklinks"]'), n: c10, label: '새 위젯' }, { target: page.locator('[data-widget="notices"]'), n: c10, label: '새 위젯' }] })
  await page.getByRole('button', { name: 'Edit home layout' }).click()
  await page.getByRole('button', { name: 'Remove 최근 공지', exact: true }).click()
  await page.getByTestId('home-layout-toast').getByRole('button', { name: '저장' }).click()
  await page.getByTestId('home-layout-toast').waitFor({ state: 'detached' })
  await page.waitForTimeout(500)
  await page.reload()
  await page.getByTestId('home-grid').waitFor()
  const afterRemove = await sizes()
  const known = (await state()).profiles.find((p) => p.id === 'demo-admin').preferences.homeKnown
  report.check({
    name: '사람이 직접 빼고 저장한 위젯은 다시 들어오지 않음',
    expected: '최근 공지 빼고 저장 → 새로 고쳐도 [오늘 내 업무 2×2, 업무 기록 6×2, 다가오는 일정 4×1, 퀵링크 4×2, 새로운 소식 4×2], preferences.homeKnown에 지금 위젯 8개',
    actual: `[${afterRemove.join(', ')}], homeKnown [${(known ?? []).join(', ')}]`,
    how: '배치 편집 → Remove 최근 공지 → 저장 → 새로 고침, profiles.preferences.homeKnown',
    pass: afterRemove.join('|') === 'today 2×2|worklog 6×2|plans 4×1|quicklinks 4×2|news 4×2' && known?.length === 8 && known.includes('notices'),
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('home: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
