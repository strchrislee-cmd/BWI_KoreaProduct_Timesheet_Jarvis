// 2026-12-01: (1) choosing Project, then Type, then writing the Task saves the Daily Log row three times — the
// board now keeps one card (the first one takes over each step and keeps its Task ID) instead of a card per step.
// (2) 내 프로젝트 (Projects → My projects): the projects you have cards in with a count per column, and per project
// your own cards with 선택 checkboxes to move several at once (one move reason), and the cards with no Daily Log
// record marked so they can be removed. Demo mode, made-up tasks. REPORT=1 writes docs/test-reports/<date>-my-projects/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27'
const PREV = '2026-11-26'
const NOW = `${DAY}T10:12:00`
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'my-projects',
  title: '쓰는 중 카드 이어받기 · 내 프로젝트 (상태별 개수 · 선택해서 옮기기 · 기록 없는 카드 지우기)',
  suite: 'tests/e2e/myprojects.e2e.cjs',
  request:
    '1) Project를 고르자마자 Task가 비어 있는 카드가 생기고, Type · Task를 적으면서 카드가 또 생김(생성 시간이 같음) — 단발의 시간차나 엔터 · 탭으로 카드가 불필요하게 생기는 것은 관리에 안 좋음. 2) 프로젝트 메뉴에 "내 프로젝트": 프로젝트 허브처럼 프로젝트 목록, 프로젝트를 고르면 카드 이력(본인 것만), 카드 오른쪽 "선택" 체크박스로 여러 카드를 골라 칸반 상태를 바꾸기 → Hold가 몇 개 남았는지 보고 개인 카드를 관리. (결정) 쓰는 중 카드는 이어받기, 이미 생긴 기록 없는 카드는 내 프로젝트에서 표시 + 골라 지우기, 목록은 내 카드가 있는 프로젝트, 선택해서 상태 바꾸기(이동 사유는 한 번).',
  criteria: [
    'Daily Log 한 줄에 Project → Type → Task를 차례로 넣으면(저장 세 번) 카드는 한 장, Task ID는 처음 생긴 번호 그대로, 카드 상세의 Task ID도 하나.',
    '프로젝트 메뉴에 "내 프로젝트" 탭. 목록: 내 카드가 있는 프로젝트마다 Backlog · ToDo · Paused · Doing · DoneCheck · Done 개수, 기록 없음, 내 시간, 합계 줄.',
    '숫자를 누르면 그 프로젝트의 내 카드가 그 상태로 걸러져 열림. 카드마다 Type · 상태 · 시간(또는 "기록 없음") · n일째, 오른쪽에 "선택".',
    '카드 두 장 선택 → Done으로 옮기기 → "이동 기록을 남기시겠습니까?" 한 번 → 두 카드 모두 Done, 이동 기록에 같은 이유.',
    '"기록 없음" 필터 → 모두 선택 → "기록 없는 카드 N장 지우기" → 확인 → 삭제되고(프로젝트 페이지엔 삭제됨) 목록의 기록 없음 숫자도 줄어듦.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 금 10:12), 데모 모드(관리자), 가상의 업무 이름`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const cell = (i, col) => page.getByTestId('grid-scroll').locator(`[data-cell="${i}:${col}"]`)
  const paste = async (i, col, tsv) => {
    await cell(i, col).click()
    await page.evaluate((t) => navigator.clipboard.writeText(t), tsv)
    await page.keyboard.press('Control+V')
    await page.waitForTimeout(900)
  }
  const nowIso = await (async () => {
    await page.clock.setFixedTime(new Date(NOW))
    await page.goto(BASE + `/work?date=${DAY}`)
    await page.getByTestId('grid-scroll').waitFor()
    return page.evaluate(() => new Date().toISOString())
  })()
  const s0 = await state()
  const meeting = s0.projects.find((p) => p.system_key === 'meeting')
  const typeId = (name) => s0.workTypes.find((w) => w.name === name).id
  const used = new Set(s0.slots.filter((x) => x.user_id === 'demo-admin' && x.work_date === DAY).map((x) => x.slot_index))
  const row = [16, 17, 18, 19, 20, 21, 22, 23].find((i) => !used.has(i))
  const madeNow = (s) => s.kanbanCards.filter((c) => c.user_id === 'demo-admin' && c.created_at === nowIso)

  // ── 1. Project → Type → Task in one row: one card ──
  await paste(row, 'category', '회의')
  const step1 = madeNow(await state())
  await paste(row, 'mid', '개발-신규')
  const step2 = madeNow(await state())
  await paste(row, 'task', '주간 보고 준비')
  const s1 = await state()
  const step3 = madeNow(s1)
  const moves = s1.kanbanMoves.filter((m) => step3.some((c) => c.id === m.card_id))
  const desc = (list) => list.map((c) => `${c.description || '(내용 없음)'}/${c.work_type_id === typeId('개발-신규') ? '개발-신규' : c.work_type_id ? 'Type' : 'Type 없음'}#${c.task_no}`).join(', ')
  const c1 = report.check({
    name: 'Project → Type → Task를 차례로(저장 세 번): 카드 한 장, 처음 생긴 Task ID 그대로',
    expected: `1단계 후 [(내용 없음)/Type 없음] 한 장 → 2단계 후 같은 카드가 [(내용 없음)/개발-신규] → 3단계 후 같은 카드가 [주간 보고 준비/개발-신규], 번호는 1단계 번호, 이동 기록 "만듦" 한 번`,
    actual: `1단계 [${desc(step1)}] → 2단계 [${desc(step2)}] → 3단계 [${desc(step3)}], 만듦 ${moves.filter((m) => m.from_status === null).length}번`,
    how: `Daily Log ${row}번 줄(빈 줄)에 Project · Type · Task 칸을 하나씩 붙여넣기, localStorage kanbanCards(created_at = 지금) · kanbanMoves`,
    pass:
      step1.length === 1 &&
      step3.length === 1 &&
      step3[0].id === step1[0].id &&
      step3[0].task_no === step1[0].task_no &&
      step3[0].description === '주간 보고 준비' &&
      step3[0].work_type_id === typeId('개발-신규') &&
      step3[0].group_project_id === meeting.id &&
      step2.length === 1 &&
      step2[0].work_type_id === typeId('개발-신규') &&
      moves.filter((m) => m.from_status === null).length === 1,
  })
  await page.goto(BASE + `/work/kanban?date=${DAY}`)
  await page.getByTestId('kanban-board').waitFor()
  await page.waitForTimeout(500)
  const boardCard = page.locator('[data-testid="kanban-card"][data-title="주간 보고 준비"]')
  await boardCard.getByRole('button', { name: /^Options for/ }).first().click()
  await page.getByRole('menu', { name: 'Card menu' }).getByRole('menuitem', { name: '상세 보기' }).click()
  await page.getByTestId('card-detail').waitFor()
  const ids = await page.getByTestId('card-detail').getByTestId('detail-task-id').allInnerTexts().catch(() => [])
  const sameTitle = await page.locator('[data-testid="kanban-card"][data-title="(내용 없음)"]').count()
  report.check({
    name: '보드: 그 카드 한 장, 카드 상세의 Task ID도 하나, (내용 없음) 카드 없음',
    expected: "'주간 보고 준비' 카드 1장, Task ID 1개, '(내용 없음)' 카드 0장",
    actual: `'주간 보고 준비' ${await boardCard.count()}장, Task ID [${ids.join(', ')}], '(내용 없음)' ${sameTitle}장`,
    how: 'Daily Kanban kanban-card data-title, 카드 상세 task-id',
    pass: (await boardCard.count()) === 1 && ids.length === 1 && sameTitle === 0,
  })
  await report.shot(page, { caption: '카드 상세: Project → Type → Task를 차례로 넣어도 카드 한 장, Task ID 하나', marks: [{ target: page.getByTestId('card-detail').getByTestId('detail-task-id').first(), n: c1, label: 'Task ID 하나' }] })
  await page.keyboard.press('Escape')

  // ── 2. 내 프로젝트: a card with no record (made the old way, yesterday) and two Paused cards with records ──
  await page.evaluate(
    ([key, m, intId, extId, prev]) => {
      const s = JSON.parse(localStorage.getItem(key))
      const at = (t) => new Date(`${prev}T${t}:00`).toISOString()
      const add = (id, typeIdArg, description, status, no) => {
        s.kanbanCards.push({ id, user_id: 'demo-admin', group_project_id: m, label: '', work_type_id: typeIdArg, description, status, sort_order: 50 + no, created_at: at('09:00'), updated_at: at('09:00'), done_at: null, task_no: 900 + no })
        s.kanbanMoves.push({ id: s.kanbanMoves.length + 1, card_id: id, user_id: 'demo-admin', from_status: null, to_status: status, reason: 'log', moved_at: at('09:00') })
      }
      add('mp-orphan', null, '', 'wait', 1)
      add('mp-a', intId, '고객 회의 준비', 'wait', 2)
      add('mp-b', extId, '협력사 회의', 'wait', 3)
      for (const [i, t, d] of [
        [20, intId, '고객 회의 준비'],
        [21, extId, '협력사 회의'],
      ])
        s.slots.push({ user_id: 'demo-admin', work_date: prev, slot_index: i, kind: 'work', group_project_id: m, label: '', description: d, details: '', focus: null, work_type_id: t })
      localStorage.setItem(key, JSON.stringify(s))
    },
    [STORE, meeting.id, typeId('회의-INT'), typeId('회의-EXT'), PREV],
  )
  await page.goto(BASE + `/projects/mine?date=${DAY}`)
  await page.locator('[data-testid="my-project-row"]').first().waitFor()
  const tab = page.getByRole('link', { name: /내 프로젝트|My projects/ })
  const tabCurrent = await tab.first().getAttribute('aria-current')
  const meetRow = page.locator('[data-testid="my-project-row"]', { has: page.locator(`a[href*="/projects/mine/${meeting.id}"]`) })
  const cellOf = (r, status) => r.locator(`td[data-status="${status}"]`).innerText()
  const before = { hold: await cellOf(meetRow, 'wait'), none: await cellOf(meetRow, 'none') }
  const headers = await page.locator('table[aria-label="My projects"] thead th').allInnerTexts()
  const totalRow = await page.getByTestId('my-project-total').innerText()
  const c3 = report.check({
    name: '프로젝트 메뉴 "내 프로젝트": 내 카드가 있는 프로젝트마다 상태별 개수 · 기록 없음 · 내 시간, 합계 줄',
    expected: '탭 선택됨, 열 [프로젝트, Backlog, ToDo, Paused, Doing, DoneCheck, Done, Repeat, 기록 없음, 내 시간], 회의 줄 Paused ≥ 2 · 기록 없음 ≥ 1, 합계 줄 있음',
    actual: `탭 aria-current=${tabCurrent}, 열 [${headers.join(', ')}], 회의 줄 Paused ${before.hold} · 기록 없음 ${before.none}, 합계 "${totalRow.replace(/\s+/g, ' ').trim()}"`,
    how: '/projects/mine, my-project-row(회의 프로젝트 링크), td[data-status], my-project-total',
    pass: tabCurrent === 'page' && headers.join('|') === '프로젝트|Backlog|ToDo|Paused|Doing|DoneCheck|Done|Repeat|기록 없음|내 시간' && Number(before.hold) >= 2 && Number(before.none) >= 1 && totalRow.startsWith('합계'),
  })
  await report.shot(page, { caption: '내 프로젝트: 프로젝트별 상태 개수 · 기록 없음 · 내 시간', marks: [{ target: meetRow.locator('td[data-status="wait"]'), n: c3, label: 'Paused' }, { target: meetRow.locator('td[data-status="none"]'), n: c3, label: '기록 없음' }] })

  // the Paused number opens the project's cards filtered to Paused
  await meetRow.locator('td[data-status="wait"] a').click()
  await page.getByTestId('my-project-page').waitFor()
  const pressed = await page.getByRole('group', { name: 'Card filter' }).locator('[aria-pressed="true"]').innerText()
  const tiles = () => page.getByTestId('my-card').evaluateAll((els) => els.map((e) => `${e.dataset.title}:${e.dataset.status}`))
  const holdTiles = await tiles()
  const tileA = page.locator('[data-testid="my-card"][data-title="고객 회의 준비"]')
  const tileText = (await tileA.innerText()).replace(/\s+/g, ' ').trim()
  report.check({
    name: 'Paused 숫자 → 그 프로젝트의 내 카드가 Paused로 걸러져 열림, 카드마다 Type · 상태 · 시간 · n일째 · 선택',
    expected: "필터 'Paused N' 눌림, 보이는 카드는 모두 Paused, '고객 회의 준비' 카드에 회의-INT · Paused · 0.5h · 2일째 · 선택",
    actual: `필터 '${pressed}', 카드 [${holdTiles.join(', ')}], '고객 회의 준비': "${tileText}"`,
    how: 'my-project-row Paused 링크, Card filter aria-pressed, my-card data-status · 글자',
    pass: pressed.startsWith('Paused') && holdTiles.length >= 2 && holdTiles.every((t) => t.endsWith(':wait')) && /회의-INT/.test(tileText) && /Paused/.test(tileText) && /0\.5h/.test(tileText) && /2일째/.test(tileText) && /선택/.test(tileText),
  })

  // ── 3. tick two cards → Done, one reason for both ──
  await page.getByRole('checkbox', { name: 'Select 고객 회의 준비' }).check()
  await page.getByRole('checkbox', { name: 'Select 협력사 회의' }).check()
  await page.getByRole('combobox', { name: 'Move to' }).selectOption('done')
  const picked = await page.getByTestId('picked-count').innerText()
  const moveBtn = page.getByTestId('bulk-bar').getByRole('button', { name: /Done\(으\)로 옮기기/ })
  const moveLabel = await moveBtn.innerText()
  await report.shot(page, { caption: '선택 두 장 → Done으로 옮기기', marks: [{ target: page.getByTestId('bulk-bar'), n: c3 + 2, label: '2장 선택' }] })
  await moveBtn.click()
  const dialog = page.getByTestId('move-note')
  await dialog.waitFor()
  const dialogText = (await dialog.innerText()).replace(/\s+/g, ' ')
  await dialog.getByRole('textbox', { name: 'Move reason' }).fill('분기 마감 정리')
  await dialog.getByRole('button', { name: '예, 기록 남기기' }).click()
  await page.waitForTimeout(700)
  const s3 = await state()
  const statusOf = (id) => s3.kanbanCards.find((c) => c.id === id)?.status
  const lastMove = (id) => s3.kanbanMoves.filter((m) => m.card_id === id).at(-1)
  const ma = lastMove('mp-a')
  const mb = lastMove('mp-b')
  report.check({
    name: '두 장 선택 → Done으로 옮기기: 이동 사유는 한 번, 두 카드 모두 Done, 같은 이유로 기록',
    expected: "'2장 선택', 버튼 '2장 Done(으)로 옮기기', 창 '카드 2장 · Paused → Done', 두 카드 Done, 마지막 이동 Paused → Done (손으로, '분기 마감 정리')",
    actual: `'${picked}', 버튼 '${moveLabel}', 창 "${dialogText.slice(0, 60)}…", 상태 ${statusOf('mp-a')} · ${statusOf('mp-b')}, 이동 ${ma?.from_status}→${ma?.to_status} ${ma?.reason} '${ma?.note}' / ${mb?.from_status}→${mb?.to_status} ${mb?.reason} '${mb?.note}'`,
    how: 'Select 고객 회의 준비 · Select 협력사 회의 체크 → Move to = Done → 옮기기 → Move reason 입력 → 예, localStorage kanbanCards · kanbanMoves',
    pass:
      picked.startsWith('2장') &&
      moveLabel.startsWith('2장') &&
      /카드 2장/.test(dialogText) &&
      /Paused → Done/.test(dialogText) &&
      statusOf('mp-a') === 'done' &&
      statusOf('mp-b') === 'done' &&
      [ma, mb].every((m) => m && m.from_status === 'wait' && m.to_status === 'done' && m.reason === 'manual' && m.note === '분기 마감 정리'),
  })

  // ── 4. the cards with no record: filter, tick all, remove ──
  await page.getByRole('group', { name: 'Card filter' }).getByRole('button', { name: /^기록 없음/ }).click()
  const noneTiles = await tiles()
  const badges = await page.getByTestId('my-card').evaluateAll((els) => els.every((e) => !!e.querySelector('[data-testid="no-record"]')))
  await page.getByRole('checkbox', { name: 'Select all shown cards' }).check()
  const removeBtn = page.getByTestId('bulk-bar').getByRole('button', { name: /기록 없는 카드 \d+장 지우기/ })
  const removeLabel = await removeBtn.innerText()
  const c5 = report.check({
    name: '"기록 없음" 필터: Daily Log 기록이 하나도 없는 카드만, 모두 선택하면 "기록 없는 카드 N장 지우기"',
    expected: "어제 생긴 '(내용 없음)' 카드가 보임, 보이는 카드마다 '기록 없음' 표시, 버튼 '기록 없는 카드 N장 지우기'(N = 보이는 카드 수)",
    actual: `카드 [${noneTiles.join(', ')}], 모두 표시 ${badges}, 버튼 '${removeLabel}'`,
    how: 'Card filter → 기록 없음, no-record 표시, Select all shown cards',
    pass: noneTiles.includes('(내용 없음):wait') && badges && removeLabel === `기록 없는 카드 ${noneTiles.length}장 지우기`,
  })
  await report.shot(page, { caption: '기록 없음 필터 → 모두 선택 → 기록 없는 카드 지우기', marks: [{ target: page.locator('[data-testid="my-card"][data-title="(내용 없음)"]'), n: c5, label: '기록 없음' }, { target: removeBtn, n: c5, label: '지우기' }] })
  await removeBtn.click()
  const confirm = page.getByTestId('remove-cards')
  await confirm.waitFor()
  await confirm.getByRole('button', { name: '지우기' }).click()
  await page.waitForTimeout(700)
  const s4 = await state()
  const leftTiles = await page.getByTestId('my-card').count()
  await page.goto(BASE + `/projects/mine?date=${DAY}`)
  await meetRow.waitFor()
  const after = { none: await cellOf(meetRow, 'none') }
  report.check({
    name: '확인 → 기록 없는 카드가 삭제되고(프로젝트 페이지엔 삭제됨, 0030), 목록의 기록 없음 숫자도 사라짐 (기록 있는 카드는 그대로)',
    expected: "'(내용 없음)' 카드는 삭제 표시(deleted_at), 기록 있는 '고객 회의 준비' · '협력사 회의'는 그대로, 화면의 카드 0장, 목록 회의 줄 기록 없음 '—'",
    actual: `mp-orphan ${s4.kanbanCards.find((c) => c.id === 'mp-orphan')?.deleted_at ? '삭제 표시' : '그대로'}, mp-a · mp-b ${['mp-a', 'mp-b'].every((id) => s4.kanbanCards.some((c) => c.id === id && !c.deleted_at)) ? '그대로' : '바뀜'}, 화면 ${leftTiles}장, 기록 없음 ${before.none} → ${after.none}`,
    how: '기록 없는 카드 지우기 → 확인 창 지우기, localStorage kanbanCards, /projects/mine 다시 열기',
    pass: !!s4.kanbanCards.find((c) => c.id === 'mp-orphan')?.deleted_at && ['mp-a', 'mp-b'].every((id) => s4.kanbanCards.some((c) => c.id === id && !c.deleted_at)) && leftTiles === 0 && after.none === '—',
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('myprojects: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
