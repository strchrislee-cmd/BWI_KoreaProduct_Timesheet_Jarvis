// 2026-11-30: a Daily Log row that is one of my Quick add items (same Project and Task, any of the presets
// 1Q–4Q) shows its Task as a chip in that item's colour, like the Quick add list — a repeated task is plain to
// see. Demo mode, made-up tasks. REPORT=1 writes docs/test-reports/<date>-quick-chip/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'quick-chip',
  title: 'Daily Log: Quick add 업무의 Task를 그 항목 색의 칩으로',
  suite: 'tests/e2e/quickchip.e2e.cjs',
  request:
    'Quick add로 배치한 업무는 Task에 같은 색을 입힌 카드처럼(Project · Type 칩처럼, 오른쪽 Quick add 목록처럼) 보여 주기. 반복 업무임을 분명히 알려 주는 느낌이 안정감을 줌. (결정) Project와 Task가 Quick add 항목과 같은 줄, 1Q~4Q 네 프리셋 모두와 비교.',
  criteria: [
    'Project와 Task가 Quick add 항목과 같은 줄은 Task가 칩으로 — 색은 Quick add 목록의 그 항목 색과 같음(Type은 상관없음).',
    '지금 쓰는 프리셋이 아니어도(2Q 등) 같으면 칩. 같지 않은 업무는 지금처럼 글자.',
    'Quick add 항목을 눌러 채운 줄은 바로 칩, Task를 다른 글로 고치면 글자로 돌아감.',
    '휴대폰 목록에서도 같은 칩.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, '1440×900 (휴대폰 390×844), 데모 모드, 가상의 업무 이름')
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const cell = (i, col) => page.locator(`[data-cell="${i}:${col}"]`)
  const chipIn = (i) => cell(i, 'task').getByTestId('quick-chip')
  const bg = (loc) => loc.evaluate((e) => getComputedStyle(e).backgroundColor)

  await page.goto(BASE + '/')
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key))
    const meet = s.projects.find((p) => p.system_key === 'meeting').id
    const gen = s.projects.find((p) => p.system_key === 'general').id
    const now = new Date().toISOString()
    const tpl = (id, project, description, color, n) => ({ id, user_id: 'demo-admin', kind: 'work', group_project_id: project, label: '', description, work_type_id: null, sort_order: n, color, created_at: now })
    s.templates = [tpl('q1', meet, 'INT | Daily_Scrum', '#2BB5C9', 1), tpl('q2', gen, '이메일 및 일반업무', '#E8736C', 2), tpl('q3', meet, '분기 리뷰', '#9065B0', 3)]
    const me = s.profiles.find((p) => p.id === 'demo-admin')
    me.preferences = { ...(me.preferences ?? {}), quickSlots: { active: 0, names: ['', '', '', ''], of: { q3: 1 } } } // 분기 리뷰 is in 2Q
    const slot = (i, project, description, type) => ({ user_id: 'demo-admin', work_date: '2026-11-16', slot_index: i, kind: 'work', group_project_id: project, label: '', description, details: '', focus: null, work_type_id: type })
    s.slots = [slot(18, meet, 'INT | Daily_Scrum', s.workTypes[0].id), slot(19, meet, 'INT | 제품 회의', s.workTypes[0].id), slot(20, gen, '이메일 및 일반업무', s.workTypes[1].id), slot(21, meet, '분기 리뷰', null), slot(22, gen, 'INT | Daily_Scrum', null)]
    localStorage.setItem(key, JSON.stringify(s))
  }, STORE)
  await page.goto(BASE + '/work?date=2026-11-16')
  await cell(18, 'task').waitFor()
  const listChip = page.getByTestId('templates-panel').getByTestId('template-row').first().locator('td:nth-child(2) button')
  const shown = {
    r18: await chipIn(18).count(),
    r19: await chipIn(19).count(),
    r20: await chipIn(20).count(),
    r21: await chipIn(21).count(),
    r22: await chipIn(22).count(),
    same: (await bg(chipIn(18))) === (await bg(listChip)),
  }
  const c1 = report.check({
    name: 'Quick add 업무는 Task가 그 항목 색의 칩 — 아닌 업무는 글자',
    expected: "09:00 'INT | Daily_Scrum' 칩(Quick add 목록과 같은 색), 10:00 '이메일 및 일반업무' 칩, 09:30 '제품 회의' 글자, 11:00 같은 Task라도 다른 Project면 글자",
    actual: `09:00 ${shown.r18} (색 같음 ${shown.same}), 10:00 ${shown.r20}, 09:30 ${shown.r19}, 11:00 ${shown.r22}`,
    how: 'quick-chip 수, 칩 배경색 === Quick add 목록 칩 배경색',
    pass: shown.r18 === 1 && shown.same && shown.r20 === 1 && shown.r19 === 0 && shown.r22 === 0,
  })
  await report.shot(page, { caption: 'Daily Log: Quick add 업무의 Task가 Quick add 목록과 같은 색의 칩', marks: [{ target: chipIn(18), n: c1, label: 'Quick add 업무' }, { target: listChip, n: c1, label: '같은 색' }] })
  report.check({ name: '다른 프리셋(2Q)의 항목도 칩', expected: "10:30 '분기 리뷰'(2Q 항목) 칩, 보라 계열", actual: `칩 ${shown.r21}, 배경 ${shown.r21 ? await bg(chipIn(21)) : '-'}`, how: 'quickSlots.of q3 = 1 (2Q), quick-chip 수', pass: shown.r21 === 1 })

  // apply a Quick add item to an empty row → a chip at once; change the Task → plain text again
  await cell(26, 'category').click()
  await listChip.click()
  await chipIn(26).waitFor()
  const applied = await chipIn(26).innerText()
  await cell(18, 'task').dblclick()
  await page.keyboard.press('Control+A')
  await page.keyboard.type('INT | 임시 회의')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  const edited = { chip: await chipIn(18).count(), text: (await cell(18, 'task').innerText()).trim() }
  report.check({
    name: 'Quick add를 눌러 채운 줄은 바로 칩, Task를 고치면 글자',
    expected: "13:00 'INT | Daily_Scrum' 칩 · 09:00을 'INT | 임시 회의'로 고치면 칩 없음",
    actual: `13:00 '${applied}' · 09:00 칩 ${edited.chip}, '${edited.text}'`,
    how: '13:00 선택 → Quick add 1번 누름, 09:00 Task 더블클릭 → 새 글 → Enter',
    pass: applied === 'INT | Daily_Scrum' && edited.chip === 0 && edited.text === 'INT | 임시 회의',
  })

  // phone list
  const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, storageState: await ctx.storageState() })
  const phone = await phoneCtx.newPage()
  await phone.goto(BASE + '/work?date=2026-11-16')
  const item = phone.locator('[role="listitem"][data-slot="20"]')
  await item.waitFor()
  const phoneChip = await item.getByTestId('quick-chip').count()
  const c4 = report.check({ name: '휴대폰 목록에서도 같은 칩', expected: "10:00 줄의 '이메일 및 일반업무'가 칩", actual: `칩 ${phoneChip}개`, how: 'listitem data-slot=20 안의 quick-chip', pass: phoneChip === 1 })
  await item.evaluate((e) => e.scrollIntoView({ block: 'center' })) // not under the bottom tab bar
  await phone.waitForTimeout(300)
  await report.shot(phone, { caption: '휴대폰: Quick add 업무의 Task 칩', marks: [{ target: item.getByTestId('quick-chip'), n: c4, label: 'Quick add 업무' }] })
  await phoneCtx.close()

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('quickchip: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
