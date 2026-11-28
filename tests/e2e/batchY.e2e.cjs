// 2026-11-28: Daily Kanban redesign — Doing as a tall column, the other columns as rows of small cards;
// one card per Project · Type titled by the task worked on last, with its Task · Content history under … ;
// periods 그날 · 1주 · 1달 · 전체 (n일째, orange when stuck); teammates' Doing since / last record.
// REPORT=1 writes docs/test-reports/<date>-kanban-board/ (see report.cjs).
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'kanban-board',
  title: 'Daily Kanban 개편: Doing 영역 · 칸반리스트 영역, Project·Type 카드와 기록, 이동 기록, 기간 영역',
  suite: 'tests/e2e/batchY.e2e.cjs',
  request:
    '(2차) Doing 하나만 세로로 길게, 나머지는 가로로. 가로 칸은 아주 간략한 카드, 누르면 그 업무의 가장 최근 Content, Content가 히스토리처럼 쌓이게. 모든 카드 기록 보기와 날짜별 Kanban 보기. Project·Type이 같으면 한 카드, 제목은 최근 Task, 팀원은 지금 Doing과 시작·마지막 기록. (3차) 왼쪽 Doing 영역 · 오른쪽 칸반리스트 영역으로 부르기. 칸반리스트 카드는 Project · Type 두 줄(카드 색은 Project 색, 아랫줄은 Type 색), 누르면 Task 목록. 끌어서 옮기기(놓일 칸에 흐린 미리보기)와 … → 이동, 옮길 때 "이동 기록을 남기시겠습니까?"(예: 이유 / 아니오: 시간과 전 → 후만). 기록에 Task · Content 둘 다. Wait → Hold. 지난 카드도 보기를 기간 버튼 쪽 켜고 끄는 버튼으로, 1일 · 1주 · 1달 · 달력선택(시작일을 누르면 1달 · 2달 · 3달) · 전체. 용어를 정리한 사용 설명서(도움말).',
  criteria: [
    '보드: 왼쪽 Doing 영역(세로 칸), 오른쪽 칸반리스트 영역(Backlog · ToDo · Hold · DoneCheck · Done 가로 줄). 칸반리스트 카드는 Project / Type 두 줄, 카드 색은 Project 색.',
    '카드 하나 = Project · Type 하나. … → 이동 메뉴, 카드를 누르면 가장 최근 Task · Content와 날짜·시간별 Task · Content 기록, 투입 시간.',
    '기간 영역: 1일 · 1주 · 1달 · 달력선택 · 전체, 지난 카드도 보기는 1일에서만. 달력선택은 시작일을 누르면 1달 · 2달 · 3달. 기간 보기는 n일째, 7일 넘게 DoneCheck · Done으로 가지 않으면 주황.',
    '끄는 동안 놓일 칸에 흐린 미리보기, 놓으면 "이동 기록을 남기시겠습니까?" → 이유가 이동 기록에 남고 그 Project · Type의 업무 줄이 모두 옮겨짐.',
    '팀원 Doing에 시작 시각과 마지막 기록, 2시간 넘게 기록이 없으면 흐리게. 도움말에 용어집과 Daily Kanban 설명.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(10/15 · 11/17 · ${DAY} 10:40, 팀원은 16:30), 데모 모드`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const cell = (i, col) => page.getByTestId('grid-scroll').locator(`[data-cell="${i}:${col}"]`)
  const logOn = async (date, time, i, tsv) => {
    await page.clock.setFixedTime(new Date(`${date}T${time}:00`))
    await page.goto(BASE + `/timesheets?date=${date}`)
    await cell(i, 'category').click()
    await page.evaluate((t) => navigator.clipboard.writeText(t), tsv)
    await page.keyboard.press('Control+V')
    await page.waitForTimeout(600)
  }
  const column = (s) => page.locator(`[data-column="${s}"]`)
  const titles = (s) => column(s).getByTestId('kanban-card').evaluateAll((els) => els.map((e) => (e.dataset.title ?? e.querySelector('span')?.textContent?.trim())))
  const toKanban = async () => {
    await page.goto(BASE + `/timesheets/kanban?date=${DAY}`)
    await page.getByTestId('kanban-board').waitFor()
    await page.waitForTimeout(500)
  }
  const period = async (label) => {
    await page.getByRole('group', { name: 'Board period' }).getByRole('button', { name: label, exact: true }).click()
    await page.waitForTimeout(500)
  }
  const cardsWithAge = (s) =>
    column(s).getByTestId('kanban-card').evaluateAll((els) => els.map((e) => `${(e.dataset.title ?? e.querySelector('span')?.textContent?.trim())}${e.querySelector('[data-testid="age"]') ? ':' + e.querySelector('[data-testid="age"]').textContent.trim() : ''}${e.dataset.stale ? '!' : ''}`))

  // a long-standing card (10/15), the same Project · Type on two days (11/17 → today), and today's Doing
  await logOn('2026-10-15', '10:10', 18, '구매\t견적 요청\t공급처 3곳')
  await logOn('2026-11-17', '10:10', 18, '설계\t도면검토\t1차 검토')
  await logOn(DAY, '10:40', 18, '설계\t3D 모델링\t형상 수정\n설계\t3D 모델링\t형상 수정\n품질\t8D 보고\t원인 분석')
  await toKanban()

  // ── layout ──
  const box = async (s) => column(s).boundingBox()
  const geo = { doing: await box('doing'), backlog: await box('backlog'), todo: await box('todo'), wait: await box('wait'), done: await box('done') }
  const chip = column('wait').getByTestId('kanban-card').first()
  const chipBox = await chip.boundingBox()
  const today = { doing: await titles('doing'), wait: await titles('wait') }
  const face = {
    project: await chip.getByTestId('card-project').innerText(),
    type: await chip.getByTestId('card-type').innerText(),
    text: (await chip.innerText()).replace(/\s+/g, ' '),
    border: await chip.evaluate((e) => getComputedStyle(e).borderLeftColor),
    hold: await column('wait').locator('h3').innerText(),
  }
  const c1 = report.check({
    name: '왼쪽 Doing 영역, 오른쪽 칸반리스트 영역(Project / Type 두 줄 카드, Project 색)',
    expected: "Doing 영역이 왼쪽이고 더 김, Backlog → ToDo → Hold → Done 위에서 아래로, 칸반리스트 카드: 첫 줄 Project '⚠ 설계', 둘째 줄 'Type 없음', 왼쪽 띠에 Project 색, Task(3D 모델링)는 카드에 안 보이고 data-title에 · Doing [8D 보고], Hold [3D 모델링] · 칸 이름 Hold",
    actual: `Doing x ${Math.round(geo.doing.x)} 높이 ${Math.round(geo.doing.height)} / 줄 x ${Math.round(geo.backlog.x)}, y ${[geo.backlog, geo.todo, geo.wait, geo.done].map((b) => Math.round(b.y)).join(' < ')}, 카드 높이 ${Math.round(chipBox.height)}px, '${face.text}', 띠 ${face.border} · Doing [${today.doing}], Hold [${today.wait}] · 칸 이름 '${face.hold}'`,
    how: 'data-column 상자 위치, card-project / card-type 글자, border-left 색, data-title, 칸 제목',
    pass:
      geo.doing.x < geo.backlog.x &&
      geo.backlog.y < geo.todo.y &&
      geo.todo.y < geo.wait.y &&
      geo.wait.y < geo.done.y &&
      geo.doing.height > geo.wait.height &&
      chipBox.height <= 64 &&
      face.project === '⚠ 설계' &&
      face.type === 'Type 없음' &&
      !face.text.includes('3D 모델링') &&
      face.border !== 'rgba(0, 0, 0, 0)' &&
      face.hold === 'Hold' &&
      today.doing.join('|') === '8D 보고' &&
      today.wait.join('|') === '3D 모델링',
  })
  await page.mouse.move(700, 880)
  await report.shot(page, { caption: '왼쪽 Doing 영역, 오른쪽 칸반리스트 영역: 카드는 Project / Type 두 줄, Project 색', marks: [{ target: column('doing'), n: c1, label: 'Doing 영역' }, { target: column('wait'), n: c1, label: '칸반리스트 영역 (Hold)' }] })

  // ── one card per Project · Type, its history under … ──
  const rows = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).kanbanCards.filter((c) => c.label === '설계').map((c) => c.description).sort(), STORE)
  await chip.hover()
  const more = chip.getByRole('button', { name: 'Options for 3D 모델링' })
  const moreOpacity = await more.evaluate((e) => getComputedStyle(e).opacity)
  await more.click()
  const menuItems = await page.getByRole('menu', { name: 'Card menu' }).getByRole('menuitem').allInnerTexts()
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '… → 이동 메뉴 (Backlog · ToDo · DoneCheck · Done · Doing), 기록 보기, 카드 삭제', marks: [{ target: page.getByRole('menu', { name: 'Card menu' }), n: c1 + 1, label: '… → 이동' }] })
  await page.keyboard.press('Escape')
  await page.mouse.click(5, 5)
  await chip.click()
  const dialog = page.getByRole('dialog', { name: '카드 기록' })
  await page.getByTestId('history-entry').first().waitFor()
  const detail = {
    title: await page.getByTestId('detail-title').innerText(),
    latest: `${await page.getByTestId('detail-latest-task').innerText()} · ${await page.getByTestId('detail-latest-content').innerText()}`,
    hours: await page.getByTestId('detail-hours').innerText(),
    history: await page.getByTestId('history-entry').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim())),
  }
  const c2 = report.check({
    name: '카드 하나 = Project·Type 하나, … → 이동 메뉴, 카드를 누르면 Task 목록(가장 최근 Task · Content와 기록)',
    expected: "저장된 업무 줄 [3D 모델링, 도면검토] → 카드 하나, 마우스를 올리면 … 보임, … 메뉴 [→ Backlog, → ToDo, → DoneCheck, → Done, → Doing, 기록 보기, 카드 삭제] → 카드를 누르면 제목 '3D 모델링', 가장 최근 '3D 모델링 · 형상 수정', 기록 [11/27 09:00–10:00 3D 모델링 형상 수정, 11/17 09:00–09:30 도면검토 1차 검토], 1.5시간",
    actual: `업무 줄 [${rows}] · … 불투명도 ${moreOpacity}, 메뉴 [${menuItems}] · 제목 '${detail.title}', 최근 '${detail.latest}', ${detail.hours}, 기록 [${detail.history.join(' / ')}]`,
    how: 'kanbanCards(설계) description, hover 후 Options 버튼 opacity, … 메뉴 항목, card-detail 의 제목·최근 Task · Content·history-entry',
    pass:
      rows.join('|') === '3D 모델링|도면검토' &&
      moreOpacity === '1' &&
      menuItems.join('|') === '→ Backlog|→ ToDo|→ DoneCheck|→ Done|→ Doing|기록 보기|카드 삭제' &&
      detail.title === '3D 모델링' &&
      detail.latest === '3D 모델링 · 형상 수정' &&
      detail.hours === '1.5시간' &&
      detail.history.length === 2 &&
      detail.history[0].includes('11/27') && detail.history[0].includes('09:00–10:00') && detail.history[0].includes('3D 모델링') && detail.history[0].includes('형상 수정') &&
      detail.history[1].includes('11/17') && detail.history[1].includes('도면검토') && detail.history[1].includes('1차 검토'),
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '카드를 누르면: 가장 최근 기록(Task · Content)과 날짜·시간별 Task · Content 기록 (같은 Project·Type의 다른 Task도 한 카드에)', marks: [{ target: dialog.getByTestId('detail-latest'), n: c2, label: '최근 Task · Content' }, { target: page.getByTestId('detail-history'), n: c2, label: '기록이 쌓임' }] })
  await dialog.getByRole('button', { name: 'Close' }).click()

  // ── periods ──
  await period('1주')
  const week = { doing: await cardsWithAge('doing'), wait: await cardsWithAge('wait'), slider: await page.getByLabel('Replay time').count(), note: await page.getByTestId('period-note').innerText() }
  await period('1달')
  const month = { doing: await cardsWithAge('doing'), wait: await cardsWithAge('wait') }
  await page.mouse.move(700, 880)
  await report.shot(page, { caption: '1달: 그 기간에 움직인 카드, n일째 · 7일 넘게 DoneCheck·Done으로 가지 않은 카드는 주황', marks: [{ target: column('wait'), n: c2 + 1, label: '11일째(주황)' }] })
  await period('전체')
  const all = { wait: await cardsWithAge('wait') }
  await page.mouse.move(700, 880)
  await report.shot(page, { caption: '전체: 모든 카드 기록 (10/15에 만든 견적 요청도)', marks: [{ target: column('wait'), n: c2 + 1, label: '모든 카드' }] })
  // 달력선택: start · end, the start offers 1 · 2 · 3 months back
  await period('달력선택')
  const earlierOff = await page.getByRole('switch', { name: 'Show earlier cards' }).isDisabled()
  await page.getByLabel('Period start').click()
  await page.getByRole('group', { name: 'Quick start' }).getByRole('button', { name: '2달' }).click()
  await page.waitForTimeout(500)
  const custom = { from: await page.getByLabel('Period start').inputValue(), to: await page.getByLabel('Period end').inputValue(), wait: await cardsWithAge('wait'), note: await page.getByTestId('period-note').innerText() }
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '달력선택: 시작일을 누르면 1달 · 2달 · 3달, 그 기간에 움직인 카드', marks: [{ target: page.getByTestId('range-picker'), n: c2 + 1, label: '달력선택' }, { target: page.getByTestId('period-area'), n: c2 + 1, label: '기간 영역' }] })
  await period('1일')
  report.check({
    name: '기간 영역: 1일 · 1주 · 1달 · 달력선택 · 전체, n일째와 오래 머문 카드 주황',
    expected: "1주: Doing [8D 보고:1일째], Hold [3D 모델링:1일째], 되감기 없음 / 1달: Hold [3D 모델링:11일째!(주황)] / 전체: Hold [3D 모델링:11일째!(처음 만든 11/17부터), 견적 요청:44일째!] / 달력선택 → 시작일 누르고 2달: 2026-09-27 ~ 2026-11-27, Hold에 견적 요청:44일째! 포함, 지난 카드도 보기는 꺼짐(1일에서만)",
    actual: `1주: Doing [${week.doing}], Hold [${week.wait}], 되감기 ${week.slider}개 / 1달: Doing [${month.doing}], Hold [${month.wait}] / 전체: Hold [${all.wait}] / 달력선택 ${custom.from} ~ ${custom.to}, Hold [${custom.wait}], 지난 카드도 보기 비활성 ${earlierOff}`,
    how: "Board period 버튼, 카드 제목:age(data-testid=age) + data-stale(!), Replay time 수, Period start/end, Quick start 2달",
    pass:
      custom.from === '2026-09-27' &&
      custom.to === DAY &&
      custom.wait.includes('견적 요청:44일째!') &&
      custom.note.includes('2026-09-27') &&
      earlierOff &&
      week.doing.join('|') === '8D 보고:1일째' &&
      week.wait.join('|') === '3D 모델링:1일째' &&
      week.slider === 0 &&
      week.note.includes('2026-11-21') &&
      month.wait.join('|') === '3D 모델링:11일째!' &&
      all.wait.includes('견적 요청:44일째!') &&
      all.wait.includes('3D 모델링:11일째!') &&
      all.wait.length === 2,
  })

  // ── Doing column width: drag the line, or arrow keys; saved ──
  const sep = page.getByRole('separator', { name: 'Doing column width' })
  const w0 = Math.round((await box('doing')).width)
  await sep.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(400)
  const s0 = await sep.boundingBox()
  await page.mouse.move(s0.x + s0.width / 2, s0.y + 40)
  await page.mouse.down()
  await page.mouse.move(s0.x + s0.width / 2 + 60, s0.y + 40, { steps: 5 })
  await page.mouse.up()
  await page.waitForTimeout(400)
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).profiles[0].preferences.kanbanDoingWidth, STORE)
  await toKanban()
  const w1 = Math.round((await box('doing')).width)
  report.check({
    name: 'Doing 폭: 화살표 키·끌기로 조절, 다시 열어도 그대로',
    expected: '처음 320px → → 두 번(+40) → 끌어서 +60 → 저장 420, 다시 열어도 420px',
    actual: `처음 ${w0}px → 저장 ${saved} → 다시 열어 ${w1}px`,
    how: 'separator(Doing column width) 키보드·마우스, preferences.kanbanDoingWidth, Doing 상자 폭',
    pass: w0 === 320 && saved === 420 && w1 === 420,
  })

  // ── drag: a faded preview where it would land, then "이동 기록을 남기시겠습니까?" with a reason ──
  // a window tall enough for the whole board, so the page does not scroll while dragging
  await page.setViewportSize({ width: 1440, height: 1400 })
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(300)
  const waitCard = column('wait').locator('[data-testid="kanban-card"][data-title="3D 모델링"]')
  const from = await waitCard.boundingBox()
  await page.mouse.move(from.x + 20, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + 30, from.y + from.height / 2 + 5, { steps: 2 })
  const to = await column('done').boundingBox()
  await page.mouse.move(to.x + 60, to.y + to.height / 2, { steps: 8 })
  // the drag position lands one move late: nudge once inside Done
  await page.mouse.move(to.x + 64, to.y + to.height / 2 + 2)
  await page.waitForTimeout(200)
  const ghost = await column('done').getByTestId('drop-preview').count()
  await page.mouse.move(700, 10)
  await page.mouse.move(to.x + 70, to.y + to.height / 2, { steps: 4 })
  await report.shot(page, { caption: '끄는 동안 놓일 칸(Done)에 흐린 미리보기', marks: [{ target: column('done'), n: 5, label: '미리보기' }] })
  await page.mouse.up()
  const ask = page.getByRole('dialog', { name: '이동 기록을 남기시겠습니까?' })
  await ask.waitFor()
  const askText = (await ask.innerText()).replace(/\s+/g, ' ')
  await ask.getByLabel('Move reason').fill('고객 확인 완료')
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '놓으면: 이동 기록을 남기시겠습니까? (예: 이유와 함께 / 아니오: 시간과 전 → 후만)', marks: [{ target: ask.getByTestId('move-note'), n: 5, label: '이동 이유' }] })
  await ask.getByRole('button', { name: '예, 기록 남기기' }).click()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.waitForTimeout(600)
  const moved = {
    done: await titles('done'),
    rows: await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).kanbanCards.filter((c) => c.label === '설계').map((c) => `${c.description}:${c.status}`).sort(), STORE),
    notes: await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).kanbanMoves.filter((m) => m.to_status === 'done').map((m) => `${m.from_status}→${m.to_status}:${m.note}`), STORE),
  }
  await column('done').locator('[data-testid="kanban-card"][data-title="3D 모델링"]').click()
  await page.getByTestId('move-entry').first().waitFor()
  const journey = await page.getByTestId('move-entry').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()))
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '카드 기록 창의 이동 기록: 시간 · 전 → 후 · 이유', marks: [{ target: page.getByTestId('move-history'), n: 5, label: '이동 기록' }] })
  await page.getByRole('dialog', { name: '카드 기록' }).getByRole('button', { name: 'Close' }).click()
  report.check({
    name: '끌어 옮기기: 흐린 미리보기 → 놓으면 이동 이유를 묻고, 이유가 이동 기록에 남음 (그 Project·Type 줄 모두)',
    expected: "Done 칸에 미리보기 1개 → 'Hold → Done' 묻는 창 → 이유 '고객 확인 완료' → Done [3D 모델링], 줄 [3D 모델링:done, 도면검토:done], 이동 기록 2건 모두 이유, 기록 창 맨 위 'Hold → Done 이유: 고객 확인 완료'",
    actual: `미리보기 ${ghost}개 · 창 '${askText.slice(0, 60)}…' · Done [${moved.done}], 줄 [${moved.rows}], 이동 [${moved.notes}] · 기록 창 '${journey[0]}'`,
    how: 'mouse down/move/up 으로 끌기, drop-preview, 이동 이유 창, kanbanCards status, kanbanMoves note, move-entry',
    pass:
      ghost === 1 &&
      askText.includes('Hold → Done') &&
      moved.done.join('|') === '3D 모델링' &&
      moved.rows.join('|') === '3D 모델링:done|도면검토:done' &&
      moved.notes.length === 2 &&
      moved.notes.every((n) => n === 'wait→done:고객 확인 완료') &&
      journey[0].includes('Hold → Done') &&
      journey[0].includes('이유: 고객 확인 완료'),
  })

  // ── teammates: Doing since / last record, faded after 2 hours ──
  await page.clock.setFixedTime(new Date(`${DAY}T16:30:00`))
  await page.goto(BASE + `/timesheets/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  await toKanban()
  await page.getByTestId('kanban-team').getByRole('checkbox', { name: '서지아', exact: true }).check()
  await page.getByTestId('kanban-team').getByRole('checkbox', { name: '한서윤', exact: true }).check()
  await page.waitForTimeout(700)
  const presence = await column('doing').getByTestId('presence').locator('li').evaluateAll((els) => els.map((e) => `${e.textContent.trim()}${e.dataset.stale ? ' [stale]' : ''}`))
  const faded = await column('doing').getByTestId('kanban-card').evaluateAll((els) => els.filter((e) => e.className.includes('opacity-60')).map((e) => (e.dataset.title ?? e.querySelector('span')?.textContent?.trim())))
  const c6 = report.check({
    name: '팀원 Doing: 시작 시각과 마지막 기록, 2시간 넘게 기록이 없으면 흐리게',
    expected: "16:30에 서지아 '13:00부터 · 마지막 기록 30분 전', 한서윤 '10:30부터 · 마지막 기록 2시간 30분 전 (2시간 넘게 기록 없음)'(흐리게)",
    actual: `[${presence.join(' / ')}] · 흐린 카드 [${faded}]`,
    how: 'Doing 칸 presence 줄, data-stale, opacity-60 카드',
    pass:
      presence.some((t) => t.startsWith('서지아') && t.includes('13:00부터') && t.includes('30분 전') && !t.includes('[stale]')) &&
      presence.some((t) => t.startsWith('한서윤') && t.includes('10:30부터') && t.includes('2시간 30분 전') && t.includes('[stale]')) &&
      faded.join('|') === '일정 검토',
  })
  await page.mouse.move(700, 880)
  await report.shot(page, { caption: '팀원 Doing: 언제부터·마지막 기록, 2시간 넘게 기록이 없으면 흐리게', marks: [{ target: column('doing'), n: c6, label: '시작·마지막 기록' }] })

  // ── the manual (도움말): one source docs/manual.md, opened from the board at its section ──
  await toKanban()
  await page.getByRole('link', { name: '도움말' }).first().click()
  await page.getByTestId('manual').waitFor()
  await page.waitForTimeout(400)
  const help = {
    url: new URL(page.url()).pathname + new URL(page.url()).hash,
    section: await page.locator('#daily-kanban').innerText(),
    atTop: Math.round((await page.locator('#daily-kanban').boundingBox()).y),
    glossary: await page.locator('#glossary ~ div table').first().innerText(),
    dock: await page.getByRole('link', { name: /도움말|Help/ }).count(),
  }
  const c7 = report.check({
    name: '도움말(사용 설명서): 보드의 도움말 링크 → Daily Kanban 부분, 용어집에 Doing 영역 · 칸반리스트 영역 · 기간 영역 · Hold',
    expected: "/help#daily-kanban 으로 열리고 그 제목이 화면 위쪽, 용어집에 'Doing 영역', '칸반리스트 영역', '기간 영역', 'Hold', Dock에도 도움말",
    actual: `${help.url}, 제목 '${help.section}' y ${help.atTop}px, 용어집 ${['Doing 영역', '칸반리스트 영역', '기간 영역', 'Hold'].filter((t) => help.glossary.includes(t)).join(' · ')}, 도움말 링크 ${help.dock}개`,
    how: 'Daily Kanban 머리글의 도움말 링크, #daily-kanban 위치, #glossary 표 글자',
    pass: help.url === '/help#daily-kanban' && help.section === 'Daily Kanban' && help.atTop < 300 && ['Doing 영역', '칸반리스트 영역', '기간 영역', 'Hold'].every((t) => help.glossary.includes(t)) && help.dock >= 1,
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '도움말: 사용 설명서의 Daily Kanban 부분 (용어는 화면과 같이 고침)', marks: [{ target: page.locator('#daily-kanban'), n: c7, label: '설명서' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('batchY: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
