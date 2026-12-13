// 2026-11-28 (1단계): project hub (list → each project's page: owner + people, hours per week, Kanban
// cards, SharePoint links) and the Home widgets (오늘 내 업무 · 팀 Doing · 오래 머문 카드).
// REPORT=1 writes docs/test-reports/<date>-project-hub/ (see report.cjs).
const { chromium } = require('playwright')
const { autoConfirm } = require('./confirm.cjs')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'project-hub',
  title: '1단계: 프로젝트 허브(담당자 · 투입 시간 · 카드 · SharePoint 링크)와 Home 위젯',
  suite: 'tests/e2e/hub.e2e.cjs',
  request:
    '1단계 프로젝트 허브: 프로젝트별 페이지(담당자, 진행 카드, 투입 시간, SharePoint 링크(백링크)). Home 위젯: 오늘 내 업무, 팀 Doing, 오래 머문 카드. (결정) 담당자는 관리자가 지정 + 기록한 사람 자동, 링크는 누구나 추가(지우기는 추가한 사람 · 담당자 · 관리자), 프로젝트 묶음에 탭 2개(프로젝트 허브 · 매핑).',
  criteria: [
    '프로젝트 묶음 탭: 프로젝트 허브(첫 화면) · 매핑(예전 Projects 화면). 허브 목록은 4주 동안의 시간 · 참여 인원 · 담당자 · 링크 수(볼 수 있는 사람 기준).',
    '프로젝트 페이지: 관리자가 담당자를 고름, 기록한 사람과 시간(4주 · 전체), 주별 시간, 그 프로젝트의 칸반 카드(n일째).',
    'SharePoint 링크: https 주소만 추가(javascript: 등은 거절), 새 탭으로 열림, 지우기 가능.',
    'Home: 오늘 내 업무(지금 하는 일 · 오늘 시간), 팀 Doing(볼 수 있는 팀원의 지금, 2시간 넘게 기록 없으면 흐리게), 오래 머문 카드(7일 넘게 DoneCheck · Done으로 가지 않은 카드). 2026-11-29부터 이름은 팀 진행 업무 · 업무 기록(기간 안에서 오래 걸린 순).',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  await autoConfirm(page)
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(11/10 · ${DAY} 10:40 → 16:30), 데모 모드(관리자) + 데모 팀원(가상 이름)`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const cell = (i, col) => page.getByTestId('grid-scroll').locator(`[data-cell="${i}:${col}"]`)
  const logOn = async (date, time, i, tsv) => {
    await page.clock.setFixedTime(new Date(`${date}T${time}:00`))
    await page.goto(BASE + `/work?date=${date}`)
    await cell(i, 'category').click()
    await page.evaluate((t) => navigator.clipboard.writeText(t), tsv)
    await page.keyboard.press('Control+V')
    await page.waitForTimeout(600)
  }
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)

  // an old task (11/10, still not done, logged again today) and today's: 회의 ×2, 지원 ×1 — 회의 / 지원 are aliases of registered projects
  await logOn('2026-11-10', '10:10', 18, '지원\t고객 문의\t고객 제출본')
  await logOn(DAY, '10:40', 18, '회의\tINT | Daily_Scrum\t스프린트\n회의\tINT | Daily_Scrum\t스프린트\n지원\t고객 문의\t회신')
  await page.goto(BASE + `/work/kanban?date=${DAY}`)
  await page.getByTestId('kanban-board').waitFor()
  await page.clock.setFixedTime(new Date(`${DAY}T16:30:00`))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(500)

  // ── hub list ──
  await page.goto(BASE + `/projects?date=${DAY}`)
  const meetingRow = page.locator('[data-testid="hub-row"]', { hasText: '회의' }).first()
  await meetingRow.waitFor()
  const s0 = await state()
  const meetingName = await meetingRow.getAttribute('data-project')
  const meetingId = s0.projects.find((p) => p.name === meetingName).id
  const from = '2026-10-31'
  const expectHours = s0.slots.filter((x) => x.kind === 'work' && x.group_project_id === meetingId && x.work_date >= from && x.work_date <= DAY).length / 2
  const expectPeople = new Set(s0.slots.filter((x) => x.kind === 'work' && x.group_project_id === meetingId && x.work_date >= from && x.work_date <= DAY).map((x) => x.user_id)).size
  const hub = {
    tabs: await page.locator('main nav').first().getByRole('link').allInnerTexts(),
    hours: (await meetingRow.getByTestId('hub-hours').innerText()).trim(),
    people: (await meetingRow.locator('td').nth(3).innerText()).trim(),
    rows: await page.getByTestId('hub-row').count(),
  }
  const c1 = report.check({
    name: '프로젝트 묶음: 프로젝트 허브 · 내 프로젝트 · 매핑 탭, 허브 목록에 4주 시간과 참여 인원',
    expected: `탭 [Project hub, My projects, Gantt, Galaxy, Wiki, Mapping], '회의' 프로젝트 줄: 시간 ${expectHours}h · 참여 ${expectPeople}명 (저장된 30분 기록 ${from} ~ ${DAY}로 계산)`,
    actual: `탭 [${hub.tabs.join(', ')}], 줄 ${hub.rows}개, '${meetingName}': ${hub.hours} · 참여 ${hub.people}`,
    how: 'main nav 탭, hub-row 의 hub-hours · 참여 칸, localStorage slots 합계와 비교',
    pass: hub.tabs.join('|') === 'Project hub|My projects|Gantt|Galaxy|Wiki|Mapping' && hub.hours === `${expectHours}h` && hub.people === String(expectPeople) && expectHours >= 1,
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '프로젝트 허브: 4주 시간 · 참여 인원 · 담당자 · 링크 (볼 수 있는 사람 기준)', marks: [{ target: meetingRow, n: c1, label: '회의 프로젝트' }] })

  // ── a project's page ──
  await meetingRow.getByRole('link').click()
  await page.getByTestId('project-page').waitFor()
  const url = new URL(page.url()).pathname
  await page.getByLabel('Project owner').selectOption({ label: '서지아' })
  await page.waitForTimeout(400)
  const owner = (await state()).projects.find((p) => p.id === meetingId).owner_id
  const ownerName = (await state()).profiles.find((p) => p.id === owner)?.name
  const people = await page.getByTestId('project-person').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()))
  const week = await page.locator('[data-testid="week-hours"][data-week="2026-11-23"]').getAttribute('data-hours')
  const cards = await page.getByTestId('project-card').evaluateAll((els) => els.map((e) => `${e.dataset.title}:${e.dataset.status}`))
  const myHours = s0.slots.filter((x) => x.kind === 'work' && x.group_project_id === meetingId && x.user_id === 'demo-admin').length / 2
  const c2 = report.check({
    name: '프로젝트 페이지: 담당자(관리자가 고름), 기록한 사람과 시간, 주별 시간, 칸반 카드',
    expected: `/projects/<id>, 담당자 서지아로 저장, 사람 표에 Demo User ${myHours}h, 11/23 주 ${expectHours}h, 카드에 'INT | Daily_Scrum'`,
    actual: `${url}, 담당자 ${ownerName}, 사람 [${people.join(' / ')}], 11/23 주 ${week}h, 카드 [${cards.join(', ')}]`,
    how: 'Project owner 선택 → localStorage projects.owner_id, project-person 줄, week-hours data-hours, project-card data-title',
    pass:
      url === `/projects/${meetingId}` &&
      ownerName === '서지아' &&
      people.some((t) => t.startsWith('Demo User') && t.includes(`${myHours}h`)) &&
      Number(week) === expectHours &&
      cards.some((c) => c.startsWith('INT | Daily_Scrum')),
  })

  // ── links ──
  await page.getByLabel('Link URL').fill('javascript:alert(1)')
  await page.getByRole('button', { name: '링크 추가' }).click()
  await page.waitForTimeout(300)
  const rejected = { links: (await state()).projectLinks.length, note: (await page.locator('main').innerText()).includes('https:// 로 시작하는 주소') }
  await page.getByLabel('Link URL').fill('https://example.sharepoint.com/sites/demo/Shared%20Documents/spec.docx')
  await page.getByLabel('Link title').fill('사양서')
  await page.getByRole('button', { name: '링크 추가' }).click()
  const link = page.getByTestId('project-link').first()
  await link.waitFor()
  const a = link.getByRole('link')
  const added = { text: await a.innerText(), href: await a.getAttribute('href'), target: await a.getAttribute('target'), rel: await a.getAttribute('rel'), saved: (await state()).projectLinks.length }
  await page.mouse.move(700, 10)
  const c3 = report.check({
    name: 'SharePoint 링크: https만 추가, 새 탭으로 열림, 지우기',
    expected: "javascript: 는 거절(저장 0개, 안내), https://…spec.docx '사양서' → 저장 1개, 새 탭(target=_blank, rel=noopener), 지우면 0개",
    actual: `거절: 저장 ${rejected.links}개, 안내 ${rejected.note} · 추가: '${added.text}' ${added.href} target=${added.target} rel=${added.rel}, 저장 ${added.saved}개`,
    how: 'Link URL / Link title 입력 → 링크 추가, localStorage projectLinks, a 속성',
    pass: rejected.links === 0 && rejected.note && added.text === '사양서' && added.href.startsWith('https://example.sharepoint.com') && added.target === '_blank' && added.rel.includes('noopener') && added.saved === 1,
  })
  await report.shot(page, { caption: '프로젝트 페이지: 담당자 · 참여자, 주별 시간, 카드 이력, SharePoint 링크', marks: [{ target: page.getByLabel('Project owner'), n: c2, label: '담당자' }, { target: link, n: c3, label: '링크' }] })
  await link.getByRole('button', { name: /^Remove link/ }).click()
  await page.waitForTimeout(400)
  const afterDelete = (await state()).projectLinks.length
  report.check({ name: '링크 지우기', expected: '저장 0개, 화면 0개', actual: `저장 ${afterDelete}개, 화면 ${await page.getByTestId('project-link').count()}개`, how: 'Remove link 버튼', pass: afterDelete === 0 && (await page.getByTestId('project-link').count()) === 0 })
  await page.goto(BASE + `/projects?date=${DAY}`)
  const ownerInList = (await page.locator('[data-testid="hub-row"]', { hasText: '회의' }).first().locator('td').nth(1).innerText()).trim()
  report.check({ name: '허브 목록에 담당자', expected: "'회의' 줄 담당자 서지아", actual: `'${ownerInList}'`, how: 'hub-row 둘째 칸', pass: ownerInList === '서지아' })

  // ── Home widgets ──
  await page.goto(BASE + '/')
  await page.getByTestId('widget-today').waitFor()
  await page.getByTestId('today-now').waitFor()
  const home = {
    now: (await page.getByTestId('today-now').innerText()).replace(/\s+/g, ' '),
    hours: await page.getByTestId('today-hours').innerText(),
    team: await page.getByTestId('team-doing').evaluateAll((els) => els.map((e) => `${e.dataset.person}${e.dataset.stale ? ' [흐림]' : ''}: ${e.innerText.replace(/\s+/g, ' ').trim()}`)),
    records: await page.getByTestId('work-record').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim())),
  }
  const c4 = report.check({
    name: 'Home 위젯: 오늘 내 업무 · 팀 진행 업무 · 업무 기록',
    expected: "지금 '고객 문의'(10:00부터, 지원 프로젝트) · 오늘 1.5h · 팀 진행 업무에 서지아(13:00부터, 흐리지 않음)와 한서윤(2시간 넘어 흐림) · 업무 기록(이번 주) 맨 위 '고객 문의 18일째'(11/10에 처음 적은 같은 Task, 카드는 Project · Type · Task마다)",
    actual: `지금 '${home.now}' · 오늘 ${home.hours} · 팀 [${home.team.join(' / ')}] · 업무 기록 [${home.records.join(' / ')}]`,
    how: 'widget-today 의 today-now · today-hours, team-doing 의 data-stale, work-record 글자(첫 줄)',
    pass:
      home.now.includes('10:00부터') &&
      home.now.includes('고객 문의') &&
      home.hours === '1.5h' &&
      home.team.some((t) => t.startsWith('서지아:') && t.includes('13:00부터')) &&
      home.team.some((t) => t.startsWith('한서윤 [흐림]')) &&
      home.records[0]?.startsWith('고객 문의') && home.records[0].includes('18일째'),
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: 'Home: 오늘 내 업무 · 팀 진행 업무 · 업무 기록', marks: [{ target: page.getByTestId('widget-today'), n: c4, label: '오늘 내 업무' }, { target: page.getByTestId('widget-worklog'), n: c4, label: '업무 기록' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('hub: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
