// 2026-12-06 (0037): 공지 읽음 확인 — on a 공지사항 post its author, admins and L3s see who has read it and who has
// not, and "안 읽은 사람에게 다시 알림" makes it pop up again (for 7 days) for the people who have not read it.
// 연차 자동 발생 — admins and L3s put a person's 입사일 in the Org Chart; the annual leave of the current leave year is
// worked out from it (2026-12-07: the company's leave year 07-01 … 06-30 — the year of the hire 1 day a month; the next
// the month days + 15 × days worked in the year of the hire / 365, counted from the hire date; then 15, +1 every two
// years counting the year of the hire as the first, up to 25), minus the leave in that year; a remaining leave put in
// by hand inside the current leave year counts instead.
// Demo mode, made-up names and posts. REPORT=1 writes docs/test-reports/<date>-read-check-hire/ (see report.cjs).
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'
const DAY = '2026-12-07'

const report = createReport({
  id: 'read-check-hire',
  title: '공지 읽음 확인 · 다시 알림 · 입사일로 연차 자동 발생',
  suite: 'tests/e2e/readcheck.e2e.cjs',
  request:
    '편의: 공지 읽음 확인, 연차 자동 발생. (결정) 읽음 확인은 공지사항 글의 작성자 · 관리자 · L3가 읽은 사람/안 읽은 사람을 보고, 다시 알림을 누르면 안 읽은 사람에게 7일 동안 팝업이 다시 뜸. 연차는 근로기준법대로 입사일 기준(1년 미만 매달 1일 최대 11일, 1년부터 15일, 3년차부터 2년마다 +1, 최대 25일). 입사일은 Org Chart에서 관리자 · L3가 입력. 올해 연차 기간 안의 기준일로 직접 넣은 잔여휴가가 있으면 그 값이 우선. (2026-12-07 변경) "회사는 7/1 기준으로 초기화" → 연차 기간 7/1 ~ 6/30, 근속 가산은 입사한 기간을 1년차로.',
  criteria: [
    '공지사항 글 화면에 읽음 확인(읽음 n / 전체, 안 읽은 사람 이름순, 읽은 사람 읽은 순). 작성자는 빼고 셈.',
    '다시 알림: 누르면 안내 문구와 다시 알림 시각. 안 읽은 사람이 앱을 열면 그 공지가 팝업으로 다시 뜸(읽은 사람에게는 안 뜸). 팝업으로 보면 읽음 처리되고 다음 접속엔 안 뜸.',
    'L1 · L2(작성자 아님)와 공지사항이 아닌 글에는 읽음 확인이 없음.',
    'Org Chart(관리자 · L3): 입사일을 넣으면 지금 연차 기간의 일수에서 그 기간에 쓴 · 예정 연차를 뺀 남은 일수. (2026-12-07) 연차 기간은 회사 기준 7/1 ~ 6/30: 입사한 기간은 매달 1일, 다음 기간은 매달 1일 + 비례(15 × 입사한 기간 근무일수 / 365, 입사일부터 셈), 그 뒤 15일 + 입사한 기간을 1년차로 2년마다 1일.',
    '직접 넣은 잔여휴가(기준일이 지금 연차 기간 안)가 있으면 그 값이 우선. Calendar 잔여휴가에도 같은 값과 근거. 입사일을 지우면 계산도 사라짐.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 월 10:00), 데모 모드(관리자) + 데모 팀원(가상 이름), 가상의 글 · 휴가`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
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
  // the names on the chips (a read chip also says the day it was read)
  const names = (id) => page.getByTestId(id).evaluateAll((els) => els.map((e) => e.firstChild.textContent.trim()))
  const popup = page.getByTestId('notice-popup')
  const ago = (days) => new Date(new Date(`${DAY}T10:00:00`).getTime() - days * 86_400_000).toISOString()
  const doc = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] })

  await page.clock.setFixedTime(new Date(`${DAY}T10:00:00`))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByTestId('dock').waitFor()
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  const s0 = await state()
  const me = s0.profiles.find((p) => p.id === 'demo-admin')
  const person = (name) => s0.profiles.find((p) => p.name === name)
  const [lead, dh, jia] = [person('한서윤'), person('윤도현'), person('서지아')]
  // a 공지사항 by the L3 three weeks ago (no longer popping up), read by 윤도현 and me; a 일반 post
  const post = (id, title, tags) => ({ id, author_id: lead.id, title, body: doc(`${title} — 본문입니다.`), body_text: `${title} — 본문입니다.`, tags, pinned: false, created_at: ago(20), updated_at: ago(20), renotified_at: null })
  await patch('s.boardPosts.push(...a.posts); s.boardReads.push(...a.reads)', {
    posts: [post('n-safety', '1분기 안전 교육 안내', ['공지사항']), post('g-talk', '사무실 화분 물 주기', ['일반'])],
    reads: [
      { user_id: dh.id, post_id: 'n-safety', read_at: ago(19) },
      { user_id: me.id, post_id: 'n-safety', read_at: ago(18) },
    ],
  })

  // ── 1. the read check on the notice ──
  await page.goto(BASE + '/board/n-safety')
  const card = page.getByTestId('read-check')
  await page.getByTestId('read-count').waitFor()
  const count = (await card.locator('p').first().innerText()).trim()
  const unread = await names('unread-person')
  const read = await names('read-person')
  const c1 = report.check({
    name: '공지사항 글: 읽음 확인 — 안 읽은 사람(이름순) · 읽은 사람(읽은 순), 작성자 빼고',
    expected: `'읽음 2 / 5명', 안 읽음 강민호 · 서지아 · 오하린, 읽음 ${dh.name} · ${me.name} (작성자 ${lead.name} 없음)`,
    actual: `'${count}', 안 읽음 ${unread.join(' · ')}, 읽음 ${read.join(' · ')}`,
    how: 'read-check, read-count, unread-person, read-person',
    pass: count === '읽음 2 / 5명' && unread.join('|') === '강민호|서지아|오하린' && read.join('|') === `${dh.name}|${me.name}`,
  })
  await report.shot(page, { caption: '공지사항 글 아래 읽음 확인: 안 읽은 사람 · 읽은 사람 · 다시 알림', marks: [{ target: card.locator('xpath=ancestor::section[1]'), n: c1, label: '읽음 확인' }] })

  // ── 2. 다시 알림 ──
  await page.getByRole('button', { name: /안 읽은 사람에게 다시 알림/ }).click()
  await page.getByRole('status').waitFor()
  const said = (await page.getByRole('status').innerText()).trim()
  const at = (await state()).boardPosts.find((p) => p.id === 'n-safety').renotified_at
  await page.getByText(/· 다시 알림/).waitFor()
  const line = (await card.locator('p').first().innerText()).trim()
  report.check({
    name: '다시 알림: 안내 문구 · 다시 알림 시각이 저장되고 표시',
    expected: "'안 읽은 3명에게 다음 접속 때 팝업으로 다시 뜹니다 (7일 동안).', renotified_at = 지금, '읽음 2 / 5명 · 다시 알림 …'",
    actual: `'${said}', renotified_at ${at}, '${line}'`,
    how: '다시 알림 버튼 → role=status, localStorage boardPosts.renotified_at, read-check 첫 줄',
    pass: said === '안 읽은 3명에게 다음 접속 때 팝업으로 다시 뜹니다 (7일 동안).' && at === new Date(`${DAY}T10:00:00`).toISOString() && line.startsWith('읽음 2 / 5명 · 다시 알림'),
  })

  // ── 3. it pops up again only for one who has not read it ──
  await page.goto(BASE + '/')
  await page.getByTestId('home-grid').waitFor()
  await page.waitForTimeout(700)
  const forReader = await popup.count()
  await patch(`s.boardReads = s.boardReads.filter((r) => !(r.user_id === 'demo-admin' && r.post_id === 'n-safety'))`)
  await page.reload()
  await popup.waitFor()
  const shown = (await page.getByTestId('notice-popup-title').innerText()).trim()
  await page.waitForTimeout(1500) // read on show — it stays up all the same
  const stays = await popup.count()
  const marked = (await state()).boardReads.some((r) => r.user_id === 'demo-admin' && r.post_id === 'n-safety')
  await report.shot(page, { caption: '다시 알림을 받은 공지가 안 읽은 사람에게 팝업으로 다시 뜸', marks: [{ target: page.getByRole('dialog', { name: /^공지사항/ }).locator('> div'), n: 3, label: '다시 뜬 공지' }] })
  await page.getByRole('dialog', { name: /^공지사항/ }).getByRole('button', { name: /^닫기/ }).click()
  await page.reload()
  await page.getByTestId('home-grid').waitFor()
  await page.waitForTimeout(700)
  const nextTime = await popup.count()
  report.check({
    name: '안 읽은 사람이 앱을 열면 그 공지가 다시 팝업 (읽은 사람에게는 안 뜸) · 보면 읽음 · 다음엔 안 뜸',
    expected: "읽은 나: 팝업 0개 → 안 읽은 상태로 바꾸면 '1분기 안전 교육 안내' 팝업, 1.5초 뒤에도 그대로(그사이 읽음 처리), 닫고 다시 열면 0개",
    actual: `읽은 나: 팝업 ${forReader}개 → '${shown}' 팝업, 1.5초 뒤 ${stays}개(읽음 ${marked ? '처리됨' : '안 됨'}), 다시 열면 ${nextTime}개`,
    how: 'Home 열기 → notice-popup 수, boardReads에서 내 읽음 지우고 새로고침, 닫기 후 새로고침',
    pass: forReader === 0 && shown === '1분기 안전 교육 안내' && stays === 1 && marked && nextTime === 0,
  })

  // ── 4. who sees it: not L2, not on a 일반 post ──
  await page.goto(BASE + '/board/g-talk')
  await page.getByText('사무실 화분 물 주기 — 본문입니다.').waitFor()
  const onTalk = await page.getByTestId('read-check').count()
  await page.goto(BASE + '/settings')
  await page.getByLabel('Demo role').selectOption('l2')
  await page.waitForTimeout(300)
  await page.goto(BASE + '/board/n-safety')
  await page.getByText('1분기 안전 교육 안내 — 본문입니다.').waitFor()
  await page.waitForTimeout(400)
  const asL2 = await page.getByTestId('read-check').count()
  await page.goto(BASE + '/settings')
  await page.getByLabel('Demo role').selectOption('l3')
  await page.waitForTimeout(300)
  await page.goto(BASE + '/board/n-safety')
  await page.getByTestId('read-count').waitFor()
  const asL3 = await page.getByTestId('read-check').count()
  await page.goto(BASE + '/settings')
  await page.getByLabel('Demo role').selectOption('admin')
  await page.waitForTimeout(300)
  report.check({
    name: '읽음 확인은 공지사항 글에서 작성자 · 관리자 · L3만',
    expected: '일반 글(관리자): 없음 · 공지사항(L2, 작성자 아님): 없음 · 공지사항(L3): 있음',
    actual: `일반 글: ${onTalk ? '있음' : '없음'} · L2: ${asL2 ? '있음' : '없음'} · L3: ${asL3 ? '있음' : '없음'}`,
    how: 'read-check 수, Settings Demo role',
    pass: onTalk === 0 && asL2 === 0 && asL3 === 1,
  })

  // ── 5. 입사일 on the Org Chart ──
  await patch('s.leaves.push(...a)', [
    { id: 'lv-last', user_id: dh.id, leave_type: 'annual', start_date: '2026-03-02', end_date: '2026-03-02', hours_per_day: 8, note: '', created_by: dh.id },
    { id: 'lv-used', user_id: dh.id, leave_type: 'annual', start_date: '2026-12-02', end_date: '2026-12-02', hours_per_day: 8, note: '', created_by: dh.id },
    { id: 'lv-plan', user_id: dh.id, leave_type: 'half_pm', start_date: '2026-12-10', end_date: '2026-12-10', hours_per_day: 4, note: '', created_by: dh.id },
  ])
  await page.goto(BASE + `/team/org?date=${DAY}`)
  const inputsOf = (p) => page.getByTestId('balance-inputs').filter({ has: page.getByLabel(`Hire date of ${p.name}`) })
  const setHire = async (p, v) => {
    const box = page.getByLabel(`Hire date of ${p.name}`)
    await box.waitFor()
    await box.fill(v)
    await box.press('Enter')
  }
  const now = async (p) => {
    const b = inputsOf(p).getByTestId('balance-now')
    await b.waitFor()
    return { text: (await b.innerText()).trim(), title: await b.getAttribute('title') }
  }
  await setHire(dh, '2024-03-04')
  const dh1 = await now(dh)
  await setHire(jia, '2026-05-15')
  const jia1 = await now(jia)
  const savedDh = (await state()).leaveBalances.find((b) => b.user_id === dh.id)
  const c5 = report.check({
    name: 'Org Chart: 입사일 → 지금 연차 기간(7/1 ~ 6/30)의 남은 연차 (4년차 16일 / 입사 다음 기간 매달 1일 + 비례)',
    expected: "윤도현(2024-03-04) '→ 14.5일', '4년차 · 07/01~06/30 16일 · 사용 1일 · 예정 0.5일'(03/02 연차는 지난 기간이라 빼지 않음) · 서지아(2026-05-15) '→ 7.93일', '매달 1일 + 비례 1.93일 · 05/15~06/30 7.93일'(6개월 + 15 × 47 / 365) · 저장: 입사일만(잔여 없음)",
    actual: `윤도현 '${dh1.text}', '${dh1.title}' · 서지아 '${jia1.text}', '${jia1.title}' · 저장: 입사 ${savedDh?.hire_date} · 잔여 ${savedDh?.base_days ?? '없음'}`,
    how: 'Hire date of … 입력 → balance-now 글자 · title, localStorage leaveBalances',
    pass: dh1.text === '→ 14.5일' && dh1.title === '4년차 · 07/01~06/30 16일 · 사용 1일 · 예정 0.5일' && jia1.text === '→ 7.93일' && jia1.title === '매달 1일 + 비례 1.93일 · 05/15~06/30 7.93일' && savedDh?.hire_date === '2024-03-04' && savedDh?.base_days == null,
  })
  await report.shot(page, { caption: 'Org Chart: 입사일 → 이번 연차 기간(7/1 ~ 6/30) 연차 자동 계산', marks: [{ target: inputsOf(dh), n: c5, label: '입사일 · 남은 연차' }] })

  // a remaining leave by hand, dated inside the current leave year, counts instead
  await page.getByLabel(`Remaining leave date of ${dh.name}`).fill('2026-12-04')
  const days = page.getByLabel(`Remaining leave of ${dh.name}`)
  await days.fill('10')
  await days.press('Enter')
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="balance-now"]')].some((b) => b.textContent.includes('9.5')))
  const dh2 = await now(dh)
  const savedDh2 = (await state()).leaveBalances.find((b) => b.user_id === dh.id)
  report.check({
    name: '직접 넣은 잔여휴가(기준일이 지금 연차 기간 안)가 있으면 그 값이 우선, 입사일은 그대로',
    expected: "윤도현 잔여 10일 · 기준 2026-12-04 → '→ 9.5일', '12/04 기준 10일 · 예정 0.5일'(12/02 연차는 기준일 전), 저장: 입사 2024-03-04 · 잔여 10 · 2026-12-04",
    actual: `'${dh2.text}', '${dh2.title}', 저장: 입사 ${savedDh2?.hire_date} · 잔여 ${savedDh2?.base_days} · ${savedDh2?.base_date}`,
    how: 'Remaining leave of / date of 입력 → balance-now, localStorage leaveBalances',
    pass: dh2.text === '→ 9.5일' && dh2.title === '12/04 기준 10일 · 예정 0.5일' && savedDh2?.hire_date === '2024-03-04' && savedDh2?.base_days === 10 && savedDh2?.base_date === '2026-12-04',
  })

  // ── 6. the Calendar shows the same; clearing the hire date clears the worked-out leave ──
  await page.goto(BASE + `/team/calendar?date=${DAY}`)
  for (const p of [dh, jia]) {
    const box = page.getByRole('checkbox', { name: p.name, exact: true })
    await box.waitFor()
    if (!(await box.isChecked())) await box.check()
  }
  const rowOf = (p) => page.locator(`[data-testid="leave-balance-row"][data-person="${p.id}"]`)
  await rowOf(jia).getByTestId('leave-balance-days').waitFor()
  await page.waitForTimeout(300)
  const cal = async (p) => (await rowOf(p).innerText()).replace(/\s+/g, ' ').trim()
  const calDh = await cal(dh)
  const calJia = await cal(jia)
  const c6 = report.check({
    name: 'Calendar 팀원정보(2026-12-07, 전 잔여휴가): 같은 값과 근거 (직접 넣은 값 · 입사일 계산) + 입사일 · 근속',
    expected: `${dh.name} 잔여 9.5일 · 입사 2024-03-04 · 근속 2년 9개월 (1,009일) · 12/04 기준 10일 · 예정 0.5일 / ${jia.name} 잔여 7.93일 · 입사 2026-05-15 · 근속 6개월 (207일) · 매달 1일 + 비례 1.93일 · 05/15~06/30 7.93일`,
    actual: `${calDh} / ${calJia}`,
    how: 'Calendar 팀원 체크 → leave-balance-row 글자',
    pass: calDh === `${dh.name} 잔여 9.5일 입사 2024-03-04 · 근속 2년 9개월 (1,009일) 12/04 기준 10일 · 예정 0.5일` && calJia === `${jia.name} 잔여 7.93일 입사 2026-05-15 · 근속 6개월 (207일) 매달 1일 + 비례 1.93일 · 05/15~06/30 7.93일`,
  })
  await report.shot(page, { caption: 'Calendar → 팀원정보: 입사일 · 근속, 입사일로 계산한 연차와 직접 넣은 잔여휴가', marks: [{ target: rowOf(jia).locator('xpath=ancestor::ul[1]'), n: c6, label: '잔여휴가' }] })
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await setHire(jia, '')
  await page.waitForFunction((n) => !document.querySelector(`[aria-label="Hire date of ${n}"]`)?.closest('[data-testid="balance-inputs"]')?.querySelector('[data-testid="balance-now"]'), jia.name)
  const gone = (await state()).leaveBalances.some((b) => b.user_id === jia.id)
  report.check({ name: '입사일을 지우면(잔여휴가도 없으면) 계산도 사라짐', expected: '서지아 남은 일수 표시 없음 · 저장된 줄 없음', actual: `표시 ${await inputsOf(jia).getByTestId('balance-now').count()}개 · 저장된 줄 ${gone ? '있음' : '없음'}`, how: '입사일 칸 비우고 Enter → balance-now, localStorage leaveBalances', pass: !gone && (await inputsOf(jia).getByTestId('balance-now').count()) === 0 })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('readcheck: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
