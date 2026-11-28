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
  title: 'Daily Kanban 개편: Doing 세로 칸, Project·Type 카드와 기록, 기간 보기',
  suite: 'tests/e2e/batchY.e2e.cjs',
  request:
    'Doing 하나만 세로로 길게, 나머지는 가로로(또는 크기 조절). 가로 칸은 아주 간략한 카드, 마우스를 올리면 … → 누르면 그 업무의 가장 최근 Content. Content가 히스토리처럼 쌓이게. 모든 카드 기록 보기와 날짜별 Kanban 보기(1달 안에 DoneCheck·Done으로 가지 않고 쌓이는 일 확인). (결정) Project·Type이 같으면 한 카드, 제목은 최근 Task, 기간 버튼 그날·1주·1달·전체, 팀원은 지금 Doing과 시작·마지막 기록.',
  criteria: [
    '보드: 왼쪽에 Doing 세로 칸, 오른쪽에 Backlog · ToDo · Wait · DoneCheck · Done 가로 줄(작은 카드). 가운데 경계를 끌거나 화살표 키로 Doing 폭 조절, 사용자마다 저장.',
    '카드 하나 = Project · Type 하나, 제목은 가장 최근 Task. … 를 누르면 가장 최근 Content와 날짜·시간별 Task · Content 기록, 투입 시간.',
    '기간: 1주·1달은 그 기간에 기록되거나 옮겨진 카드(n일째), DoneCheck·Done으로 가지 않고 7일 넘으면 주황. 전체는 모든 카드. 되감기는 그날에서만.',
    '팀원 Doing에 시작 시각과 마지막 기록, 2시간 넘게 기록이 없으면 흐리게. 카드를 옮기면 그 Project · Type의 업무 줄이 모두 옮겨짐.',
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
  const titles = (s) => column(s).getByTestId('kanban-card').evaluateAll((els) => els.map((e) => e.querySelector('span')?.textContent?.trim()))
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
    column(s).getByTestId('kanban-card').evaluateAll((els) => els.map((e) => `${e.querySelector('span')?.textContent?.trim()}${e.querySelector('[data-testid="age"]') ? ':' + e.querySelector('[data-testid="age"]').textContent.trim() : ''}${e.dataset.stale ? '!' : ''}`))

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
  const c1 = report.check({
    name: '왼쪽에 Doing 세로 칸, 오른쪽에 나머지 가로 줄(작은 카드)',
    expected: 'Doing이 왼쪽(다른 줄보다 x 작음)이고 줄들보다 키가 큼, Backlog → ToDo → Wait → Done 위에서 아래로, 줄 안의 카드 높이 ≤ 40px · Doing [8D 보고], Wait [3D 모델링]',
    actual: `Doing x ${Math.round(geo.doing.x)} 높이 ${Math.round(geo.doing.height)} / 줄 x ${Math.round(geo.backlog.x)}, y ${[geo.backlog, geo.todo, geo.wait, geo.done].map((b) => Math.round(b.y)).join(' < ')}, 작은 카드 높이 ${Math.round(chipBox.height)}px · Doing [${today.doing}], Wait [${today.wait}]`,
    how: 'data-column 상자 위치, 작은 카드 boundingBox, 칸별 제목',
    pass:
      geo.doing.x < geo.backlog.x &&
      geo.backlog.y < geo.todo.y &&
      geo.todo.y < geo.wait.y &&
      geo.wait.y < geo.done.y &&
      geo.doing.height > geo.wait.height &&
      chipBox.height <= 40 &&
      today.doing.join('|') === '8D 보고' &&
      today.wait.join('|') === '3D 모델링',
  })
  await page.mouse.move(700, 880)
  await report.shot(page, { caption: '왼쪽 Doing 세로 칸, 오른쪽 가로 줄의 작은 카드 (Project·Type 하나에 카드 하나)', marks: [{ target: column('doing'), n: c1, label: 'Doing' }, { target: column('wait'), n: c1 + 1, label: '설계 카드 하나' }] })

  // ── one card per Project · Type, its history under … ──
  const rows = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).kanbanCards.filter((c) => c.label === '설계').map((c) => c.description).sort(), STORE)
  await chip.hover()
  const more = chip.getByRole('button', { name: 'Options for 3D 모델링' })
  const moreOpacity = await more.evaluate((e) => getComputedStyle(e).opacity)
  await more.click()
  const dialog = page.getByRole('dialog', { name: '카드 기록' })
  await page.getByTestId('history-entry').first().waitFor()
  const detail = {
    title: await page.getByTestId('detail-title').innerText(),
    latest: await page.getByTestId('detail-latest').innerText(),
    hours: await page.getByTestId('detail-hours').innerText(),
    history: await page.getByTestId('history-entry').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim())),
  }
  const c2 = report.check({
    name: '카드 하나 = Project·Type 하나, 제목은 최근 Task, … 에 가장 최근 Content와 기록',
    expected: "저장된 업무 줄 [3D 모델링, 도면검토] → 카드 하나 '3D 모델링', 마우스를 올리면 … 보임 → 가장 최근 Content '형상 수정', 기록 [11/27 09:00–10:00 3D 모델링 형상 수정, 11/17 09:00–09:30 도면검토 1차 검토], 1.5시간",
    actual: `업무 줄 [${rows}] · … 불투명도 ${moreOpacity} · 제목 '${detail.title}', 최근 '${detail.latest}', ${detail.hours}, 기록 [${detail.history.join(' / ')}]`,
    how: 'kanbanCards(설계) description, hover 후 Options 버튼 opacity, card-detail 의 제목·최근 Content·history-entry',
    pass:
      rows.join('|') === '3D 모델링|도면검토' &&
      moreOpacity === '1' &&
      detail.title === '3D 모델링' &&
      detail.latest === '형상 수정' &&
      detail.hours === '1.5시간' &&
      detail.history.length === 2 &&
      detail.history[0].includes('11/27') && detail.history[0].includes('09:00–10:00') && detail.history[0].includes('3D 모델링') && detail.history[0].includes('형상 수정') &&
      detail.history[1].includes('11/17') && detail.history[1].includes('도면검토') && detail.history[1].includes('1차 검토'),
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '… 를 누르면: 가장 최근 Content와 날짜·시간별 Task·Content 기록 (같은 Project·Type의 다른 Task도 한 카드에)', marks: [{ target: dialog.getByTestId('detail-latest'), n: c2, label: '최근 Content' }, { target: page.getByTestId('detail-history'), n: c2, label: '기록이 쌓임' }] })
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
  await period('그날')
  report.check({
    name: '기간 보기: 1주 · 1달 · 전체, n일째와 오래 머문 카드 주황',
    expected: "1주: Doing [8D 보고:1일째], Wait [3D 모델링:1일째], 되감기 없음 / 1달: Wait [3D 모델링:11일째!(주황)] / 전체: Wait [3D 모델링:11일째!(처음 만든 11/17부터), 견적 요청:44일째!]",
    actual: `1주: Doing [${week.doing}], Wait [${week.wait}], 되감기 ${week.slider}개 / 1달: Doing [${month.doing}], Wait [${month.wait}] / 전체: Wait [${all.wait}]`,
    how: "Board period 버튼, 카드 제목:age(data-testid=age) + data-stale(!), Replay time 수",
    pass:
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

  // ── moving a card moves all its task rows ──
  const waitCard = column('wait').getByTestId('kanban-card').filter({ hasText: '3D 모델링' })
  await waitCard.dragTo(column('done'))
  await page.waitForTimeout(600)
  const moved = { done: await titles('done'), rows: await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).kanbanCards.filter((c) => c.label === '설계').map((c) => `${c.description}:${c.status}`).sort(), STORE) }
  report.check({
    name: '카드를 끌어 옮기면 그 Project·Type의 업무 줄이 모두 옮겨짐',
    expected: "Wait의 '3D 모델링'을 Done으로 → Done [3D 모델링], 저장된 줄 [3D 모델링:done, 도면검토:done]",
    actual: `Done [${moved.done}], 줄 [${moved.rows}]`,
    how: 'dragTo(done), 칸 제목, kanbanCards(설계) status',
    pass: moved.done.join('|') === '3D 모델링' && moved.rows.join('|') === '3D 모델링:done|도면검토:done',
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
  const faded = await column('doing').getByTestId('kanban-card').evaluateAll((els) => els.filter((e) => e.className.includes('opacity-60')).map((e) => e.querySelector('span')?.textContent?.trim()))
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

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('batchY: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
