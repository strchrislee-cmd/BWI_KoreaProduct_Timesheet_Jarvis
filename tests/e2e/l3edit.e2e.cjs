// 2026-11-30: Project mapping — L3s edit like admins: the name, the ID code and the No of every project, the
// shared (전체) ones included, by double-clicking (0024). Deleting stays as before (전체: admins). L2 / L1 stay
// locked on 전체 projects. Demo mode (the demo level is switched per step).
// REPORT=1 writes docs/test-reports/<date>-l3-edit/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'
const TRAINING = '00.Timelog--Training & Self Development 교육 및 자기계발'
const RENAMED = '00.Timelog--Training 교육'

const report = createReport({
  id: 'l3-edit',
  title: 'Project mapping: L3도 더블클릭으로 이름 · ID 코드 · No 수정',
  suite: 'tests/e2e/l3edit.e2e.cjs',
  request:
    'Project Mapping에서 Admin과 L3만 추가할 수 있게 되어 있는데, 수정도 가능하게 — 더블클릭하면 수정. (결정) L3는 admin처럼 모든 프로젝트(전체 포함)의 이름 · ID 코드 · No를 고침. 삭제 규칙은 그대로.',
  criteria: [
    'L3: 전체 프로젝트의 이름을 더블클릭 → 고쳐서 저장.',
    'L3: ID 코드를 더블클릭 → 바꿈.',
    'L3: No를 더블클릭 → 번호를 바꾸면 같은 대분류 안에서 그 자리로 옮겨짐.',
    'L3: 안내 문구와 열 머리의 🔒가 바뀜(더블클릭 안내 보임). 전체 프로젝트 삭제는 여전히 잠김(admin).',
    'L2 · L1: 전체 프로젝트는 지금처럼 잠김(더블클릭하면 관리자 설정 안내, 편집 칸 없음).',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  report.env(`Chromium ${browser.version()}`, '1440×1000, 데모 모드, 단계마다 데모 레벨 바꿈')
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const setLevel = async (role) => {
    await page.evaluate(
      ([key, r]) => {
        const s = JSON.parse(localStorage.getItem(key))
        s.profiles.find((p) => p.id === 'demo-admin').role = r
        localStorage.setItem(key, JSON.stringify(s))
      },
      [STORE, role],
    )
    await page.reload()
  }
  const row = (name) => page.locator(`[data-testid=project-row][data-name="${name}"]`)
  const noOf = async (name) => (await row(name).locator('td').nth(1).innerText()).trim()

  await page.goto(BASE + '/projects/mapping?date=2026-11-30')
  await row(TRAINING).waitFor()
  await setLevel('l3')
  await row(TRAINING).waitFor()

  // ── L3: the page says so ──
  const hint = await page.getByText('No를 바꾸면 같은 대분류 안에서 그 자리로 옮겨집니다').count()
  const note = (await page.getByTestId('admin-lock-note').innerText()).replace(/\s+/g, ' ')
  const headLock = await page.locator('thead').getByLabel('관리자 설정').count()
  report.check({
    name: 'L3: 더블클릭 안내가 보이고 열 머리 🔒가 없음',
    expected: "'No와 이름은 더블클릭해서 고칠 수 있습니다' 안내, 잠금 안내에 'L3는 모든 프로젝트(전체 포함)의 이름 · ID 코드 · No', 머리 🔒 0",
    actual: `안내 ${hint}, 잠금 안내 '${note.slice(0, 60)}…', 머리 🔒 ${headLock}`,
    how: '데모 레벨 L3 → Project mapping',
    pass: hint === 1 && note.includes('L3는 모든 프로젝트(전체 포함)의 이름 · ID 코드 · No') && headLock === 0,
  })

  // ── L3 renames a shared (전체) project ──
  await row(TRAINING).getByText(TRAINING, { exact: true }).dblclick()
  await page.getByLabel('Project name', { exact: true }).fill(RENAMED)
  await page.keyboard.press('Enter')
  await row(RENAMED).waitFor()
  const c1 = report.check({
    name: 'L3가 전체 프로젝트 이름을 더블클릭해서 고침',
    expected: `'${TRAINING}' → '${RENAMED}'`,
    actual: `새 이름 행 ${await row(RENAMED).count()}개, 옛 이름 행 ${await row(TRAINING).count()}개`,
    how: '이름 더블클릭 → Project name 입력 → Enter',
    pass: (await row(RENAMED).count()) === 1 && (await row(TRAINING).count()) === 0,
  })

  // ── the ID code ──
  await row(RENAMED).locator('td[title^="더블클릭해서 ID 코드"]').dblclick()
  const codeBox = page.getByLabel(`ID code of ${RENAMED}`)
  await codeBox.fill('TRNG')
  await page.keyboard.press('Enter')
  await row(RENAMED).getByText('TRNG', { exact: true }).waitFor()
  const c2 = report.check({ name: 'L3가 ID 코드를 바꿈', expected: "ID 코드 'TRNG'", actual: `TRNG 표시 ${await row(RENAMED).getByText('TRNG', { exact: true }).count()}`, how: 'ID 코드 더블클릭 → 입력 → Enter', pass: (await row(RENAMED).getByText('TRNG', { exact: true }).count()) === 1 })

  // ── the No ──
  const before = await noOf(RENAMED)
  await row(RENAMED).locator('td').nth(1).dblclick()
  await page.getByLabel(`No of ${RENAMED}`).fill('1')
  await page.keyboard.press('Enter')
  await page.getByRole('status').filter({ hasText: '→ No 1' }).waitFor()
  const after = await noOf(RENAMED)
  const firstRow = await page.locator('[data-testid=project-row]').first().getAttribute('data-name')
  const c3 = report.check({
    name: 'L3가 No를 더블클릭해서 바꿈 (같은 대분류 안에서 옮겨짐)',
    expected: `No ${before} → 1, 표의 첫 줄`,
    actual: `No ${before} → ${after}, 첫 줄 '${firstRow}'`,
    how: 'No 더블클릭 → 1 → Enter',
    pass: before !== '1' && after === '1' && firstRow === RENAMED,
  })
  const deleteLock = await row(RENAMED).getByLabel('삭제 불가').count()
  report.check({ name: 'L3: 전체 프로젝트 삭제는 여전히 잠김', expected: '삭제 불가 🔒 1 · Remove 버튼 0', actual: `🔒 ${deleteLock} · Remove ${await row(RENAMED).getByRole('button', { name: /^Remove / }).count()}`, how: '삭제 칸', pass: deleteLock === 1 && (await row(RENAMED).getByRole('button', { name: /^Remove / }).count()) === 0 })
  await row(RENAMED).scrollIntoViewIfNeeded()
  await report.shot(page, {
    caption: 'L3: 전체 프로젝트의 이름 · ID 코드 · No를 더블클릭으로 고친 뒤 (삭제는 잠김)',
    marks: [
      { target: row(RENAMED).locator('td').nth(2), n: c1, label: '이름' },
      { target: row(RENAMED).getByText('TRNG', { exact: true }), n: c2, label: 'ID 코드' },
      { target: row(RENAMED).locator('td').nth(1), n: c3, label: 'No' },
    ],
  })

  // ── L2 / L1: still locked on 전체 ──
  for (const level of ['l2', 'l1']) {
    await setLevel(level)
    await row(RENAMED).waitFor()
    await row(RENAMED).getByText(RENAMED).first().dblclick() // (now with the sheet name under it)
    await page.getByRole('status').filter({ hasText: '관리자 설정이라 수정할 수 없습니다' }).waitFor()
    const nameBox = await page.getByLabel('Project name', { exact: true }).count()
    await row(RENAMED).locator('td').nth(1).dblclick()
    const noBox = await page.getByLabel(`No of ${RENAMED}`).count()
    const lock = await page.locator('thead').getByLabel('관리자 설정').count()
    report.check({
      name: `${level.toUpperCase()}: 전체 프로젝트는 지금처럼 잠김`,
      expected: '더블클릭 → 관리자 설정 안내, 이름 · No 편집 칸 0, 머리 🔒 1',
      actual: `이름 칸 ${nameBox} · No 칸 ${noBox} · 머리 🔒 ${lock}`,
      how: `데모 레벨 ${level.toUpperCase()} → 이름 · No 더블클릭`,
      pass: nameBox === 0 && noBox === 0 && lock === 1,
    })
  }

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('l3edit: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
