// 2026-12-01: Daily Log — × at the right end of a saved row clears it (Ctrl+Z brings it back), and the Task list
// first offers my earlier Tasks of the same Project · Type (as I type), so the work stays on its card instead
// of a look-alike new one. Demo mode, made-up tasks. REPORT=1 writes docs/test-reports/<date>-row-tools/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'row-tools',
  title: 'Daily Log: 줄 지우기 × · Task 칸에 같은 Project · Type의 이전 Task',
  suite: 'tests/e2e/rowtools.e2e.cjs',
  request:
    '오른쪽 칸에 x 버튼 — 해당 줄 데이터를 삭제. Project와 Type이 같으면 Task에 글자를 타이핑했을 때 과거 Task를 선택할 수 있게 — 유사한 카드 생성을 막기. (결정) ×는 바로 지우고 Ctrl+Z로 되돌리기, 이전 Task는 내 것만.',
  criteria: [
    '저장된 줄의 오른쪽 칸에 ×(빈 줄은 지금처럼 ↵). 누르면 그 줄이 비고 "Ctrl+Z로 되돌리기" 안내, Ctrl+Z로 다시 그대로.',
    'Project · Type을 고른 줄의 Task 칸에 글자를 치면 목록 맨 위 "이전 Task (같은 Project · Type)"에 내 이전 Task(글자 포함, 최근 순). 다른 Type의 Task는 없음.',
    '이전 Task를 고르면 그 이름이 들어가고 새 카드가 생기지 않음(그 업무의 카드는 하나).',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 금 10:40), 데모 모드(관리자), 가상의 업무 이름`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const cell = (i, col) => page.getByTestId('grid-scroll').locator(`[data-cell="${i}:${col}"]`)
  const press = async (locator) => {
    await page.mouse.move(700, 10)
    await locator.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(300)
    await locator.click()
  }
  const paste = async (i, col, text) => {
    await press(cell(i, col))
    await page.evaluate((t) => navigator.clipboard.writeText(t), text)
    await page.keyboard.press('Control+V')
    await page.waitForTimeout(800)
  }
  const slotAt = async (i) => (await state()).slots.find((x) => x.user_id === 'demo-admin' && x.work_date === DAY && x.slot_index === i)

  await page.clock.setFixedTime(new Date(`${DAY}T10:40:00`))
  await page.goto(BASE + `/work?date=${DAY}`)
  await page.getByTestId('grid-scroll').waitFor()
  const s0 = await state()
  const meeting = s0.projects.find((p) => p.system_key === 'meeting')
  const typeId = (name) => s0.workTypes.find((w) => w.name === name).id
  // my earlier Tasks: two of 회의 · 개발-신규 (one more recent), one of another Type
  await page.evaluate(
    ([key, m, dev, int]) => {
      const s = JSON.parse(localStorage.getItem(key))
      const add = (id, t, d, at) => s.kanbanCards.push({ id, user_id: 'demo-admin', group_project_id: m, label: '', work_type_id: t, description: d, status: 'wait', sort_order: 80, created_at: at, updated_at: at, done_at: null, task_no: 980 + s.kanbanCards.length })
      add('pt-1', dev, '주간 보고 준비', '2026-11-20T01:00:00.000Z')
      add('pt-2', dev, '고객 회의 준비', '2026-11-25T01:00:00.000Z')
      add('pt-3', int, '다른 Type 준비', '2026-11-26T01:00:00.000Z')
      localStorage.setItem(key, JSON.stringify(s))
    },
    [STORE, meeting.id, typeId('개발-신규'), typeId('회의-INT')],
  )
  await page.reload()
  await page.getByTestId('grid-scroll').waitFor()
  const used = new Set((await state()).slots.filter((x) => x.user_id === 'demo-admin' && x.work_date === DAY).map((x) => x.slot_index))
  const row = [17, 18, 19, 20, 21, 22, 23, 28, 29, 30].find((i) => !used.has(i))

  // ── 1. Task suggestions of the same Project · Type ──
  await paste(row, 'category', '회의')
  await paste(row, 'mid', '개발-신규')
  await press(cell(row, 'task'))
  await page.keyboard.type('준비')
  await page.waitForTimeout(400)
  const listbox = page.getByRole('listbox')
  const opts = (await listbox.getByRole('option').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
  const header = await listbox.getByText('이전 Task (같은 Project · Type)').count()
  const c1 = report.check({
    name: 'Project · Type을 고른 줄의 Task 칸에 "준비"를 치면, 같은 Project · Type의 내 이전 Task가 목록 맨 위에(최근 순)',
    expected: "'이전 Task (같은 Project · Type)' 묶음, 처음 두 옵션 [고객 회의 준비, 주간 보고 준비], '다른 Type 준비'는 없음",
    actual: `묶음 ${header}개, 옵션 [${opts.join(' / ')}]`,
    how: 'Daily Log 빈 줄에 Project 회의 · Type 개발-신규 붙여넣기 → Task 칸에 "준비" 입력, role=listbox 옵션',
    pass: header === 1 && opts[0] === '고객 회의 준비' && opts[1] === '주간 보고 준비' && !opts.some((t) => t.includes('다른 Type 준비')),
  })
  await report.shot(page, { caption: 'Task 칸: 같은 Project · Type의 이전 Task가 맨 위에', marks: [{ target: listbox, n: c1, label: '이전 Task' }] })
  await listbox.getByRole('option', { name: '주간 보고 준비' }).dispatchEvent('mousedown')
  await page.waitForTimeout(1000)
  const picked = await slotAt(row)
  const sameKey = (await state()).kanbanCards.filter((c) => c.user_id === 'demo-admin' && c.group_project_id === meeting.id && c.work_type_id === typeId('개발-신규') && c.description === '주간 보고 준비')
  report.check({
    name: '이전 Task를 고르면 그 이름이 들어가고, 그 업무의 카드는 그대로 하나(새 카드 없음)',
    expected: "줄의 Task '주간 보고 준비', 그 업무의 카드 1개(pt-1)",
    actual: `Task '${picked?.description}', 카드 ${sameKey.length}개 [${sameKey.map((c) => c.id).join(', ')}]`,
    how: '옵션 누르기, localStorage slots · kanbanCards',
    pass: picked?.description === '주간 보고 준비' && sameKey.length === 1 && sameKey[0].id === 'pt-1',
  })

  // ── 2. × clears the row; Ctrl+Z brings it back ──
  const time = `${String(Math.floor(row / 2)).padStart(2, '0')}:${row % 2 ? '30' : '00'}`
  const clear = page.getByRole('button', { name: `Clear ${time}` })
  const emptyRowHasClear = await page.getByTestId('grid-scroll').locator('[data-row-clear]').count()
  await press(clear)
  await page.waitForTimeout(700)
  const afterClear = await slotAt(row)
  const status = await page.getByText(`${time} 줄을 지웠습니다 · Ctrl+Z로 되돌리기`).count()
  const c3 = report.check({
    name: '저장된 줄 오른쪽 × → 그 줄이 비고 "Ctrl+Z로 되돌리기" 안내',
    expected: `${time} 줄의 × 누름 → 저장된 칸 없음, 안내 1개`,
    actual: `× ${emptyRowHasClear}개(저장된 줄마다), 지운 뒤 칸 ${afterClear ? '남음' : '없음'}, 안내 ${status}개`,
    how: `button "Clear ${time}" 누르기, localStorage slots, 상태 글자`,
    pass: !afterClear && status === 1 && emptyRowHasClear >= 1,
  })
  await page.keyboard.press('Control+Z')
  await page.waitForTimeout(800)
  const back = await slotAt(row)
  report.check({
    name: 'Ctrl+Z → 지운 줄이 그대로 돌아옴',
    expected: "Project 회의 · Type 개발-신규 · Task '주간 보고 준비'",
    actual: `${back ? `${back.group_project_id === meeting.id ? '회의' : back.group_project_id} · ${back.work_type_id === typeId('개발-신규') ? '개발-신규' : back.work_type_id} · '${back.description}'` : '없음'}`,
    how: 'Ctrl+Z, localStorage slots',
    pass: !!back && back.group_project_id === meeting.id && back.work_type_id === typeId('개발-신규') && back.description === '주간 보고 준비',
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '저장된 줄 오른쪽 끝의 ×(빈 줄은 ↵)', marks: [{ target: page.getByRole('button', { name: `Clear ${time}` }), n: c3, label: '×' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('rowtools: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
