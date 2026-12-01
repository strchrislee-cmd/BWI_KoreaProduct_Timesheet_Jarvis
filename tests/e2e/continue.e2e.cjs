// 2026-12-01: (1) 30-min Log: a ↵ button at the right end of an empty row (like the + on the left) continues
// the half hour above — Project · Type · Task · Content — into that row and the empty rows between.
// (2) Project mapping: admins also delete (= hide, restorable, recorded) the built-in rows (기본 항목).
// Demo mode, made-up tasks. REPORT=1 writes docs/test-reports/<date>-continue-builtins/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'continue-builtins',
  title: '30-min Log ↵ 이어서 기록 · 관리자의 기본 항목 삭제',
  suite: 'tests/e2e/continue.e2e.cjs',
  request:
    '(1) 30-min Log 오른쪽 칸에 엔터 모양 버튼 — 누르면 이전 30분 내용이 그대로 이어지게, 왼쪽 Quick add(+)와 같은 형식으로. (2) admin 계정에서는 "기본 항목"도 삭제할 수 있게. (결정) 모든 기본 항목(휴가 포함), 삭제 = 숨김 + 되돌리기 + 삭제 이력, 수정은 지금처럼.',
  criteria: [
    '빈 줄(점심 아님)의 오른쪽 끝에 ↵ 버튼 — 왼쪽 + 버튼처럼 흐리게 보이다가 줄에 마우스를 올리면 진하게. 위에 적은 줄이 없으면 없음.',
    '↵를 누르면 바로 위에 적은 줄의 Project · Type · Task · Content가 그 줄에 그대로. 사이에 빈 줄이 있으면 그 줄들도 함께(점심은 그대로).',
    '현재 시각 표시가 ↵ 버튼을 가리지 않음.',
    'admin: 기본 항목 줄에도 삭제 버튼, 확인 창에 기본 항목 안내, 삭제하면 숨김 · 되돌리기 가능. L1에게는 지금처럼 "기본 항목".',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 11:40), 데모 모드, 가상의 업무 이름`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const grid = () => page.getByTestId('grid-scroll')
  const cell = (i, col) => grid().locator(`[data-cell="${i}:${col}"]`)
  const row = (i) => grid().locator(`[data-slot="${i}"]`)
  const cont = (i) => row(i).getByRole('button', { name: /^Continue / })
  const paste = async (i, tsv) => {
    await cell(i, 'category').click()
    await page.evaluate((t) => navigator.clipboard.writeText(t), tsv)
    await page.keyboard.press('Control+V')
    await page.waitForTimeout(600)
  }
  const texts = async (i) => Promise.all(['category', 'mid', 'task', 'details'].map(async (c) => (await cell(i, c).innerText()).trim()))
  const mine = (s, i) => s.slots.find((x) => x.user_id === 'demo-admin' && x.work_date === DAY && x.slot_index === i)

  await page.clock.setFixedTime(new Date(`${DAY}T11:40:00`))
  await page.goto(BASE + `/work?date=${DAY}`)
  // 09:00–09:30 회의, 11:00 회의 (10:00–10:30 and 11:30 left empty)
  await paste(18, '회의\t회의-INT\t주간 회의\t자료 공유\n회의\t회의-INT\t주간 회의\t자료 공유')
  await paste(22, '회의\t회의-INT\t고객 회의\t사양 확인')

  // ── 1. where the ↵ shows ──
  const shown = { r17: await cont(17).count(), r19: await cont(19).count(), r20: await cont(20).count(), r23: await cont(23).count(), lunch: await cont(24).count(), filled: await cont(22).count() }
  const c1 = report.check({
    name: '↵는 위에 적은 줄이 있는 빈 줄에만 (적은 줄 · 점심 · 첫 기록 위에는 없음)',
    expected: '20 · 23(11:30) 줄에 ↵, 17 · 19 · 22(적은 줄) · 24(점심)에는 없음',
    actual: JSON.stringify(shown),
    how: 'row[data-slot] 안의 Continue 버튼 수',
    pass: shown.r20 === 1 && shown.r23 === 1 && shown.r17 === 0 && shown.r19 === 0 && shown.filled === 0 && shown.lunch === 0,
  })
  await row(23).hover()
  const nowLabel = await row(23).getByTestId('now-line').locator('span').last().boundingBox()
  const btn = await cont(23).boundingBox()
  const overlap = nowLabel && btn && !(nowLabel.x + nowLabel.width <= btn.x || btn.x + btn.width <= nowLabel.x)
  const c2 = report.check({ name: '현재 시각 표시가 ↵ 버튼을 가리지 않음', expected: '겹치지 않음', actual: overlap ? '겹침' : '겹치지 않음', how: 'now-line 시각 표시와 ↵ 버튼의 가로 위치', pass: !overlap })
  await report.shot(page, { caption: '11:30(지금) 빈 줄 오른쪽 끝의 ↵ — 왼쪽 + 처럼 줄에 마우스를 올리면 진하게', marks: [{ target: cont(23), n: c1, label: '↵' }, { target: row(23).getByTestId('now-line').locator('span').last(), n: c2, label: '현재 시각' }] })

  // ── 2. ↵ on 11:30 continues 11:00 ──
  await cont(23).click()
  await page.waitForTimeout(700)
  const t23 = await texts(23)
  const s2 = await state()
  const c3 = report.check({
    name: '↵: 위 30분(11:00)의 Project · Type · Task · Content가 11:30에 그대로',
    expected: "11:30 = '회의… · 회의-INT · 고객 회의 · 사양 확인' (저장됨)",
    actual: `${t23.join(' · ')} · 저장 ${mine(s2, 23)?.description ?? '없음'}/${mine(s2, 23)?.details ?? ''}`,
    how: 'data-cell 글자 + localStorage slots',
    pass: t23[0].startsWith('회의') && t23[1] === '회의-INT' && t23[2] === '고객 회의' && t23[3] === '사양 확인' && mine(s2, 23)?.details === '사양 확인',
  })
  await report.shot(page, { caption: '↵를 누른 뒤: 11:30에 11:00 내용이 그대로', marks: [{ target: row(23), n: c3, label: '이어서 기록' }] })

  // ── 3. a gap: ↵ on 10:30 fills 10:00 and 10:30 from 09:30 ──
  await cont(21).click()
  await page.waitForTimeout(700)
  const s3 = await state()
  const filled = [20, 21].map((i) => mine(s3, i)?.description ?? '없음')
  report.check({
    name: '사이의 빈 줄도 함께: 10:30의 ↵ → 10:00 · 10:30 모두 09:30 내용',
    expected: "10:00 '주간 회의', 10:30 '주간 회의'",
    actual: `10:00 '${filled[0]}', 10:30 '${filled[1]}'`,
    how: 'localStorage slots 20 · 21',
    pass: filled[0] === '주간 회의' && filled[1] === '주간 회의',
  })

  // ── 4. built-in rows: admin deletes (hides) and restores ──
  await page.goto(BASE + '/projects/mapping?date=2026-11-27')
  const meetingName = (await state()).projects.find((p) => p.system_key === 'meeting').name
  const meetingRow = page.locator(`[data-testid=project-row][data-name="${meetingName}"]`)
  await meetingRow.waitFor()
  await meetingRow.getByRole('button', { name: `Remove ${meetingName}` }).click()
  const dlg = page.getByRole('dialog', { name: '프로젝트 삭제' })
  await dlg.waitFor()
  const note = (await dlg.getByTestId('builtin-delete-note').innerText()).replace(/\s+/g, ' ')
  const c4 = report.check({ name: 'admin: 기본 항목에도 삭제 버튼, 확인 창에 기본 항목 안내', expected: "'회의…' 줄 Remove 버튼 → 확인 창에 '기본 항목입니다…'", actual: note.slice(0, 50), how: 'Remove 버튼 · builtin-delete-note', pass: note.startsWith('기본 항목입니다') })
  await report.shot(page, { caption: 'admin이 기본 항목(회의) 삭제: 확인 창의 기본 항목 안내', marks: [{ target: dlg.getByTestId('builtin-delete-note'), n: c4, label: '기본 항목 안내' }] })
  await dlg.getByRole('button', { name: '삭제' }).click()
  await page.getByRole('status').filter({ hasText: '삭제 이력에 남습니다' }).waitFor()
  const hidden = (await state()).projects.find((p) => p.system_key === 'meeting').hidden
  await page.getByRole('button', { name: /숨긴 항목 보기/ }).click()
  await meetingRow.getByRole('button', { name: `Restore ${meetingName}` }).click()
  await page.getByRole('status').filter({ hasText: '되돌림' }).waitFor()
  const restored = !(await state()).projects.find((p) => p.system_key === 'meeting').hidden
  report.check({ name: '삭제하면 숨김, 되돌리기로 다시', expected: '숨김 true → 되돌린 뒤 false', actual: `숨김 ${hidden} → 되돌린 뒤 ${!restored}`, how: 'localStorage projects.hidden', pass: hidden === true && restored })

  // ── 5. L1 still sees 기본 항목 ──
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key))
    s.profiles.find((p) => p.id === 'demo-admin').role = 'l1'
    localStorage.setItem(key, JSON.stringify(s))
  }, STORE)
  await page.reload()
  await meetingRow.waitFor()
  report.check({ name: 'L1에게는 지금처럼 "기본 항목" (삭제 버튼 없음)', expected: "Remove 0개, '기본 항목' 표시", actual: `Remove ${await meetingRow.getByRole('button', { name: /^Remove / }).count()} · 표시 '${(await meetingRow.locator('td').last().innerText()).trim()}'`, how: '데모 레벨 L1', pass: (await meetingRow.getByRole('button', { name: /^Remove / }).count()) === 0 })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('continue: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
