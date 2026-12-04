// 2026-11-30: Project mapping by organisation (0020). Anyone adds a project and is asked who it is for
// (적용범위: 나만 · 하위 조직 · 전체 — 전체 admins and L3s); a lower level asks the person directly above to
// open it (one step at a time); the people above open their organisation's projects; only admins and L3s
// delete (= hide, restorable), and every deletion is kept in a history. Demo mode with the demo team:
// 한서윤 (L3) ← Demo User (level switched per step) ← 윤도현, 서지아 (L1), 오하린 (L2) ← 강민호 (L1).
// REPORT=1 writes docs/test-reports/<date>-project-scope/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'project-scope',
  title: 'Project mapping 적용범위 (나만 · 하위 조직 · 전체) · 공개 요청 · 삭제는 admin·L3 · 삭제 이력',
  suite: 'tests/e2e/scope.e2e.cjs',
  request:
    'admin 계정으로 mapping을 추가했는데 하위 조직에 반영이 안 됨. level별로 project mapping을 추가하면 하위 조직에 반영할지 물어보고, 적용범위 컬럼을 선택할 수 있게. 하위 레벨도 상위 레벨에 공개 요청, 상위 레벨도 하위 레벨에 공개 — 필요하면 누구든 프로젝트 생성. 삭제는 admin과 L3만, 삭제 이력을 남김. (결정) 나만 / 하위 조직 / 전체, 직속 상위자가 한 단계씩 승인, L3는 자기 조직 것만(전체는 admin), 삭제 = 숨김 + 되돌리기, 이력은 admin·L3.',
  criteria: [
    '누구나 프로젝트를 추가하고, 추가할 때 "하위 조직에도 반영할까요?"로 적용범위를 고름: 나만 · 하위 조직(나와 Org Chart에서 내 아래) · 전체(admin·L3만).',
    'Mapping에 적용범위 열: 나만 · 이름 / 하위 조직 · 이름 / 전체. 주인과 그 위 사람(admin)은 칸에서 바로 바꿈 — 위 사람이 고르면 그 사람의 조직으로 넓어짐.',
    '공개 요청: 하위 레벨이 직속 상위자에게 요청 → 상위자에게 "공개 요청" 줄 → 내 조직에 공개(하위 조직 · 상위자) / 전체(admin·L3) / 거절.',
    'Daily Log 드롭다운에는 내 적용범위 안의 프로젝트만. 내 아래 사람의 나만 프로젝트는 Mapping에서 보이지만(번호 없음) 드롭다운에는 없음.',
    '삭제는 admin과 L3만(L3: 자기 조직 것, 전체 프로젝트: admin). 삭제 = 숨김(기록 그대로, 되돌리기) · 삭제 이력에 언제 · 누가 · 무엇 · 범위 · 되돌림.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  report.env(`Chromium ${browser.version()}`, '1440×1000, 데모 모드, 데모 팀원(가상 이름), 단계마다 데모 레벨 바꿈')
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
  const scopeOf = async (name) => (await row(name).getByTestId('scope-cell').innerText()).replace(/\s+/g, ' ').trim()
  const selectedScope = (name) => row(name).getByLabel(`Scope of ${name}`).evaluate((s) => s.options[s.selectedIndex].text)
  const addProject = async (name, scopeLabel) => {
    await page.getByLabel('New project name').fill(name)
    await page.getByRole('button', { name: '추가', exact: true }).first().click()
    const dlg = page.getByRole('dialog', { name: '하위 조직에도 반영할까요?' })
    await dlg.waitFor()
    if (scopeLabel) await dlg.getByRole('radio', { name: new RegExp(`^${scopeLabel}`) }).check()
    return dlg
  }
  const dropdown = async () => {
    await page.goto(BASE + '/work?date=2026-11-30')
    await page.locator('[data-cell="17:category"]').click()
    await page.keyboard.press('Enter')
    const opts = (await page.getByRole('listbox').getByRole('option').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
    await page.keyboard.press('Escape')
    return opts
  }

  // ── the demo team, as admin ──
  await page.goto(BASE + '/team/org?date=2026-11-30')
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.getByRole('button', { name: '데모 팀원 만들기' }).waitFor({ state: 'detached' })
  await page.goto(BASE + '/projects/mapping?date=2026-11-30')
  await row('설계 체크리스트').waitFor()
  const before = { leave: await selectedScope('00.Timelog--Leave(휴가 및 휴무)'), checklist: await selectedScope('설계 체크리스트') }
  report.check({
    name: '적용범위 열: 전에 있던 프로젝트는 전체, 팀원의 나만 프로젝트는 "나만 · 이름"',
    expected: "기존 항목 '전체', 윤도현이 만든 '설계 체크리스트'는 '나만 · 윤도현'(admin은 모두 읽음)",
    actual: `기존 '${before.leave}', 설계 체크리스트 '${before.checklist}'`,
    how: 'project-row의 적용범위 선택 칸 (admin은 모두 바꿀 수 있음)',
    pass: before.leave === '전체' && before.checklist === '나만 · 윤도현',
  })
  const dlgAdmin = await addProject('고객 대응 공통')
  const adminChoices = (await dlgAdmin.getByRole('radio').evaluateAll((rs) => rs.map((r) => r.closest('label').innerText.split('\n')[0]))).join(' / ')
  const adminDefault = await dlgAdmin.getByRole('radio', { checked: true }).evaluate((r) => r.closest('label').innerText.split('\n')[0])
  const c2 = report.check({
    name: '추가하면 "하위 조직에도 반영할까요?" — admin은 전체가 기본',
    expected: "선택지 '나만 / 하위 조직 / 전체', 기본 '전체'",
    actual: `선택지 '${adminChoices}', 기본 '${adminDefault}'`,
    how: '프로젝트 이름 → 추가 → 적용범위 대화상자',
    pass: adminChoices === '나만 / 하위 조직 / 전체' && adminDefault === '전체',
  })
  await report.shot(page, { caption: 'admin이 프로젝트를 추가할 때: 하위 조직에도 반영할까요? (나만 · 하위 조직 · 전체)', marks: [{ target: dlgAdmin, n: c2, label: '적용범위 묻기' }] })
  await dlgAdmin.getByRole('button', { name: '추가' }).click()
  await row('고객 대응 공통').waitFor()
  report.check({ name: 'admin이 전체로 추가', expected: "'고객 대응 공통' 적용범위 전체", actual: await selectedScope('고객 대응 공통'), how: 'scope 선택 칸', pass: (await selectedScope('고객 대응 공통')) === '전체' })

  // ── L1: adds a 나만 project, asks the person above ──
  await setLevel('l1')
  await row('설계 체크리스트').waitFor()
  const dlgL1 = await addProject('내 메모 업무', '나만')
  const l1Choices = (await dlgL1.getByRole('radio').evaluateAll((rs) => rs.map((r) => r.closest('label').innerText.split('\n')[0]))).join(' / ')
  await dlgL1.getByRole('button', { name: '추가' }).click()
  await row('내 메모 업무').waitFor()
  const l1Scope = await selectedScope('내 메모 업무')
  report.check({
    name: 'L1도 프로젝트를 추가 — 나만 · 하위 조직만 고름 (전체는 admin·L3)',
    expected: "선택지 '나만 / 하위 조직', 추가 후 '나만'",
    actual: `선택지 '${l1Choices}', 추가 후 '${l1Scope}'`,
    how: '데모 레벨 L1 → 추가 → 적용범위 대화상자',
    pass: l1Choices === '나만 / 하위 조직' && l1Scope === '나만',
  })
  await row('내 메모 업무').getByRole('button', { name: 'Ask to share 내 메모 업무' }).click()
  await row('내 메모 업무').getByText('공개 요청 중').waitFor()
  const removeButtons = await page.getByRole('button', { name: /^Remove / }).count()
  const c5 = report.check({
    name: '공개 요청 → 직속 상위자에게, L1에게는 삭제 버튼이 없음',
    expected: "'공개 요청 중 · 한서윤'(데모 사용자의 상위자), 삭제 버튼 0개",
    actual: `'${(await scopeOf('내 메모 업무')).replace('나만 (나로) ', '')}', 삭제 버튼 ${removeButtons}개`,
    how: '공개 요청 버튼, Remove 버튼 수',
    pass: (await scopeOf('내 메모 업무')).includes('공개 요청 중 · 한서윤') && removeButtons === 0,
  })
  await row('내 메모 업무').scrollIntoViewIfNeeded()
  await report.shot(page, { caption: 'L1: 나만으로 추가한 프로젝트 · 공개 요청 중 (직속 상위자 한서윤에게)', marks: [{ target: row('내 메모 업무').getByTestId('scope-cell'), n: c5, label: '공개 요청 중' }] })
  const optsL1 = await dropdown()
  report.check({
    name: 'Daily Log 드롭다운: 내 것은 있고, 내 아래 사람의 나만 프로젝트는 없음',
    expected: "'내 메모 업무' 있음, 윤도현의 '설계 체크리스트' 없음 (Mapping에서는 보임)",
    actual: `내 메모 업무 ${optsL1.some((o) => o.includes('내 메모 업무'))}, 설계 체크리스트 ${optsL1.some((o) => o.includes('설계 체크리스트'))}`,
    how: 'Daily Log Project 칸 → Enter → listbox',
    pass: optsL1.some((o) => o.includes('내 메모 업무')) && !optsL1.some((o) => o.includes('설계 체크리스트')),
  })

  // ── L2: answers 윤도현's request ──
  await page.goto(BASE + '/projects/mapping?date=2026-11-30')
  await setLevel('l2')
  const banner = page.getByTestId('share-requests')
  await banner.waitFor()
  const bannerText = (await banner.innerText()).replace(/\s+/g, ' ')
  const c7 = report.check({
    name: '요청받은 사람에게 "공개 요청" 줄 (내 조직에 공개 · 거절)',
    expected: "'윤도현: ‘설계 체크리스트’을(를) 내 조직에 공개해 달라고 합니다', 버튼 내 조직에 공개 · 거절 (L2라 전체 없음)",
    actual: bannerText.slice(0, 90),
    how: 'share-requests 영역',
    pass: bannerText.includes('윤도현') && bannerText.includes('설계 체크리스트') && (await banner.getByRole('button', { name: '전체에 공개' }).count()) === 0,
  })
  await report.shot(page, { caption: 'L2: 아래 사람의 공개 요청 — 내 조직에 공개 / 거절', marks: [{ target: banner, n: c7, label: '공개 요청' }] })
  await banner.getByRole('button', { name: '내 조직에 공개' }).click()
  await page.getByRole('status').filter({ hasText: '내 조직(하위 조직)에 공개' }).waitFor()
  const opened = await selectedScope('설계 체크리스트')
  const optsL2 = await dropdown()
  report.check({
    name: '승인: 하위 조직 · 승인한 사람 → 그 조직의 드롭다운에 들어옴',
    expected: "'설계 체크리스트' 적용범위 '하위 조직', Daily Log 드롭다운에 있음",
    actual: `'${opened}', 드롭다운 ${optsL2.some((o) => o.includes('설계 체크리스트'))}`,
    how: '내 조직에 공개 → scope 칸, Daily Log listbox',
    pass: opened === '하위 조직' && optsL2.some((o) => o.includes('설계 체크리스트')),
  })

  // ── L3: opens to everyone, deletes in the organisation, history ──
  await page.goto(BASE + '/projects/mapping?date=2026-11-30')
  await setLevel('l3')
  await row('내 메모 업무').getByLabel('Scope of 내 메모 업무').selectOption('all')
  await page.getByRole('status').filter({ hasText: '적용범위 → 전체' }).waitFor()
  const allNow = await selectedScope('내 메모 업무').catch(async () => scopeOf('내 메모 업무'))
  report.check({ name: 'L3는 적용범위 칸에서 바로 전체로', expected: "'내 메모 업무' → 전체 (기다리던 공개 요청은 닫힘)", actual: `${allNow} · 요청 중 표시 ${await row('내 메모 업무').getByText('공개 요청 중').count()}`, how: 'Scope 선택 → 전체', pass: allNow.startsWith('전체') && (await row('내 메모 업무').getByText('공개 요청 중').count()) === 0 })
  const lockOnAll = await row('고객 대응 공통').getByLabel('삭제 불가').count()
  await row('시험 장비 점검표').getByRole('button', { name: 'Remove 시험 장비 점검표' }).click()
  const confirm = page.getByRole('dialog', { name: '프로젝트 삭제' })
  await confirm.waitFor()
  const confirmText = (await confirm.innerText()).replace(/\s+/g, ' ')
  await confirm.getByRole('button', { name: '삭제' }).click()
  await page.getByRole('status').filter({ hasText: '삭제 이력에 남습니다' }).waitFor()
  report.check({
    name: 'L3는 자기 조직 프로젝트를 삭제(숨김), 전체 프로젝트는 잠김',
    expected: "강민호의 '시험 장비 점검표' 삭제 확인(기록 그대로 · 삭제 이력 · 되돌리기) → 목록에서 사라짐, '고객 대응 공통'(전체)은 🔒",
    actual: `확인창 '${confirmText.slice(0, 40)}…', 행 ${await row('시험 장비 점검표').count()}개, 전체 프로젝트 잠김 ${lockOnAll}`,
    how: 'Remove → 프로젝트 삭제 대화상자 → 삭제',
    pass: confirmText.includes('삭제 이력') && (await row('시험 장비 점검표').count()) === 0 && lockOnAll === 1,
  })
  const history = page.getByTestId('deletion-history')
  await history.getByTestId('deletion-row').first().waitFor()
  await page.getByRole('button', { name: /숨긴 항목 보기/ }).click()
  await row('시험 장비 점검표').getByRole('button', { name: 'Restore 시험 장비 점검표' }).click()
  await page.getByRole('status').filter({ hasText: '되돌림' }).waitFor()
  const histRow = (await history.getByTestId('deletion-row').first().innerText()).replace(/\s+/g, ' ')
  const c11 = report.check({
    name: '삭제 이력: 언제 · 누가 · 프로젝트 · ID · 적용범위 · 되돌림',
    expected: "'… Demo User · 시험 장비 점검표 · PRJ… · 나만 · 강민호 · (되돌린 시각) · Demo User'",
    actual: histRow,
    how: 'deletion-history 첫 줄 (삭제 → 숨긴 항목 보기 → 되돌리기 뒤)',
    pass: /Demo User/.test(histRow) && histRow.includes('시험 장비 점검표') && histRow.includes('나만 · 강민호') && /\d{2}:\d{2} · Demo User$/.test(histRow),
  })
  await history.scrollIntoViewIfNeeded()
  await report.shot(page, { caption: 'L3: 삭제 이력 (누가 언제 지우고 되돌렸는지)', marks: [{ target: history, n: c11, label: '삭제 이력' }] })

  // ── L1 / L2 do not see the history ──
  await setLevel('l2')
  await row('설계 체크리스트').waitFor()
  report.check({ name: 'L1 · L2에게는 삭제 이력도 삭제 버튼도 없음', expected: '삭제 이력 0 · 삭제 버튼 0', actual: `삭제 이력 ${await page.getByTestId('deletion-history').count()} · 삭제 버튼 ${await page.getByRole('button', { name: /^Remove / }).count()}`, how: '데모 레벨 L2', pass: (await page.getByTestId('deletion-history').count()) === 0 && (await page.getByRole('button', { name: /^Remove / }).count()) === 0 })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('scope: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
