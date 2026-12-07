// 2026-12-01: 카드 삭제 (0030) — a card made by a wrong click is deleted from Home 업무 기록's card detail: it leaves
// the Daily Kanban, Home 업무 기록 and 내 프로젝트, and stays on the project page as 삭제됨 (되돌리기). Logging the
// same task again keeps it deleted. The card detail also gets 프로젝트 페이지 · 내 프로젝트 buttons, and 업무 기록 a
// 내 프로젝트 link. Demo mode, made-up tasks. REPORT=1 writes docs/test-reports/<date>-card-delete/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const { autoConfirm } = require('./confirm.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27'
const PREV = '2026-11-26'
const STORE = 'timecrumbs-demo-v1'
const JUNK = '잘못 누른 카드'

const report = createReport({
  id: 'card-delete',
  title: '카드 삭제(프로젝트 페이지엔 삭제됨) · 카드 상세에서 프로젝트 페이지 · 내 프로젝트로 이동',
  suite: 'tests/e2e/carddelete.e2e.cjs',
  request:
    '잘못 클릭해서 생긴 카드(시스템 오류의 잔재). 카드 삭제를 만들고, 삭제하면 프로젝트 세부내역에는 보이지만 홈 업무 기록에서는 보이지 않게. 홈 업무 기록의 카드 상세에 해당 프로젝트로 이동 버튼, 업무 기록 안에 My Project로 이동. (결정) 삭제하면 내 화면(보드 · 업무 기록 · 내 프로젝트)에서 모두 사라지고 프로젝트 페이지에는 삭제됨으로(되돌리기), 보드의 카드 삭제도 같은 방식, 다시 적어도 삭제된 채로, 이동 버튼은 프로젝트 페이지 · 내 프로젝트 둘 다.',
  criteria: [
    'Home 업무 기록의 카드 상세: 프로젝트 페이지 → · 내 프로젝트 → 버튼, 카드 삭제(확인 창).',
    '삭제하면 Home 업무 기록 · Daily Kanban · 내 프로젝트에서 빠지고, 저장소에는 삭제 시각과 함께 남음.',
    '프로젝트 페이지 카드 이력에는 흐리게 "삭제됨", 카드 상세에 삭제한 카드 안내와 되돌리기 → 되돌리면 업무 기록에 다시.',
    '삭제한 카드의 업무를 Daily Log에 다시 적어도 새 카드가 생기지 않고 삭제된 채로.',
    '업무 기록 안의 "내 프로젝트" 링크 → 내 프로젝트.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 금 10:40), 데모 모드(관리자), 가상의 업무 이름`)
  const errors = []
  const dialogs = []
  page.on('pageerror', (e) => errors.push(e.message))
  await autoConfirm(page, { log: dialogs })
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const junkOf = async () => (await state()).kanbanCards.filter((c) => c.user_id === 'demo-admin' && c.description === JUNK)
  const press = async (locator) => {
    await page.mouse.move(700, 10)
    await locator.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(400)
    await locator.click()
  }
  const workRow = () => page.locator(`[data-testid="work-record"][data-title="${JUNK}"]`)
  const home = async () => {
    await page.goto(BASE + `/?date=${DAY}`)
    await page.getByTestId('widget-worklog').waitFor()
    await page.getByTestId('work-record').first().or(page.getByText('이 기간에 진행한 업무가 없습니다.')).first().waitFor()
    await page.waitForTimeout(300)
  }

  await page.clock.setFixedTime(new Date(`${DAY}T10:40:00`))
  await page.goto(BASE + `/?date=${DAY}`)
  await page.waitForTimeout(600)
  const s0 = await state()
  const meeting = s0.projects.find((p) => p.system_key === 'meeting')
  // a card made by a wrong click yesterday (as the Daily Log made it), no half hour logged under it
  await page.evaluate(
    ([key, m, prev, title]) => {
      const s = JSON.parse(localStorage.getItem(key))
      const at = new Date(`${prev}T16:26:00`).toISOString()
      s.kanbanCards.push({ id: 'junk-1', user_id: 'demo-admin', group_project_id: m, label: '', work_type_id: null, description: title, status: 'wait', sort_order: 90, created_at: at, updated_at: at, done_at: null, task_no: 990 })
      s.kanbanMoves.push({ id: s.kanbanMoves.length + 1, card_id: 'junk-1', user_id: 'demo-admin', from_status: null, to_status: 'wait', reason: 'log', moved_at: at })
      localStorage.setItem(key, JSON.stringify(s))
    },
    [STORE, meeting.id, PREV, JUNK],
  )

  // ── 1. Home 업무 기록 → 카드 상세: buttons, 카드 삭제 ──
  await home()
  await press(workRow().getByRole('button', { name: `More for ${JUNK}` }))
  const detail = page.getByTestId('card-detail')
  await detail.waitFor()
  const goProject = await detail.getByTestId('go-project').getAttribute('href')
  const goMine = await detail.getByTestId('go-my-project').getAttribute('href')
  const c1 = report.check({
    name: 'Home 업무 기록의 카드 상세: 프로젝트 페이지 → · 내 프로젝트 → 버튼과 카드 삭제',
    expected: `프로젝트 페이지 → /projects/${meeting.id}, 내 프로젝트 → /projects/mine/${meeting.id}, '카드 삭제' 버튼`,
    actual: `프로젝트 페이지 → ${goProject}, 내 프로젝트 → ${goMine}, 카드 삭제 ${await detail.getByRole('button', { name: '카드 삭제' }).count()}개`,
    how: 'work-record … → card-detail, go-project · go-my-project href',
    pass: goProject?.startsWith(`/projects/${meeting.id}?`) && goMine?.startsWith(`/projects/mine/${meeting.id}?`) && (await detail.getByRole('button', { name: '카드 삭제' }).count()) === 1,
  })
  await report.shot(page, { caption: '업무 기록의 카드 상세: 이동(프로젝트 페이지 · 내 프로젝트)과 카드 삭제', marks: [{ target: detail.getByTestId('detail-links'), n: c1, label: '이동' }, { target: detail.getByRole('button', { name: '카드 삭제' }), n: c1, label: '카드 삭제' }] })
  await detail.getByRole('button', { name: '카드 삭제' }).click()
  await page.waitForTimeout(600)
  const rowsAfter = await workRow().count()
  const junk1 = await junkOf()
  await page.goto(BASE + `/work/kanban?date=${DAY}`)
  await page.getByTestId('kanban-board').waitFor()
  await page.waitForTimeout(500)
  // 전체: every card of mine, whatever day it was worked on
  const allPeriod = async () => {
    await page.getByRole('button', { name: '전체', exact: true }).first().click()
    await page.waitForTimeout(400)
  }
  await allPeriod()
  const onBoard = await page.locator(`[data-testid="kanban-card"][data-title="${JUNK}"]`).count()
  await page.goto(BASE + `/projects/mine/${meeting.id}?date=${DAY}`)
  await page.getByTestId('my-project-page').or(page.getByText('이 프로젝트에 내 카드가 없습니다')).first().waitFor()
  const inMine = await page.locator(`[data-testid="my-card"][data-title="${JUNK}"]`).count()
  report.check({
    name: '카드 삭제(확인 창) → Home 업무 기록 · Daily Kanban · 내 프로젝트에서 빠지고, 저장소에는 삭제 시각과 함께 남음',
    expected: "확인 창에 '프로젝트 페이지 카드 이력에는 삭제됨으로 남습니다', 업무 기록 0줄, 보드 0장, 내 프로젝트 0장, 카드 1개(deleted_at 있음)",
    actual: `확인 창 "${(dialogs.at(-1) ?? '').replace(/\s+/g, ' ').slice(0, 70)}…", 업무 기록 ${rowsAfter}줄, 보드 ${onBoard}장, 내 프로젝트 ${inMine}장, 카드 ${junk1.length}개(deleted_at ${junk1[0]?.deleted_at ? '있음' : '없음'})`,
    how: '카드 삭제 → 앱 안 확인 창 카드 삭제, work-record · kanban-card · my-card 수, localStorage kanbanCards',
    pass: /삭제됨/.test(dialogs.at(-1) ?? '') && rowsAfter === 0 && onBoard === 0 && inMine === 0 && junk1.length === 1 && !!junk1[0].deleted_at,
  })

  // ── 2. the project page keeps it as 삭제됨; 되돌리기 ──
  await page.goto(BASE + `/projects/${meeting.id}?date=${DAY}`)
  await page.getByTestId('project-page').waitFor()
  const tile = page.locator(`[data-testid="project-card"][data-title="${JUNK}"]`)
  await tile.waitFor()
  const tileDeleted = await tile.getAttribute('data-deleted')
  const tileText = (await tile.innerText()).replace(/\s+/g, ' ')
  await press(tile.getByRole('button', { name: `Options for ${JUNK}` }))
  await detail.waitFor()
  const banner = (await detail.getByTestId('detail-deleted').innerText()).replace(/\s+/g, ' ')
  const moveMenu = await detail.getByRole('menu', { name: 'Card menu' }).count()
  const c3 = report.check({
    name: '프로젝트 페이지 카드 이력: 흐리게 "삭제됨", 카드 상세에 삭제한 카드 안내와 되돌리기(이동 메뉴 없음)',
    expected: "카드 data-deleted=true, '삭제됨' 표시, 상세에 '삭제한 카드 … 되돌리기', 이동 메뉴 0",
    actual: `data-deleted=${tileDeleted}, 카드 "${tileText}", 상세 "${banner}", 이동 메뉴 ${moveMenu}`,
    how: 'project-card data-deleted · 글자, card-detail detail-deleted, role=menu Card menu',
    pass: tileDeleted === 'true' && tileText.includes('삭제됨') && banner.includes('삭제한 카드') && banner.includes('되돌리기') && moveMenu === 0,
  })
  await report.shot(page, { caption: '프로젝트 페이지: 삭제한 카드는 흐리게 삭제됨, 상세에서 되돌리기', marks: [{ target: detail.getByTestId('detail-deleted'), n: c3, label: '되돌리기' }] })
  await detail.getByRole('button', { name: '되돌리기' }).click()
  await page.waitForTimeout(600)
  const tileBack = await page.locator(`[data-testid="project-card"][data-title="${JUNK}"]`).getAttribute('data-deleted')
  await home()
  const rowBack = await workRow().count()
  report.check({
    name: '되돌리기 → 삭제됨 표시가 없어지고 Home 업무 기록에 다시',
    expected: '프로젝트 페이지 카드 data-deleted 없음, 업무 기록 1줄, 저장소 deleted_at 없음',
    actual: `data-deleted=${tileBack}, 업무 기록 ${rowBack}줄, deleted_at ${(await junkOf())[0]?.deleted_at ?? '없음'}`,
    how: '되돌리기 → project-card, Home work-record, localStorage',
    pass: tileBack === null && rowBack === 1 && !(await junkOf())[0]?.deleted_at,
  })

  // ── 3. deleted again (on the board), then the same task logged again: no new card, still deleted ──
  await page.goto(BASE + `/work/kanban?date=${DAY}`)
  await page.getByTestId('kanban-board').waitFor()
  await page.waitForTimeout(500)
  await allPeriod()
  const boardCard = page.locator(`[data-testid="kanban-card"][data-title="${JUNK}"]`)
  await press(boardCard.getByRole('button', { name: /^Options for/ }).first())
  await page.getByRole('menu', { name: 'Card menu' }).getByRole('menuitem', { name: '카드 삭제' }).click()
  await page.waitForTimeout(600)
  const boardGone = await boardCard.count()
  await page.goto(BASE + `/work?date=${DAY}`)
  await page.getByTestId('grid-scroll').waitFor()
  const used = new Set((await state()).slots.filter((x) => x.user_id === 'demo-admin' && x.work_date === DAY).map((x) => x.slot_index))
  const row = [16, 17, 18, 19, 20, 21, 22, 23, 28, 29, 30].find((i) => !used.has(i))
  const cell = page.getByTestId('grid-scroll').locator(`[data-cell="${row}:category"]`)
  await press(cell)
  // four columns (Project · Type · Task · Content); three are read as the older Project · Task · Content
  await page.evaluate((t) => navigator.clipboard.writeText(t), `회의\t\t${JUNK}\t다시 적음`)
  await page.keyboard.press('Control+V')
  await page.waitForTimeout(1000)
  const relog = await junkOf()
  const slotSaved = (await state()).slots.some((x) => x.user_id === 'demo-admin' && x.work_date === DAY && x.slot_index === row && x.description === JUNK)
  report.check({
    name: '보드에서 카드 삭제(확인 창) → 같은 업무를 Daily Log에 다시 적어도 새 카드 없이 삭제된 채로',
    expected: `보드에서 사라짐, Daily Log ${row}번 줄 저장됨, 그 업무의 카드 1개(deleted_at 있음)`,
    actual: `보드 ${boardGone}장, 줄 저장 ${slotSaved}, 카드 ${relog.length}개(deleted_at ${relog[0]?.deleted_at ? '있음' : '없음'})`,
    how: '보드 … → 카드 삭제 → 확인, Daily Log에 Project · Task 붙여넣기, localStorage kanbanCards · slots',
    pass: boardGone === 0 && slotSaved && relog.length === 1 && !!relog[0].deleted_at,
  })

  // ── 4. 업무 기록's 내 프로젝트 link ──
  await home()
  const link = page.getByTestId('worklog-my-projects')
  await report.shot(page, { caption: '업무 기록 안의 내 프로젝트 링크', marks: [{ target: link, n: c3 + 2, label: '내 프로젝트' }] })
  await press(link)
  await page.waitForURL(/\/projects\/mine/)
  report.check({
    name: '업무 기록 안의 "내 프로젝트" 링크 → 내 프로젝트',
    expected: '/projects/mine, 내 프로젝트 화면',
    actual: `${new URL(page.url()).pathname}, 제목 ${await page.getByText('내 카드가 있는 프로젝트').count()}개`,
    how: 'worklog-my-projects 누르기, 주소',
    pass: new URL(page.url()).pathname === '/projects/mine',
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('carddelete: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
