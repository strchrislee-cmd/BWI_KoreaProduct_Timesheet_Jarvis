// 2026-12-02: 팀원 일정 대신 넣기 (0032). On the Calendar, Request calendar has a Person select: me, anyone of my
// Org Chart team (any level, above or below), anyone for an admin. It applies at once; the card shows "등록: 이름";
// the person's team gets a 새로운 소식 (업무 · 일정 등록) that opens the Calendar. The person, whoever put it in, or an
// admin may delete it (deleting also takes the news away).
// Demo mode, made-up names. REPORT=1 writes docs/test-reports/<date>-leaveset/.
const { chromium } = require('playwright')
const { autoConfirm } = require('./confirm.cjs')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-02'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'leaveset',
  title: '팀원 일정 대신 넣기: Person 선택 · 바로 적용 · 등록: 이름 · 새로운 소식(일정 등록) · 지우기 권한',
  suite: 'tests/e2e/leaveset.e2e.cjs',
  request:
    'team의 스케줄을 직접 설정할 수 있게 — 레벨 위 · 레벨 아래 모두 직접 설정. (결정) 바로 적용(누가 넣었는지 카드에 "등록: 이름") · 같은 팀 모두(조직도 팀, 레벨 무관, 관리자는 모두) · 새로운 소식에 남기기. 지우기는 본인 · 넣은 사람 · 관리자.',
  criteria: [
    'Request calendar 맨 위 Person: 나 + 같은 조직도 팀 사람(위 레벨 · 아래 레벨 모두). 다른 팀은 없음. 관리자는 모두.',
    '다른 사람을 고르고 Submit → 그 사람 일정으로 바로 들어감(created_by = 나), 달력에 그 사람이 체크되고 Upcoming 카드 첫 줄에 "등록: 나"(2026-12-04: 둘째 줄에서 첫 줄로).',
    '그 사람 팀의 새로운 소식 → 업무에 "일정 등록"(제목 이름 · 종류, 내용 날짜 · 사유), 누르면 Calendar로.',
    '다른 사람이 나에게 넣은 일정: "등록: 그 사람", 나는 지울 수 있음(…). 남이 남에게 넣은 일정은 … 없음.',
    '내가 넣은 일정 … → 삭제 → 일정과 새로운 소식이 함께 빠짐.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await autoConfirm(page)
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 수 10:40), 데모 모드 + 데모 팀원(가상 이름), 나는 L2 · 설계팀`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const press = async (locator) => {
    await page.mouse.move(700, 10)
    await locator.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(300)
    await locator.click()
  }
  const text = (s) => s.replace(/\s+/g, ' ').trim()

  await page.clock.setFixedTime(new Date(`${DAY}T10:40:00`))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  const s0 = await state()
  const me = s0.profiles.find((p) => p.id === 'demo-admin')
  const byName = (n) => s0.profiles.find((p) => p.name === n)
  const [seoyun, dohyun, jia, harin] = ['한서윤', '윤도현', '서지아', '오하린'].map(byName)
  // me: L2 in 설계팀; 한서윤 (L3, above) joins 설계팀 too. 윤도현 put one in for me and one for 서지아.
  await page.evaluate(
    ([key, ids]) => {
      const s = JSON.parse(localStorage.getItem(key))
      const meP = s.profiles.find((p) => p.id === 'demo-admin')
      meP.role = 'l2'
      meP.team = '설계팀'
      s.profiles.find((p) => p.id === ids.seoyun).team = '설계팀'
      s.leaves.push({ id: 'lv-forme', user_id: 'demo-admin', leave_type: 'biz_trip', start_date: '2026-12-04', end_date: '2026-12-04', hours_per_day: 8, note: '고객사 방문', created_by: ids.dohyun })
      s.leaves.push({ id: 'lv-forjia', user_id: ids.jia, leave_type: 'annual', start_date: '2026-12-07', end_date: '2026-12-07', hours_per_day: 8, note: '이사', created_by: ids.dohyun })
      meP.preferences.leaveTeam = []
      localStorage.setItem(key, JSON.stringify(s))
    },
    [STORE, { seoyun: seoyun.id, dohyun: dohyun.id, jia: jia.id }],
  )

  // ── 1. Person: me and my team, above and below ──
  await page.goto(BASE + `/team/calendar?date=${DAY}`)
  const person = page.getByRole('combobox', { name: 'Person' })
  await person.waitFor()
  // Request calendar is folded until opened (2026-12-07)
  await page.getByTestId('request-toggle').click()
  const options = (await person.locator('option').allInnerTexts()).map(text)
  const expectedOpts = [`나-${me.name}`, seoyun.name, dohyun.name, jia.name]
  const c1 = report.check({
    name: 'Person: 나 + 같은 조직도 팀(위 레벨 한서윤 L3, 아래 레벨 윤도현 · 서지아 L1), 다른 팀(오하린 · 강민호) 없음',
    expected: `[${expectedOpts.join(', ')}] (순서 무관), 처음 선택은 나`,
    actual: `[${options.join(', ')}], 처음 선택 '${text(await person.locator('option:checked').innerText())}'`,
    how: 'Request calendar의 Person select 항목',
    pass: [...options].sort().join('|') === [...expectedOpts].sort().join('|') && options[0] === `나-${me.name}` && (await person.inputValue()) === 'demo-admin',
  })

  // ── 2. put one in for 서지아 ──
  await person.selectOption(jia.id)
  const hint = text(await page.locator('section', { hasText: /Request calendar|일정 신청/ }).locator('p.text-primary').innerText())
  await page.getByLabel('From', { exact: true }).fill('2026-12-10')
  await page.getByLabel('To', { exact: true }).fill('2026-12-11')
  await page.getByPlaceholder(/사유/).fill('대신 등록 테스트')
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: 'Request calendar: Person에서 같은 팀 사람을 고르면 그 사람 일정으로 바로 들어감', marks: [{ target: person, n: c1, label: 'Person' }] })
  await page.getByRole('button', { name: 'Submit' }).click()
  const items = page.getByTestId('leave-item')
  const mineCard = items.filter({ hasText: '대신 등록 테스트' })
  await mineCard.waitFor()
  const s1 = await state()
  const row = s1.leaves.find((l) => l.note === '대신 등록 테스트')
  const checked = s1.profiles.find((p) => p.id === 'demo-admin').preferences.leaveTeam ?? []
  const cardText = text(await mineCard.innerText())
  const c2 = report.check({
    name: '서지아를 고르고 Submit → 서지아 일정으로 바로(created_by = 나), 달력에 서지아 체크, 카드에 "등록: 나"',
    expected: `안내 '서지아의 일정으로 바로 들어갑니다 …', 저장 user_id=서지아 · created_by=demo-admin, 체크 [서지아], 카드 '대신 등록 테스트 등록: 나 8일 후 시작 서지아 Annual leave 12/10–12/11 · 2일', 달력 칩 2개`,
    actual: `안내 '${hint.slice(0, 22)}…', 저장 user_id=${row?.user_id === jia.id ? '서지아' : row?.user_id} · created_by=${row?.created_by}, 체크 [${checked.map((id) => s1.profiles.find((p) => p.id === id)?.name).join(', ')}], 카드 '${cardText}', 달력 칩 ${await page.locator(`[data-testid="leave-chip"][data-person="${jia.id}"]`).count()}개`,
    how: 'Person=서지아 → From/To/사유 → Submit, localStorage leaves · leaveTeam, leave-item 글자, leave-chip[data-person]',
    pass:
      hint.startsWith('서지아의 일정으로 바로 들어갑니다') &&
      row?.user_id === jia.id &&
      row?.created_by === 'demo-admin' &&
      checked.join() === jia.id &&
      cardText === '대신 등록 테스트 등록: 나 8일 후 시작 서지아 Annual leave 12/10–12/11 · 2일' &&
      (await page.locator(`[data-testid="leave-chip"][data-person="${jia.id}"]`).count()) >= 2,
  })

  // ── 3. what others put in ──
  const forMe = items.filter({ hasText: '고객사 방문' })
  const forJia = items.filter({ hasText: '이사' })
  const forMeText = text(await forMe.innerText())
  const forJiaText = text(await forJia.innerText())
  const menuOf = async (l) => ((await l.locator('button[aria-label^="More for"]').count()) ? 'O' : '-')
  const c3 = report.check({
    name: '윤도현이 나에게 넣은 일정: "등록: 윤도현", 나는 지울 수 있음(…) · 윤도현이 서지아에게 넣은 일정: … 없음 · 내가 넣은 일정: …',
    expected: `'고객사 방문 등록: 윤도현 2일 후 시작 ${me.name} Business trip 12/04 · 1일' …O, '이사 등록: 윤도현 5일 후 시작 서지아 Annual leave 12/07 · 1일' …-, 대신 등록 테스트 …O`,
    actual: `'${forMeText}' …${await menuOf(forMe)}, '${forJiaText}' …${await menuOf(forJia)}, 대신 등록 테스트 …${await menuOf(mineCard)}`,
    how: 'leave-item 글자 · button[aria-label^="More for"] 유무(나는 L2, 관리자 아님)',
    pass:
      forMeText === `고객사 방문 등록: 윤도현 2일 후 시작 ${me.name} Business trip 12/04 · 1일` &&
      forJiaText === '이사 등록: 윤도현 5일 후 시작 서지아 Annual leave 12/07 · 1일' &&
      (await menuOf(forMe)) === 'O' &&
      (await menuOf(forJia)) === '-' &&
      (await menuOf(mineCard)) === 'O',
  })
  const upcoming = page.locator('section', { has: page.getByTestId('leave-item') })
  await upcoming.evaluate((e) => e.scrollIntoView({ block: 'end' }))
  await page.mouse.move(700, 10)
  await page.waitForTimeout(300)
  await report.shot(page, { caption: 'Upcoming: 넣은 사람이 다르면 "등록: 이름" · 지울 수 있는 것에만 …', marks: [{ target: mineCard, n: c2, label: '내가 서지아에게' }, { target: forMe, n: c3, label: '윤도현이 나에게' }, { target: forJia, n: c3, label: '… 없음' }] })

  // ── 4. 새로운 소식 → 업무: 일정 등록 ──
  const news = s1.teamNews.filter((n) => n.kind === 'leave')
  await page.goto(BASE + '/')
  const widget = page.getByTestId('news')
  await widget.waitFor()
  await press(widget.getByRole('tab', { name: /업무/ }))
  const item = widget.locator('[data-testid="news-item"][data-kind="leave"]')
  await item.waitFor()
  const itemText = text(await item.innerText())
  const href = await item.locator('a').getAttribute('href')
  const c4 = report.check({
    name: '서지아 팀(설계팀)의 새로운 소식 → 업무에 "일정 등록"(나 · 서지아 · Annual leave · 12/10–12/11 · 사유), 누르면 Calendar',
    expected: "저장 1건(tab work · team 설계팀 · actor 나 · ref = 그 일정), 카드 글자 '서지아 · Annual leave (시간) 나 일정 등록 12/10–12/11 · 대신 등록 테스트', 링크 /team/calendar",
    actual: `저장 ${news.length}건(${news.map((n) => `tab ${n.tab} · team ${n.team} · actor ${n.actor_id === 'demo-admin' ? '나' : n.actor_id} · ref ${n.ref_id === row?.id ? '그 일정' : n.ref_id}`).join('; ')}), 글자 '${itemText}', 링크 ${href}`,
    how: 'localStorage teamNews(kind leave), Home 새로운 소식 업무 탭의 news-item[data-kind=leave]',
    pass:
      news.length === 1 &&
      news[0].tab === 'work' &&
      news[0].team === '설계팀' &&
      news[0].actor_id === 'demo-admin' &&
      news[0].ref_id === row?.id &&
      /^서지아 · Annual leave .+ 나 일정 등록 12\/10–12\/11 · 대신 등록 테스트$/.test(itemText) &&
      href === '/team/calendar',
  })
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: 'Home 새로운 소식 → 업무: 일정 등록', marks: [{ target: item, n: c4, label: '일정 등록' }] })
  await press(item.locator('a'))
  await page.waitForURL(/\/team\/calendar/)

  // ── 5. delete what I put in: the leave and its news go ──
  const again = page.getByTestId('leave-item').filter({ hasText: '대신 등록 테스트' })
  await again.waitFor()
  await press(again.getByRole('button', { name: /^More for/ }))
  await press(again.getByRole('button', { name: 'Delete leave' }))
  await again.waitFor({ state: 'detached' })
  const s2 = await state()
  report.check({
    name: '내가 넣은 일정 … → 삭제 → 일정과 새로운 소식이 함께 빠짐',
    expected: '저장소에 그 일정 없음, teamNews kind leave 0건',
    actual: `일정 ${s2.leaves.some((l) => l.id === row?.id) ? '남음' : '없음'}, 일정 등록 소식 ${s2.teamNews.filter((n) => n.kind === 'leave').length}건`,
    how: '새로운 소식에서 Calendar로 → 카드 … → Delete leave, localStorage',
    pass: !s2.leaves.some((l) => l.id === row?.id) && s2.teamNews.filter((n) => n.kind === 'leave').length === 0,
  })

  // ── 6. an admin may put leave in for anyone ──
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key))
    s.profiles.find((p) => p.id === 'demo-admin').role = 'admin'
    localStorage.setItem(key, JSON.stringify(s))
  }, STORE)
  await page.reload()
  await person.waitFor()
  const adminOpts = (await person.locator('option').allInnerTexts()).map(text)
  report.check({
    name: '관리자: Person에 모든 팀원(다른 팀 오하린 · 강민호 포함, 관리자 본인은 빠짐 — 2026-12-04)',
    expected: `${s0.profiles.length - 1}명(관리자인 나 빼고), 오하린 포함, 나- 없음`,
    actual: `${adminOpts.length}명, 오하린 ${adminOpts.includes(harin.name) ? '포함' : '없음'}, 나- ${adminOpts.some((o) => o.startsWith('나-')) ? '있음' : '없음'}`,
    how: '역할을 admin으로 바꾸고 다시 열기 → Person 항목 수',
    pass: adminOpts.length === s0.profiles.length - 1 && adminOpts.includes(harin.name) && !adminOpts.some((o) => o.startsWith('나-')),
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('leaveset: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
