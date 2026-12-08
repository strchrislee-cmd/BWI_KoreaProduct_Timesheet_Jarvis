// 2026-12-07: Daily Kanban Repeat (0039) — a column after Done for work that comes back every time (a weekly meeting).
// Logged in the Daily Log a Repeat card is Doing; when another task is logged it goes back to Repeat (not Paused).
// It counts no days (Repeat instead of n일째 on the board, card detail, 내 프로젝트, project page) and Home 업무 기록
// leaves it out; 내 프로젝트's table has a Repeat column. Demo mode, made-up tasks.
// REPORT=1 writes docs/test-reports/<date>-kanban-repeat/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const { autoConfirm } = require('./confirm.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27' // a Friday
const STORE = 'timecrumbs-demo-v1'
const WEEKLY = '위클리 회의'
const OTHER = '도면 검토'

const report = createReport({
  id: 'kanban-repeat',
  title: 'Kanban Repeat: 반복 업무 칸 (기록하면 Doing → 다른 업무로 넘어가면 다시 Repeat, 날짜 안 셈, 업무 기록에서 빠짐)',
  suite: 'tests/e2e/repeat.e2e.cjs',
  request:
    'Kanban 에 Repeat 이라는 항목을 추가. 위클리 회의 같은 경우 매번 반복되는 업무 — 날짜를 굳이 카운팅 할 필요 없고, 홈판 업무 기록에 굳이 표시 안해도 될 일. (결정) 기록하면 Doing에 갔다가 다른 업무를 기록하면 Hold가 아니라 Repeat로 돌아감, Repeat 칸은 Done 오른쪽 맨 끝, 내 프로젝트 · 프로젝트 페이지에는 n일째 대신 Repeat(표에 Repeat 열), Home 업무 기록에서는 빠짐.',
  criteria: [
    'Daily Kanban에 Repeat 칸이 Done 다음(맨 끝)에 있고, … → 이동 → Repeat으로 옮길 수 있음. 카드에는 n일째 대신 Repeat.',
    'Daily Log에 그 업무를 지금 시간으로 적으면 Doing, 다음 30분에 다른 업무를 적으면 Paused가 아니라 Repeat로 돌아감(이동 기록도 남음).',
    'Home 업무 기록에는 Repeat 카드가 없음(다른 업무는 그대로).',
    '내 프로젝트 표에 Repeat 열(Done 다음)과 개수, 프로젝트별 카드 · 프로젝트 페이지 카드 · 카드 상세에는 n일째 대신 Repeat.',
    'Repeat 칸에서 다른 칸(Done)으로 옮기면 보통 카드로 돌아가 n일째가 다시 보임.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 금 10:40 → 11:10), 데모 모드(관리자), 가상의 업무 이름`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  await autoConfirm(page)
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const weeklyRow = async () => (await state()).kanbanCards.find((c) => c.id === 'rep-1')
  const press = async (locator) => {
    await page.mouse.move(700, 10)
    await locator.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(300)
    await locator.click()
  }
  const board = async () => {
    await page.goto(BASE + `/work/kanban?date=${DAY}`)
    await page.getByTestId('kanban-board').waitFor()
    await page.waitForTimeout(500)
    // 전체: every card of mine in its column now
    await page.getByRole('button', { name: '전체', exact: true }).first().click()
    await page.waitForTimeout(400)
  }
  const boardCard = (title) => page.locator(`[data-testid="kanban-card"][data-title="${title}"]`)
  const moveOnBoard = async (title, to) => {
    await press(boardCard(title).getByRole('button', { name: /^Options for/ }).first())
    await page.getByRole('menu', { name: 'Card menu' }).getByRole('menuitem', { name: `→ ${to}`, exact: true }).click()
    await page.getByTestId('move-note').getByRole('button', { name: '아니오' }).click()
    await page.waitForTimeout(600)
  }
  const paste = async (row, text) => {
    await page.goto(BASE + `/work?date=${DAY}`)
    await page.getByTestId('grid-scroll').waitFor()
    await press(page.getByTestId('grid-scroll').locator(`[data-cell="${row}:category"]`))
    await page.evaluate((t) => navigator.clipboard.writeText(t), text)
    await page.keyboard.press('Control+V')
    await page.waitForTimeout(1200)
  }

  await page.clock.setFixedTime(new Date(`${DAY}T09:10:00`))
  await page.goto(BASE + `/?date=${DAY}`)
  await page.waitForTimeout(600)
  const meeting = (await state()).projects.find((p) => p.system_key === 'meeting')
  // the weekly meeting's card, made weeks ago (it would say 25일째); the day's log starts empty
  await page.evaluate(
    ([key, m, title, day]) => {
      const s = JSON.parse(localStorage.getItem(key))
      const at = new Date('2026-11-03T09:00:00').toISOString()
      s.kanbanCards.push({ id: 'rep-1', user_id: 'demo-admin', group_project_id: m, label: '', work_type_id: null, description: title, status: 'todo', sort_order: 90, created_at: at, updated_at: at, done_at: null, task_no: 991 })
      s.kanbanMoves.push({ id: s.kanbanMoves.length + 1, card_id: 'rep-1', user_id: 'demo-admin', from_status: null, to_status: 'todo', reason: 'manual', moved_at: at })
      s.slots = s.slots.filter((x) => !(x.user_id === 'demo-admin' && x.work_date === day))
      localStorage.setItem(key, JSON.stringify(s))
    },
    [STORE, meeting.id, WEEKLY, DAY],
  )
  const center = (locator) => locator.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  // the dock comes up while the pointer is at the bottom edge: move it away before a picture
  const shot = async (opts) => {
    await page.mouse.move(700, 10)
    await page.waitForTimeout(700)
    await report.shot(page, opts)
  }
  const detailOf = async (title) => {
    await press(boardCard(title).getByRole('button', { name: /^Options for/ }).first())
    await page.getByRole('menu', { name: 'Card menu' }).getByRole('menuitem', { name: '상세 보기' }).click()
    const detail = page.getByTestId('card-detail')
    await detail.waitFor()
    return { detail, mark: await detail.getByTestId('detail-repeat').count(), days: await detail.getByText(/^\d+일째$/).count() }
  }
  const closeDetail = async (detail) => {
    await detail.getByRole('button', { name: '닫기', exact: true }).click().catch(() => page.keyboard.press('Escape'))
    await page.waitForTimeout(300)
  }
  const myCardOf = async () => {
    await page.goto(BASE + `/projects/mine/${meeting.id}?date=${DAY}`)
    await page.getByTestId('my-project-page').waitFor()
    const card = page.locator(`[data-testid="my-card"][data-title="${WEEKLY}"]`)
    await card.waitFor()
    return { card, status: await card.getAttribute('data-status'), text: (await card.innerText()).replace(/\s+/g, ' '), mark: await card.getByTestId('my-card-repeat').count() }
  }
  const tileOf = async () => {
    await page.goto(BASE + `/projects/${meeting.id}?date=${DAY}`)
    await page.getByTestId('project-page').waitFor()
    const tile = page.locator(`[data-testid="project-card"][data-title="${WEEKLY}"]`)
    await tile.waitFor()
    return { text: (await tile.innerText()).replace(/\s+/g, ' '), mark: await tile.getByTestId('project-card-repeat').count() }
  }

  // ── 1. the Repeat column, last; moving the weekly meeting there (09:10) ──
  await board()
  const columns = await page.locator('[data-column]').evaluateAll((els) => els.map((e) => e.getAttribute('data-column')))
  const hint = await page.locator('[data-column="repeat"] header').getAttribute('title')
  const ageBefore = (await boardCard(WEEKLY).getByTestId('age').innerText()).trim()
  await moveOnBoard(WEEKLY, 'Repeat')
  const inRepeat = await page.locator(`[data-column="repeat"] [data-testid="kanban-card"][data-title="${WEEKLY}"]`).count()
  const ageAfter = await boardCard(WEEKLY).getByTestId('age').count()
  const r1 = await weeklyRow()
  const c1 = report.check({
    name: 'Repeat 칸이 Done 다음 맨 끝, … → 이동 → Repeat으로 옮기면 n일째가 없어짐',
    expected: "칸 순서 doing · backlog · todo · wait · donecheck · done · repeat, 칸 설명에 '매번 반복', 옮기기 전 25일째 → 옮긴 뒤 Repeat 칸에 1장 · n일째 0, 저장소 status repeat · repeat true",
    actual: `칸 순서 ${columns.join(' · ')}, 설명 "${(hint ?? '').slice(0, 30)}…", ${ageBefore} → Repeat 칸 ${inRepeat}장 · n일째 ${ageAfter}, 저장소 ${r1.status} · repeat ${r1.repeat}`,
    how: '[data-column] 순서, repeat 칸 header title, 카드 age, … → Repeat → 아니오, localStorage kanbanCards',
    pass: columns.join(',') === 'doing,backlog,todo,wait,donecheck,done,repeat' && /매번 반복/.test(hint ?? '') && ageBefore === '25일째' && inRepeat === 1 && ageAfter === 0 && r1.status === 'repeat' && r1.repeat === true,
  })
  await center(page.locator('[data-column="repeat"]'))
  await shot({
    caption: 'Daily Kanban: Done 다음 맨 끝의 Repeat 칸 (Repeat 칸의 카드는 날짜를 세지 않음)',
    marks: [
      { target: page.locator('[data-column="repeat"] header'), n: c1, label: 'Repeat 칸' },
      { target: boardCard(WEEKLY), n: c1, label: 'n일째 없음' },
    ],
  })

  // ── 2. logged at 10:30 (now 10:40) → Doing, and Repeat where n일째 would be: board, card detail, 내 프로젝트, project page ──
  await page.clock.setFixedTime(new Date(`${DAY}T10:40:00`))
  await paste(21, `회의\t\t${WEEKLY}\t안건 공유`)
  const r2 = await weeklyRow()
  await board()
  const doingWeekly = await page.locator(`[data-column="doing"] [data-testid="kanban-card"][data-title="${WEEKLY}"]`).count()
  const boardMark = (await boardCard(WEEKLY).getByTestId('age').innerText()).trim()
  const c2shot = page.locator('[data-column="doing"]')
  const d2 = await detailOf(WEEKLY)
  await closeDetail(d2.detail)
  const m2 = await myCardOf()
  const t2 = await tileOf()
  const c2 = report.check({
    name: 'Daily Log에 지금(10:30) 적으면 Doing — 보드 · 카드 상세 · 내 프로젝트 · 프로젝트 페이지에 n일째 대신 Repeat',
    expected: "저장소 doing · repeat true, 보드 Doing 칸 1장 · 'Repeat', 카드 상세 Repeat 1 · n일째 0, 내 프로젝트 카드 Doing · Repeat · '일째' 없음, 프로젝트 페이지 Repeat · '일째' 없음",
    actual: `저장소 ${r2.status} · repeat ${r2.repeat}, 보드 Doing ${doingWeekly}장 · '${boardMark}', 카드 상세 Repeat ${d2.mark} · n일째 ${d2.days}, 내 프로젝트 ${m2.status} "${m2.text}", 프로젝트 페이지 "${t2.text}"`,
    how: 'Daily Log 21번 줄에 붙여넣기(가짜 시계 10:40), localStorage, kanban-card age, card-detail detail-repeat, my-card · my-card-repeat, project-card · project-card-repeat',
    pass:
      r2.status === 'doing' && r2.repeat === true && doingWeekly === 1 && boardMark === 'Repeat' && d2.mark === 1 && d2.days === 0 && m2.status === 'doing' && m2.mark === 1 && !m2.text.includes('일째') && t2.mark === 1 && !t2.text.includes('일째'),
  })
  await board()
  await shot({ caption: '기록하면 Doing: 날짜 대신 Repeat (다른 업무를 기록하면 Repeat 칸으로 돌아간다는 표시)', marks: [{ target: c2shot, n: c2, label: 'Doing' }, { target: boardCard(WEEKLY).getByTestId('age'), n: c2, label: 'Repeat' }] })

  // ── 3. 11:00 another task → back to Repeat, not Paused ──
  await page.clock.setFixedTime(new Date(`${DAY}T11:10:00`))
  await paste(22, `일반\t\t${OTHER}\t`)
  const s3 = await state()
  const r3 = s3.kanbanCards.find((c) => c.id === 'rep-1')
  const other = s3.kanbanCards.find((c) => c.user_id === 'demo-admin' && c.description === OTHER)
  const moves = s3.kanbanMoves.filter((m) => m.card_id === 'rep-1').map((m) => `${m.from_status ?? '만듦'}→${m.to_status}(${m.reason})`)
  await board()
  const inRepeat3 = await page.locator(`[data-column="repeat"] [data-testid="kanban-card"][data-title="${WEEKLY}"]`).count()
  const inHold3 = await page.locator(`[data-column="wait"] [data-testid="kanban-card"][data-title="${WEEKLY}"]`).count()
  const otherDoing = await page.locator(`[data-column="doing"] [data-testid="kanban-card"][data-title="${OTHER}"]`).count()
  const c3 = report.check({
    name: '11:00에 다른 업무를 적으면 위클리 회의는 Paused가 아니라 Repeat로 돌아감',
    expected: '저장소 repeat · repeat true(보드 Repeat 칸 1장, Paused 0장, 다른 업무는 Doing), 이동 기록 … todo→repeat(manual) · repeat→doing(log) · doing→repeat(log)',
    actual: `저장소 ${r3.status} · repeat ${r3.repeat} (Repeat 칸 ${inRepeat3}장, Paused ${inHold3}장, ${OTHER} Doing ${otherDoing}장 · 저장소 ${other?.status}), 이동 ${moves.join(', ')}`,
    how: 'Daily Log 22번 줄에 붙여넣기(가짜 시계 11:10), localStorage kanbanCards · kanbanMoves, 보드 칸',
    pass: r3.status === 'repeat' && r3.repeat === true && inRepeat3 === 1 && inHold3 === 0 && otherDoing === 1 && other?.status === 'doing' && moves.slice(-3).join(',') === 'todo→repeat(manual),repeat→doing(log),doing→repeat(log)',
  })
  await shot({ caption: '다른 업무를 기록하면 위클리 회의는 Paused가 아니라 Repeat 칸으로 돌아감 (Kanban Flow: 10:30 위클리 회의 → 11:00 도면 검토)', marks: [{ target: page.locator('[data-column="doing"]'), n: c3, label: '다른 업무 Doing' }, { target: page.locator('[data-column="wait"] header'), n: c3, label: 'Paused 0' }] })
  await center(page.locator('[data-column="repeat"]'))
  await shot({ caption: '… 위클리 회의는 Repeat 칸으로', marks: [{ target: boardCard(WEEKLY), n: c3, label: 'Repeat로 돌아옴' }] })

  // ── 4. Home 업무 기록 leaves it out ──
  await page.goto(BASE + `/?date=${DAY}`)
  await page.getByTestId('widget-worklog').waitFor()
  await page.getByTestId('work-record').first().waitFor()
  await page.waitForTimeout(300)
  const weeklyRecords = await page.locator(`[data-testid="work-record"][data-title="${WEEKLY}"]`).count()
  const otherRecords = await page.locator(`[data-testid="work-record"][data-title="${OTHER}"]`).count()
  const c4 = report.check({
    name: 'Home 업무 기록에는 Repeat 카드가 없음(같은 날 기록한 다른 업무는 있음)',
    expected: `${WEEKLY} 0줄, ${OTHER} 1줄`,
    actual: `${WEEKLY} ${weeklyRecords}줄, ${OTHER} ${otherRecords}줄`,
    how: 'Home widget-worklog의 work-record data-title',
    pass: weeklyRecords === 0 && otherRecords === 1,
  })
  await shot({ caption: 'Home 업무 기록: 위클리 회의(Repeat)는 빠지고 다른 업무만', marks: [{ target: page.getByTestId('widget-worklog'), n: c4, label: '업무 기록' }] })

  // ── 5. in the Repeat column: 내 프로젝트 counts it in a Repeat column; the card is "Repeat" with no n일째 anywhere ──
  await page.goto(BASE + `/projects/mine?date=${DAY}`)
  await page.getByRole('table', { name: 'My projects' }).waitFor()
  const heads = (await page.getByRole('table', { name: 'My projects' }).locator('thead th').allInnerTexts()).map((t) => t.trim())
  const totalRepeat = (await page.getByTestId('my-project-total').locator('td[data-status="repeat"]').innerText()).trim()
  const t5 = await tileOf()
  await board()
  const d5 = await detailOf(WEEKLY)
  await closeDetail(d5.detail)
  const m5 = await myCardOf()
  const c5 = report.check({
    name: '내 프로젝트 표에 Repeat 열(Done 다음)과 개수, Repeat 칸의 카드는 어디서나 Repeat으로 보이고 n일째 없음',
    expected: "표 머리 … Done · Repeat · 기록 없음 · 내 시간, 합계 Repeat 1, 내 프로젝트 카드 repeat · 'Repeat' · '일째' 없음, 프로젝트 페이지 'Repeat' · '일째' 없음, 카드 상세 n일째 0",
    actual: `표 머리 ${heads.join(' · ')}, 합계 Repeat ${totalRepeat}, 내 프로젝트 ${m5.status} "${m5.text}", 프로젝트 페이지 "${t5.text}", 카드 상세 n일째 ${d5.days} · Repeat 표시 ${d5.mark}`,
    how: 'table My projects thead th, my-project-total td[data-status=repeat], my-card · project-card 글자, card-detail "n일째"',
    pass: heads.slice(-4).join('|') === 'Done|Repeat|기록 없음|내 시간' && totalRepeat === '1' && m5.status === 'repeat' && m5.text.includes('Repeat') && !m5.text.includes('일째') && t5.text.includes('Repeat') && !t5.text.includes('일째') && d5.days === 0,
  })
  await shot({ caption: '내 프로젝트(프로젝트별 카드): 위클리 회의는 Repeat, n일째 없음', marks: [{ target: m5.card, n: c5, label: 'Repeat' }] })

  // ── 6. moved out of Repeat by hand: an ordinary card again ──
  await board()
  await moveOnBoard(WEEKLY, 'Done')
  const r6 = await weeklyRow()
  const age6 = (await boardCard(WEEKLY).getByTestId('age').innerText()).trim()
  report.check({
    name: 'Repeat 칸에서 Done으로 옮기면 보통 카드로 돌아가 n일째가 다시 보임',
    expected: "저장소 done · repeat false, 카드 '25일째'",
    actual: `저장소 ${r6.status} · repeat ${r6.repeat}, 카드 '${age6}'`,
    how: '보드 … → Done → 아니오, localStorage, 카드 age',
    pass: r6.status === 'done' && r6.repeat === false && age6 === '25일째',
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('repeat: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
