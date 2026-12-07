// 2026-12-07: Team → Calendar round. The month runs 일월화수목금토 with the weekend shaded; Request calendar folds (it
// unfolds downwards when opened to write) and Upcoming sits under the month; Upcoming "…" → 일정 수정 fills the same
// form (0038: the person, whoever put it in, an admin); 잔여휴가 became 팀원정보 — 입사일 · 근속 · 잔여휴가, a 5 / 10
// badge from five / ten years on, and every year's anniversary from 30 days before.
// Demo mode, made-up names. REPORT=1 writes docs/test-reports/<date>-teaminfo/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-07'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'teaminfo',
  title: 'Team → Calendar: 일요일 시작 · 주말 구분 · 접히는 Request calendar · Upcoming 일정 수정 · 팀원정보(입사일 · 근속 · 잔여휴가)',
  suite: 'tests/e2e/teaminfo.e2e.cjs',
  request:
    '1) Team의 잔여휴가 표시하는 부분을 팀원정보로 바꾸고, 입사일 · 근속일 · 잔여휴가 3가지 정보 — 10년 근속한 사람 팀 내부에서라도 챙겨주고 싶어서. 2) 휴가 Upcoming의 … 에 닫기 · 삭제만 있는데 일정 수정도. 3) Calendar를 일월화수목금토로, 일요일과 토요일은 배경을 흐릿하게 또는 어둡게 해서 구분이 확 가게. 4) 오른쪽 Request calendar를 접고, 작성하려고 펼치면 아래로 죽 펼쳐지게, 평소에 아래 Upcoming까지 한눈에 — 달력 아래 죽어 있는 영역을 살리는 형태로. (결정) 근속 = 년·개월 + 일수, 매년 기념일 알림 + 5년 지나면 5 · 10년 지나면 10 배지, Upcoming은 달력 아래 빈 영역, 수정은 삭제와 같은 사람(본인 · 넣은 사람 · 관리자) + 등록 창 재사용. ' +
    '(2026-12-07 2차) TEAM에 Upcoming 부분에 ...을 눌렀을때, 닫기, 일정수정, 이일정삭제 라고 되어진 부분을 닫기, 수정, 삭제 이렇게 3가지로 글자 숫자를 줄여주세요.',
  criteria: [
    '달력 머리글이 Sun Mon Tue Wed Thu Fri Sat, 첫 칸이 일요일. 일 · 토 칸은 배경이 평일보다 어둡고, 날짜 숫자는 일요일 빨강 · 토요일 파랑.',
    'Request calendar는 처음에 접혀 있음(제목 줄과 + 작성 버튼만, 입력 칸 높이 0 · 누를 수 없음). Upcoming은 달력 바로 아래(왼쪽 칸), 1440×900 첫 화면 안.',
    '+ 작성을 누르면 아래로 펼쳐짐(움직임을 켜면 높이가 여러 단계로 커짐), 접기를 누르면 다시 접힘. 넣고 나면 접힘.',
    'Upcoming … 에 수정 · 삭제(본인 · 넣은 사람 · 관리자만, 남이 자기 것으로 넣은 일정은 … 없음). (2026-12-07 2차) 글자를 줄여 닫기 · 수정 · 삭제.',
    '일정 수정 → 같은 창이 펼쳐지며 그 일정으로 채워짐(제목 일정 수정, Person은 바꿀 수 없음) → 수정 저장 → 같은 일정이 바뀜(사람 · 넣은 사람 그대로), 새로운 소식(일정 등록)도 새 날짜 · 사유로, 창은 접힘.',
    '팀원정보: 사람마다 입사일 · 근속(년 · 개월 + 일수, 입사일을 1일째로) · 잔여휴가. 입사일이 없으면 입사일 미입력.',
    '배지: 근속 5년부터 5, 10년부터 10. 입사 기념일 30일 전부터 당일까지 n주년 D-n(당일은 오늘 n주년), 해마다.',
    '휴대폰 폭(390)에서 가로 넘침 없음, 페이지 오류 없음.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900 · 390×844, 가짜 시계(${DAY} 월 10:40), 데모 모드 + 데모 팀원(가상 이름), 나는 L2 · 설계팀`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const text = (s) => s.replace(/\s+/g, ' ').trim()

  await page.clock.setFixedTime(new Date(`${DAY}T10:40:00`))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  const s0 = await state()
  const byName = (n) => s0.profiles.find((p) => p.name === n)
  const [seoyun, dohyun, jia, harin] = ['한서윤', '윤도현', '서지아', '오하린'].map(byName)
  // me: L2 in 설계팀 with the four of them. Hire dates: 한서윤 9y 11m (10th anniversary in 13 days), 서지아 10y exactly
  // last month, 윤도현 1y 11m (2nd anniversary in 30 days), me 5 years today, 오하린 none. 윤도현 put in his own leave.
  await page.evaluate(
    ([key, ids]) => {
      const s = JSON.parse(localStorage.getItem(key))
      const me = s.profiles.find((p) => p.id === 'demo-admin')
      me.role = 'l2'
      me.team = '설계팀'
      for (const id of [ids.seoyun, ids.dohyun, ids.jia, ids.harin]) s.profiles.find((p) => p.id === id).team = '설계팀'
      const hire = (user_id, hire_date, base) => ({ user_id, base_date: base?.[0] ?? null, base_days: base?.[1] ?? null, hire_date, updated_by: null, updated_at: '2026-12-01T00:00:00Z' })
      s.leaveBalances = [hire(ids.seoyun, '2016-12-20'), hire(ids.jia, '2016-11-20', ['2026-12-01', 12]), hire(ids.dohyun, '2025-01-06'), hire('demo-admin', '2021-12-07')]
      s.leaves.push({ id: 'lv-dh', user_id: ids.dohyun, leave_type: 'half_am', start_date: '2026-12-11', end_date: '2026-12-11', hours_per_day: 4, note: '병원', created_by: ids.dohyun })
      s.leaves.push({ id: 'lv-me', user_id: 'demo-admin', leave_type: 'biz_trip', start_date: '2026-12-14', end_date: '2026-12-15', hours_per_day: 8, note: '고객사 방문', created_by: 'demo-admin' })
      localStorage.setItem(key, JSON.stringify(s))
    },
    [STORE, { seoyun: seoyun.id, dohyun: dohyun.id, jia: jia.id, harin: harin.id }],
  )
  await page.goto(BASE + `/team/calendar?date=${DAY}`)
  for (const p of [seoyun, jia, dohyun, harin]) {
    const box = page.getByRole('checkbox', { name: p.name, exact: true })
    await box.waitFor()
    if (!(await box.isChecked())) await box.check()
  }
  await page.getByTestId('leave-balance-row').first().waitFor()
  await page.waitForTimeout(300)

  // ── 1. 일월화수목금토, the weekend shaded ──
  const heads = await page.getByTestId('weekday').allInnerTexts()
  const grid = page.getByTestId('month-grid')
  const cells = grid.locator('button[data-day]')
  const firstDay = await cells.first().getAttribute('data-day')
  const firstWeekday = new Date(`${firstDay}T00:00:00Z`).getUTCDay()
  const look = async (day) =>
    grid.locator(`button[data-day="${day}"]`).evaluate((b) => ({ bg: getComputedStyle(b).backgroundColor, num: getComputedStyle(b.firstElementChild).color, weekend: b.dataset.weekend === 'true' }))
  const [sun, mon, sat] = [await look('2026-12-06'), await look('2026-12-07'), await look('2026-12-12')]
  const weekendCount = await grid.locator('button[data-weekend="true"]').count()
  const alpha = (c) => Number((c.match(/rgba?\(([^)]+)\)/)?.[1].split(',')[3] ?? '1').trim())
  const c1 = report.check({
    name: '달력이 일월화수목금토, 일 · 토 칸은 어둡게, 일요일 빨강 · 토요일 파랑',
    expected: "머리글 'Sun Mon Tue Wed Thu Fri Sat', 첫 칸 일요일, 주말 칸 12개(6주 × 2) 배경 있음 · 평일 배경 없음, 숫자 일 빨강 · 토 파랑 · 월 기본",
    actual: `머리글 '${heads.join(' ')}', 첫 칸 ${firstDay}(요일 ${firstWeekday}), 주말 칸 ${weekendCount}개, 배경 일 ${sun.bg} · 토 ${sat.bg} · 월 ${mon.bg}, 숫자 일 ${sun.num} · 토 ${sat.num} · 월 ${mon.num}`,
    how: "weekday 머리글 글자, month-grid button[data-day] 첫 칸의 요일, data-weekend 수, getComputedStyle 배경 · 숫자 색",
    pass:
      heads.join(' ') === 'Sun Mon Tue Wed Thu Fri Sat' &&
      firstWeekday === 0 &&
      weekendCount === 12 &&
      sun.weekend && sat.weekend && !mon.weekend &&
      alpha(sun.bg) > 0 && alpha(sat.bg) > 0 && (mon.bg === 'rgba(0, 0, 0, 0)' || alpha(mon.bg) === 0) &&
      sun.num === 'rgb(192, 38, 45)' && sat.num === 'rgb(29, 78, 216)' && mon.num !== sun.num,
  })
  await report.shot(page, { caption: '달력: 일요일부터 시작, 주말 칸 어둡게 · 일요일 빨강 · 토요일 파랑', marks: [{ target: page.getByTestId('weekday').first(), n: c1, label: 'Sun' }, { target: page.getByTestId('weekday').last(), n: c1, label: 'Sat' }] })

  // ── 2. Request calendar folded; Upcoming under the month, on the first screen ──
  const form = page.getByTestId('request-form')
  const toggle = page.getByTestId('request-toggle')
  const formBox = await form.boundingBox()
  const upHead = page.locator('section', { has: page.getByRole('heading', { name: /^(Upcoming|다가오는 일정)$/ }) })
  const [gridBox, upBox] = [await grid.boundingBox(), await upHead.boundingBox()]
  const toggleText = text(await toggle.innerText())
  const inert = await form.evaluate((e) => e.inert)
  const c2 = report.check({
    name: 'Request calendar는 접혀 있고(+ 작성), Upcoming이 달력 바로 아래 · 첫 화면 안',
    expected: "버튼 '+ 작성' · aria-expanded false, 입력 칸 높이 0 · inert, Upcoming 위쪽 > 달력 아래쪽 · 왼쪽 같음 · 위쪽 < 900",
    actual: `버튼 '${toggleText}' · aria-expanded ${await toggle.getAttribute('aria-expanded')}, 높이 ${Math.round(formBox.height)} · inert ${inert}, Upcoming ${Math.round(upBox.y)} (달력 아래 ${Math.round(gridBox.y + gridBox.height)}, 왼쪽 ${Math.round(upBox.x)} / 달력 카드 ${Math.round(gridBox.x)})`,
    how: 'request-toggle 글자 · aria-expanded, request-form boundingBox · inert, Upcoming 카드와 month-grid의 boundingBox',
    pass: toggleText === '+ 작성' && (await toggle.getAttribute('aria-expanded')) === 'false' && formBox.height < 1 && inert && upBox.y > gridBox.y + gridBox.height && Math.abs(upBox.x - (gridBox.x - 21)) < 30 && upBox.y < 900,
  })
  await report.shot(page, { caption: '평소: Request calendar 접힘 · 달력 아래에 Upcoming (예전에 빈 영역이던 곳)', marks: [{ target: toggle, n: c2, label: '+ 작성' }, { target: upHead, n: c2, label: 'Upcoming' }] })

  // ── 3. it unfolds downwards (motion on), folds back ──
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await toggle.click()
  const heights = []
  for (let i = 0; i < 14; i++) {
    heights.push(Math.round((await form.boundingBox()).height))
    await page.waitForTimeout(25)
  }
  await page.waitForTimeout(350)
  const openH = Math.round((await form.boundingBox()).height)
  const openTop = Math.round((await form.boundingBox()).y)
  const steps = new Set(heights.filter((h) => h > 0 && h < openH)).size
  const c3 = report.check({
    name: '+ 작성 → 아래로 펼쳐짐(높이가 여러 단계로 커짐) · 버튼은 접기',
    expected: '중간 높이 3단계 이상, 다 펼친 높이 > 300, 위쪽은 그대로(아래로 펼침), 버튼 접기 · aria-expanded true',
    actual: `높이 ${heights.join(' → ')} → ${openH} (중간 ${steps}단계), 위쪽 ${Math.round(formBox.y)} → ${openTop}, 버튼 '${text(await toggle.innerText())}' · aria-expanded ${await toggle.getAttribute('aria-expanded')}`,
    how: '움직임 켜고 request-toggle 누른 뒤 25ms마다 request-form 높이',
    pass: steps >= 3 && openH > 300 && Math.abs(openTop - formBox.y) < 16 && text(await toggle.innerText()) === '접기' && (await toggle.getAttribute('aria-expanded')) === 'true',
  })
  await report.shot(page, { caption: '+ 작성: 아래로 펼쳐진 Request calendar', marks: [{ target: form, n: c3, label: '펼친 입력 칸' }] })
  await toggle.click()
  await page.waitForTimeout(450)
  const foldedAgain = Math.round((await form.boundingBox()).height)
  await page.emulateMedia({ reducedMotion: 'reduce' })

  // put one in for 서지아 (so there is a 새로운 소식 to follow) — the form folds after
  await toggle.click()
  await page.getByRole('combobox', { name: 'Person' }).selectOption(jia.id)
  await page.getByLabel('From', { exact: true }).fill('2026-12-09')
  await page.getByLabel('To', { exact: true }).fill('2026-12-09')
  await page.getByPlaceholder(/사유/).fill('이사')
  await page.getByRole('button', { name: 'Submit' }).click()
  const jiaCard = page.getByTestId('leave-item').filter({ hasText: '이사' })
  await jiaCard.waitFor()
  await page.waitForTimeout(200)
  const afterSubmit = Math.round((await form.boundingBox()).height)
  report.check({
    name: '접기 → 다시 접힘, 넣고 나면(Submit) 접힘',
    expected: '접기 뒤 높이 0, Submit 뒤 높이 0 · Upcoming에 새 카드',
    actual: `접기 뒤 ${foldedAgain}, Submit 뒤 ${afterSubmit} · 카드 ${await jiaCard.count()}장`,
    how: 'request-form 높이, leave-item 중 사유 이사',
    pass: foldedAgain === 0 && afterSubmit === 0 && (await jiaCard.count()) === 1,
  })

  // ── 4. "…": 수정 · 삭제 for the same people (the row reads 닫기 · 수정 · 삭제 since the same day's 2nd round) ──
  await jiaCard.getByRole('button', { name: /More for/ }).click()
  const editBtn = page.getByRole('button', { name: 'Edit leave' })
  await editBtn.waitFor()
  const menuButtons = (await jiaCard.locator('button:not([aria-label^="More for"])').allInnerTexts()).map(text)
  const dhCard = page.getByTestId('leave-item').filter({ hasText: '병원' })
  const dhMenu = await dhCard.getByRole('button', { name: /More for/ }).count()
  const c4 = report.check({
    name: 'Upcoming … 에 닫기 · 수정 · 삭제, 남이 자기 것으로 넣은 일정은 … 없음',
    expected: "내가 넣은 서지아 일정: 닫기 · 수정 · 삭제 / 윤도현이 자기 것으로 넣은 일정: … 0개",
    actual: `${menuButtons.join(' · ')} / … ${dhMenu}개`,
    how: 'leave-item(이사)의 More for → 버튼 글자, leave-item(병원)의 More for 수',
    pass: menuButtons.join(' · ') === '닫기 · 수정 · 삭제' && dhMenu === 0,
  })
  await report.shot(page, { caption: 'Upcoming … : 닫기 · 수정 · 삭제', marks: [{ target: editBtn, n: c4, label: '수정' }] })

  // ── 5. 일정 수정 → the same form, filled; save → the same leave changes, the news follows, the form folds ──
  await editBtn.click()
  await page.waitForTimeout(300)
  const title = text(await page.locator('section', { has: toggle }).locator('h2').innerText())
  const personSel = page.getByRole('combobox', { name: 'Person' })
  const filled = {
    person: await personSel.inputValue(),
    disabled: await personSel.isDisabled(),
    from: await page.getByLabel('From', { exact: true }).inputValue(),
    to: await page.getByLabel('To', { exact: true }).inputValue(),
    note: await page.getByPlaceholder(/사유/).inputValue(),
  }
  await page.getByLabel('To', { exact: true }).fill('2026-12-10')
  await page.getByPlaceholder(/사유/).fill('이사 (이틀)')
  await report.shot(page, { caption: '일정 수정: 같은 창이 그 일정으로 채워져 펼쳐짐(Person은 고정)', marks: [{ target: page.locator('section', { has: toggle }), n: c4 + 1, label: '일정 수정' }] })
  const s0b = await state()
  const before = s0b.leaves.find((l) => l.note === '이사')
  await page.getByRole('button', { name: '수정 저장' }).click()
  const edited = page.getByTestId('leave-item').filter({ hasText: '이사 (이틀)' })
  await edited.waitFor()
  await page.waitForTimeout(200)
  const s1 = await state()
  const after = s1.leaves.find((l) => l.id === before.id)
  const news = s1.teamNews.filter((n) => n.kind === 'leave' && n.ref_id === before.id)
  const editedText = text(await edited.innerText())
  const c5 = report.check({
    name: '일정 수정 → 그 일정으로 채워진 창(Person 고정) → 수정 저장: 같은 일정이 바뀜, 사람 · 넣은 사람 그대로, 새로운 소식도 따라감, 창 접힘',
    expected: `제목 '일정 수정', 채움 서지아(고정) · 2026-12-09 ~ 2026-12-09 · 이사 / 저장 같은 id · 12-09~12-10 · user 서지아 · created_by 나 · 일정 수 그대로, 소식 1건 '12/09–12/10 · 이사 (이틀)', 카드 '… 12/09–12/10 · 2일', 창 높이 0`,
    actual: `제목 '${title}', 채움 ${filled.person === jia.id ? '서지아' : filled.person}(${filled.disabled ? '고정' : '바꿀 수 있음'}) · ${filled.from} ~ ${filled.to} · ${filled.note} / 저장 ${after?.id === before.id ? '같은 id' : '다른 id'} · ${after?.start_date.slice(5)}~${after?.end_date.slice(5)} · user ${after?.user_id === jia.id ? '서지아' : after?.user_id} · created_by ${after?.created_by === 'demo-admin' ? '나' : after?.created_by} · 일정 ${s1.leaves.length}개, 소식 ${news.length}건 '${news[0]?.detail}', 카드 '${editedText}', 창 높이 ${Math.round((await form.boundingBox()).height)}`,
    how: "… → 일정 수정, Person/From/To/사유 값, To · 사유 바꾸고 수정 저장 → localStorage leaves · teamNews, leave-item 글자, request-form 높이",
    pass:
      title === '일정 수정' &&
      filled.person === jia.id && filled.disabled && filled.from === '2026-12-09' && filled.to === '2026-12-09' && filled.note === '이사' &&
      after?.end_date === '2026-12-10' && after?.note === '이사 (이틀)' && after?.user_id === jia.id && after?.created_by === 'demo-admin' &&
      s1.leaves.length === s0b.leaves.length &&
      news.length === 1 && news[0].detail === '12/09–12/10 · 이사 (이틀)' &&
      editedText.includes('12/09–12/10 · 2일') &&
      Math.round((await form.boundingBox()).height) === 0,
  })
  await report.shot(page, { caption: '수정 저장 뒤: Upcoming 카드가 새 날짜 · 사유로, 창은 접힘', marks: [{ target: edited, n: c5, label: '고친 일정' }] })

  // ── 6. 팀원정보: 입사일 · 근속 · 잔여휴가 ──
  const infoCard = page.locator('section', { has: page.getByRole('heading', { name: '팀원정보' }) })
  const rowOf = (id) => page.locator(`[data-testid="leave-balance-row"][data-person="${id}"]`)
  const line = async (id) => text(await rowOf(id).getByTestId('service-line').innerText())
  const lines = { seoyun: await line(seoyun.id), jia: await line(jia.id), dohyun: await line(dohyun.id), harin: await line(harin.id) }
  const days = async (id) => text(await rowOf(id).getByTestId('leave-balance-days').innerText())
  const c6 = report.check({
    name: '잔여휴가 → 팀원정보: 입사일 · 근속(년 · 개월 + 일수) · 잔여휴가, 입사일이 없으면 미입력',
    expected: "제목 팀원정보, 한서윤 '입사 2016-12-20 · 근속 9년 11개월 (3,640일)' · 서지아 '입사 2016-11-20 · 근속 10년 (3,670일)' 잔여 10일 · 윤도현 '입사 2025-01-06 · 근속 1년 11개월 (701일)' · 오하린 '입사일 미입력' 잔여 미입력",
    actual: `제목 ${await infoCard.count() ? '팀원정보' : '없음'}, 한서윤 '${lines.seoyun}' · 서지아 '${lines.jia}' 잔여 ${await days(jia.id)} · 윤도현 '${lines.dohyun}' · 오하린 '${lines.harin}' 잔여 ${await days(harin.id)}`,
    how: 'leave-balance-row[data-person]의 service-line · leave-balance-days 글자',
    pass:
      (await infoCard.count()) === 1 &&
      lines.seoyun === '입사 2016-12-20 · 근속 9년 11개월 (3,640일)' &&
      lines.jia === '입사 2016-11-20 · 근속 10년 (3,670일)' &&
      lines.dohyun === '입사 2025-01-06 · 근속 1년 11개월 (701일)' &&
      lines.harin === '입사일 미입력' &&
      (await days(jia.id)) === '10일' &&
      (await days(harin.id)) === '미입력',
  })
  await report.shot(page, { caption: '팀원정보: 입사일 · 근속 · 잔여휴가', marks: [{ target: infoCard.locator('ul'), n: c6, label: '팀원정보' }] })

  // ── 7. 배지 5 · 10, 매년 기념일 ──
  const badge = async (id) => ((await rowOf(id).getByTestId('service-badge').count()) ? text(await rowOf(id).getByTestId('service-badge').innerText()) : '-')
  const ann = async (id) => ((await rowOf(id).getByTestId('anniversary').count()) ? text(await rowOf(id).getByTestId('anniversary').innerText()) : '-')
  const meRow = rowOf('demo-admin')
  const got = {
    seoyun: [await badge(seoyun.id), await ann(seoyun.id)],
    jia: [await badge(jia.id), await ann(jia.id)],
    dohyun: [await badge(dohyun.id), await ann(dohyun.id)],
    me: [await badge('demo-admin'), await ann('demo-admin')],
    harin: [await badge(harin.id), await ann(harin.id)],
  }
  const c7 = report.check({
    name: '배지: 5년부터 5 · 10년부터 10, 입사 기념일 30일 전부터 n주년 D-n · 당일 오늘 n주년(해마다)',
    expected: '한서윤 5 · 10주년 D-13 / 서지아 10 · - / 윤도현 - · 2주년 D-30 / 나 5 · 오늘 5주년 / 오하린 - · -',
    actual: Object.entries(got).map(([k, v]) => `${{ seoyun: '한서윤', jia: '서지아', dohyun: '윤도현', me: '나', harin: '오하린' }[k]} ${v.join(' · ')}`).join(' / '),
    how: 'leave-balance-row의 service-badge · anniversary 글자',
    pass:
      got.seoyun.join() === '5,10주년 D-13' &&
      got.jia.join() === '10,-' &&
      got.dohyun.join() === '-,2주년 D-30' &&
      got.me.join() === '5,오늘 5주년' &&
      got.harin.join() === '-,-',
  })
  await report.shot(page, {
    caption: '배지(5 · 10)와 입사 기념일',
    marks: [
      { target: rowOf(seoyun.id).getByTestId('anniversary'), n: c7, label: '10주년 D-13' },
      { target: rowOf(jia.id).getByTestId('service-badge'), n: c7, label: '10' },
      { target: meRow.getByTestId('anniversary'), n: c7, label: '오늘 5주년' },
    ],
  })

  // ── 8. phone width, no errors ──
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(300)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  const phoneFolded = Math.round((await form.boundingBox()).height)
  report.check({ name: '휴대폰 폭: 가로 넘침 없음, Request calendar 접힘', expected: '넘침 0px, 높이 0', actual: `넘침 ${overflow}px, 높이 ${phoneFolded}`, how: 'scrollWidth − innerWidth, request-form 높이', pass: overflow <= 0 && phoneFolded === 0 })
  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('teaminfo: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
