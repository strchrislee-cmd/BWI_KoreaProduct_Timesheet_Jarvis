// 2026-11-29 (2단계 PM 기능): work requests (send, the popup, start now → current Doing on Hold, Task ID,
// budget vs actual, done), PM view, weekly report draft, Admin → Teams address. Demo mode (Teams is not
// sent, AI polish is off). REPORT=1 writes docs/test-reports/<date>-pm/ (see report.cjs).
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'pm',
  title: '2단계: 긴급 업무 요청 · Task ID · PM 보기 · 주간 보고 초안 · Teams 알림',
  suite: 'tests/e2e/pm.e2e.cjs',
  request:
    '2단계 PM 관리 기능: 업무 고유 번호(Task ID), 긴급 업무 요청(현재 업무 중단 → 우선순위와 예산 파악 → 일정 재배분 → 진행, 예산 대비 실제 투입 시간), Teams 알림, PM용 보기(팀 Doing · 부하), 주간 보고 초안 자동 작성. (결정) Task ID는 업무(Task)마다, 요청은 누구나 누구에게, Teams는 팀 채널 하나(Workflows 주소), 주간 보고는 자동 요약 + AI 다듬기.',
  criteria: [
    '요청 보내기: 받는 사람 · Project · Task · 이유 · 우선순위 · 마감 · 예산. 보낸 요청에 상태, Teams 결과 안내(데모는 보내지 않음).',
    '받은 사람: 앱 어디서나 팝업(지금 Doing인 일 함께). 지금 시작 → 하던 Doing은 Hold(이동 기록 "긴급 요청으로 중단"), 요청한 업무가 Doing, 업무에 Task ID.',
    '예산 대비 실제: Daily Log에 그 업무를 적으면 실제 시간이 늘어남. 완료로 표시.',
    'PM 보기: 볼 수 있는 사람마다 지금 · 이번 주 시간/목표 · 열린 요청(예산 · 실제) · 오래 머문 카드. 주간 보고 초안: 한 일 · 요청 받은 일(Task ID, 예산 · 실제).',
    '관리자 Teams 알림: 주소는 끝 6자리만 보임, 시험 메시지(데모는 보내지 않음).',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 10:40), 데모 모드(관리자) + 데모 팀원(가상 이름)`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const cell = (i, col) => page.getByTestId('grid-scroll').locator(`[data-cell="${i}:${col}"]`)
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const paste = async (i, tsv) => {
    await page.goto(BASE + `/work?date=${DAY}`)
    await cell(i, 'category').click()
    await page.evaluate((t) => navigator.clipboard.writeText(t), tsv)
    await page.keyboard.press('Control+V')
    await page.waitForTimeout(600)
  }

  await page.clock.setFixedTime(new Date(`${DAY}T10:40:00`))
  await page.goto(BASE + `/team?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  // what I am Doing now: 설계 검토 (09:00–10:30)
  await paste(18, '일반\t설계 검토\t도면\n일반\t설계 검토\t도면\n일반\t설계 검토\t도면')
  await page.goto(BASE + `/work/kanban?date=${DAY}`)
  await page.getByTestId('kanban-board').waitFor()
  const s0 = await state()
  const jia = s0.profiles.find((p) => p.name === '서지아')
  const meeting = s0.projects.find((p) => p.system_key === 'meeting')

  // ── send a request ──
  await page.goto(BASE + `/team/requests?date=${DAY}`)
  await page.getByLabel('Request to').selectOption(jia.id)
  await page.getByLabel('Request project').selectOption(meeting.id)
  await page.getByLabel('Request task').fill('고객 회의 자료')
  await page.getByLabel('Request reason').fill('내일 고객 방문')
  await page.getByLabel('Request priority').selectOption('high')
  await page.getByLabel('Request due').fill('2026-11-28')
  await page.getByLabel('Request budget').fill('3')
  await page.getByRole('button', { name: '요청 보내기' }).click()
  await page.getByTestId('request-note').waitFor()
  const sentNote = await page.getByTestId('request-note').innerText()
  const sent = await page.getByTestId('sent-request').first().innerText()
  const savedSent = (await state()).workRequests.find((r) => r.task === '고객 회의 자료')
  const c1 = report.check({
    name: '업무 요청 보내기: 받는 사람 · Project · Task · 이유 · 우선순위 · 마감 · 예산, Teams 결과 안내',
    expected: "저장: 서지아에게 '고객 회의 자료'(높음, 마감 11/28, 예산 3h, 답 기다림) · 안내 '요청을 보냈습니다 · Teams: 데모 모드에서는 Teams로 보내지 않습니다'",
    actual: `저장 ${savedSent ? `${savedSent.to_id === jia.id ? '서지아' : savedSent.to_id} '${savedSent.task}' ${savedSent.priority} ${savedSent.due_date} ${savedSent.budget_hours}h ${savedSent.status}` : '없음'} · 안내 '${sentNote}' · 줄 '${sent.replace(/\s+/g, ' ').slice(0, 80)}'`,
    how: 'Request 입력 → 요청 보내기, localStorage workRequests, request-note, sent-request',
    pass: !!savedSent && savedSent.to_id === jia.id && savedSent.priority === 'high' && savedSent.due_date === '2026-11-28' && savedSent.budget_hours === 3 && savedSent.status === 'open' && sentNote.startsWith('요청을 보냈습니다') && sentNote.includes('데모 모드'),
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '요청: 보내기 (받는 사람 · Project · Task · 이유 · 우선순위 · 마감 · 예산), 보낸 요청', marks: [{ target: page.getByTestId('sent-request').first(), n: c1, label: '보낸 요청' }] })

  // ── a request comes to me (from 서지아): the popup ──
  await page.evaluate(
    ([key, req]) => {
      const s = JSON.parse(localStorage.getItem(key))
      s.workRequests.unshift(req)
      localStorage.setItem(key, JSON.stringify(s))
    },
    [
      STORE,
      { id: 'req-urgent', from_id: jia.id, to_id: 'demo-admin', group_project_id: meeting.id, label: '', work_type_id: null, task: '긴급 고객 대응', reason: '라인 정지 문의', priority: 'urgent', due_date: DAY, budget_hours: 2, status: 'open', answer: '', answered_at: null, card_id: null, created_at: `${DAY}T01:00:00.000Z` },
    ],
  )
  await page.goto(BASE + `/work/kanban?date=${DAY}`)
  const popup = page.getByTestId('request-popup')
  await popup.waitFor()
  const pop = { text: (await popup.innerText()).replace(/\s+/g, ' '), doing: await page.getByTestId('popup-doing').locator('li').allInnerTexts() }
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '앱 어디서나 요청 팝업: 요청 내용과 지금 Doing인 일 (지금 시작하면 Hold로)', marks: [{ target: popup, n: 2, label: '요청 팝업' }] })
  await popup.getByRole('button', { name: '지금 시작' }).click()
  await popup.waitFor({ state: 'detached' })
  await page.waitForTimeout(500)
  const s1 = await state()
  const req1 = s1.workRequests.find((r) => r.id === 'req-urgent')
  const newCard = s1.kanbanCards.find((c) => c.id === req1.card_id)
  const oldCard = s1.kanbanCards.find((c) => c.description === '설계 검토' && c.user_id === 'demo-admin')
  const holdMove = s1.kanbanMoves.filter((m) => m.card_id === oldCard?.id).at(-1)
  report.check({
    name: '요청 팝업 → 지금 시작: 하던 Doing은 Hold(이유 "긴급 요청으로 중단"), 요청한 업무가 Doing, Task ID',
    expected: "팝업에 '긴급 고객 대응' · 서지아 · 라인 정지 문의 · 예산 2h, 지금 Doing [설계 검토] → 요청 진행 중(card 연결), 새 업무 Doing + Task ID, 설계 검토 Hold('긴급 요청으로 중단: 긴급 고객 대응')",
    actual: `팝업 '${pop.text.slice(0, 90)}…', Doing [${pop.doing}] → 요청 ${req1.status}, 새 업무 ${newCard ? `${newCard.description} ${newCard.status} T-${newCard.task_no}` : '없음'}, 설계 검토 ${oldCard?.status} '${holdMove?.note ?? ''}'`,
    how: 'localStorage에 서지아 → 나 요청을 넣고 화면 열기, request-popup, 지금 시작, workRequests / kanbanCards / kanbanMoves',
    pass:
      pop.text.includes('긴급 고객 대응') &&
      pop.text.includes('서지아') &&
      pop.text.includes('예산 2h') &&
      pop.doing.join('|') === '설계 검토' &&
      req1.status === 'accepted' &&
      !!newCard &&
      newCard.status === 'doing' &&
      newCard.task_no > 0 &&
      oldCard?.status === 'wait' &&
      holdMove?.note === '긴급 요청으로 중단: 긴급 고객 대응',
  })

  // ── budget vs actual: log the task, see it on the request; Task ID in the card detail; done ──
  await paste(21, '회의\t긴급 고객 대응\t현장 확인')
  await page.goto(BASE + `/team/requests?date=${DAY}`)
  const recv = page.locator('[data-testid="received-request"][data-task="긴급 고객 대응"]')
  await recv.waitFor()
  const hoursText = await recv.getByTestId('request-hours').innerText()
  const recvText = (await recv.innerText()).replace(/\s+/g, ' ')
  await page.mouse.move(700, 10)
  // since 2026-11-29 (0019) the Task ID is the project code + the number within the project
  const sReq = await state()
  const reqId = `${sReq.projects.find((p) => p.id === newCard.group_project_id).id_code}-${String(sReq.kanbanCards.find((c) => c.id === newCard.id).project_no).padStart(4, '0')}`
  const c3 = report.check({
    name: '받은 요청: 진행 중 · Task ID · 예산 대비 실제(Daily Log)',
    expected: `'긴급 고객 대응' 진행 중, ${reqId}, '예산 2h · 실제 0.5h'`,
    actual: `'${recvText.slice(0, 100)}', '${hoursText}'`,
    how: 'received-request 줄, request-hours (Daily Log 10:30 칸에 같은 Project · Task 기록 뒤)',
    pass: recvText.includes('진행 중') && recvText.includes(reqId) && hoursText === '예산 2h · 실제 0.5h',
  })
  await report.shot(page, { caption: '받은 요청: 진행 중 · Task ID · 예산 2h · 실제 0.5h (Daily Log 기준)', marks: [{ target: recv, n: c3, label: '받은 요청' }] })
  await recv.getByRole('button', { name: '완료' }).click()
  await page.waitForTimeout(400)
  const doneStatus = (await state()).workRequests.find((r) => r.id === 'req-urgent').status
  report.check({ name: '완료로 표시', expected: 'done', actual: doneStatus, how: '완료 버튼 → workRequests.status', pass: doneStatus === 'done' })

  await page.goto(BASE + `/work/kanban?date=${DAY}&period=all`)
  await page.getByTestId('kanban-board').waitFor()
  await page.getByRole('group', { name: 'Board period' }).getByRole('button', { name: '전체', exact: true }).click()
  // a Doing card opens its details from … → 상세 보기
  await page.locator('[data-testid="kanban-card"][data-title="긴급 고객 대응"]').first().getByRole('button', { name: /^Options for/ }).click()
  await page.getByRole('menu', { name: 'Card menu' }).getByRole('menuitem', { name: '상세 보기' }).click()
  const ids = await page.getByTestId('detail-task-ids').innerText()
  // since 2026-11-29 (0019) the Task ID is the project code + the number within the project
  const sId = await state()
  const wantId = `${sId.projects.find((p) => p.id === newCard.group_project_id).id_code}-${String(sId.kanbanCards.find((c) => c.id === newCard.id).project_no).padStart(4, '0')}`
  report.check({ name: '칸반 카드 상세에 Task ID (프로젝트 코드 + 번호)', expected: `${wantId} 긴급 고객 대응`, actual: ids.replace(/\s+/g, ' '), how: 'detail-task-ids', pass: ids.includes(wantId) && ids.includes('긴급 고객 대응') && /^[A-Z0-9]{2,6}-\d{4}$/.test(wantId) })
  await page.getByRole('dialog', { name: '카드 상세' }).getByRole('button', { name: 'Close' }).click()

  // ── PM view ──
  await page.goto(BASE + `/team/pm?date=${DAY}`)
  const jiaRow = page.locator('[data-testid="pm-row"][data-person="서지아"]')
  await jiaRow.waitFor()
  const pm = {
    rows: await page.getByTestId('pm-row').count(),
    me: (await page.locator('[data-testid="pm-row"][data-person="Demo User"]').innerText()).replace(/\s+/g, ' '),
    jia: (await jiaRow.getByTestId('pm-requests').innerText()).trim(),
    meWeek: (await page.locator('[data-testid="pm-row"][data-person="Demo User"]').getByTestId('pm-week').innerText()).trim(),
  }
  await page.mouse.move(700, 10)
  const c4 = report.check({
    name: 'PM 보기: 볼 수 있는 사람마다 지금 · 이번 주 시간/목표 · 열린 요청 · 오래 머문 카드',
    expected: "나와 데모 팀원 줄, 나: 지금 '긴급 고객 대응', 이번 주 2h / 40h(금요일까지 5일), 서지아: 열린 요청 '1건 · 예산 3h · 실제 0h'",
    actual: `줄 ${pm.rows}개, 나 '${pm.me.slice(0, 80)}', 이번 주 ${pm.meWeek}, 서지아 '${pm.jia}'`,
    how: 'pm-row, pm-now, pm-week, pm-requests',
    pass: pm.rows >= 6 && pm.me.includes('긴급 고객 대응') && pm.meWeek === '2h / 40h' && pm.jia === '1건 · 예산 3h · 실제 0h',
  })
  await report.shot(page, { caption: 'PM 보기: 지금 하는 일 · 이번 주 시간 · 열린 요청(예산 · 실제) · 오래 머문 카드', marks: [{ target: jiaRow, n: c4, label: '열린 요청' }] })

  // ── weekly report draft ──
  await page.goto(BASE + `/team/report?date=${DAY}`)
  const box = page.getByTestId('weekly-report')
  await box.waitFor()
  await page.waitForFunction(() => document.querySelector('[data-testid="weekly-report"]').value.includes('##'))
  const mine = await box.inputValue()
  const aiButton = page.getByRole('button', { name: 'AI로 다듬기' })
  const aiOff = await aiButton.isDisabled()
  await page.getByRole('group', { name: 'Report scope' }).getByRole('button', { name: /볼 수 있는 사람/ }).click()
  await page.waitForFunction(() => document.querySelector('[data-testid="weekly-report"]').value.includes('서지아'))
  const team = await box.inputValue()
  await page.mouse.move(700, 10)
  const c5 = report.check({
    name: '주간 보고 초안: 한 일(프로젝트 · 업무) · 요청 받은 일(Task ID · 예산 · 실제), 나 / 볼 수 있는 사람',
    expected: `나: '# 주간 보고 초안 · 2026-11-23 ~ 2026-11-29', '## Demo User · 2h', '### 요청 받은 일' 에 '${reqId} 긴급 고객 대응 · 예산 2h · 실제 0.5h · 완료' · 볼 수 있는 사람: 서지아의 요청 받은 일 '고객 회의 자료 · 예산 3h · 실제 0h · 답 기다림' · AI로 다듬기는 AI가 꺼져 있어 누를 수 없음`,
    actual: `나 [${mine.split('\n').slice(0, 3).join(' / ')} …], 요청 줄 '${mine.split('\n').find((l) => l.includes('긴급 고객 대응')) ?? ''}' · 서지아 '${team.split('\n').find((l) => l.includes('고객 회의 자료')) ?? ''}' · AI 버튼 비활성 ${aiOff}`,
    how: 'weekly-report 글자, Report scope, AI로 다듬기 disabled',
    pass:
      mine.startsWith('# 주간 보고 초안 · 2026-11-23 ~ 2026-11-29') &&
      mine.includes('## Demo User · 2h') &&
      mine.includes(`${reqId} 긴급 고객 대응 · 예산 2h · 실제 0.5h · 완료`) &&
      team.includes('고객 회의 자료 · 예산 3h · 실제 0h · 답 기다림') &&
      aiOff,
  })
  await report.shot(page, { caption: '주간 보고 초안: 규칙으로 쓴 초안(고쳐 쓰기 · 복사 · .md · AI로 다듬기)', marks: [{ target: box, n: c5, label: '초안' }] })

  // ── Admin → Teams address ──
  await page.goto(BASE + '/admin')
  await page.getByLabel('Teams webhook URL').fill('https://example.webhook.office.com/workflows/abc123')
  await page.getByRole('button', { name: '저장', exact: true }).click()
  await page.getByTestId('teams-note').waitFor()
  const hint = await page.getByTestId('teams-hint').innerText()
  await page.getByRole('button', { name: '시험 메시지' }).click()
  await page.waitForFunction(() => document.querySelector('[data-testid="teams-note"]')?.textContent.includes('보내지 않음'))
  const testNote = await page.getByTestId('teams-note').innerText()
  const stored = JSON.stringify(await state())
  const c6 = report.check({
    name: 'Admin → Teams 알림: 주소는 끝 6자리만, 시험 메시지',
    expected: "지금 주소 '…abc123'(전체 주소는 저장되지 않음), 시험 메시지 → '보내지 않음: 데모 모드에서는 Teams로 보내지 않습니다'",
    actual: `'${hint}', 전체 주소 저장 ${stored.includes('workflows/abc123')}, '${testNote}'`,
    how: 'Teams webhook URL 저장, teams-hint, 시험 메시지, localStorage 글자',
    pass: hint === '…abc123' && !stored.includes('workflows/abc123') && testNote.includes('보내지 않음') && testNote.includes('데모 모드'),
  })
  await page.getByTestId('teams-hint').scrollIntoViewIfNeeded()
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: 'Admin → Teams 알림: Workflows 주소(끝 6자리만 보임), 시험 메시지, 만드는 방법', marks: [{ target: page.getByTestId('teams-hint'), n: c6, label: '주소' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('pm: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
