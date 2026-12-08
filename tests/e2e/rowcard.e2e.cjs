// 2026-12-08: the Daily Log row's … (next to the + in front of the row) opens the row's Kanban card menu, as on the
// Daily Kanban: 이동 → a column first, then 상세 보기 and 카드 삭제. 상세 보기 is the card detail, with its move buttons.
// REPORT=1 writes docs/test-reports/<date>-row-card-menu/ (see report.cjs).
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-08'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'row-card-menu',
  title: 'Daily Log 행 앞 … : 업무 카드 메뉴 (이동 · 상세 보기 · 카드 삭제)',
  suite: 'tests/e2e/rowcard.e2e.cjs',
  request:
    '맨 앞에 노란색으로 칠한 부분에, + 처럼 ... 을 추가해서, DailyKanban 같은곳에서 취급하는것처럼 업무 카드 정보를 수정할 수 있게 해주세요. 두번째 사진 처럼 이동 먼저 나오고, 상세보기 나오게 해주시고, 카드 상세에서는 세번째 사진처럼 이동할 수 있게 해주세요.',
  criteria: [
    '30-min Log 맨 앞 + 칸 오른쪽에 … 칸이 따로(2026-12-08 추가 요청 "+칸 따로 있고, ... 칸 따로 있어야 합니다", 칸 사이에 다른 칸과 같은 점선). … 은 그 줄의 Project · Type 카드가 있는 줄에만(빈 줄 · 점심 · 카드가 없는 줄은 없음). + 처럼 흐리다가 줄에 마우스를 올리면 진하게.',
    '… → Daily Kanban 카드 …과 같은 메뉴: 맨 위 "이동 · 지금 (칸)", 지금 칸을 뺀 → 칸들이 먼저, 그 아래 상세 보기 · 카드 삭제.',
    '→ 칸을 고르면 Daily Kanban처럼 "이동 기록을 남기시겠습니까?" 창(그 줄의 Task, 지금 → 고른 칸) → 카드(같은 Project · Type의 모든 업무)가 그 칸으로, 이동 기록이 남음.',
    '상세 보기 = Daily Kanban과 같은 카드 상세(그 줄의 Task 이름), 아래 이동 버튼으로 옮김.',
    '카드 삭제는 확인 창을 거쳐 Daily Kanban과 같이 삭제(그 카드의 줄에서 … 사라짐, Daily Log 기록은 그대로).',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 시계 ${DAY} 10:10 고정, 데모 모드`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.clock.setFixedTime(new Date(`${DAY}T10:10:00`))

  const cell = (i, col) => page.getByTestId('grid-scroll').locator(`[data-cell="${i}:${col}"]`)
  const paste = async (i, tsv) => {
    await cell(i, 'category').click()
    await page.evaluate((t) => navigator.clipboard.writeText(t), tsv)
    await page.keyboard.press('Control+V')
    await page.waitForTimeout(600)
  }
  const more = (time) => page.getByRole('button', { name: `Card menu for ${time}` })
  const menu = page.getByRole('menu', { name: 'Card menu' })
  const stored = (pred) =>
    page.evaluate(
      ([key, src]) => JSON.parse(localStorage.getItem(key)).kanbanCards.filter(new Function('c', `return ${src}`)).map((c) => `${c.description}:${c.status}${c.deleted_at ? ':삭제' : ''}`).sort(),
      [STORE, pred],
    )
  const open = async (time) => {
    await page.locator(`[data-slot]`).filter({ has: more(time) }).hover()
    await more(time).click()
    await menu.waitFor()
  }

  await page.goto(BASE + `/work?date=${DAY}`)
  await cell(16, 'category').waitFor()
  // 07:30 품질, 08:00 · 08:30 회의 (the same Project · Type, two Tasks: two cards since 2026-12-08), 09:00 설계 — the task being done now (Doing).
  // (The Daily Log keeps the latest logged task in Doing: moving that one away lasts until the board or the log syncs again,
  // as on the Daily Kanban — so the moves below are of the earlier rows.)
  await paste(15, '품질\t지난주 이슈\t정리')
  await paste(16, '회의\t주간 회의\t안건 정리')
  await paste(17, '회의\t고객 회의\t자료')
  await paste(18, '설계\t도면검토\t1차')
  await page.keyboard.press('Escape')
  await more('09:00').waitFor()

  // ── 1: where the … shows ───────────────────────────────────────────────────
  const where = await page.getByRole('button', { name: /^Card menu for / }).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label').slice(-5)))
  // 2026-12-08 (2nd request): + and … each in a column of its own, the line between them like the other columns
  const lead = await page.locator('[data-slot="18"]').evaluate((row) => {
    const add = row.querySelector('[data-row-add]')
    const card = row.querySelector('[data-row-card]')
    const box = (el) => el.getBoundingClientRect()
    const mid = (el) => Math.round(box(el).left + box(el).width / 2)
    const plus = add.querySelector('button')
    const dots = card.querySelector('button')
    const line = (el) => `${getComputedStyle(el).borderRightWidth} ${getComputedStyle(el).borderRightStyle}`
    return {
      cols: `${Math.round(box(add).width)}+${Math.round(box(card).width)}`,
      next: Math.round(box(card).left) === Math.round(box(add).right),
      inAdd: add.querySelectorAll('button').length === 1 && !!add.querySelector('[aria-label^="Add "]'),
      inCard: card.querySelectorAll('button').length === 1 && !!card.querySelector('[data-card-menu]'),
      centred: Math.abs(mid(plus) - mid(add)) <= 1 && Math.abs(mid(dots) - mid(card)) <= 1,
      lines: `${line(add)} / ${line(card)}`,
    }
  })
  await page.mouse.move(5, 5) // off the rows (the last paste left the pointer on 09:00)
  await page.waitForTimeout(250)
  const faint = await more('09:00').evaluate((el) => getComputedStyle(el).opacity)
  await page.locator('[data-slot="18"]').hover()
  await page.waitForTimeout(250)
  const hovered = await more('09:00').evaluate((el) => getComputedStyle(el).opacity)
  const c1 = report.check({
    name: '+ 칸과 … 칸이 따로 (…은 카드가 있는 줄만)',
    expected: "… 있는 줄 07:30 · 08:00 · 08:30 · 09:00 네 줄만, + 칸 26px · 바로 오른쪽 … 칸 26px, 칸마다 버튼 하나(+ / …) 가운데, 칸 오른쪽 줄 '1px dashed' 둘 다, 흐리다가(0.4) 줄에 마우스를 올리면 진하게(1)",
    actual: `… 있는 줄 [${where}], 칸 ${lead.cols}px, 붙어 있음 ${lead.next}, + 칸에 + 하나 ${lead.inAdd} · … 칸에 … 하나 ${lead.inCard}, 가운데 ${lead.centred}, 줄 ${lead.lines}, 투명도 ${faint} → ${hovered}`,
    how: "aria-label 'Card menu for hh:mm' 버튼, [data-row-add] · [data-row-card] 위치 · 안의 버튼, border-right, getComputedStyle opacity",
    pass: where.join() === '07:30,08:00,08:30,09:00' && lead.cols === '26+26' && lead.next && lead.inAdd && lead.inCard && lead.centred && lead.lines === '1px dashed / 1px dashed' && faint === '0.4' && hovered === '1',
  })
  await report.shot(page, { caption: '맨 앞: + 칸 · … 칸 따로 (줄에 마우스를 올리면 진하게)', marks: [{ target: page.locator('[data-slot="18"] [data-row-add]'), n: c1, label: '+' }, { target: page.locator('[data-slot="18"] [data-row-card]'), n: c1, label: '…' }] })

  // ── 2: the menu — 이동 first, then 상세 보기 · 카드 삭제 ───────────────────────
  await open('09:00')
  const items = await menu.getByRole('menuitem').allInnerTexts()
  const head = (await menu.innerText()).split('\n')[0].trim()
  const mBox = await menu.boundingBox()
  const bBox = await more('09:00').boundingBox()
  const c2 = report.check({
    name: '메뉴: 이동이 먼저, 그다음 상세 보기 · 카드 삭제',
    expected: "맨 위 '이동 · 지금 Doing', → Backlog · ToDo · Paused · DoneCheck · Done · Repeat(지금 칸 Doing 빼고), 상세 보기, 카드 삭제 — … 바로 옆에",
    actual: `'${head}' / ${items.map((t) => t.trim()).join(' · ')} / 메뉴 왼쪽 ${Math.round(mBox.x)} (… 오른쪽 ${Math.round(bBox.x + bBox.width)})`,
    how: "role=menu 'Card menu'의 첫 줄과 menuitem 순서, 위치",
    pass:
      head === '이동 · 지금 Doing' &&
      items.map((t) => t.trim()).join('|') === '→ Backlog|→ ToDo|→ Paused|→ DoneCheck|→ Done|→ Repeat|상세 보기|카드 삭제' &&
      mBox.x >= bBox.x + bBox.width &&
      Math.abs(mBox.y - bBox.y) < 4,
  })
  await report.shot(page, { caption: '… → 메뉴: 이동(지금 칸 빼고) → 상세 보기 → 카드 삭제 (Daily Kanban 카드 …과 같은 메뉴)', marks: [{ target: menu, n: c2, label: '카드 메뉴' }] })
  await page.keyboard.press('Escape')
  const closedByEsc = (await menu.count()) === 0
  await open('09:00')
  await more('09:00').click()
  const closedByToggle = (await menu.count()) === 0
  report.check({ name: 'Esc · … 다시 누르기로 닫힘', expected: '둘 다 메뉴 0개', actual: `Esc → ${closedByEsc ? 0 : 1}개, … 다시 → ${closedByToggle ? 0 : 1}개`, how: "role=menu 'Card menu' 수", pass: closedByEsc && closedByToggle })

  // ── 3: → Done from the menu (with a reason) ─────────────────────────────────
  await open('08:00')
  await menu.getByRole('menuitem', { name: '→ Done', exact: true }).click()
  const note = page.getByRole('dialog', { name: '이동 기록을 남기시겠습니까?' })
  await note.waitFor()
  const noteText = (await note.innerText()).replace(/\s+/g, ' ')
  await report.shot(page, { caption: '→ Done: Daily Kanban과 같은 이동 기록 창 (그 줄의 Task, 지금 → 고른 칸)', marks: [{ target: note, n: c2 + 2, label: '이동 기록' }] }) // the → Done check, two after the menu's
  await note.getByLabel('Move reason').fill('회의 끝')
  await note.getByRole('button', { name: '예, 기록 남기기' }).click()
  await page.waitForTimeout(500)
  const doneRows = await stored("c.description.endsWith('회의')")
  const doneMoves = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).kanbanMoves.filter((m) => m.reason === 'manual' && m.to_status === 'done').map((m) => `${m.from_status}→${m.to_status}:${m.note}`), STORE)
  await open('08:30')
  const headAfter = (await menu.innerText()).split('\n')[0].trim()
  await page.keyboard.press('Escape')
  const c3 = report.check({
    name: '→ Done: 이동 기록 창 → 카드가 Done, 이유가 이동 기록에',
    expected: "창에 '· 주간 회의'(08:00 줄의 Task)와 'Paused → Done' → 주간 회의만 done, 같은 Project · Type의 고객 회의는 다른 카드라 Paused 그대로(2026-12-08), 이동 기록 1건 wait→done:회의 끝, 08:30 줄 메뉴 맨 위 '이동 · 지금 Paused'",
    actual: `창 '${noteText.slice(0, 60)}…' → 줄 [${doneRows}], 이동 [${doneMoves}], 메뉴 '${headAfter}'`,
    how: 'MoveNoteDialog 글, localStorage kanbanCards · kanbanMoves, 다시 연 메뉴 첫 줄',
    pass: noteText.includes('· 주간 회의') && noteText.includes('Paused → Done') && doneRows.join() === '고객 회의:wait,주간 회의:done' && doneMoves.join() === 'wait→done:회의 끝' && headAfter === '이동 · 지금 Paused',
  })

  // ── 4: 상세 보기 → the card detail, moved with its buttons ────────────────────
  const meetBefore = await stored("c.description === '지난주 이슈'")
  await open('07:30')
  const status0 = (await menu.innerText()).split('\n')[0].replace('이동 · 지금 ', '').trim()
  await menu.getByRole('menuitem', { name: '상세 보기' }).click()
  const detail = page.getByRole('dialog', { name: '카드 상세' })
  await detail.waitFor()
  const dTitle = (await detail.innerText()).split('\n').map((l) => l.trim()).filter(Boolean)[1]
  const moveBtns = await detail.getByRole('menuitem', { name: /^→ / }).allInnerTexts()
  const c4 = report.check({
    name: '상세 보기 → 카드 상세(그 줄의 Task), 아래 이동 버튼',
    expected: `제목 '지난주 이슈'(07:30 줄의 Task), 이동 버튼 6개(지금 ${status0} 빼고)`,
    actual: `제목 '${dTitle}', 이동 [${moveBtns.map((t) => t.trim()).join(' · ')}]`,
    how: "dialog '카드 상세'의 제목 줄과 '→ ' 버튼",
    pass: dTitle === '지난주 이슈' && moveBtns.length === 6 && !moveBtns.some((t) => t.includes(status0)),
  })
  await report.shot(page, { caption: '상세 보기: Daily Kanban과 같은 카드 상세, 아래 이동 버튼', marks: [{ target: detail.getByRole('menuitem', { name: '→ ToDo', exact: true }), n: c4, label: '이동' }] })
  await detail.getByRole('menuitem', { name: '→ ToDo', exact: true }).click()
  await note.waitFor()
  const note2 = (await note.innerText()).replace(/\s+/g, ' ')
  await note.getByRole('button', { name: '아니오' }).click()
  await page.waitForTimeout(500)
  const meetAfter = await stored("c.description === '지난주 이슈'")
  const left = { detail: await detail.count(), note: await note.count() }
  report.check({
    name: '카드 상세의 → ToDo: 카드가 ToDo, 창은 모두 닫힘',
    expected: `창 '… · 지난주 이슈 · ${status0} → ToDo' → [지난주 이슈:todo], 창은 모두 닫힘`,
    actual: `창 '${note2.slice(0, 60)}…' → [${meetBefore}] → [${meetAfter}], 남은 창 ${left.detail + left.note}개`,
    how: 'MoveNoteDialog 아니오, localStorage kanbanCards',
    pass: note2.includes('지난주 이슈') && note2.includes(`${status0} → ToDo`) && meetAfter.join() === '지난주 이슈:todo' && left.detail + left.note === 0,
  })

  // ── 5: the Daily Kanban shows the same ──────────────────────────────────────
  await page.goto(BASE + `/work/kanban?date=${DAY}`)
  await page.getByTestId('kanban-board').waitFor()
  await page.waitForTimeout(500)
  const col = (s) => page.locator(`[data-column="${s}"] [data-testid="kanban-card"]`).evaluateAll((els) => els.map((e) => e.dataset.title))
  const board = { todo: await col('todo'), done: await col('done') }
  const c5 = report.check({
    name: 'Daily Kanban에도 그대로',
    expected: 'ToDo에 지난주 이슈, Done에 주간 회의만(같은 Project · Type의 고객 회의는 다른 카드라 Done에 없음)',
    actual: `ToDo [${board.todo}], Done [${board.done}]`,
    how: 'data-column별 kanban-card data-title',
    pass: board.todo.includes('지난주 이슈') && board.done.includes('주간 회의') && !board.done.includes('고객 회의'),
  })
  await report.shot(page, { caption: 'Daily Kanban: Daily Log에서 옮긴 카드가 ToDo · Done에', marks: [{ target: page.locator('[data-column="todo"]'), n: c5, label: 'ToDo' }, { target: page.locator('[data-column="done"]'), n: c5, label: 'Done' }] })

  // ── 6: 카드 삭제 (asks first) ─────────────────────────────────────────────────
  await page.goto(BASE + `/work?date=${DAY}`)
  await more('09:00').waitFor()
  await open('09:00')
  await menu.getByRole('menuitem', { name: '카드 삭제' }).click()
  const confirm = page.getByTestId('confirm-dialog')
  await confirm.waitFor()
  const asked = (await confirm.innerText()).split('\n')[0]
  await confirm.getByRole('button', { name: '카드 삭제', exact: true }).click()
  await page.waitForTimeout(500)
  const gone = await stored("c.label === '설계'")
  const whereAfter = await page.getByRole('button', { name: /^Card menu for / }).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label').slice(-5)))
  const logKept = (await cell(18, 'task').innerText()).trim()
  report.check({
    name: '카드 삭제: 확인 창 → 삭제, 그 줄의 … 없어짐, 기록은 그대로',
    expected: "확인 창 '이 카드를 삭제할까요?' → 도면검토 줄 삭제됨, … 있는 줄 [07:30, 08:00, 08:30], 09:00 Task '도면검토' 그대로",
    actual: `'${asked}' → [${gone}], … 있는 줄 [${whereAfter}], 09:00 Task '${logKept}'`,
    how: 'confirm-dialog, localStorage kanbanCards deleted_at, Card menu 버튼, 09:00 Task 칸',
    pass: asked === '이 카드를 삭제할까요?' && gone.join() === '도면검토:doing:삭제' && whereAfter.join() === '07:30,08:00,08:30' && logKept === '도면검토',
  })

  // ── 7: someone else's log (admin person picker) shows no … ──────────────────────
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(500)
  await page.goto(BASE + `/work?date=${DAY}&eng=demo-team-1`)
  await page.getByTestId('grid-scroll').waitFor()
  await page.waitForTimeout(500)
  const otherName = await page.getByLabel('Engineer').evaluate((s) => s.options[s.selectedIndex].text)
  const otherRows = await page.getByTestId('grid-scroll').locator('[data-cell$=":task"]').evaluateAll((els) => els.filter((e) => e.textContent.trim()).length)
  const otherDots = await page.getByRole('button', { name: /^Card menu for / }).count()
  report.check({
    name: '다른 사람 Daily Log(관리자 사람 고르기)에는 … 없음',
    expected: '적은 줄이 있어도 … 0개 (Daily Kanban처럼 내 카드만 메뉴)',
    actual: `${otherName}: 적은 줄 ${otherRows}개, … ${otherDots}개`,
    how: "데모 팀원 만들기 → ?eng=demo-team-1 → Task가 있는 줄 수, 'Card menu for' 버튼 수",
    pass: otherRows > 0 && otherDots === 0,
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('rowcard: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
