// 2026-11-27 (15): the Daily Kanban of a day. Only that day's cards show (plus Backlog / ToDo); a slider
// replays the board half hour by half hour from the Daily Log (moves by hand at the time they were made);
// Kanban Flow (above the board, under the slider) shows, per person, what was Doing over the day.
// 2026-12-08: Flow blocks in two lines (Task / Project · Type) with … on the right (the card's menu), and cards can be
// moved with … while replaying too (the move is of the card where it is now; dragging stays off in a replay).
// REPORT=1 writes docs/test-reports/<date>-kanban-flow/ (see report.cjs).
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27'
const YESTERDAY = '2026-11-26'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'kanban-flow',
  title: 'Daily Kanban: 그날의 카드, 하루 되감기, Kanban Flow',
  suite: 'tests/e2e/batchV.e2e.cjs',
  request:
    '(버그) Daily Kanban은 그날의 내용을 보여 줘야 하는데 지난 데이터가 넘어온다. 칸반에 하루를 30분 간격으로 어떤 일을 Doing으로 했는지 스크롤을 옮기며 블록이 이동하는 것을 보는 UI. 칸반 아래 Kanban Flow: 30분 간격으로 선택된 사용자마다 어떻게 이동했는지 하루 전체 그래프. (2026-12-08) Kanban Flow 도, 2줄로 충분히 표현할 수 있어보입니다. 모든 내용을 표기하기보다, 지금처럼 블록 크기를 넘어가는 부분은 마우스오버로 표현해주시고, 아랫줄에는 Project와 Type 을 표현해주세요. 그리고 Kanban Flow 에서도 우측에 ... 을 추가해서, 수정할 수 있게 해주세요. / 지난 과거의 칸반의 경우 ... 을 눌러서 해당 카드도 위치를 바꿀 수 있게 해주세요.',
  criteria: [
    '선택한 날짜의 카드만(그날 Daily Log에 기록됐거나 손으로 옮긴 카드) + Backlog·ToDo. 지난 카드는 "지난 카드도 보기"로만.',
    '하루 되감기: 슬라이더를 30분씩 옮기면 그 시점의 보드(Daily Log 기준: 그 칸의 업무가 Doing, 이전 업무는 Paused), 손으로 옮긴 카드는 옮긴 시각에. 그 30분에 옮겨진 카드는 노란 테두리. 되감기 중에는 끌기는 안 되고 … → 이동은 됨(2026-12-08: 지금 칸을 옮김, 메뉴에 지금 칸).',
    'Kanban Flow(되감기 막대 바로 아래, 보드 위): Doing만. 나와 체크한 팀원마다 한 줄, 시간에 따라 Doing이던 업무를 이름 붙은 블록으로(색은 Project 색). 누르면 그 시간으로 되감기.',
    '(2026-12-08) Kanban Flow 블록은 두 줄: 윗줄 Task, 아랫줄 Project · Type(넘치는 글자는 잘리고 마우스를 올리면 전체). 오른쪽 … → 내 카드는 보드와 같은 메뉴(이동 · 상세 보기 · 카드 삭제, 맨 위에 지금 칸), 팀원 카드는 카드 상세(읽기만).',
    '지난 날짜는 그날의 카드를 지금 있는 칸에 보여 주고 옮길 수 있음(2026-11-28 4차). 그날의 모습은 하루 되감기로 — 되감는 동안에도 … → 이동(2026-12-08).',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 시계 ${DAY} 16:10 고정(어제 기록은 ${YESTERDAY} 16:00), 데모 모드`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const cell = (i, col) => page.getByTestId('grid-scroll').locator(`[data-cell="${i}:${col}"]`)
  const paste = async (i, tsv) => {
    await cell(i, 'category').click()
    await page.evaluate((t) => navigator.clipboard.writeText(t), tsv)
    await page.keyboard.press('Control+V')
    await page.waitForTimeout(500)
  }
  const column = (s) => page.locator(`[data-column="${s}"]`)
  // 지난 카드도 보기: a toggle button in the period area (since 11-28)
  const earlier = async (on) => {
    const b = page.getByRole('switch', { name: 'Show earlier cards' })
    if (((await b.getAttribute('aria-checked')) === 'true') !== on) await b.click()
    await page.waitForTimeout(200)
  }
  const titles = async (s) => column(s).getByTestId('kanban-card').evaluateAll((els) => els.map((e) => (e.dataset.title ?? e.querySelector('span')?.textContent?.trim())))
  const board = async () => {
    const out = {}
    for (const s of ['backlog', 'todo', 'wait', 'doing', 'donecheck', 'done']) out[s] = await titles(s)
    return out
  }
  const toKanban = async (date = DAY) => {
    await page.goto(BASE + `/timesheets/kanban?date=${date}`)
    await page.getByTestId('kanban-board').waitFor()
    await page.waitForTimeout(500)
  }
  const slider = () => page.getByLabel('Replay time')
  const range = async () => ({ min: Number(await slider().getAttribute('min')), max: Number(await slider().getAttribute('max')) })
  // the slider starts at 07:30 (work start, half hour 15): position k = half hour 15 + k
  const replayAt = async (slot) => {
    await slider().fill(String(slot - 15))
    await page.waitForTimeout(250)
  }

  // yesterday: one task (its card is yesterday's)
  await page.clock.setFixedTime(new Date(`${YESTERDAY}T16:00:00`))
  await page.goto(BASE + `/timesheets?date=${YESTERDAY}`)
  await cell(18, 'category').waitFor()
  await paste(18, '품질\t지난주 이슈\n품질\t지난주 이슈')
  // today: 09:00–10:00 도면검토, 10:00 8D 보고, 13:00 도면검토 again
  await page.clock.setFixedTime(new Date(`${DAY}T15:10:00`))
  await page.goto(BASE + `/timesheets?date=${DAY}`)
  await cell(18, 'category').waitFor()
  await paste(18, '설계\t도면검토\n설계\t도면검토\n품질\t8D 보고')
  await paste(26, '설계\t도면검토')
  // 15:10: 8D 보고 moved to Done by hand (it waits since 13:00: shown with 지난 카드도 보기)
  await toKanban()
  await earlier(true)
  await page.waitForTimeout(300)
  const card8d = column('wait').locator('[data-testid="kanban-card"][data-title="8D 보고"]')
  await card8d.getByRole('button', { name: 'Options for 8D 보고' }).click()
  await page.getByRole('menu', { name: 'Card menu' }).getByRole('menuitem', { name: '→ Done', exact: true }).click()
  await page.getByRole('dialog', { name: '이동 기록을 남기시겠습니까?' }).getByRole('button', { name: '아니오' }).click()
  await page.waitForTimeout(400)

  // ── the day's board ──
  await page.clock.setFixedTime(new Date(`${DAY}T16:10:00`))
  await toKanban()
  const today = await board()
  await earlier(true)
  await page.waitForTimeout(300)
  const all = await board()
  await earlier(false)
  await page.waitForTimeout(300)
  const c1 = report.check({
    name: '그날의 카드만: 기본은 Doing(과 방금 바뀐 카드), 지난 카드도 보기는 그날 앞선 카드까지 · 다른 날 카드는 없음',
    expected: "16:10 기본: Doing '도면검토'만 · 지난 카드도 보기: Doing '도면검토', Done '8D 보고' · 어제의 '지난주 이슈'는 어디에도 없음",
    actual: `기본 [${Object.entries(today).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${v}`).join(' / ')}] · 지난 카드도 보기 [${Object.entries(all).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${v}`).join(' / ')}]`,
    how: '칸별 카드 제목, Show earlier cards 체크 전후',
    pass:
      today.doing.join('|') === '도면검토' &&
      Object.values(today).flat().length === 1 &&
      all.doing.join('|') === '도면검토' &&
      all.done.join('|') === '8D 보고' &&
      Object.values(all).flat().length === 2 &&
      !Object.values(all).flat().includes('지난주 이슈'),
  })
  await earlier(true)
  await page.waitForTimeout(300)
  await page.mouse.move(700, 880)
  await report.shot(page, { caption: '지난 카드도 보기: 오늘 앞서 있었던 8D 보고(Done)까지, 어제 카드는 없음', marks: [{ target: page.getByTestId('kanban-board'), n: c1, label: '그날의 카드' }, { target: page.getByTestId('kanban-replay'), n: c1 + 1, label: '되감기' }] })

  await earlier(false)
  await page.waitForTimeout(300)

  // ── replay half hour by half hour ──
  const { min, max } = await range()
  await replayAt(18)
  const at0900 = { b: await board(), moved: await page.locator('[data-moved]').evaluateAll((els) => els.map((e) => (e.dataset.title ?? e.querySelector('span')?.textContent?.trim()))), time: await page.getByTestId('replay-time').innerText() }
  await replayAt(20)
  const at1000 = await board()
  await replayAt(29)
  const at1430 = await board()
  await replayAt(30)
  const at1500 = { b: await board(), moved: await page.locator('[data-moved]').evaluateAll((els) => els.map((e) => (e.dataset.title ?? e.querySelector('span')?.textContent?.trim()))) }
  const ro = { menus: await page.getByRole('button', { name: /^Options for/ }).count(), cards: await page.getByTestId('kanban-card').count(), drag: await page.getByTestId('kanban-card').first().getAttribute('draggable'), note: await page.getByTestId('replay-note').innerText() }
  const c2 = report.check({
    name: '하루 되감기: 30분마다 Daily Log대로, 손으로 옮긴 건 옮긴 시각에',
    expected:
      "09:00 Doing '도면검토'(노란 테두리), 10:00 바뀜 → Doing '8D 보고'·Paused '도면검토' 2장, 14:30 바뀐 것 없음 → Doing '도면검토'만, 15:00 Done '8D 보고'(이 30분에 옮김), 되감기 중 끌기 불가 · … 메뉴는 내 카드마다(2026-12-08), 안내에 '지금 칸을 옮김'",
    actual: `범위 ${min}~${max} · 09:00(${at0900.time}) Doing [${at0900.b.doing}] 테두리 [${at0900.moved}] · 10:00 Doing [${at1000.doing}] Paused [${at1000.wait}] · 14:30 Doing [${at1430.doing}] Paused [${at1430.wait}] · 15:00 Done [${at1500.b.done}] 테두리 [${at1500.moved}] · 카드 ${ro.cards}장, 메뉴 ${ro.menus}, draggable=${ro.drag}, '${ro.note}'`,
    how: '슬라이더 위치별 칸 제목, data-moved, Options 버튼 수 = 카드 수, draggable, replay-note',
    pass:
      at0900.b.doing.join('|') === '도면검토' &&
      at0900.moved.includes('도면검토') &&
      at0900.time.startsWith('09:00') &&
      at1000.doing.join('|') === '8D 보고' &&
      at1000.wait.join('|') === '도면검토' &&
      at1430.doing.join('|') === '도면검토' &&
      at1430.wait.length === 0 &&
      at1500.b.done.join('|') === '8D 보고' &&
      at1500.moved.includes('8D 보고') &&
      ro.cards > 0 &&
      ro.menus === ro.cards &&
      ro.drag === 'false' &&
      ro.note.includes('지금 칸을 옮김') &&
      !ro.note.includes('읽기 전용'),
  })
  await page.mouse.move(700, 880)
  await report.shot(page, { caption: '15:00으로 되감기: 15:10에 손으로 옮긴 8D 보고가 Done (노란 테두리)', marks: [{ target: column('done'), n: c2, label: '15:00 시점' }] })

  // ── Kanban Flow: only what was Doing, one row per person, a block per task; pressing replays ──
  await page.getByRole('button', { name: '지금으로' }).click()
  await page.waitForTimeout(300)
  const flow = page.getByTestId('kanban-flow')
  const flowBlocks = (person) =>
    flow.locator(`[data-testid="flow-person"][data-person="${person}"] [data-testid="flow-block"]`).evaluateAll((els) => els.map((e) => `${e.dataset.task}@${e.dataset.start}+${e.dataset.len}`))
  const mine = await flowBlocks('나')
  const otherInfo = await flow.locator('[data-status]').count()
  // inside its 4th half hour (11:30): a block's exact middle is on a boundary
  const block8d = flow.locator('[data-testid="flow-block"][data-task="8D 보고"]')
  const bb = await block8d.boundingBox()
  await block8d.click({ position: { x: (bb.width * 3.5) / 6, y: bb.height / 2 } })
  await page.waitForTimeout(300)
  const jumped = await page.getByTestId('replay-time').innerText()
  const c3 = report.check({
    name: 'Kanban Flow: Doing만, 사람마다 한 줄에 업무 블록 · 누르면 그 시간으로',
    expected: "나: 도면검토 09:00(2칸) → 8D 보고 10:00(6칸, 점심 포함) → 도면검토 13:00(끝까지 7칸), Paused·Done 같은 다른 칸 정보 없음, 8D 블록의 4번째 칸을 누르면 '11:30–12:00'",
    actual: `나 [${mine}] · 다른 칸 표시 ${otherInfo}개 · 누른 뒤 '${jumped}'`,
    how: 'flow-block 의 data-task·data-start·data-len, data-status 요소 0개, 누른 뒤 replay-time',
    pass: mine.join('|') === '도면검토@18+2|8D 보고@20+6|도면검토@26+7' && otherInfo === 0 && jumped.startsWith('11:30'),
  })
  await flow.scrollIntoViewIfNeeded()
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: 'Kanban Flow: 시간에 따라 Doing이던 업무만 (색은 Project 색), 굵은 테두리 = 되감은 시각', marks: [{ target: flow, n: c3, label: 'Doing Flow' }] })

  // (2026-12-08) two lines — the Task, then the Project · Type — cut to the block, whole on hover
  const lines = await flow.locator('[data-testid="flow-person"][data-person="나"] [data-testid="flow-block"]').evaluateAll((els) =>
    els.map((e) => {
      const main = e.querySelector('button')
      const spans = [...main.querySelectorAll('span')]
      return { task: e.dataset.task, sub: e.dataset.sub, lines: spans.map((x) => x.textContent), title: main.title, h: Math.round(e.getBoundingClientRect().height), cut: spans.every((x) => getComputedStyle(x).textOverflow === 'ellipsis'), more: !!e.querySelector('[aria-label^="Flow menu for"]') }
    }),
  )
  const cLines = report.check({
    name: 'Kanban Flow 블록 두 줄: Task / Project · Type, 넘치면 잘리고 마우스오버에 전체, 오른쪽 …',
    expected: '나의 블록 3개 모두: 윗줄 = Task, 아랫줄 = Project · Type(비어 있지 않음), 두 줄 다 …으로 잘림, title = Task · Project · Type · 시간, 높이 40px 이상, … 버튼 있음',
    actual: lines.map((l) => `[${l.lines.join(' / ')}] title '${l.title}' 높이 ${l.h} 잘림 ${l.cut} … ${l.more}`).join(' · '),
    how: 'flow-block 안 첫 버튼의 span 두 개 · text-overflow · title, data-sub, 높이, Flow menu 버튼',
    pass:
      lines.length === 3 &&
      lines.every((l) => l.lines.length === 2 && l.lines[0] === l.task && l.lines[1] === l.sub && !!l.sub && l.cut && l.title.startsWith(`${l.task} · ${l.sub} · `) && l.h >= 40 && l.more),
  })
  await flow.locator('[data-testid="flow-block"][data-task="8D 보고"] button').first().hover()
  await page.waitForTimeout(300)
  await report.shot(page, { caption: 'Kanban Flow 두 줄: 윗줄 Task, 아랫줄 Project · Type, 오른쪽 … (마우스를 올리면 전체 이름)', marks: [{ target: flow, n: cLines, label: '두 줄 블록' }] })

  // teammates: their rows join the flow (demo team logged today)
  await page.goto(BASE + `/timesheets/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  await toKanban()
  await page.getByTestId('kanban-team').getByRole('checkbox', { name: '윤도현', exact: true }).check()
  await page.waitForTimeout(700)
  const people = await page.getByTestId('flow-person').evaluateAll((els) => els.map((e) => e.dataset.person))
  const dhBlocks = (await flowBlocks('윤도현')).map((b) => b.split('+')[0])
  await replayAt(22)
  const dhAt1100 = await page.locator('[data-column="doing"] [data-people*="윤도현"]').count()
  const mineAt1100 = await page.locator('[data-column="doing"] [data-testid="kanban-card"]').evaluateAll((els) => els.map((e) => `${(e.dataset.title ?? e.querySelector('span')?.textContent?.trim())}@${e.dataset.people ?? ''}`))
  const c4 = report.check({
    name: '체크한 팀원도 Flow에 한 줄씩, 보드 되감기는 내 카드만',
    expected: "Flow 사람 [나, 윤도현], 윤도현: 도면 검토 09:00 → 설계 회의 11:00 → 3D 모델링 13:00 / 11:00 되감기 보드: 내 Doing '8D 보고'만, 윤도현 카드 없음(지난 기록은 본인만)",
    actual: `사람 [${people}] · 윤도현 [${dhBlocks}] · 11:00 보드 Doing [${mineAt1100}], 윤도현 카드 ${dhAt1100}개`,
    how: 'flow-person / flow-block, 되감은 보드의 Doing 칸',
    pass: people.join('|') === '나|윤도현' && dhBlocks.join('|') === '도면 검토@18|설계 회의@22|3D 모델링@26' && dhAt1100 === 0 && mineAt1100.join('|') === '8D 보고@나',
  })
  await page.mouse.move(700, 880)
  await report.shot(page, { caption: '팀원(윤도현)은 Flow에 한 줄, 되감은 보드에는 내 카드만', marks: [{ target: page.getByTestId('kanban-flow'), n: c4, label: '팀원 Flow' }, { target: column('doing'), n: c4, label: '내 카드만' }] })
  // a teammate's block: … opens the card's details (read only), no menu
  await page.getByTestId('kanban-flow').locator('[data-testid="flow-person"][data-person="윤도현"]').getByRole('button', { name: 'Flow menu for 설계 회의 11:00' }).click()
  await page.waitForTimeout(400)
  const theirDetail = page.getByRole('dialog', { name: '카드 상세' })
  const their = { menus: await page.locator('body > [role="menu"][aria-label="Card menu"]').count(), detail: await theirDetail.count(), moves: await theirDetail.getByRole('menu', { name: 'Card menu' }).count(), owner: (await theirDetail.innerText().catch(() => '')).includes('윤도현') }
  report.check({
    name: 'Flow에서 팀원 블록의 … → 카드 상세(읽기만)',
    expected: '떠 있는 메뉴 0개, 카드 상세 1개, 상세 안 이동 버튼 없음, 상세에 윤도현',
    actual: `메뉴 ${their.menus}개, 상세 ${their.detail}개, 이동 ${their.moves}개, 윤도현 ${their.owner}`,
    how: "Flow menu for 설계 회의 11:00 → body 아래 Card menu 수, dialog '카드 상세', 그 안 Card menu",
    pass: their.menus === 0 && their.detail === 1 && their.moves === 0 && their.owner,
  })
  await theirDetail.getByRole('button', { name: 'Close' }).click()
  await page.waitForTimeout(200)

  // Kanban Flow sits right under the slider, above the board; scrolled down, the bar stays pinned (frozen panes)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(200)
  const order = {
    bar: await page.getByTestId('kanban-controls').boundingBox(),
    flow: await page.getByTestId('kanban-flow').boundingBox(),
    board: await page.getByTestId('kanban-board').boundingBox(),
  }
  await page.setViewportSize({ width: 1440, height: 480 })
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForTimeout(300)
  await replayAt(26)
  const pinned = {
    scrollY: await page.evaluate(() => Math.round(window.scrollY)),
    bar: await page.getByTestId('kanban-controls').boundingBox(),
    board: await page.getByTestId('kanban-board').boundingBox(),
    time: await page.getByTestId('replay-time').innerText(),
    nowMark: await page.getByTestId('flow-now').count(),
  }
  const y = (b) => Math.round(b.y)
  const cPin = report.check({
    name: '위에서부터 되감기 막대 → Kanban Flow → 보드, 내려도 막대는 위에 고정',
    expected: '막대 < Flow < 보드 순서, Flow가 첫 화면(900px) 안에 다 보임 · 480px 화면에서 끝까지 내린 상태로 막대 위치 0~20px, 보드가 화면 안, 슬라이더로 13:00 → Flow에 13:00 시각 표시',
    actual: `막대 y ${y(order.bar)} · Flow y ${y(order.flow)}~${y(order.flow) + Math.round(order.flow.height)} · 보드 y ${y(order.board)} · 내린 거리 ${pinned.scrollY}px, 막대 y ${y(pinned.bar)}px, 보드 y ${y(pinned.board)}px, '${pinned.time}', Flow의 시각 표시 ${pinned.nowMark}개`,
    how: 'kanban-controls / kanban-flow / kanban-board 의 y 순서, Flow 아래 끝 ≤ 900 · window.scrollY > 0 && kanban-controls.y ∈ [0, 20] && 보드가 480px 화면 안 && replay-time 13:00 && flow-now 표시',
    pass:
      order.bar.y < order.flow.y &&
      order.flow.y + order.flow.height <= order.board.y &&
      order.flow.y + order.flow.height <= 900 &&
      pinned.scrollY > 0 &&
      pinned.bar.y >= 0 &&
      pinned.bar.y <= 20 &&
      pinned.board.y < 480 &&
      pinned.board.y + pinned.board.height > 0 &&
      pinned.time.startsWith('13:00') &&
      pinned.nowMark > 0,
  })
  await page.mouse.move(700, 470)
  await report.shot(page, { caption: '아래로 내려 보드를 보면서도 위에 고정된 막대로 되감기', marks: [{ target: page.getByTestId('kanban-controls'), n: cPin, label: '위에 고정' }, { target: page.getByTestId('kanban-board'), n: cPin, label: '보드' }] })
  await page.setViewportSize({ width: 1440, height: 900 })

  // a past day: that day's cards in their columns now, and they can be moved (only the replay is read-only)
  await page.getByTestId('kanban-team').getByRole('button', { name: '모두 해제' }).click()
  await toKanban(YESTERDAY)
  const rowsOf = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).kanbanCards.filter((c) => c.label === '품질').map((c) => `${c.description}:${c.status}`).sort(), STORE)
  const before = await rowsOf()
  const past = { b: await board(), label: await page.getByTestId('replay-time').innerText(), note: await page.getByTestId('replay-note').innerText(), menus: await page.getByRole('button', { name: /^Options for/ }).count() }
  const pastCard = page.getByTestId('kanban-card').first()
  const pastTitle = await pastCard.getAttribute('data-title')
  const pastFrom = await pastCard.evaluate((e) => e.closest('[data-column]').dataset.column)
  await pastCard.getByRole('button', { name: /^Options for/ }).click()
  await page.getByRole('menu', { name: 'Card menu' }).getByRole('menuitem', { name: '→ ToDo' }).click()
  await page.getByRole('dialog', { name: '이동 기록을 남기시겠습니까?' }).getByRole('button', { name: '아니오' }).click()
  await page.waitForTimeout(600)
  const after = { b: await board(), rows: await rowsOf(), moves: await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).kanbanMoves.filter((m) => m.to_status === 'todo' && m.reason === 'manual').map((m) => `${m.from_status}→${m.to_status}@${m.moved_at.slice(0, 10)}`), STORE) }
  await page.mouse.move(700, 880)
  const cPast = report.check({
    name: '지난 날짜: 그날의 카드를 지금 있는 칸에, 바로 옮길 수 있음',
    expected: `어제(${YESTERDAY}): 카드 1장(그날 기록한 품질 Task 카드)이 지금 있는 칸에, '지금 위치', 안내에 '지금 있는 칸', … 메뉴 → ToDo → 아니오 → ToDo에 보이고 그 Task 줄만 todo(같은 품질의 다른 Task는 그대로, 2026-12-08 카드는 Task마다), 이동 기록은 오늘(${DAY})`,
    actual: `카드 [${Object.entries(past.b).filter(([, v]) => v.length).map(([k, v]) => `${k}:${v}`)}] (저장된 줄 [${before}]), '${past.label}', '${past.note}', 메뉴 ${past.menus}개 → ToDo [${after.b.todo}], 줄 [${after.rows}], 이동 [${after.moves}]`,
    how: 'data-column 별 카드, 저장된 kanbanCards(품질) status, replay-time / replay-note, Card menu → ToDo, 이동 이유 창 아니오, kanbanMoves',
    pass:
      Object.values(past.b).flat().length === 1 &&
      before.filter((r) => r.startsWith(`${pastTitle}:`)).every((r) => r.endsWith(`:${pastFrom}`)) &&
      past.label === '지금 위치' &&
      past.note.includes('지금 있는 칸') &&
      past.menus === 1 &&
      after.b.todo.join('|') === pastTitle &&
      after.rows.length === before.length &&
      // only the card's own Task row moves; the other 품질 Tasks are other cards and stay where they were
      after.rows.every((r, i) => (r.startsWith(`${pastTitle}:`) ? r === `${pastTitle}:todo` : r === before[i])) &&
      after.moves.length === 1 &&
      after.moves[0] === `${pastFrom}→todo@${DAY}`,
  })
  await report.shot(page, { caption: `지난 날짜(${YESTERDAY}): 그날의 카드를 지금 있는 칸에, … → 이동으로 바로 옮김`, marks: [{ target: column('todo'), n: cPast, label: '옮긴 카드' }] })
  // (2026-12-08) replaying that day, … still moves the card — where it is now (the replay keeps showing that time)
  await replayAt(19)
  const replayCard = page.getByTestId('kanban-card').first()
  const replayed = { column: await replayCard.evaluate((e) => e.closest('[data-column]').dataset.column), title: await replayCard.getAttribute('data-title'), drag: await replayCard.getAttribute('draggable') }
  await replayCard.getByRole('button', { name: /^Options for/ }).click()
  const rMenu = page.getByRole('menu', { name: 'Card menu' })
  const rItems = { now: await rMenu.getByTestId('menu-now').innerText(), items: await rMenu.getByRole('menuitem').allInnerTexts() }
  await rMenu.getByRole('menuitem', { name: '→ Done', exact: true }).click()
  const rDialog = page.getByRole('dialog', { name: '이동 기록을 남기시겠습니까?' })
  const rDialogText = await rDialog.innerText()
  await rDialog.getByRole('button', { name: '아니오' }).click()
  await page.waitForTimeout(600)
  const rAfter = { rows: await rowsOf(), column: await page.locator(`[data-testid="kanban-card"][data-title="${replayed.title}"]`).evaluate((e) => e.closest('[data-column]').dataset.column), time: await page.getByTestId('replay-time').innerText(), moves: await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).kanbanMoves.filter((m) => m.to_status === 'done' && m.reason === 'manual' && m.from_status === 'todo').map((m) => `${m.from_status}→${m.to_status}@${m.moved_at.slice(0, 10)}`), STORE) }
  const cReplay = report.check({
    name: '지난 날짜를 되감는 동안에도 … → 이동 (지금 칸을 옮김, 끌기는 안 됨)',
    expected: `09:30으로 되감기: 카드 끌기 불가, … 메뉴 맨 위 '· 지금 ToDo', 메뉴에 '→ ToDo' 없음 → Done → 이동 기록 창(누른 카드의 Task, ToDo → Done) → 아니오 → 저장된 그 Task 줄 done(카드는 Task마다), 이동 기록 todo→done@${DAY} 하나, 되감은 보드는 그대로 09:30의 칸`,
    actual: `카드 '${replayed.title}' ${replayed.column}, draggable=${replayed.drag}, 메뉴 '${rItems.now}' [${rItems.items.join(', ')}], 창 '${rDialogText.replace(/\s+/g, ' ').slice(0, 80)}' → 줄 [${rAfter.rows}], 이동 [${rAfter.moves}], 보드 ${rAfter.column} (${rAfter.time})`,
    how: 'Replay time 슬라이더, draggable, Card menu의 menu-now · menuitem, 이동 기록 창 글자, 저장된 kanbanCards · kanbanMoves, 되감은 칸',
    pass:
      replayed.drag === 'false' &&
      rItems.now.includes('지금 ToDo') &&
      !rItems.items.some((t) => t.trim() === '→ ToDo') &&
      rItems.items.some((t) => t.trim() === '→ Done') &&
      rDialogText.includes(`${replayed.title}`) &&
      rDialogText.includes('ToDo') &&
      rAfter.rows.includes(`${replayed.title}:done`) &&
      rAfter.moves.length === 1 &&
      rAfter.moves[0] === `todo→done@${DAY}` &&
      rAfter.column === replayed.column &&
      rAfter.time.startsWith('09:30'),
  })
  await page.mouse.move(700, 880)
  await report.shot(page, { caption: '되감은 보드에서도 … → 이동: 지금 칸(ToDo → Done)을 옮김, 보드는 09:30 모습 그대로', marks: [{ target: page.getByTestId('kanban-board'), n: cReplay, label: '되감은 보드' }] })

  // (2026-12-08) Kanban Flow's … on my block: the same menu, for the card as it is now
  const myBlock = page.getByTestId('kanban-flow').locator('[data-testid="flow-person"][data-person="나"] [data-testid="flow-block"]').first()
  const fTask = await myBlock.getAttribute('data-task')
  await myBlock.getByRole('button', { name: /^Flow menu for / }).click()
  await page.waitForTimeout(200)
  const fMenu = page.getByRole('menu', { name: 'Card menu' })
  const fItems = { now: await fMenu.getByTestId('menu-now').innerText(), items: await fMenu.getByRole('menuitem').allInnerTexts(), floating: await page.locator('body > [role="menu"][aria-label="Card menu"]').count() }
  await fMenu.getByRole('menuitem', { name: '→ DoneCheck', exact: true }).click()
  const fDialog = await page.getByRole('dialog', { name: '이동 기록을 남기시겠습니까?' }).innerText()
  await page.getByRole('dialog', { name: '이동 기록을 남기시겠습니까?' }).getByRole('button', { name: '아니오' }).click()
  await page.waitForTimeout(600)
  const fAfter = await rowsOf()
  const cFlowMenu = report.check({
    name: 'Kanban Flow 내 블록의 … → 카드 메뉴로 이동',
    expected: `'${fTask}' 블록 … → 떠 있는 메뉴 1개, 맨 위 '· 지금 Done', 이동 6개('→ Done' 없음) · 상세 보기 · 카드 삭제 → DoneCheck → 이동 기록 창에 '${fTask}' · Done → DoneCheck → 아니오 → 저장된 그 Task 줄 donecheck(같은 품질의 다른 Task는 그대로, 카드는 Task마다)`,
    actual: `메뉴 ${fItems.floating}개 '${fItems.now}' [${fItems.items.join(', ')}] → 창 '${fDialog.replace(/\s+/g, ' ').slice(0, 60)}' → 줄 [${fAfter}]`,
    how: 'Flow menu for … 버튼, body 아래 Card menu, menu-now, menuitem, 저장된 kanbanCards',
    pass:
      fItems.floating === 1 &&
      fItems.now.includes('지금 Done') &&
      fItems.items.length === 8 &&
      !fItems.items.some((t) => t.trim() === '→ Done') &&
      fItems.items.includes('상세 보기') &&
      fItems.items.includes('카드 삭제') &&
      fDialog.includes(fTask) &&
      fDialog.includes('Done → DoneCheck') &&
      fAfter.includes(`${fTask}:donecheck`) &&
      fAfter.filter((r) => r.endsWith(':donecheck')).length === 1,
  })
  // the menu again, for the picture
  await myBlock.getByRole('button', { name: /^Flow menu for / }).click()
  await page.waitForTimeout(200)
  await report.shot(page, { caption: 'Kanban Flow 블록의 … → 보드와 같은 카드 메뉴 (맨 위에 지금 칸)', marks: [{ target: fMenu, n: cFlowMenu, label: 'Flow … 메뉴' }] })
  await page.keyboard.press('Escape')

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('batchV: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
