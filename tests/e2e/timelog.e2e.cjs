// 2026-12-04: TimeLog 수정 제안 — the person declines with a reason, the author sees it (unread until opened) and
// asks again with a reason (the lines not applied); the proposals are in Team → Requests → TimeLog수정요청 and in the
// Home 새로운 소식 → TimeLog수정제안 tab, where they are applied or declined. Team menu Calendar · Requests ·
// Org Chart (PM view and Weekly report removed), Home 휴가 & 회사 지정일, a smaller 배치 편집 button, and 잔여휴가:
// put in on the Org Chart by admins and L3s, shown on the Calendar minus the Annual leave / half days / Company
// leave after the day. Demo mode, made-up names. REPORT=1 writes docs/test-reports/<date>-timelog-requests/ (see report.cjs).
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const { autoConfirm } = require('./confirm.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-04'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'timelog-requests',
  title: 'TimeLog 수정 제안 거절 사유 · 다시 요청 · Requests 탭 · 새로운 소식 TimeLog수정제안 · Team 메뉴 · 잔여휴가',
  suite: 'tests/e2e/timelog.e2e.cjs',
  request:
    '1) 상위 관리자의 수정 요청을 하위 담당자가 거절하면 다시 요청할 수 있게, 다시 요청할 때 사유. 2) 거절할 때 사유. 3) 홈 휴가 카드 → 휴가 & 회사 지정일. 4) 홈 배치 편집 버튼 작게. 5) 새로운 소식에 TimeLog수정제안 칸, 알림에서 승인 · 거절. 6) 수정 제안을 조직도에서 Team → Requests로, Requests 안에 업무 · TimeLog수정요청 탭. 7) Team 메뉴 순서 Calendar, Requests, Org Chart. 8) PM View · Weekly report 삭제. 9) Calendar에 잔여휴가, 입력은 Org Chart에서. (결정) 입력은 관리자 + L3, 기준일 + 남은 일수 → 이후 Annual leave · 반차 자동 차감, 모두에게 공개, 다시 요청 = 적용 안 된 줄 + 사유. (추가 요청) 회사 지정일(Company leave)도 차감.',
  criteria: [
    'Team 탭은 Calendar · Requests · Org Chart 순서, /team 은 Calendar로, PM view · Weekly report 탭과 주소는 없음.',
    'Home 휴가 위젯 제목은 "휴가 & 회사업무 캘린더"(2026-12-08 이름 바꿈, 전에는 휴가 & 회사 지정일), 배치 편집 버튼은 작은 글자(12px) · 낮은 높이.',
    '새로운 소식에 TimeLog수정제안 탭(안 읽은 수 = 받은 열린 제안 + 내 제안에 온 안 읽은 답). 카드를 눌러 바로 적용 · 거절.',
    'Requests 탭 업무 · TimeLog수정요청: 받은 제안을 사유와 함께 거절 → 보낸 사람 화면에 "거절"과 사유.',
    '보낸 사람: 거절된 제안을 열면 읽음, 사유를 적어 "다시 요청"(적용 안 된 줄만) → 새 제안이 다시 요청으로 감. 한 번만.',
    'Org Chart에서 관리자 · L3가 잔여휴가(일수 · 기준일)를 넣으면 Calendar에 기준일 뒤 Annual leave · 반차 · Company leave(평일)를 뺀 값. Sick leave는 빼지 않음. L2는 입력 칸 없음.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 금 10:40), 데모 모드(관리자) + 데모 팀원(가상 이름)`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  await autoConfirm(page)
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const patch = (fn, arg) =>
    page.evaluate(
      ([key, src, a]) => {
        const s = JSON.parse(localStorage.getItem(key))
        new Function('s', 'a', src)(s, a)
        localStorage.setItem(key, JSON.stringify(s))
      },
      [STORE, fn, arg],
    )
  const cell = (i, col) => page.getByTestId('grid-scroll').locator(`[data-cell="${i}:${col}"]`)
  // the Dock comes up when the pointer is near the bottom: move away and bring the target to the middle first
  const press = async (locator) => {
    await page.mouse.move(700, 10)
    await locator.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(400)
    await locator.click()
  }
  const tabsOf = () => page.locator('main nav').first().getByRole('link').allInnerTexts()

  await page.clock.setFixedTime(new Date(`${DAY}T10:40:00`))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  // my Daily Log: 09:00–10:30
  await page.goto(BASE + `/work?date=${DAY}`)
  await cell(18, 'category').click()
  await page.evaluate((t) => navigator.clipboard.writeText(t), '일반\t설계 검토\t도면\n일반\t설계 검토\t도면\n일반\t설계 검토\t고객 자료')
  await page.keyboard.press('Control+V')
  await page.waitForTimeout(600)
  const s0 = await state()
  const lead = s0.profiles.find((p) => p.name === '한서윤')
  const dh = s0.profiles.find((p) => p.name === '윤도현')
  const jia = s0.profiles.find((p) => p.name === '서지아')
  const slot = (i) => s0.slots.find((x) => x.user_id === 'demo-admin' && x.work_date === DAY && x.slot_index === i)
  const f = (x) => ({ group_project_id: x.group_project_id, label: x.label, work_type_id: x.work_type_id, description: x.description })
  const at = (min) => new Date(new Date(`${DAY}T10:40:00`).getTime() - min * 60000).toISOString()
  // two proposals to me from 한서윤 (L3), and my answered one to 윤도현 that he declined with a reason
  await patch(
    `const base = { by_ai: false, applied: null, answered_at: null, answer_note: '', resent_from: null, author_read_at: null, status: 'open' }
     s.proposals.push(
       { ...base, id: 'p-home', owner_id: 'demo-admin', author_id: a.lead, work_date: a.DAY, created_at: a.t1, note: '승인까지 적어 주세요',
         items: [{ slots: [18], before: a.s18, after: { ...a.s18, description: '도면 검토 및 승인' }, reason: '' }] },
       { ...base, id: 'p-req', owner_id: 'demo-admin', author_id: a.lead, work_date: a.DAY, created_at: a.t2, note: '10시는 고객 회의였어요',
         items: [{ slots: [20], before: a.s20, after: { ...a.s20, description: '고객 회의' }, reason: '' }] },
       { ...base, id: 'p-mine', owner_id: a.dh, author_id: 'demo-admin', work_date: '2026-12-03', created_at: a.t3, note: '회의는 회의로 적어 주세요',
         status: 'answered', applied: [], answered_at: a.t4, answer_note: '그 시간은 실제로 도면 작업을 했습니다',
         items: [
           { slots: [22], before: { group_project_id: null, label: '설계', work_type_id: null, description: '도면' }, after: { group_project_id: null, label: '설계', work_type_id: null, description: '설계 회의' }, reason: '' },
           { slots: [23], before: { group_project_id: null, label: '설계', work_type_id: null, description: '도면' }, after: { group_project_id: null, label: '설계', work_type_id: null, description: '설계 회의' }, reason: '' },
         ] },
     )`,
    { lead: lead.id, dh: dh.id, DAY, s18: f(slot(18)), s20: f(slot(20)), t1: at(60), t2: at(50), t3: at(24 * 60), t4: at(30) },
  )

  // ── 1. Team menu ──
  await page.goto(BASE + `/team?date=${DAY}`)
  await page.waitForURL((u) => u.pathname === '/team/calendar')
  await page.getByRole('link', { name: 'Org Chart' }).waitFor()
  const teamTabs = await tabsOf()
  const gone = []
  for (const p of ['/team/pm', '/team/report']) {
    await page.goto(BASE + `${p}?date=${DAY}`)
    await page.waitForURL((u) => u.pathname === '/team/calendar')
    gone.push(`${p} → ${new URL(page.url()).pathname}`)
  }
  const c1 = report.check({
    name: 'Team 메뉴: Calendar · Requests · Org Chart, /team → Calendar, PM view · Weekly report 없음',
    expected: "탭 [Calendar, Requests, Org Chart], /team → /team/calendar, /team/pm · /team/report → /team/calendar",
    actual: `탭 [${teamTabs.join(', ')}], ${gone.join(', ')}`,
    how: '묶음 탭 링크 글자, 주소 이동',
    pass: teamTabs.join('|') === 'Calendar|Requests|Org Chart' && gone.every((g) => g.endsWith('/team/calendar')),
  })
  await report.shot(page, { caption: 'Team 메뉴: Calendar · Requests · Org Chart (PM view · Weekly report 삭제)', marks: [{ target: page.locator('main nav').first(), n: c1, label: '탭 순서' }] })

  // ── 2. Home: 휴가 & 회사업무 캘린더, a smaller 배치 편집, the TimeLog수정제안 tab ──
  await page.goto(BASE + '/')
  const news = page.getByTestId('news')
  await news.waitFor()
  await page.waitForTimeout(300)
  const leaveTitle = (await page.locator('[data-widget="leave"]').innerText()).split('\n')[0]
  const editBtn = page.getByRole('button', { name: 'Edit home layout' })
  const btn = await editBtn.evaluate((e) => ({ h: Math.round(e.getBoundingClientRect().height), font: getComputedStyle(e).fontSize }))
  const newsTabs = (await news.getByRole('tab').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
  const c2 = report.check({
    name: 'Home: 휴가 & 회사업무 캘린더 제목, 작은 배치 편집 버튼, 새로운 소식에 TimeLog수정제안 탭(안 읽은 3)',
    expected: "휴가 위젯 제목 '휴가 & 회사업무 캘린더', 배치 편집 글자 12px · 높이 30px 이하, 탭 [팀공지 …, 업무 …, 위키 …, TimeLog수정제안 3] (받은 열린 제안 2 + 거절 답 1)",
    actual: `제목 '${leaveTitle}', 버튼 ${btn.font} · ${btn.h}px, 탭 [${newsTabs.join(', ')}]`,
    how: "data-widget=leave 첫 줄, 버튼 getComputedStyle · 높이, role=tab 글자",
    pass: leaveTitle.startsWith('휴가 & 회사업무 캘린더') && btn.font === '12px' && btn.h <= 30 && newsTabs.at(-1) === 'TimeLog수정제안 3',
  })
  await press(news.getByRole('tab', { name: /^TimeLog수정제안/ }))
  const tl = news.getByTestId('news-timelog')
  await tl.getByTestId('timelog-proposal').first().waitFor()
  const homeCards = await tl.getByTestId('timelog-proposal').evaluateAll((els) => els.map((e) => `${e.dataset.direction}:${e.dataset.status}:${e.dataset.unread}`))
  await report.shot(page, {
    caption: 'Home: 휴가 & 회사업무 캘린더 · 작아진 배치 편집 · 새로운 소식 TimeLog수정제안 탭',
    marks: [
      { target: page.locator('[data-widget="leave"]'), n: c2, label: '제목' },
      { target: editBtn, n: c2, label: '배치 편집' },
      { target: news, n: c2, label: 'TimeLog수정제안' },
    ],
  })

  // ── 3. apply from the Home tab ──
  await press(tl.locator('[data-testid="timelog-proposal"][data-direction="received"]').filter({ hasText: '승인까지' }))
  const dlg = page.getByRole('dialog', { name: 'TimeLog 수정 제안 · 한서윤' })
  await dlg.waitFor()
  const dlgNote = await dlg.getByTestId('proposal-note').innerText()
  const which = dlgNote.includes('승인까지') ? 'p-home' : 'p-req'
  await report.shot(page, { caption: 'Home에서 받은 제안 열기: 보낸 사람 메모 · 비교 · 사유 칸 · 거절 / 적용', marks: [{ target: dlg.getByRole('button', { name: /선택한 1개 적용/ }), n: 3, label: '적용' }, { target: dlg.getByLabel('Answer reason'), n: 3, label: '사유' }] })
  await dlg.getByRole('button', { name: '선택한 1개 적용' }).click()
  await tl.getByTestId('proposal-notice').waitFor()
  const homeNotice = await tl.getByTestId('proposal-notice').innerText()
  await page.waitForTimeout(300)
  const s3 = await state()
  const applied = s3.proposals.find((p) => p.id === which)
  const slotIdx = which === 'p-home' ? 18 : 20
  const want = which === 'p-home' ? '도면 검토 및 승인' : '고객 회의'
  const slotNow = s3.slots.find((x) => x.user_id === 'demo-admin' && x.work_date === DAY && x.slot_index === slotIdx)
  const count3 = (await news.getByTestId('news-count-timelog').innerText()).trim()
  report.check({
    name: 'Home 새로운 소식에서 바로 적용: 내 Daily Log가 바뀌고 제안은 답함, 안 읽은 수 3 → 2',
    expected: `카드 [받은 2(기다리는 중, 안 읽음), 보낸 1(거절, 안 읽음)], 알림 '1줄 적용했습니다', ${slotIdx === 18 ? '09:00' : '10:00'} Task '${want}', 제안 answered [0], 탭 숫자 2`,
    actual: `카드 [${homeCards.join(' / ')}], 알림 '${homeNotice}', Task '${slotNow?.description}', 제안 ${applied.status} [${applied.applied}], 탭 숫자 ${count3}`,
    how: 'timelog-proposal data-direction · data-status · data-unread, proposal-notice, localStorage slots · proposals, news-count-timelog',
    pass:
      homeCards.filter((c) => c === 'received:기다리는 중:true').length === 2 &&
      homeCards.includes('sent:거절:true') &&
      homeNotice.startsWith('1줄 적용했습니다') &&
      slotNow?.description === want &&
      applied.status === 'answered' &&
      String(applied.applied) === '0' &&
      count3 === '2',
  })

  // ── 4. Requests → TimeLog수정요청: decline with a reason ──
  const other = which === 'p-home' ? 'p-req' : 'p-home'
  await page.goto(BASE + `/team/requests?date=${DAY}`)
  const reqTabs = (await page.getByRole('tablist', { name: 'Requests' }).getByRole('tab').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
  await page.getByRole('tab', { name: /^TimeLog수정요청/ }).click()
  await page.waitForURL((u) => u.searchParams.get('tab') === 'timelog')
  const recvList = page.locator('[data-testid="timelog-proposal"][data-direction="received"]')
  await recvList.first().waitFor()
  const openOne = recvList.filter({ has: page.locator('[data-testid="proposal-status"]', { hasText: '기다리는 중' }) })
  await press(openOne.first())
  const dlg2 = page.getByRole('dialog', { name: 'TimeLog 수정 제안 · 한서윤' })
  await dlg2.waitFor()
  await dlg2.getByLabel('Answer reason').fill('그 시간은 사내 회의가 맞습니다')
  await report.shot(page, { caption: 'Requests → TimeLog수정요청: 받은 제안을 사유와 함께 거절', marks: [{ target: dlg2.getByLabel('Answer reason'), n: 4, label: '거절 사유' }, { target: dlg2.getByRole('button', { name: '거절', exact: true }), n: 4, label: '거절' }] })
  await dlg2.getByRole('button', { name: '거절', exact: true }).click()
  await page.getByTestId('proposal-notice').waitFor()
  await page.waitForTimeout(300)
  const s4 = await state()
  const declined = s4.proposals.find((p) => p.id === other)
  const otherIdx = other === 'p-home' ? 18 : 20
  const untouched = s4.slots.find((x) => x.user_id === 'demo-admin' && x.work_date === DAY && x.slot_index === otherIdx)?.description
  const recvStatus = await recvList.evaluateAll((els) => els.map((e) => e.dataset.status))
  const declinedCard = (await recvList.filter({ has: page.locator('[data-testid="proposal-status"]', { hasText: '거절' }) }).first().innerText()).replace(/\s+/g, ' ')
  const c4 = report.check({
    name: 'Requests에 업무 · TimeLog수정요청 탭, 받은 제안을 사유와 함께 거절',
    expected: "탭 [업무, TimeLog수정요청 …], 거절 → 제안 answered [] · 사유 '그 시간은 사내 회의가 맞습니다', 기록은 그대로, 받은 카드 [모두 적용, 거절], 카드에 '사유: …'",
    actual: `탭 [${reqTabs.join(', ')}], 제안 ${declined.status} [${declined.applied}] · 사유 '${declined.answer_note}', 기록 '${untouched}', 받은 카드 [${recvStatus.join(', ')}], 카드 '${declinedCard}'`,
    how: 'role=tablist Requests, Answer reason, 거절, localStorage proposals · slots, proposal-status',
    pass:
      reqTabs[0] === '업무' &&
      reqTabs[1].startsWith('TimeLog수정요청') &&
      declined.status === 'answered' &&
      declined.applied.length === 0 &&
      declined.answer_note === '그 시간은 사내 회의가 맞습니다' &&
      untouched === f(other === 'p-home' ? slot(18) : slot(20)).description &&
      recvStatus.sort().join('|') === '거절|모두 적용' &&
      declinedCard.includes('사유: 그 시간은 사내 회의가 맞습니다'),
  })

  // ── 5. the author: sees the reason (read once opened), asks again with a reason ──
  const badge = (await page.getByTestId('timelog-count').innerText()).trim()
  const sentCard = page.locator('[data-testid="timelog-proposal"][data-direction="sent"]').first()
  const sentBefore = { unread: await sentCard.getAttribute('data-unread'), status: await sentCard.getAttribute('data-status'), text: (await sentCard.innerText()).replace(/\s+/g, ' ') }
  await press(sentCard)
  const view = page.getByTestId('proposal-view')
  await view.waitFor()
  const reasonText = await view.getByTestId('proposal-answer-note').innerText()
  await page.waitForTimeout(300)
  const readAt = (await state()).proposals.find((p) => p.id === 'p-mine').author_read_at
  await view.getByLabel('Resend reason').fill('회의록에 그 시간 회의가 있습니다')
  const resendBtn = view.getByRole('button', { name: '다시 요청 (2줄)' })
  const c5 = report.check({
    name: '보낸 사람: 거절된 제안(안 읽음)을 열면 거절 사유가 보이고 읽음이 됨',
    expected: "Requests 탭 숫자 1, 보낸 카드 거절 · 안 읽음 · '사유: 그 시간은 실제로 도면 작업을 했습니다', 열면 '거절 사유: …', 읽은 시각 저장, 다시 요청 (2줄) 버튼",
    actual: `탭 숫자 ${badge}, 카드 ${sentBefore.status} · 안 읽음 ${sentBefore.unread} · '${sentBefore.text}', '${reasonText}', 읽음 ${readAt ? '저장' : '없음'}, 버튼 ${await resendBtn.count()}개`,
    how: 'timelog-count, data-unread, proposal-answer-note, localStorage author_read_at',
    pass: badge === '1' && sentBefore.status === '거절' && sentBefore.unread === 'true' && sentBefore.text.includes('사유: 그 시간은 실제로 도면 작업을 했습니다') && reasonText === '거절 사유: 그 시간은 실제로 도면 작업을 했습니다' && !!readAt && (await resendBtn.count()) === 1,
  })
  await report.shot(page, { caption: '보낸 사람 화면: 거절 사유, 비교(적용 안 됨), 다시 요청 사유 · 다시 요청 (2줄)', marks: [{ target: view.getByTestId('proposal-answer-note'), n: c5, label: '거절 사유' }, { target: view.getByLabel('Resend reason'), n: c5, label: '다시 요청 사유' }] })
  await resendBtn.click()
  await page.getByTestId('proposal-notice').waitFor()
  await page.waitForTimeout(300)
  const s5 = await state()
  const again = s5.proposals.find((p) => p.resent_from === 'p-mine')
  const sentCards = await page.locator('[data-testid="timelog-proposal"][data-direction="sent"]').evaluateAll((els) => els.map((e) => `${e.dataset.status}:${e.dataset.unread}:${e.innerText.includes('다시 보낸 제안')}`))
  const badgeAfter = await page.getByTestId('timelog-count').count()
  await press(page.locator('[data-testid="timelog-proposal"][data-direction="sent"][data-status="거절"]'))
  await view.waitFor()
  const resendAgain = await view.getByRole('button', { name: /다시 요청 \(/ }).count()
  const againNote = await view.getByText(/다시 요청함 · 기다리는 중/).count()
  await view.getByRole('button', { name: '닫기' }).click()
  report.check({
    name: '사유를 적어 다시 요청 → 적용 안 된 2줄이 새 제안(다시 요청)으로, 한 번만',
    expected: "새 제안: 윤도현, 2026-12-03, 2줄, 메모 '회의록에 그 시간 회의가 있습니다', 기다리는 중 · 보낸 카드 [기다리는 중 '다시 보낸 제안', 거절] · 탭 숫자 없음 · 거절된 제안에 '다시 요청함 · 기다리는 중', 다시 요청 버튼 없음",
    actual: `새 제안 ${again ? `${again.owner_id === dh.id ? '윤도현' : again.owner_id}, ${again.work_date}, ${again.items.length}줄, 메모 '${again.note}', ${again.status}` : '없음'} · 보낸 카드 [${sentCards.join(' / ')}] · 탭 숫자 ${badgeAfter}개 · '다시 요청함' ${againNote}개, 버튼 ${resendAgain}개`,
    how: 'localStorage proposals resent_from, timelog-proposal, timelog-count, proposal-view',
    pass:
      !!again &&
      again.owner_id === dh.id &&
      again.work_date === '2026-12-03' &&
      again.items.length === 2 &&
      again.note === '회의록에 그 시간 회의가 있습니다' &&
      again.status === 'open' &&
      sentCards.includes('기다리는 중:false:true') &&
      sentCards.includes('거절:false:false') &&
      badgeAfter === 0 &&
      againNote === 1 &&
      resendAgain === 0,
  })
  await report.shot(page, { caption: 'Requests → TimeLog수정요청: 받은 제안(모두 적용 · 거절)과 보낸 제안(다시 보낸 제안 · 거절)', marks: [{ target: page.locator('[data-testid="timelog-proposal"][data-direction="sent"]').first(), n: 6, label: '다시 보낸 제안' }] })

  // ── 6. 잔여휴가 on the Org Chart (admin) ──
  await patch(
    `s.leaves.push(
       { id: 'lv-used', user_id: a.jia, leave_type: 'annual', start_date: '2026-12-02', end_date: '2026-12-02', hours_per_day: 8, note: '', created_by: a.jia },
       { id: 'lv-plan', user_id: a.jia, leave_type: 'half_am', start_date: '2026-12-08', end_date: '2026-12-08', hours_per_day: 4, note: '', created_by: a.jia },
       { id: 'lv-sick', user_id: a.jia, leave_type: 'sick', start_date: '2026-12-03', end_date: '2026-12-03', hours_per_day: 8, note: '', created_by: a.jia },
       { id: 'lv-co', user_id: a.jia, leave_type: 'company', start_date: '2026-12-24', end_date: '2026-12-24', hours_per_day: 8, note: '', created_by: a.jia },
     )`,
    { jia: jia.id },
  )
  await page.goto(BASE + `/team/org?date=${DAY}`)
  const days = page.getByLabel(`Remaining leave of ${jia.name}`)
  await days.waitFor()
  const inputsAdmin = await page.getByTestId('balance-inputs').count()
  await page.getByLabel(`Remaining leave date of ${jia.name}`).fill('2026-12-01')
  await days.fill('12')
  await days.press('Enter')
  const jiaInputs = page.getByTestId('balance-inputs').filter({ has: days })
  await jiaInputs.getByTestId('balance-now').waitFor()
  const now = (await jiaInputs.getByTestId('balance-now').innerText()).trim()
  const saved = (await state()).leaveBalances.find((b) => b.user_id === jia.id)
  const c7 = report.check({
    name: 'Org Chart(관리자): 사람마다 잔여휴가 일수 · 기준일 입력 → 지금 남은 일수',
    expected: "입력 칸이 팀원마다(관리자 제외), 서지아 12일 · 기준 2026-12-01 저장, '→ 9.5일' (12/02 Annual leave 1일 사용, 12/08 오전 반차 0.5일 · 12/24 Company leave 1일 예정, Sick leave는 빼지 않음)",
    actual: `입력 칸 ${inputsAdmin}개, 저장 ${saved ? `${saved.base_days}일 · ${saved.base_date}` : '없음'}, '${now}'`,
    how: 'balance-inputs, Remaining leave of / date of, localStorage leaveBalances, balance-now',
    pass: inputsAdmin >= 4 && saved?.base_days === 12 && saved?.base_date === '2026-12-01' && now === '→ 9.5일',
  })
  await report.shot(page, { caption: 'Org Chart: 잔여휴가 입력(일수 · 기준일) → 지금 남은 일수', marks: [{ target: jiaInputs, n: c7, label: '잔여휴가' }] })

  // ── 7. the Calendar shows it ──
  await page.goto(BASE + `/team/calendar?date=${DAY}`)
  const picker = page.getByRole('checkbox', { name: jia.name, exact: true })
  await picker.waitFor()
  if (!(await picker.isChecked())) await picker.check()
  const dhBox = page.getByRole('checkbox', { name: dh.name, exact: true })
  if (!(await dhBox.isChecked())) await dhBox.check()
  const jiaRow = page.locator(`[data-testid="leave-balance-row"][data-person="${jia.id}"]`)
  await jiaRow.getByTestId('leave-balance-days').waitFor()
  await page.waitForTimeout(300)
  const jiaText = (await jiaRow.innerText()).replace(/\s+/g, ' ')
  const jiaDays = (await jiaRow.getByTestId('leave-balance-days').innerText()).trim()
  const dhDays = (await page.locator(`[data-testid="leave-balance-row"][data-person="${dh.id}"]`).getByTestId('leave-balance-days').innerText()).trim()
  const c8 = report.check({
    name: 'Calendar 잔여휴가: 체크한 사람마다 남은 일수와 근거, 넣지 않은 사람은 미입력',
    expected: "서지아 '9.5일', '12/01 기준 12일 · 사용 1일 · 예정 1.5일'(Company leave 포함) · 윤도현 '미입력'",
    actual: `서지아 '${jiaDays}', '${jiaText}' · 윤도현 '${dhDays}'`,
    how: 'leave-balance-row data-person, leave-balance-days',
    pass: jiaDays === '9.5일' && jiaText.includes('12/01 기준 12일 · 사용 1일 · 예정 1.5일') && dhDays === '미입력',
  })
  await report.shot(page, { caption: 'Calendar: 잔여휴가 카드(기준일 · 사용 · 예정)', marks: [{ target: jiaRow.locator('xpath=ancestor::ul[1]'), n: c8, label: '잔여휴가' }] })

  // ── 8. who may put it in: L3 yes, L2 no ──
  const roleInputs = {}
  for (const role of ['l3', 'l2']) {
    await page.goto(BASE + '/settings')
    await page.getByLabel('Demo role').selectOption(role)
    await page.waitForTimeout(400)
    await page.goto(BASE + `/team/org?date=${DAY}`)
    await page.getByRole('link', { name: 'Org Chart' }).waitFor()
    await page.waitForTimeout(600)
    roleInputs[role] = await page.getByTestId('balance-inputs').count()
  }
  await page.goto(BASE + '/settings')
  await page.getByLabel('Demo role').selectOption('admin')
  await page.waitForTimeout(300)
  report.check({
    name: '잔여휴가 입력은 관리자와 L3만 (L2 · L1은 입력 칸 없음, 보기는 모두)',
    expected: 'L3: 입력 칸 있음, L2: 0개',
    actual: `L3 ${roleInputs.l3}개, L2 ${roleInputs.l2}개`,
    how: 'Demo role 바꾸기 → Org Chart balance-inputs 수',
    pass: roleInputs.l3 > 0 && roleInputs.l2 === 0,
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('timelog: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
