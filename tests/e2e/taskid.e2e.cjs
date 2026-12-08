// 2026-11-29: Task names can be changed (card detail: double-click; Home 업무 기록: … → card detail),
// the Daily Log changes with them and a name that exists merges; Task ID = project code + number within
// the project (admins change the code in Mapping). Demo mode. REPORT=1 writes docs/test-reports/<date>-task-rename/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'task-rename',
  title: 'Task 이름 고치기 · 합치기 · Task ID(프로젝트 코드 + 번호) · 조직도 직책',
  suite: 'tests/e2e/taskid.e2e.cjs',
  request:
    'Home 업무 기록 오른쪽에 … 을 만들거나 클릭했을 때 내용을 고칠 수 있게. Task 없이 적었더니 (내용 없음)으로 들어감. Daily Kanban에서도 … 을 눌렀을 때 (내용 없음)을 더블클릭해서 고치거나 글상자처럼. T-xxxx 대신 Project 앞글자를 따서 번호를 붙이면? (결정) Daily Log 기록도 같이 바꿈, 같은 이름이 있으면 합치기, Home은 … → 카드 상세, Task ID는 프로젝트 코드 + 프로젝트별 번호(관리자가 매핑에서 코드 변경). (추가) 조직도에 팀만 쓰게 되어 있는데 Role도 — 결정: 직책 · 역할(자유 글). (추가) 프로젝트 허브의 진행 카드 → 카드 이력, 카드 옆 … → 카드 상세, 거기서 Done으로 완료 등. (추가) admin이 users의 이름과 id(Engineer code)를 바꿀 수 있게.',
  criteria: [
    '카드 상세에서 Task 이름(제목 · Task ID 옆)을 더블클릭하면 글상자, Enter로 저장. 그 Task로 적은 내 Daily Log 칸도 같이 바뀜.',
    '같은 Project · Type에 이미 있는 이름으로 바꾸면 두 Task가 하나로(기록 · 이동 기록이 남은 Task로).',
    'Home 업무 기록 줄의 … → 같은 카드 상세, 거기서 고치면 위젯에도 반영.',
    'Task ID는 프로젝트 코드 + 프로젝트 안 번호(예: MTG-0002). 관리자가 매핑의 ID 코드를 더블클릭해서 바꾸면 Task ID도 바뀜, 겹치는 코드는 거절.',
    '조직도: 관리자가 팀 옆 직책 칸에 적으면 저장되고 새로 고쳐도 남음.',
    '프로젝트 페이지: 제목 "카드 이력", 카드 옆 … → 카드 상세, 내 카드는 거기서 → Done 등으로 옮김(이동 기록 물음 그대로).',
    '관리 → Users: 관리자가 이름과 Engineer code를 칸에서 바로 고침(Enter · 칸을 떠나면 저장, 이름은 비울 수 없음).',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 10:40), 데모 모드(관리자)`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const cell = (i, col) => page.getByTestId('grid-scroll').locator(`[data-cell="${i}:${col}"]`)
  const paste = async (i, tsv) => {
    await cell(i, 'category').click()
    await page.evaluate((t) => navigator.clipboard.writeText(t), tsv)
    await page.keyboard.press('Control+V')
    await page.waitForTimeout(600)
  }
  const chips = () => page.getByTestId('detail-task-id').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()))
  const mine = (s, meetingId) => s.kanbanCards.filter((c) => c.user_id === 'demo-admin' && c.group_project_id === meetingId)
  const descAt = (s, i) => s.slots.find((x) => x.user_id === 'demo-admin' && x.work_date === DAY && x.slot_index === i)?.description
  const openDetail = async (title) => {
    await page.locator(`[data-testid="kanban-card"][data-title="${title}"]`).first().getByRole('button', { name: /^Options for/ }).click()
    await page.getByRole('menu', { name: 'Card menu' }).getByRole('menuitem', { name: '상세 보기' }).click()
    await page.getByTestId('card-detail').waitFor()
  }
  const rename = async (locator, text) => {
    await locator.dblclick()
    const box = page.getByRole('textbox', { name: /^Rename/ })
    await box.fill(text)
    await box.press('Enter')
    await page.waitForTimeout(700)
  }

  await page.clock.setFixedTime(new Date(`${DAY}T10:40:00`))
  // 회의 with no Task (09:00–10:00), then 회의 · 발표자료 작성 (10:00–11:00, Doing now)
  await page.goto(BASE + `/work?date=${DAY}`)
  await paste(18, '회의\n회의')
  await paste(20, '회의\t발표자료 작성\n회의\t발표자료 작성')
  await page.goto(BASE + `/work/kanban?date=${DAY}`)
  await page.getByTestId('kanban-board').waitFor()
  await page.waitForTimeout(500)
  const s0 = await state()
  const meeting = s0.projects.find((p) => p.system_key === 'meeting')

  // ── 1. Task ID = project code + number (a card per Task since 2026-12-08: one Task ID on each) ──
  const closeDetail = async () => {
    await page.getByRole('dialog', { name: '카드 상세' }).getByRole('button', { name: 'Close' }).click()
    await page.waitForTimeout(200)
  }
  // the (내용 없음) card waits in Paused since 10:00: shown with 지난 카드도 보기
  const earlier = page.getByRole('switch', { name: 'Show earlier cards' })
  if ((await earlier.getAttribute('aria-checked')) !== 'true') await earlier.click()
  await page.waitForTimeout(200)
  await openDetail('발표자료 작성')
  const before = await chips()
  await closeDetail()
  await openDetail('(내용 없음)')
  const emptyIds = await chips()
  const c1 = report.check({
    name: 'Task ID = 프로젝트 코드 + 프로젝트 안 번호',
    expected: "회의의 두 Task가 카드 두 장, 각 카드에 Task ID 하나: 'MTG-0001 (내용 없음)', 'MTG-0002 발표자료 작성'처럼 (회의 코드 MTG, 번호는 서로 다름)",
    actual: `코드 ${meeting.id_code}, [${emptyIds.join(' / ')}] · [${before.join(' / ')}]`,
    how: 'localStorage projects.id_code, 카드 상세 detail-task-id 글자',
    pass:
      meeting.id_code === 'MTG' &&
      emptyIds.length === 1 &&
      before.length === 1 &&
      /^MTG-\d{4} \(내용 없음\)$/.test(emptyIds[0]) &&
      /^MTG-\d{4} 발표자료 작성$/.test(before[0]) &&
      emptyIds[0].slice(0, 8) !== before[0].slice(0, 8),
  })

  // ── 2. rename (내용 없음) — the Daily Log too; the detail follows the renamed card ──
  await rename(page.getByTestId('detail-task-id').filter({ hasText: '(내용 없음)' }), '노바 회의')
  const s1 = await state()
  const after1 = await chips()
  const c2 = report.check({
    name: '카드 상세: (내용 없음)을 더블클릭해서 고치면 Daily Log 칸도 같이',
    expected: "Task ID 옆 '(내용 없음)' → '노바 회의' (같은 번호, 상세 창은 열린 채 고친 카드), 09:00 · 09:30 칸의 Task도 '노바 회의', 10:00 칸은 그대로",
    actual: `[${after1.join(' / ')}], 09:00 '${descAt(s1, 18)}', 09:30 '${descAt(s1, 19)}', 10:00 '${descAt(s1, 20)}'`,
    how: 'detail-task-id 더블클릭 → Rename 글상자 → Enter, localStorage slots',
    pass: after1.length === 1 && after1[0] === `${emptyIds[0].slice(0, 8)} 노바 회의` && descAt(s1, 18) === '노바 회의' && descAt(s1, 19) === '노바 회의' && descAt(s1, 20) === '발표자료 작성',
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '카드 상세: Task ID 옆 이름을 더블클릭해서 고침 ((내용 없음) → 노바 회의)', marks: [{ target: page.getByTestId('detail-task-ids'), n: c2, label: 'Task 이름 고치기' }, { target: page.getByTestId('detail-history'), n: c2, label: '기록도 같이' }] })

  // ── 3. a name that exists merges ──
  await rename(page.getByTestId('detail-task-id').filter({ hasText: '노바 회의' }), '발표자료 작성')
  const s2 = await state()
  const after2 = await chips()
  report.check({
    name: '같은 이름으로 바꾸면 하나로 합침',
    expected: "'노바 회의' → '발표자료 작성': 두 카드가 한 장, Task 한 개만 남고(Doing), 상세 창은 합친 카드, 09:00–11:00 네 칸 모두 '발표자료 작성'",
    actual: `[${after2.join(' / ')}], 회의 Task 행 ${mine(s2, meeting.id).length}개(${mine(s2, meeting.id).map((c) => c.status).join(',')}), 칸 [${[18, 19, 20, 21].map((i) => descAt(s2, i)).join(', ')}]`,
    how: 'Rename → 이미 있는 이름, localStorage kanbanCards · slots',
    pass: after2.length === 1 && after2[0].endsWith('발표자료 작성') && mine(s2, meeting.id).length === 1 && mine(s2, meeting.id)[0].status === 'doing' && [18, 19, 20, 21].every((i) => descAt(s2, i) === '발표자료 작성'),
  })
  await page.keyboard.press('Escape')

  // ── 4. Home 업무 기록: … → card detail, rename from there ──
  await page.goto(BASE + '/')
  await page.getByTestId('work-record').first().waitFor()
  await page.getByRole('button', { name: 'More for 발표자료 작성' }).click()
  await page.getByTestId('card-detail').waitFor()
  await page.mouse.move(700, 10)
  const c4 = report.check({ name: 'Home 업무 기록 줄의 … → 카드 상세', expected: "카드 상세 창, 제목 '발표자료 작성'", actual: `제목 '${await page.getByTestId('detail-title').innerText()}'`, how: 'More for … 버튼, card-detail · detail-title', pass: (await page.getByTestId('detail-title').innerText()) === '발표자료 작성' })
  await report.shot(page, { caption: 'Home 업무 기록 … → 카드 상세 (제목을 더블클릭해서 고침)', marks: [{ target: page.getByTestId('detail-title'), n: c4, label: '더블클릭' }] })
  await rename(page.getByTestId('detail-title'), '노바 발표자료')
  await page.keyboard.press('Escape')
  await page.getByTestId('work-record').first().waitFor()
  await page.waitForTimeout(400)
  const s3 = await state()
  const homeRow = await page.getByTestId('work-record').first().getAttribute('data-title')
  report.check({
    name: 'Home에서 고친 이름이 카드 · Daily Log · 위젯에',
    expected: "제목 더블클릭 → '노바 발표자료': 카드 Task, 네 칸, 업무 기록 줄 모두 '노바 발표자료'",
    actual: `카드 '${mine(s3, meeting.id)[0]?.description}', 칸 [${[18, 19, 20, 21].map((i) => descAt(s3, i)).join(', ')}], 줄 '${homeRow}'`,
    how: 'detail-title 더블클릭 → Enter, localStorage, work-record data-title',
    pass: mine(s3, meeting.id)[0]?.description === '노바 발표자료' && [18, 19, 20, 21].every((i) => descAt(s3, i) === '노바 발표자료') && homeRow === '노바 발표자료',
  })

  // ── 5. admins change a project's ID code in Mapping ──
  await page.goto(BASE + `/projects/mapping?date=${DAY}`)
  const meetingRow = page.locator('tbody tr', { hasText: '회의(개발' }).first()
  await meetingRow.getByTestId('id-code').dblclick()
  await page.getByLabel(/^ID code of 회의/).fill('meet')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(500)
  const generalRow = page.locator('tbody tr', { hasText: '일반업무' }).first()
  await generalRow.getByTestId('id-code').dblclick()
  await page.getByLabel(/^ID code of 일반업무/).fill('MEET')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(500)
  const dupError = await page.getByText('이미 쓰는 코드입니다', { exact: false }).count()
  const s4 = await state()
  const codes = { meeting: s4.projects.find((p) => p.system_key === 'meeting').id_code, general: s4.projects.find((p) => p.system_key === 'general').id_code }
  await page.mouse.move(700, 10)
  const c6 = report.check({
    name: '매핑: 관리자가 ID 코드를 바꿈, 겹치면 거절',
    expected: "회의 'meet' 입력 → MEET(대문자로), 일반업무를 MEET로 → '이미 쓰는 코드입니다', 일반업무는 GEN 그대로",
    actual: `회의 ${codes.meeting}, 일반업무 ${codes.general}, 거절 안내 ${dupError ? '보임' : '없음'}`,
    how: 'id-code 더블클릭 → ID code of … 입력 → Enter, localStorage projects.id_code',
    pass: codes.meeting === 'MEET' && codes.general === 'GEN' && dupError > 0,
  })
  await report.shot(page, { caption: '매핑: ID 코드 칸(Task ID 앞부분), 관리자가 더블클릭해서 바꿈', marks: [{ target: meetingRow.getByTestId('id-code'), n: c6, label: 'MEET' }] })
  await page.goto(BASE + `/work/kanban?date=${DAY}`)
  await page.getByTestId('kanban-board').waitFor()
  await openDetail('노바 발표자료')
  const after5 = await chips()
  report.check({ name: '바꾼 코드가 Task ID에', expected: "'MEET-0002 노바 발표자료'처럼 MEET로 시작", actual: `[${after5.join(' / ')}]`, how: 'detail-task-id 글자', pass: after5.length === 1 && /^MEET-\d{4} 노바 발표자료$/.test(after5[0]) })

  // ── 6. Org Chart: 직책 next to the team ──
  await page.goto(BASE + `/team/org?date=${DAY}`)
  const title = page.getByLabel('Job title of Demo User')
  await title.fill('PM')
  await title.press('Enter')
  await page.waitForTimeout(500)
  await page.reload()
  await page.getByLabel('Job title of Demo User').waitFor()
  const savedTitle = (await state()).profiles.find((p) => p.id === 'demo-admin').job_title
  const shownTitle = await page.getByLabel('Job title of Demo User').inputValue()
  await page.mouse.move(700, 10)
  const c7 = report.check({ name: '조직도: 팀 옆 직책 (관리자가 적음)', expected: "직책 칸에 'PM' → 저장, 새로 고쳐도 'PM'", actual: `저장 '${savedTitle}', 화면 '${shownTitle}'`, how: 'Job title of Demo User 입력 → Enter, 새로 고침, localStorage profiles.job_title', pass: savedTitle === 'PM' && shownTitle === 'PM' })
  await report.shot(page, { caption: '조직도: 팀 옆에 직책 칸 (관리자만 적음, 모두에게 보임)', marks: [{ target: page.getByLabel('Job title of Demo User'), n: c7, label: '직책' }] })

  // ── 7. project page: 카드 이력, … → card detail, move to Done from there ──
  await page.goto(BASE + `/projects/${meeting.id}?date=${DAY}`)
  const projCard = page.locator('[data-testid="project-card"][data-title="노바 발표자료"]')
  await projCard.waitFor()
  const heading = await page.getByRole('heading', { name: '카드 이력' }).count()
  await projCard.getByRole('button', { name: /^Options for/ }).click()
  await page.getByTestId('card-detail').waitFor()
  await page.mouse.move(700, 10)
  const c8 = report.check({ name: '프로젝트 페이지: 카드 이력, 카드 옆 … → 카드 상세', expected: "제목 '카드 이력', … → 카드 상세 '노바 발표자료'(이동 버튼 있음)", actual: `제목 ${heading ? '카드 이력' : '없음'}, 상세 '${await page.getByTestId('detail-title').innerText()}', 이동 버튼 ${await page.getByRole('menu', { name: 'Card menu' }).getByRole('menuitem').count()}개`, how: "heading '카드 이력', Options for … → card-detail, Card menu", pass: heading === 1 && (await page.getByTestId('detail-title').innerText()) === '노바 발표자료' && (await page.getByRole('menu', { name: 'Card menu' }).getByRole('menuitem', { name: '→ Done', exact: true }).count()) === 1 })
  await report.shot(page, { caption: '프로젝트 페이지 카드 이력: … → 카드 상세 (내 카드는 옮기기 · 이름 고치기)', marks: [{ target: page.getByRole('menu', { name: 'Card menu' }), n: c8, label: '→ Done' }] })
  await page.getByRole('menu', { name: 'Card menu' }).getByRole('menuitem', { name: '→ Done', exact: true }).click()
  await page.getByTestId('move-note').waitFor()
  await page.getByRole('button', { name: '아니오' }).click()
  await page.waitForTimeout(600)
  const s5 = await state()
  const doneRow = mine(s5, meeting.id)[0]
  const liStatus = await projCard.getAttribute('data-status')
  report.check({ name: '프로젝트 페이지에서 Done으로 완료', expected: "→ Done → '아니오'(이유 없이): 카드 Done, 완료 시각, 이동 기록 1건 더, 카드 이력 줄도 Done", actual: `카드 ${doneRow?.status}, 완료 ${doneRow?.done_at ? '있음' : '없음'}, 이동 기록 ${s5.kanbanMoves.filter((m) => m.card_id === doneRow?.id && m.to_status === 'done').length}건, 줄 ${liStatus}`, how: 'Card menu → Done → move-note 아니오, localStorage kanbanCards · kanbanMoves, project-card data-status', pass: doneRow?.status === 'done' && !!doneRow?.done_at && s5.kanbanMoves.some((m) => m.card_id === doneRow?.id && m.to_status === 'done') && liStatus === 'done' })

  // ── 8. Admin → Users: name and Engineer code ──
  await page.goto(BASE + '/admin')
  const meEmail = (await state()).profiles.find((p) => p.id === 'demo-admin').email
  const nameBox = page.getByLabel(`Name of ${meEmail}`)
  await nameBox.fill('Demo Admin')
  await nameBox.press('Enter')
  await page.waitForTimeout(400)
  const codeBox = page.getByLabel(`Engineer code of ${meEmail}`)
  await codeBox.fill('DA')
  await codeBox.press('Enter')
  await page.waitForTimeout(400)
  await page.getByLabel(`Name of ${meEmail}`).fill('  ')
  await page.getByLabel(`Name of ${meEmail}`).press('Enter')
  await page.waitForTimeout(400)
  const s6 = await state()
  const meNow = s6.profiles.find((p) => p.id === 'demo-admin')
  const boxNow = await page.getByLabel(`Name of ${meEmail}`).inputValue()
  await page.mouse.move(700, 10)
  const c10 = report.check({ name: '관리 → Users: 이름 · Engineer code 고치기', expected: "이름 'Demo Admin', 코드 'DA'로 저장, 이름을 비우면 저장하지 않고 'Demo Admin'으로 돌아감", actual: `이름 '${meNow.name}', 코드 '${meNow.engineer_code}', 비운 뒤 칸 '${boxNow}'`, how: 'Name of / Engineer code of … 입력 → Enter, localStorage profiles', pass: meNow.name === 'Demo Admin' && meNow.engineer_code === 'DA' && boxNow === 'Demo Admin' })
  await report.shot(page, { caption: '관리 → Users: 이름과 Engineer code를 칸에서 바로 고침', marks: [{ target: page.getByLabel(`Name of ${meEmail}`), n: c10, label: '이름' }, { target: page.getByLabel(`Engineer code of ${meEmail}`), n: c10, label: '코드' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('taskid: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
