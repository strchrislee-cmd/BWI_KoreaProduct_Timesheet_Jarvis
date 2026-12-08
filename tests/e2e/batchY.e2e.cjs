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
  title: 'Daily Kanban 개편: Doing 영역 · 칸반리스트 영역, Project·Type 카드와 상세, 이동 기록, 기간 영역',
  suite: 'tests/e2e/batchY.e2e.cjs',
  request:
    '(2차) Doing 하나만 세로로 길게, 나머지는 가로로. 가로 칸은 아주 간략한 카드, 누르면 그 업무의 가장 최근 Content, Content가 히스토리처럼 쌓이게. 모든 카드 기록 보기와 날짜별 Kanban 보기. Project·Type이 같으면 한 카드, 제목은 최근 Task, 팀원은 지금 Doing과 시작·마지막 기록. (3차) 왼쪽 Doing 영역 · 오른쪽 칸반리스트 영역으로 부르기. 칸반리스트 카드는 Project · Type 두 줄(카드 색은 Project 색, 아랫줄은 Type 색), 누르면 Task 목록. 끌어서 옮기기(놓일 칸에 흐린 미리보기)와 … → 이동, 옮길 때 "이동 기록을 남기시겠습니까?"(예: 이유 / 아니오: 시간과 전 → 후만). 기록에 Task · Content 둘 다. Wait → Hold. 지난 카드도 보기를 기간 버튼 쪽 켜고 끄는 버튼으로, 1일 · 1주 · 1달 · 달력선택(시작일을 누르면 1달 · 2달 · 3달) · 전체. 용어를 정리한 사용 설명서(도움말). (4차) 칸반리스트 카드도 Doing처럼 가장 최근 Task + Project(색) · Type(색), 카드 배경을 Project 색으로 하지 않기 → 이어서 세 줄(Task / Project / Type), 흰 배경, 색은 Project와 Type에만. Kanban Flow도 Project 색. 도움말 닫기 버튼. 도움말 옆 회색 설명 삭제. … 이 마우스를 올리지 않아도 보이게. 카드 기록 → 카드 상세(이동도 됨).',
  criteria: [
    '보드: 왼쪽 Doing 영역(세로 칸), 오른쪽 칸반리스트 영역(Backlog · ToDo · Paused · DoneCheck · Done 가로 줄). 모든 카드가 흰 카드에 세 줄: 가장 최근 Task / Project 칩(Project 색) / Type 칩(Type 색) + n일째. … 는 늘 보임. 머리글에는 도움말 링크만.',
    '카드 하나 = Project · Type 하나. … → 이동 메뉴, 카드를 누르면 카드 상세: 가장 최근 Task · Content와 날짜·시간별 Task · Content 기록, 투입 시간, 이동 기록, 옮기기. Kanban Flow 블록은 그 업무의 Project 색.',
    '기간 영역: 1일 · 1주 · 1달 · 달력선택 · 전체, 지난 카드도 보기는 1일에서만. 달력선택은 시작일을 누르면 1달 · 2달 · 3달. 기간 보기는 n일째, 7일 넘게 DoneCheck · Done으로 가지 않으면 주황.',
    '끄는 동안 놓일 칸에 흐린 미리보기, 놓으면 "이동 기록을 남기시겠습니까?" → 이유가 이동 기록에 남고 그 Project · Type의 업무 줄이 모두 옮겨짐.',
    '팀원 Doing에 시작 시각과 마지막 기록, 2시간 넘게 기록이 없으면 흐리게. 도움말에 용어집과 Daily Kanban 설명, 닫기 버튼으로 보던 화면으로.',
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

  // a long-standing card (10/15), the same task on two days (11/17 → today; a card is one Project · Type · Task since 2026-12-08), and today's Doing
  await logOn('2026-10-15', '10:10', 18, '구매\t견적 요청\t공급처 3곳')
  await logOn('2026-11-17', '10:10', 18, '설계\t3D 모델링\t1차 검토')
  await logOn(DAY, '10:40', 18, '설계\t3D 모델링\t형상 수정\n설계\t3D 모델링\t형상 수정\n품질\t8D 보고\t원인 분석')
  await toKanban()

  // ── layout ──
  const box = async (s) => column(s).boundingBox()
  const geo = { doing: await box('doing'), backlog: await box('backlog'), todo: await box('todo'), wait: await box('wait'), done: await box('done') }
  const chip = column('wait').getByTestId('kanban-card').first()
  const chipBox = await chip.boundingBox()
  const today = { doing: await titles('doing'), wait: await titles('wait') }
  // the same face as a Doing card: white, the latest Task, then the Project chip (its colour) and the Type chip (none here)
  const face = {
    title: await chip.getByTestId('card-title').innerText(),
    project: await chip.getByTestId('card-project').innerText(),
    projectBg: await chip.getByTestId('card-project').evaluate((e) => getComputedStyle(e).backgroundColor),
    types: await chip.getByTestId('card-type').count(),
    bg: await chip.evaluate((e) => getComputedStyle(e).backgroundColor),
    hold: await column('wait').locator('h3').innerText(),
    more: await chip.getByRole('button', { name: 'Options for 3D 모델링' }).evaluate((e) => getComputedStyle(e).opacity),
    header: (await page.locator('section').filter({ has: page.getByTestId('kanban-board') }).locator('header').first().innerText()).replace(/\s+/g, ' '),
    // three lines: the latest Task, the Project, the Type (here "Type 없음")
    lines: await chip.evaluate((e) => [...e.children].filter((c) => c.tagName === 'SPAN').map((c) => [Math.round(c.getBoundingClientRect().top), c.textContent.trim()])),
    stale: await chip.getAttribute('data-stale'),
  }
  const doingFace = { project: await column('doing').getByTestId('card-project').first().innerText() }
  const c1 = report.check({
    name: '왼쪽 Doing 영역, 오른쪽 칸반리스트 영역: 카드는 세 줄(가장 최근 Task / Project / Type), 흰 배경에 색은 칩만, … 늘 보임',
    expected: "Doing 영역이 왼쪽이고 더 김, Backlog → ToDo → Paused → Done 위에서 아래로, 칸반리스트 카드: 흰 배경에 세 줄 — '3D 모델링' / Project 칩 '⚠ 설계'(Project 색) / 'Type 없음'(Type 없는 업무, 흐린 글씨) + 오른쪽 '11일째'(처음 만든 11/17부터, 1일 보기에도, 7일 넘어 주황), 마우스를 올리지 않아도 … 불투명도 0.5 · Doing 카드도 Project 칩 · 머리글은 제목과 '도움말'만 · Doing [8D 보고], Paused [3D 모델링] · 칸 이름 Paused",
    actual: `Doing x ${Math.round(geo.doing.x)} 높이 ${Math.round(geo.doing.height)} / 줄 x ${Math.round(geo.backlog.x)}, y ${[geo.backlog, geo.todo, geo.wait, geo.done].map((b) => Math.round(b.y)).join(' < ')}, 카드 높이 ${Math.round(chipBox.height)}px, 배경 ${face.bg}, 제목 '${face.title}', Project '${face.project}' ${face.projectBg}, Type 칩 ${face.types}개, 줄 [${face.lines.map(([y, t]) => `${y}:${t}`).join(' / ')}], … ${face.more} · Doing Project '${doingFace.project}' · 머리글 '${face.header}' · Doing [${today.doing}], Paused [${today.wait}] · 칸 이름 '${face.hold}'`,
    how: 'data-column 상자 위치, card-title / card-project / card-type, 카드 background-color, Options 버튼 opacity(마우스 없이), 머리글 글자, 칸 제목',
    pass:
      geo.doing.x < geo.backlog.x &&
      geo.backlog.y < geo.todo.y &&
      geo.todo.y < geo.wait.y &&
      geo.wait.y < geo.done.y &&
      geo.doing.height > geo.wait.height &&
      chipBox.height <= 80 &&
      /^(oklab\(0\.99|rgba\(255, 255, 255)/.test(face.bg) &&
      face.title === '3D 모델링' &&
      face.project === '⚠ 설계' &&
      face.projectBg !== 'rgba(0, 0, 0, 0)' &&
      face.types === 0 &&
      face.lines.length === 3 &&
      face.lines[0][0] < face.lines[1][0] &&
      face.lines[1][0] < face.lines[2][0] &&
      face.lines[0][1] === '3D 모델링' &&
      face.lines[1][1] === '⚠ 설계' &&
      face.lines[2][1] === 'Type 없음11일째' &&
      face.stale === 'true' &&
      face.more === '0.5' &&
      doingFace.project === '⚠ 품질' &&
      face.header === 'Daily Kanban 도움말' &&
      face.hold === 'Paused' &&
      today.doing.join('|') === '8D 보고' &&
      today.wait.join('|') === '3D 모델링',
  })
  await page.mouse.move(700, 880)
  await report.shot(page, { caption: '왼쪽 Doing 영역, 오른쪽 칸반리스트 영역: 카드는 세 줄 — 가장 최근 Task / Project(색) / Type(색), … 늘 보임', marks: [{ target: column('doing'), n: c1, label: 'Doing 영역' }, { target: column('wait'), n: c1, label: '칸반리스트 영역 (Paused)' }] })

  // ── Kanban Flow: each block in its Project's colour ──
  const flowBlocks = await page.getByTestId('flow-block').evaluateAll((els) => els.map((e) => ({ task: e.dataset.task, color: e.dataset.color })))
  const flowMatch = await page.evaluate(
    (blocks) =>
      blocks.map((b) => {
        const chip = document.querySelector(`[data-testid="kanban-card"][data-title="${b.task}"] [data-testid="card-project"]`)
        const probe = document.createElement('span')
        probe.style.backgroundColor = `color-mix(in srgb, ${b.color} 42%, white)`
        document.body.append(probe)
        const want = getComputedStyle(probe).backgroundColor
        probe.remove()
        return `${b.task}:${chip ? (getComputedStyle(chip).backgroundColor === want ? 'Project 색' : '다른 색') : '카드 없음'}`
      }),
    flowBlocks,
  )
  const cFlow = report.check({
    name: 'Kanban Flow: 블록 색 = 그 업무의 Project 색',
    expected: "블록 [3D 모델링, 8D 보고] 모두 보드 카드의 Project 칩과 같은 색 (설계·품질 모두 목록에 없는 ⚠ 이름이라 같은 기본 색 — 예전처럼 업무마다 다른 색이 아님)",
    actual: `[${flowMatch.join(', ')}] · 색 ${flowBlocks.map((b) => b.color).join(' / ')}`,
    how: 'flow-block 의 data-color 로 만든 칩 색 == 같은 업무 카드의 card-project background-color',
    pass: flowMatch.join('|') === '3D 모델링:Project 색|8D 보고:Project 색' && flowBlocks[0].color === flowBlocks[1].color,
  })
  await page.mouse.move(700, 880)
  await report.shot(page, { caption: 'Kanban Flow: 블록 색 = Project 색 (설계·품질 모두 목록에 없는 이름이라 같은 기본 색)', marks: [{ target: page.getByTestId('kanban-flow'), n: cFlow, label: 'Project 색' }] })

  // ── one card per Project · Type · Task, its details under … ──
  const rows = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).kanbanCards.filter((c) => c.label === '설계').map((c) => c.description).sort(), STORE)
  await chip.hover()
  const more = chip.getByRole('button', { name: 'Options for 3D 모델링' })
  await more.click()
  const menuItems = await page.getByRole('menu', { name: 'Card menu' }).getByRole('menuitem').allInnerTexts()
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '… → 이동 메뉴 (Backlog · ToDo · DoneCheck · Done · Repeat · Doing), 상세 보기, 카드 삭제', marks: [{ target: page.getByRole('menu', { name: 'Card menu' }), n: c1 + 1, label: '… → 이동' }] })
  await page.keyboard.press('Escape')
  await page.mouse.click(5, 5)
  await chip.click()
  const dialog = page.getByRole('dialog', { name: '카드 상세' })
  await page.getByTestId('history-entry').first().waitFor()
  const detail = {
    title: await page.getByTestId('detail-title').innerText(),
    latest: `${await page.getByTestId('detail-latest-task').innerText()} · ${await page.getByTestId('detail-latest-content').innerText()}`,
    hours: await page.getByTestId('detail-hours').innerText(),
    history: await page.getByTestId('history-entry').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim())),
    dialog: await dialog.count(),
    moveButtons: await dialog.getByRole('menuitem', { name: /^→ / }).count(),
  }
  const c2 = report.check({
    name: '카드 하나 = Project·Type·Task 하나, … → 이동 메뉴, 카드를 누르면 카드 상세(가장 최근 Task · Content, 기록, 옮기기)',
    expected: "저장된 업무 줄 [3D 모델링](11/17과 오늘 같은 Task) → 카드 하나, … 메뉴 [→ Backlog, → ToDo, → DoneCheck, → Done, → Repeat, → Doing, 상세 보기, 카드 삭제] → 카드를 누르면 '카드 상세' 창: 제목 '3D 모델링', 가장 최근 '3D 모델링 · 형상 수정', 기록 [11/27 09:00–10:00 3D 모델링 형상 수정, 11/17 09:00–09:30 3D 모델링 1차 검토], 1.5시간, 이동 버튼 6개(Repeat 2026-12-07)",
    actual: `업무 줄 [${rows}] · 메뉴 [${menuItems}] · 창 ${detail.dialog}개, 제목 '${detail.title}', 최근 '${detail.latest}', ${detail.hours}, 기록 [${detail.history.join(' / ')}], 이동 버튼 ${detail.moveButtons}개`,
    how: "kanbanCards(설계) description, … 메뉴 항목, dialog '카드 상세' 의 제목·최근 Task · Content·history-entry·→ 버튼",
    pass:
      rows.join('|') === '3D 모델링' &&
      menuItems.join('|') === '→ Backlog|→ ToDo|→ DoneCheck|→ Done|→ Repeat|→ Doing|상세 보기|카드 삭제' &&
      detail.dialog === 1 &&
      detail.moveButtons === 6 &&
      detail.title === '3D 모델링' &&
      detail.latest === '3D 모델링 · 형상 수정' &&
      detail.hours === '1.5시간' &&
      detail.history.length === 2 &&
      detail.history[0].includes('11/27') && detail.history[0].includes('09:00–10:00') && detail.history[0].includes('3D 모델링') && detail.history[0].includes('형상 수정') &&
      detail.history[1].includes('11/17') && detail.history[1].includes('3D 모델링') && detail.history[1].includes('1차 검토'),
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '카드를 누르면: 가장 최근 기록(Task · Content)과 날짜·시간별 Task · Content 기록 (같은 Task를 다른 날 적은 기록도 한 카드에)', marks: [{ target: dialog.getByTestId('detail-latest'), n: c2, label: '최근 Task · Content' }, { target: page.getByTestId('detail-history'), n: c2, label: '기록이 쌓임' }] })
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
    expected: "1주: Doing [8D 보고:1일째], Paused [3D 모델링:11일째!(처음 만든 11/17부터, 주황)], 되감기 없음 / 1달: Paused [3D 모델링:11일째!(주황)] / 전체: Paused [3D 모델링:11일째!(처음 만든 11/17부터), 견적 요청:44일째!] / 달력선택 → 시작일 누르고 2달: 2026-09-27 ~ 2026-11-27, Paused에 견적 요청:44일째! 포함, 지난 카드도 보기는 꺼짐(1일에서만)",
    actual: `1주: Doing [${week.doing}], Paused [${week.wait}], 되감기 ${week.slider}개 / 1달: Doing [${month.doing}], Paused [${month.wait}] / 전체: Paused [${all.wait}] / 달력선택 ${custom.from} ~ ${custom.to}, Paused [${custom.wait}], 지난 카드도 보기 비활성 ${earlierOff}`,
    how: "Board period 버튼, 카드 제목:age(data-testid=age) + data-stale(!), Replay time 수, Period start/end, Quick start 2달",
    pass:
      custom.from === '2026-09-27' &&
      custom.to === DAY &&
      custom.wait.includes('견적 요청:44일째!') &&
      custom.note.includes('2026-09-27') &&
      earlierOff &&
      week.doing.join('|') === '8D 보고:1일째' &&
      week.wait.join('|') === '3D 모델링:11일째!' &&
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
  await report.shot(page, { caption: '끄는 동안 놓일 칸(Done)에 흐린 미리보기', marks: [{ target: column('done'), n: 6, label: '미리보기' }] })
  await page.mouse.up()
  const ask = page.getByRole('dialog', { name: '이동 기록을 남기시겠습니까?' })
  await ask.waitFor()
  const askText = (await ask.innerText()).replace(/\s+/g, ' ')
  await ask.getByLabel('Move reason').fill('고객 확인 완료')
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '놓으면: 이동 기록을 남기시겠습니까? (예: 이유와 함께 / 아니오: 시간과 전 → 후만)', marks: [{ target: ask.getByTestId('move-note'), n: 6, label: '이동 이유' }] })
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
  await report.shot(page, { caption: '카드 상세 창의 이동 기록: 시간 · 전 → 후 · 이유', marks: [{ target: page.getByTestId('move-history'), n: 6, label: '이동 기록' }] })
  await page.getByRole('dialog', { name: '카드 상세' }).getByRole('button', { name: 'Close' }).click()
  report.check({
    name: '끌어 옮기기: 흐린 미리보기 → 놓으면 이동 이유를 묻고, 이유가 이동 기록에 남음',
    expected: "Done 칸에 미리보기 1개 → 'Paused → Done' 묻는 창 → 이유 '고객 확인 완료' → Done [3D 모델링], 줄 [3D 모델링:done], 이동 기록 1건에 이유, 상세 창 맨 위 'Paused → Done 이유: 고객 확인 완료'",
    actual: `미리보기 ${ghost}개 · 창 '${askText.slice(0, 60)}…' · Done [${moved.done}], 줄 [${moved.rows}], 이동 [${moved.notes}] · 상세 창 '${journey[0]}'`,
    how: 'mouse down/move/up 으로 끌기, drop-preview, 이동 이유 창, kanbanCards status, kanbanMoves note, move-entry',
    pass:
      ghost === 1 &&
      askText.includes('Paused → Done') &&
      moved.done.join('|') === '3D 모델링' &&
      moved.rows.join('|') === '3D 모델링:done' &&
      moved.notes.length === 1 &&
      moved.notes.every((n) => n === 'wait→done:고객 확인 완료') &&
      journey[0].includes('Paused → Done') &&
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
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '도움말: 사용 설명서의 Daily Kanban 부분, 오른쪽 위 닫기 (스크롤해도 위에 있음)', marks: [{ target: page.locator('#daily-kanban'), n: 8, label: '설명서' }, { target: page.getByRole('button', { name: 'Close help' }), n: 8, label: '닫기' }] })
  const closeBox = await page.getByRole('button', { name: 'Close help' }).boundingBox()
  await page.getByRole('button', { name: 'Close help' }).click()
  await page.getByTestId('kanban-board').waitFor()
  help.closed = new URL(page.url()).pathname
  help.closeY = Math.round(closeBox.y)
  const c7 = report.check({
    name: '도움말(사용 설명서): 보드의 도움말 링크 → Daily Kanban 부분, 용어집, 닫기로 보던 화면으로',
    expected: "/help#daily-kanban 으로 열리고 그 제목이 화면 위쪽, 용어집에 'Doing 영역', '칸반리스트 영역', '기간 영역', 'Paused', '카드 상세', Dock에도 도움말, 스크롤된 상태에서도 닫기가 화면 위쪽 → 누르면 /work/kanban",
    actual: `${help.url}, 제목 '${help.section}' y ${help.atTop}px, 용어집 ${['Doing 영역', '칸반리스트 영역', '기간 영역', 'Paused', '카드 상세'].filter((t) => help.glossary.includes(t)).join(' · ')}, 도움말 링크 ${help.dock}개, 닫기 y ${help.closeY}px → ${help.closed}`,
    how: 'Daily Kanban 머리글의 도움말 링크, #daily-kanban 위치, #glossary 표 글자, Close help 버튼 위치와 누른 뒤 주소',
    pass: help.url === '/help#daily-kanban' && help.section === 'Daily Kanban' && help.atTop < 300 && ['Doing 영역', '칸반리스트 영역', '기간 영역', 'Paused', '카드 상세'].every((t) => help.glossary.includes(t)) && help.dock >= 1 && help.closeY >= 0 && help.closeY < 120 && help.closed === '/work/kanban',
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('batchY: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
