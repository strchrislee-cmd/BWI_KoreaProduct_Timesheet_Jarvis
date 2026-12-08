// 2026-12-01: 다른 카드와 합치기 — the same work logged under two Types (개발-신규, then 지원-생산) made two
// cards; '다른 카드와 합치기' in the card detail shows them as one card on the board, in Home 업무 기록 and
// in the card detail (the merge is kept as a record and can be undone), while the project's history keeps
// the card of each Type with a merge mark. And: a row that is only a Non-Work name ('출근 08:55', no Project)
// makes no card, and such a card made before is removed. Demo mode, made-up tasks.
// REPORT=1 writes docs/test-reports/<date>-card-merge/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27'
const STORE = 'timecrumbs-demo-v1'
const TASK = '센서 보드 개발'

const report = createReport({
  id: 'card-merge',
  title: '다른 카드와 합치기 (Type이 바뀐 같은 업무) · Non-Work(출근 08:55)는 카드 없음',
  suite: 'tests/e2e/cardmerge.e2e.cjs',
  request:
    '두 카드는 실제로 같은 카드(같은 프로젝트 · 같은 Task, Type만 개발-신규 / 지원-생산). 합치는 방법? 출근은 업무 기록에서 빠져야 하고 Non-Work는 카드를 만들지 말 것. (결정) 카드 상세의 "다른 카드와 합치기" 버튼, 합친 기록이 남고 프로젝트 이력에서는 Type별 카드가 그대로 남아 Type이 오간 것을 추적. 같은 프로젝트끼리만. Project 없이 Task가 Non-Work 이름(+시각)뿐인 줄은 카드를 만들지 않고, 이미 생긴 카드는 자동으로 지움.',
  criteria: [
    'Project 칸이 비고 Task가 "출근 08:55"인 줄은 카드를 만들지 않고, 전에 생긴 그런 카드는 보드를 열 때 지워짐.',
    '카드 상세 → 다른 카드와 합치기 → 같은 프로젝트의 다른 Type 카드 고르기 → 합치기: 보드에 카드 한 장.',
    '합친 카드의 상세: 두 Type의 기록이 함께(합친 쪽 기록에 Type 표시), Task ID 모두, "합친 기록" 줄.',
    'Home 업무 기록에도 한 장(시간은 두 Type 합계), 출근 카드는 없음.',
    '프로젝트 페이지 카드 이력: Type별 카드가 따로 남고 "→ 개발-신규 카드에 합침" / "← 지원-생산 카드를 합침" 표시.',
    '합치기 취소: 보드에 다시 두 장, 합친 기록에 "취소" 시각. Daily Log 기록은 처음부터 끝까지 그대로.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 16:40), 데모 모드, 가상의 업무 이름`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const cell = (i, col) => page.getByTestId('grid-scroll').locator(`[data-cell="${i}:${col}"]`)
  const paste = async (i, tsv) => {
    await cell(i, 'category').click()
    await page.evaluate((t) => navigator.clipboard.writeText(t), tsv)
    await page.keyboard.press('Control+V')
    await page.waitForTimeout(600)
  }
  const boardCard = (type) => page.locator(`[data-testid="kanban-card"][data-title="${TASK}"]`, { has: page.locator('[data-testid="card-type"]', { hasText: type }) })
  const openKanban = async () => {
    await page.goto(BASE + `/work/kanban?date=${DAY}`)
    await page.getByTestId('kanban-board').waitFor()
    await page.waitForTimeout(600)
    // 1일 with the day's earlier cards too (the 개발-신규 card waits in Paused)
    const earlier = page.getByRole('switch', { name: 'Show earlier cards' })
    if ((await earlier.getAttribute('aria-checked')) !== 'true') await earlier.click()
    await page.waitForTimeout(300)
  }
  const openDetail = async (type) => {
    await boardCard(type).getByRole('button', { name: /^Options for/ }).click()
    await page.getByRole('menu', { name: 'Card menu' }).getByRole('menuitem', { name: '상세 보기' }).click()
    await page.getByTestId('card-detail').waitFor()
  }
  const mySlots = (s) => s.slots.filter((x) => x.user_id === 'demo-admin' && x.work_date === DAY).map((x) => `${x.slot_index}:${x.work_type_id ?? '-'}:${x.description}`).sort()

  await page.clock.setFixedTime(new Date(`${DAY}T16:40:00`))
  // 출근 08:55 with no Project; the work as 개발-신규 in the morning, then as 지원-생산 in the afternoon
  await page.goto(BASE + `/work?date=${DAY}`)
  await paste(17, '\t출근 08:55')
  await paste(18, `회의\t개발-신규\t${TASK}\t1차 설계\n회의\t개발-신규\t${TASK}\t1차 설계`)
  await paste(28, `회의\t지원-생산\t${TASK}\t1차 피드백 반영\n회의\t지원-생산\t${TASK}\t1차 피드백 반영\n회의\t지원-생산\t${TASK}\t1차 피드백 반영`)
  const s0 = await state()
  const slotsBefore = mySlots(s0)
  const meeting = s0.projects.find((p) => p.system_key === 'meeting')
  // a 출근 card made before 2026-12-01 (by the old rule)
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key))
    const now = new Date().toISOString()
    s.kanbanCards.push({ id: 'old-arrival', user_id: 'demo-admin', group_project_id: null, label: '', work_type_id: null, description: '출근 08:55', status: 'wait', sort_order: 9, created_at: now, updated_at: now, done_at: null, task_no: 99 })
    localStorage.setItem(key, JSON.stringify(s))
  }, STORE)

  // ── 1. Non-Work: no card, and the old one goes ──
  await openKanban()
  const s1 = await state()
  const arrival = s1.kanbanCards.filter((c) => c.user_id === 'demo-admin' && c.description.includes('출근'))
  report.check({
    name: '"출근 08:55"(Project 없음)은 카드를 만들지 않고, 전에 생긴 카드는 보드를 열 때 지워짐',
    expected: '출근 카드 0장 (Daily Log의 출근 줄은 그대로)',
    actual: `출근 카드 ${arrival.length}장, Daily Log 출근 줄 ${s1.slots.filter((x) => x.user_id === 'demo-admin' && x.description === '출근 08:55').length}개, 보드 ${await page.locator('[data-testid="kanban-card"][data-title="출근 08:55"]').count()}장`,
    how: 'localStorage kanbanCards · slots, kanban-card[data-title]',
    pass: arrival.length === 0 && s1.slots.some((x) => x.user_id === 'demo-admin' && x.description === '출근 08:55') && (await page.locator('[data-testid="kanban-card"][data-title="출근 08:55"]').count()) === 0,
  })

  // ── 2. two cards for the same work, then merge ──
  const twoBefore = [await boardCard('개발-신규').count(), await boardCard('지원-생산').count()]
  const c2a = report.check({
    name: '같은 일이 Type만 달라 카드 두 장',
    expected: `'${TASK}' 개발-신규 1장 · 지원-생산 1장`,
    actual: `개발-신규 ${twoBefore[0]}장 · 지원-생산 ${twoBefore[1]}장`,
    how: 'kanban-card[data-title] + card-type',
    pass: twoBefore[0] === 1 && twoBefore[1] === 1,
  })
  await report.shot(page, { caption: '합치기 전: 같은 업무가 Type만 달라 카드 두 장', marks: [{ target: boardCard('개발-신규'), n: c2a, label: '개발-신규' }, { target: boardCard('지원-생산'), n: c2a, label: '지원-생산' }] })
  await openDetail('지원-생산')
  const detail = page.getByTestId('card-detail')
  await detail.getByRole('button', { name: '다른 카드와 합치기' }).click()
  const options = await detail.getByRole('radiogroup', { name: 'Merge into' }).getByRole('radio').allInnerTexts()
  await detail.getByRole('radio', { name: /개발-신규/ }).click()
  const explain = (await detail.getByTestId('merge-explain').innerText()).replace(/\s+/g, ' ')
  const c2b = report.check({
    name: '다른 카드와 합치기: 같은 프로젝트의 다른 Type 카드만 고를 수 있고, 무엇이 바뀌는지 알려 줌',
    expected: "고를 수 있는 카드 '개발-신규 · 센서 보드 개발' 하나, 설명에 'Daily Log 기록과 Type은 그대로' · '프로젝트 이력에는 Type별 카드가 따로'",
    actual: `[${options.map((o) => o.replace(/\s+/g, ' ')).join(' / ')}] · '${explain.slice(0, 70)}…'`,
    how: 'Merge into 라디오, merge-explain',
    pass: options.length === 1 && options[0].includes('개발-신규') && explain.includes('Daily Log 기록과 Type은 그대로') && explain.includes('Type별 카드가 따로'),
  })
  await report.shot(page, { caption: '카드 상세 → 다른 카드와 합치기: 합칠 카드 고르기와 설명', marks: [{ target: detail.getByTestId('merge-area'), n: c2b, label: '합치기' }] })
  await detail.getByRole('button', { name: '합치기', exact: true }).click()
  await detail.getByTestId('merge-record').first().waitFor()
  await page.waitForTimeout(500)

  // ── 3. one card; its detail shows both Types' records and the merge record ──
  const record = (await detail.getByTestId('merge-record').first().innerText()).replace(/\s+/g, ' ')
  const tags = await detail.getByTestId('history-own-type').allInnerTexts()
  const ids = await detail.getByTestId('detail-task-id').allInnerTexts()
  const hours = await detail.getByTestId('detail-hours').innerText()
  const pickerGone = (await detail.getByRole('radiogroup', { name: 'Merge into' }).count()) === 0 && (await detail.getByTestId('merge-explain').count()) === 0
  const c3 = report.check({
    name: '합친 카드의 상세: 두 Type의 기록 · Task ID 모두 · 합친 기록',
    expected: "합친 카드로 창이 바뀌고(고르기 칸 닫힘) 기록 2.5시간(개발-신규 1h + 지원-생산 1.5h, 지원-생산 기록에 Type 표시), Task ID 2개(MTG-…), '지원-생산 카드를 개발-신규 카드에 합침'",
    actual: `고르기 칸 ${pickerGone ? '닫힘' : '열림'}, ${hours}, Type 표시 [${tags.join(', ')}], Task ID [${ids.map((t) => t.replace(/\s+/g, ' ')).join(' / ')}], '${record}'`,
    how: 'detail-hours, history-own-type, detail-task-id, merge-record',
    pass: pickerGone && hours === '2.5시간' && tags.length === 1 && tags[0] === '지원-생산' && ids.length === 2 && ids.every((t) => /^MTG-\d{4}/.test(t)) && record.includes('지원-생산 카드를 개발-신규 카드에 합침'),
  })
  await report.shot(page, { caption: '합친 카드의 상세: 두 Type의 기록(지원-생산 표시) · Task ID 두 개 · 합친 기록', marks: [{ target: detail.getByTestId('merge-records'), n: c3, label: '합친 기록' }, { target: detail.getByTestId('history-own-type').first(), n: c3, label: '원래 Type' }] })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  const after = [await boardCard('개발-신규').count(), await boardCard('지원-생산').count()]
  const c4 = report.check({ name: '보드에 카드 한 장 (합친 쪽 Type으로)', expected: '개발-신규 1장 · 지원-생산 0장', actual: `개발-신규 ${after[0]}장 · 지원-생산 ${after[1]}장`, how: 'kanban-card + card-type', pass: after[0] === 1 && after[1] === 0 })
  await report.shot(page, { caption: '합친 뒤: 보드에 한 장', marks: [{ target: boardCard('개발-신규'), n: c4, label: '한 장' }] })

  // ── 4. Home 업무 기록 ──
  await page.goto(BASE + '/')
  const rec = page.locator(`[data-testid="work-record"][data-title="${TASK}"]`)
  await rec.first().waitFor()
  const recCount = await rec.count()
  const recHours = await rec.first().getByTestId('work-record-hours').innerText()
  const arrivalRows = await page.locator('[data-testid="work-record"][data-title="출근 08:55"]').count()
  const c5 = report.check({ name: 'Home 업무 기록: 한 장, 두 Type 시간 합계, 출근 없음', expected: `'${TASK}' 1줄 2.5h · 출근 0줄`, actual: `${recCount}줄 ${recHours} · 출근 ${arrivalRows}줄`, how: 'work-record[data-title], work-record-hours', pass: recCount === 1 && recHours === '2.5h' && arrivalRows === 0 })
  await rec.first().scrollIntoViewIfNeeded()
  await report.shot(page, { caption: 'Home 업무 기록: 합친 카드 한 줄(2.5h), 출근 카드 없음', marks: [{ target: rec.first(), n: c5, label: '업무 기록' }] })

  // ── 5. the project's history keeps the card of each Type ──
  await page.goto(BASE + `/projects/${meeting.id}?date=${DAY}`)
  const pcards = page.locator(`[data-testid="project-card"][data-title="${TASK}"]`)
  await pcards.first().waitFor()
  const marks = (await page.getByTestId('project-card-merge').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '))
  const c6 = report.check({
    name: '프로젝트 카드 이력: Type별 카드가 따로 남고 합친 표시',
    expected: "카드 2장, '→ 개발-신규 카드에 합침 · …' 과 '← 지원-생산 카드를 합침 · …'",
    actual: `${await pcards.count()}장, [${marks.join(' / ')}]`,
    how: 'project-card[data-title], project-card-merge',
    pass: (await pcards.count()) === 2 && marks.some((m) => m.startsWith('→ 개발-신규 카드에 합침')) && marks.some((m) => m.startsWith('← 지원-생산 카드를 합침')),
  })
  await pcards.first().scrollIntoViewIfNeeded()
  await report.shot(page, { caption: '프로젝트 페이지 카드 이력: Type별 카드 그대로 + 합친 표시', marks: [{ target: page.getByTestId('project-card-merge').first(), n: c6, label: '합침' }, { target: page.getByTestId('project-card-merge').last(), n: c6, label: '합침' }] })

  // ── 6. undo ──
  await openKanban()
  await openDetail('개발-신규')
  await detail.getByRole('button', { name: '합치기 취소' }).click()
  await detail.getByTestId('merge-record').filter({ hasText: '취소' }).waitFor()
  const undone = (await detail.getByTestId('merge-record').first().innerText()).replace(/\s+/g, ' ')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  const back = [await boardCard('개발-신규').count(), await boardCard('지원-생산').count()]
  const s6 = await state()
  report.check({
    name: '합치기 취소: 다시 두 장, 기록은 남고(취소 시각), Daily Log는 처음부터 그대로',
    expected: '개발-신규 1장 · 지원-생산 1장, 합친 기록 줄에 "취소", Daily Log 칸 변화 없음',
    actual: `개발-신규 ${back[0]}장 · 지원-생산 ${back[1]}장, '${undone}', Daily Log ${JSON.stringify(mySlots(s6)) === JSON.stringify(slotsBefore) ? '그대로' : '바뀜'}, 합친 기록 ${s6.kanbanMerges.length}건`,
    how: 'kanban-card, merge-record, localStorage slots · kanbanMerges',
    pass: back[0] === 1 && back[1] === 1 && /취소$/.test(undone) && JSON.stringify(mySlots(s6)) === JSON.stringify(slotsBefore) && s6.kanbanMerges.length === 1 && !!s6.kanbanMerges[0].undone_at,
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('cardmerge: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
