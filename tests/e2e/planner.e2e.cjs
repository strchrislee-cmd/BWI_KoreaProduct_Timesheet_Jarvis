// 2026-12-06: Gantt Planner (0037) — the team's plan events (a bar from a day to a day, or a one-day ◆ milestone,
// ★ 중요, for chosen people or 팀 전체, a project) on Projects → Gantt → Planner; everyone adds them, the one who
// added it, admins and L3s change or delete them. The Daily Log shows mine quietly at the 30-min Log's right edge
// (going on that day, or a deadline / milestone within 7 days; pointing at it lists them). Home's new widget
// 다가오는 일정 lists the ★ and ◆ of the next two weeks. Home's cards sit 12px apart and rise from below when Home
// opens. Demo mode, made-up names and events. REPORT=1 writes docs/test-reports/<date>-gantt-planner/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'
const DAY = '2026-12-07'

const report = createReport({
  id: 'gantt-planner',
  title: 'Gantt Planner: 팀 일정(막대 · 마일스톤 · 중요) · Daily Log 오른쪽 힌트 · Home 다가오는 일정 · 홈 간격 · 올라오는 애니메이션',
  suite: 'tests/e2e/planner.e2e.cjs',
  request:
    'Gantt Planner 만들어주세요. 호주 본사에서 Wrike로 큰 마일스톤 일정이 나오는데 그걸 넣어 두고, Daily Log 최우측(표시한 부분)에 일정이 있으면 약하게 표시, 마우스를 대면 대략적으로 노출 — 강하게 권고하기보다 약하게. 담당자가 반드시 숙지해야 하는 일정 · 데드라인은 홈판에도. 홈 그리드를 조금 더 가깝게, 홈이 처음 열릴 때 카드가 각자 영역에서 아래에서 위로 올라오듯이. (결정) 팀 공유 · 넣은 사람/관리자/L3 수정 · 담당자 또는 팀 전체 · 막대/마일스톤 + 중요. 힌트는 내 일정(진행 중 + 7일 안 마감). 홈은 새 위젯 다가오는 일정(★ · ◆, 2주).',
  criteria: [
    'Planner: 일정 추가(이름 · 기간/마일스톤 · 중요 · 시작/종료 · 프로젝트 · 담당자 · 메모) → 줄마다 막대 또는 ◆, 오늘 선. 이름 · 기간 · 담당자(없으면 팀 전체)가 줄에 보임.',
    '줄을 누르면 고치기 · 두 번 눌러 삭제. 남이 넣은 일정은 L1/L2에게 읽기만(넣은 사람 표시), 관리자 · L3는 고칠 수 있음.',
    '단위 일 · 주 · 월, 기간 1달 · 3달 · 6달 · 1년, 내 일정만(나 · 팀 전체).',
    'Daily Log: 그날 내 일정(진행 중 · 7일 안 마감)이 있을 때만 30-min Log 오른쪽 끝에 옅은 띠. 저절로 뜨지 않고, 마우스를 대면 목록(이름 · 날짜 · D-n) + Planner 바로가기. 없는 날은 띠도 없음.',
    'Home 다가오는 일정: ★ 중요 · ◆ 마일스톤 중 오늘부터 2주 안에 끝나는 내 것(나 · 팀 전체)만, 가까운 순, D-n. 저장된 예전 배치에도 자동으로 추가.',
    'Home 카드 간격 12px(예전 16px). 처음 열릴 때 카드마다 자기 자리에서 아래→위로(차례로 70ms씩), 동작 줄이기 설정이면 움직이지 않음.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 월 10:00), 데모 모드(관리자) + 데모 팀원(가상 이름), 가상의 일정`)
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
  const rows = () => page.getByTestId('plan-row').evaluateAll((els) => els.map((e) => `${e.dataset.kind === 'milestone' ? '◆' : '▬'}${e.dataset.title}`))
  const rowText = (title) => page.locator(`[data-testid="plan-row"][data-title="${title}"] button`).first().innerText().then((t) => t.replace(/\s+/g, ' ').trim())
  const dialog = page.getByTestId('plan-dialog')
  const planner = `/projects/gantt?view=planner&date=${DAY}`
  // fill the form that is open and save it
  const fill = async ({ title, kind = 'bar', important = false, start, end, people = [], note = '' }) => {
    await page.locator('#plan-title').fill(title)
    await page.getByRole('radio', { name: kind === 'bar' ? /기간/ : /마일스톤/ }).check()
    const star = page.getByRole('checkbox', { name: /중요/ })
    if ((await star.isChecked()) !== important) await star.click()
    await page.locator('#plan-start').fill(start)
    if (kind === 'bar') await page.locator('#plan-end').fill(end)
    for (const name of people) await page.getByTestId('plan-assignees').getByText(name, { exact: true }).click()
    if (note) await page.locator('#plan-note').fill(note)
    await page.getByTestId('plan-save').click()
    await dialog.waitFor({ state: 'detached' })
  }

  await page.clock.setFixedTime(new Date(`${DAY}T10:00:00`))
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByTestId('dock').waitFor()
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  const s0 = await state()
  const me = s0.profiles.find((p) => p.id === 'demo-admin')
  const dh = s0.profiles.find((p) => p.name === '윤도현')
  const jia = s0.profiles.find((p) => p.name === '서지아')

  // ── 1. empty, then add a bar, a milestone and one for someone else ──
  await page.goto(BASE + planner)
  await page.getByTestId('plan-controls').waitFor()
  const empty = (await page.getByTestId('plan-empty').count()) === 1
  await page.getByTestId('plan-add').click()
  await dialog.waitFor()
  await fill({ title: '시제품 1차 검토', important: true, start: '2026-12-07', end: '2026-12-11', people: [me.name, dh.name], note: '본사 일정표 3행' })
  await page.getByTestId('plan-add').click()
  await fill({ title: '중간 점검', kind: 'milestone', start: '2026-12-11' })
  await page.getByTestId('plan-add').click()
  await fill({ title: '본사 출시 승인', kind: 'milestone', start: '2026-12-18' })
  await page.getByTestId('plan-add').click()
  await fill({ title: '외부 시험 의뢰', start: '2026-12-08', end: '2026-12-09', people: [jia.name] })
  await page.getByTestId('plan-add').click()
  await fill({ title: '연말 재고 조사', start: '2026-12-21', end: '2026-12-24' })
  await page.getByTestId('planner').waitFor()
  const r1 = await rows()
  const first = await rowText('시제품 1차 검토')
  const saved = (await state()).planEvents.find((e) => e.title === '시제품 1차 검토')
  const bars = await page.getByTestId('plan-bar').count()
  const diamonds = await page.getByTestId('plan-milestone').count()
  const today = (await page.getByTestId('plan-today').count()) === 1
  const c1 = report.check({
    name: '일정 추가: 막대 · 마일스톤 · 담당자/팀 전체 — 시작일 순으로 한 줄씩, 오늘 선',
    expected: `처음엔 '일정이 없습니다' → ▬시제품 1차 검토 · ▬외부 시험 의뢰 · ◆중간 점검 · ◆본사 출시 승인 · ▬연말 재고 조사(막대 3 · ◆ 2), 첫 줄 '시제품 1차 검토 12/7–12/11 · ${me.name}, ${dh.name}', 저장: 중요 · 담당 2명 · 메모, 오늘 선 1개`,
    actual: `처음 ${empty ? '일정이 없습니다' : '?'} → ${r1.join(' · ')}(막대 ${bars} · ◆ ${diamonds}), 첫 줄 '${first}', 저장: ${saved?.important ? '중요' : '-'} · 담당 ${saved?.assignees.length}명 · ${saved?.note}, 오늘 선 ${today ? 1 : 0}개`,
    how: 'plan-add → plan-dialog 입력 → plan-save, plan-row data-kind/title, plan-bar, plan-milestone, plan-today, localStorage planEvents',
    pass: empty && r1.join('|') === '▬시제품 1차 검토|▬외부 시험 의뢰|◆중간 점검|◆본사 출시 승인|▬연말 재고 조사' && bars === 3 && diamonds === 2 && first.startsWith('시제품 1차 검토') && first.includes(`12/7–12/11 · ${me.name}, ${dh.name}`) && saved?.important === true && saved?.assignees.length === 2 && saved?.note === '본사 일정표 3행' && today,
  })
  const r2text = await rowText('본사 출시 승인')
  report.check({ name: '아무도 고르지 않은 일정은 팀 전체', expected: "'본사 출시 승인 12/18 · 팀 전체'", actual: `'${r2text}'`, how: 'plan-row 이름 칸 글자', pass: r2text === '본사 출시 승인12/18 · 팀 전체' || r2text === '본사 출시 승인 12/18 · 팀 전체' })
  await report.shot(page, { caption: 'Projects → Gantt → Planner: 팀 일정(막대 · ◆ 마일스톤 · ★ 중요), 오늘 선', marks: [{ target: page.getByTestId('planner'), n: c1, label: 'Planner' }, { target: page.getByTestId('plan-add'), n: c1, label: '일정 추가' }] })

  // ── 2. where a bar sits (week scale, from 11/23) ──
  const box = await page.locator('[data-testid="plan-row"][data-title="시제품 1차 검토"] [data-testid="plan-bar"]').evaluate((el) => ({ left: parseFloat(el.style.left), width: parseFloat(el.style.width) }))
  // weeks of 56px from Mon 11/23: 12/07 is the 3rd week's first day → 112px; Mon–Fri = 5/7 of a week = 40px (−2 for the gap)
  report.check({ name: '막대 위치: 주 단위(56px)에서 12/7(월)–12/11(금)', expected: 'left 113px(+1 여백) · width 38px(5/7주 − 2)', actual: `left ${box.left}px · width ${box.width}px`, how: 'plan-bar style left/width', pass: Math.abs(box.left - 113) < 0.5 && Math.abs(box.width - 38) < 0.5 })
  // (2026-12-06, 2) the name is not cut at the bar's end: one event a row, nothing comes after it
  const name2 = await page.locator('[data-testid="plan-row"][data-title="시제품 1차 검토"] [data-testid="plan-bar"]').evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const [bar, text] = [el.getBoundingClientRect(), range.getBoundingClientRect()]
    const hit = document.elementFromPoint((bar.right + text.right) / 2, bar.top + bar.height / 2)
    return { text: el.textContent.trim(), past: Math.round(text.right - bar.right), shown: hit === el }
  })
  report.check({
    name: '막대보다 긴 일정 이름도 자르지 않고 전체(뒤에 다른 막대가 없음)',
    expected: "'시제품 1차 검토' 전체, 막대 끝을 넘어서도 보임",
    actual: `'${name2.text}', 막대 끝에서 ${name2.past}px 더, 넘친 부분 ${name2.shown ? '보임' : '가려짐'}`,
    how: 'plan-bar 글자 범위(Range) 오른쪽 > 막대 오른쪽, 넘친 글자 위치의 elementFromPoint === 막대',
    pass: name2.text === '시제품 1차 검토' && name2.past > 10 && name2.shown,
  })

  // ── 3. scales, spans, mine ──
  const seen = {}
  for (const sc of ['day', 'week', 'month']) {
    await page.locator(`button[data-pscale="${sc}"]`).click()
    await page.waitForFunction((v) => document.querySelector('[data-testid="planner"]')?.dataset.pscale === v, sc)
    seen[sc] = await page.getByTestId('planner').getAttribute('data-buckets')
  }
  await page.getByRole('button', { name: '1달', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('[data-testid="planner"]')?.dataset.buckets === '2')
  const month1 = `${await page.getByTestId('plan-period').innerText()} ${(await rows()).length}줄`
  await page.getByRole('button', { name: '3달', exact: true }).click()
  await page.locator('button[data-pscale="week"]').click()
  await page.getByRole('checkbox', { name: /내 일정만/ }).check()
  const mine = await rows()
  await page.getByRole('checkbox', { name: /내 일정만/ }).uncheck()
  report.check({
    name: '단위 일 · 주 · 월, 기간 1달, 내 일정만(나 · 팀 전체)',
    expected: "3달(11/23~2/20): 일 90칸 · 주 13칸 · 월 4칸 / 1달 · 월: '~ 2026-12-22 5줄'(12/21 시작 일정 포함, 2칸) / 내 일정만: 외부 시험 의뢰(서지아만) 빠짐",
    actual: `3달: 일 ${seen.day}칸 · 주 ${seen.week}칸 · 월 ${seen.month}칸 / 1달 · 월: '${month1}' / 내 일정만: ${mine.join(' · ')}`,
    how: 'data-pscale 버튼 → planner data-buckets, 1달 버튼 → plan-period, 내 일정만 체크',
    pass: seen.day === '90' && seen.week === '13' && seen.month === '4' && month1 === '~ 2026-12-22 5줄' && mine.join('|') === '▬시제품 1차 검토|◆중간 점검|◆본사 출시 승인|▬연말 재고 조사',
  })

  // ── 4. change and delete ──
  await page.locator('[data-testid="plan-row"][data-title="연말 재고 조사"] button').first().click()
  await dialog.waitFor()
  const editTitle = (await page.getByRole('heading', { name: '일정 고치기' }).count()) === 1
  await page.locator('#plan-title').fill('연말 재고 조사 (창고 B)')
  await page.locator('#plan-end').fill('2026-12-23')
  await page.getByTestId('plan-save').click()
  await dialog.waitFor({ state: 'detached' })
  const changed = await rowText('연말 재고 조사 (창고 B)')
  await page.locator('[data-testid="plan-row"][data-title="외부 시험 의뢰"] button').first().click()
  await page.getByRole('button', { name: '삭제', exact: true }).click()
  const asked = (await page.getByRole('button', { name: '한 번 더 누르면 삭제' }).count()) === 1
  await page.getByRole('button', { name: '한 번 더 누르면 삭제' }).click()
  await dialog.waitFor({ state: 'detached' })
  const after = await rows()
  report.check({
    name: '줄을 눌러 고치기, 삭제는 두 번 눌러서',
    expected: "'일정 고치기' → '연말 재고 조사 (창고 B) 12/21–12/23 · 팀 전체', 삭제 → '한 번 더 누르면 삭제' → 외부 시험 의뢰 사라짐(4줄)",
    actual: `${editTitle ? "'일정 고치기'" : '?'} → '${changed}', 삭제 → ${asked ? "'한 번 더 누르면 삭제'" : '?'} → ${after.join(' · ')}(${after.length}줄)`,
    how: 'plan-row 이름 버튼 → plan-dialog, 삭제 버튼 두 번',
    pass: editTitle && changed.includes('12/21–12/23 · 팀 전체') && asked && after.length === 4 && !after.some((t) => t.includes('외부 시험')),
  })

  // ── 5. someone else's event: L1 reads only, L3 changes ──
  const other = { id: 'plan-dh', title: '설계 변경 회의', kind: 'bar', start_date: '2026-12-14', end_date: '2026-12-15', important: false, assignees: [], group_project_id: null, note: '', created_by: dh.id, created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z' }
  await patch('s.planEvents.push(a)', other)
  const asRole = async (role) => {
    await page.goto(BASE + '/settings')
    await page.getByLabel('Demo role').selectOption(role)
    await page.waitForTimeout(300)
    await page.goto(BASE + planner)
    await page.locator('[data-testid="plan-row"][data-title="설계 변경 회의"] button').first().click()
    await dialog.waitFor()
    const r = { disabled: await dialog.evaluate((el) => el.disabled), save: await page.getByTestId('plan-save').count(), del: await page.getByRole('button', { name: '삭제', exact: true }).count(), by: (await page.getByText(/^넣은 사람:/).innerText()).trim() }
    if (role === 'l1') await report.shot(page, { caption: '남이 넣은 일정: L1에게는 읽기만 (넣은 사람 표시)', marks: [{ target: dialog, n: 6, label: '읽기만' }] })
    await page.getByRole('button', { name: 'Close' }).click()
    await dialog.waitFor({ state: 'detached' })
    return r
  }
  const l1 = await asRole('l1')
  const l3 = await asRole('l3')
  await asRole('admin')
  report.check({
    name: '남(윤도현)이 넣은 일정: L1은 읽기만, L3 · 관리자는 고치기',
    expected: `L1: 입력 막힘 · 저장/삭제 없음 · '넣은 사람: ${dh.name} · 넣은 사람 · 관리자 · L3만 고칠 수 있습니다' / L3: 입력 가능 · 저장 · 삭제`,
    actual: `L1: ${l1.disabled ? '입력 막힘' : '입력 가능'} · 저장 ${l1.save} 삭제 ${l1.del} · '${l1.by}' / L3: ${l3.disabled ? '입력 막힘' : '입력 가능'} · 저장 ${l3.save} 삭제 ${l3.del}`,
    how: 'Settings Demo role → plan-dialog fieldset disabled, plan-save, 삭제 버튼, 넣은 사람 글자',
    pass: l1.disabled && l1.save === 0 && l1.del === 0 && l1.by === `넣은 사람: ${dh.name} · 넣은 사람 · 관리자 · L3만 고칠 수 있습니다` && !l3.disabled && l3.save === 1 && l3.del === 1,
  })

  // ── 6. the Daily Log hint ──
  await page.goto(BASE + `/work?date=${DAY}`)
  const hint = page.getByTestId('plan-hint')
  await hint.waitFor()
  const count = await hint.getAttribute('data-count')
  const listBefore = await page.getByTestId('plan-hint-list').count()
  const strip = await hint.boundingBox()
  const card = await hint.locator('xpath=..').boundingBox()
  await hint.hover()
  await page.getByTestId('plan-hint-list').waitFor()
  const items = await page.getByTestId('plan-hint-item').evaluateAll((els) => els.map((e) => `${e.dataset.title}(${e.lastElementChild.textContent.trim()})`))
  const c6 = report.check({
    name: 'Daily Log: 내 일정이 있는 날만 30-min Log 오른쪽 끝에 옅은 띠, 마우스를 대면 목록',
    expected: "띠 1개(일정 2개) · 저절로 안 뜸 · 패널 오른쪽 끝(12px 폭) → 마우스: 시제품 1차 검토(마감 D-4) · 중간 점검(D-4) — 출시 승인(D-11, 7일 넘음) · 남의 일정 · 끝난 일정은 없음",
    actual: `띠 ${await hint.count()}개(일정 ${count}개) · 처음 목록 ${listBefore}개 · 오른쪽 끝까지 ${Math.round(card.x + card.width - (strip.x + strip.width))}px, 폭 ${Math.round(strip.width)}px → 마우스: ${items.join(' · ')}`,
    how: 'plan-hint data-count, plan-hint-list(hover 전후), 띠와 30-min Log 카드의 boundingBox, plan-hint-item',
    pass: count === '2' && listBefore === 0 && card.x + card.width - (strip.x + strip.width) <= 4 && Math.round(strip.width) === 12 && items.join('|') === '시제품 1차 검토(마감 D-4)|중간 점검(D-4)',
  })
  await report.shot(page, { caption: 'Daily Log: 30-min Log 오른쪽 끝의 옅은 띠에 마우스를 대면 Planner 일정', marks: [{ target: hint, n: c6, label: '힌트' }] })
  await page.mouse.move(400, 400)
  await page.goto(BASE + '/work?date=2026-11-02')
  await page.getByTestId('dock').waitFor()
  await page.waitForTimeout(800)
  const none = await page.getByTestId('plan-hint').count()
  await page.goto(BASE + '/work?date=2026-12-16')
  await page.getByTestId('plan-hint').waitFor()
  await page.getByTestId('plan-hint').locator('button').focus()
  const later = await page.getByTestId('plan-hint-item').evaluateAll((els) => els.map((e) => e.dataset.title))
  report.check({
    name: '일정이 없는 날은 띠도 없음 · 다른 날은 그날 기준 (키보드 포커스로도 열림)',
    expected: '11/02: 띠 없음 · 12/16: 본사 출시 승인 · 연말 재고 조사 (창고 B) (7일 안), 끝난 일정은 없음',
    actual: `11/02: 띠 ${none}개 · 12/16: ${later.join(' · ')}`,
    how: '/work?date=… → plan-hint 수, 띠 버튼 focus → plan-hint-item',
    pass: none === 0 && later.join('|') === '본사 출시 승인|연말 재고 조사 (창고 B)',
  })

  // ── 7. Home: 다가오는 일정 ──
  await page.goto(BASE + '/')
  const widget = page.getByTestId('widget-plans')
  await widget.getByTestId('upcoming-plan').first().waitFor()
  const home = await widget.getByTestId('upcoming-plan').evaluateAll((els) => els.map((e) => `${e.dataset.title}(${e.textContent.match(/마감 D-\d+|D-\d+|오늘|내일/)?.[0]})`))
  const titleOf = (await page.locator('[data-widget="plans"] h2, [data-widget="plans"] h3').first().innerText()).trim()
  const c7 = report.check({
    name: 'Home 다가오는 일정: ★ 중요 · ◆ 마일스톤 중 2주 안에 끝나는 내 것, 가까운 순',
    expected: "제목 '다가오는 일정', 시제품 1차 검토(마감 D-4) · 중간 점검(D-4) · 본사 출시 승인(D-11) — 중요하지 않은 막대(재고 조사 · 설계 변경 회의)는 없음",
    actual: `제목 '${titleOf}', ${home.join(' · ')}`,
    how: 'data-widget="plans" 제목, widget-plans 안 upcoming-plan',
    pass: titleOf === '다가오는 일정' && home.join('|') === '시제품 1차 검토(마감 D-4)|중간 점검(D-4)|본사 출시 승인(D-11)',
  })
  await report.shot(page, { caption: 'Home: 새 위젯 다가오는 일정(★ · ◆, 2주)', marks: [{ target: page.locator('[data-widget="plans"]'), n: c7, label: '다가오는 일정' }] })

  // a layout saved before the widget existed gets it at the end
  await patch(
    `const p = s.profiles.find((x) => x.id === 'demo-admin'); p.preferences = { ...p.preferences, home: a, homeKnown: ['today', 'team', 'worklog', 'leave', 'quicklinks', 'notices', 'news'] }`,
    [
      { type: 'today', w: 2, h: 1 },
      { type: 'notices', w: 2, h: 1 },
    ],
  )
  await page.reload()
  await page.getByTestId('home-grid').waitFor()
  await page.waitForTimeout(400)
  const order = await page.locator('[data-widget]').evaluateAll((els) => els.map((e) => e.dataset.widget))
  report.check({ name: '위젯 7개 시절에 저장한 배치에도 다가오는 일정이 끝에 추가', expected: '저장 배치 today · notices (알던 위젯 7개) → today, notices, plans', actual: order.join(', '), how: 'preferences.home · homeKnown 덮어쓰기 → data-widget 순서', pass: order.join('|') === 'today|notices|plans' })

  // ── 8. Home: 12px apart, rising cards ──
  await patch(`const p = s.profiles.find((x) => x.id === 'demo-admin'); delete p.preferences.home; delete p.preferences.homeKnown`)
  await page.reload()
  await page.getByTestId('home-grid').waitFor()
  const gap = await page.getByTestId('home-grid').evaluate((el) => getComputedStyle(el).rowGap + '/' + getComputedStyle(el).columnGap)
  const still = await page.locator('[data-widget] > .te-rise').first().evaluate((el) => getComputedStyle(el).animationName)
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: await ctx.storageState() })
  const p2 = await ctx2.newPage()
  await p2.clock.setFixedTime(new Date(`${DAY}T10:00:00`))
  await p2.goto(BASE + '/')
  await p2.getByTestId('home-grid').waitFor()
  const anim = await p2.locator('[data-widget] > .te-rise').evaluateAll((els) => els.slice(0, 4).map((el) => `${getComputedStyle(el).animationName} ${getComputedStyle(el).animationDelay}`))
  // the last card (delay 7 × 70ms) is still below its place right after Home opens, and in place after the animation
  const lag = (el) => el.getBoundingClientRect().top - el.parentElement.getBoundingClientRect().top
  const mid = await p2.locator('[data-widget] > .te-rise').last().evaluate(lag)
  await p2.waitForTimeout(1500)
  const end = await p2.locator('[data-widget] > .te-rise').last().evaluate(lag)
  // the item cards inside a widget: te-fill, linear, 0.1s apart, after the widget's own card (2026-12-07)
  const rise = await p2.locator('[data-widget]').evaluateAll((els) => {
    const w = els.find((el) => el.querySelectorAll('.te-item').length >= 3)
    if (!w) return null
    const items = [...w.querySelectorAll('.te-item')].slice(0, 3).map((el) => getComputedStyle(el))
    return { widget: w.dataset.widget, names: items.map((s) => s.animationName), timing: items.map((s) => s.animationTimingFunction), delays: items.map((s) => parseFloat(s.animationDelay)) }
  })
  await p2.waitForTimeout(3000)
  const fillAfter = await p2.evaluate(() => `${document.querySelectorAll('.te-fill').length}/${getComputedStyle(document.querySelector('.te-item')).animationName}`)
  await ctx2.close()
  const steps = rise ? rise.delays.slice(1).map((d, k) => +(d - rise.delays[k]).toFixed(2)) : []
  report.check({
    name: '위젯 안 카드들이 아래에서 하나씩 올라옴(일정한 속도), 4초 뒤에는 효과 꺼짐',
    expected: "te-fill × 3 · linear, 첫 카드는 위젯 카드보다 늦게(≥ 0.3s), 간격 0.1s · 0.1s, 4초 뒤 .te-fill 0개 · 'none'",
    actual: rise ? `${rise.widget}: ${rise.names.join('·')} · ${[...new Set(rise.timing)].join('/')}, 지연 ${rise.delays.map((d) => d + 's').join(' · ')} (간격 ${steps.join(' · ')}), 4초 뒤 ${fillAfter}` : '카드 3장 이상인 위젯 없음',
    how: '카드 3장 이상인 첫 위젯의 .te-item animationName · TimingFunction · Delay, 3초 더 기다린 뒤 .te-fill 수 · animationName(reducedMotion 없는 새 창)',
    pass: !!rise && rise.names.every((n) => n === 'te-fill') && rise.timing.every((t) => t === 'linear') && rise.delays[0] >= 0.3 && steps.join('|') === '0.1|0.1' && fillAfter === '0/none',
  })
  const c11 = report.check({
    name: 'Home 카드 간격 12px, 처음 열 때 카드가 자기 자리에서 아래→위로(차례로), 동작 줄이기면 그대로',
    expected: "간격 12px/12px, 애니메이션 te-rise 0s · 0.07s · 0.14s · 0.21s, 마지막 카드가 처음엔 자리보다 아래(> 0px) → 끝나면 제자리(0px), 동작 줄이기 설정: 'none'",
    actual: `간격 ${gap}, 애니메이션 ${anim.join(' · ')}, 마지막 카드 ${mid.toFixed(1)}px → ${end.toFixed(1)}px, 동작 줄이기: '${still}'`,
    how: 'home-grid row/column-gap, .te-rise animationName · animationDelay, 섹션 기준 카드 top(reducedMotion 없는 새 창)',
    pass: gap === '12px/12px' && anim.join('|') === 'te-rise 0s|te-rise 0.07s|te-rise 0.14s|te-rise 0.21s' && mid > 1 && Math.abs(end) < 0.5 && still === 'none',
  })
  await report.shot(page, { caption: 'Home: 카드 간격 12px(예전 16px), 다가오는 일정 위젯 포함 8개', marks: [{ target: page.getByTestId('home-grid'), n: c11, label: '간격 12px' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('planner: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
