// 2026-12-06: Projects → Gantt Chart. History: the Daily Log as bars — one row per project (Non-Work left out),
// time by 1 · 2 · 4 hours, day, week or month, from a start day to the date above; rows move up and down by
// their handle (the order is kept); 재생 steps through the buckets that have a record up to the latest one.
// Planner (0037) has its own suite (planner.e2e.cjs); here only its tab. Demo mode, made-up records. REPORT=1 writes docs/test-reports/<date>-gantt-history/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'
const DAY = '2026-12-04'

const report = createReport({
  id: 'gantt-history',
  title: 'Gantt Chart: History(시간 단위 · 프로젝트 순서 · 애니메이션) · Planner 탭',
  suite: 'tests/e2e/gantt.e2e.cjs',
  request:
    'Project 탭에 Gantt Chart 기능 추가. Planner와 History 두 가지. History는 프로젝트별로 내 업무 흐름을 1시간 · 2시간 · 4시간 · 일 · 주 · 월 단위로. 가로축은 시계열, 세로축은 프로젝트, 세로축의 프로젝트는 위아래로 이동 가능. 기준 시간대별 애니메이션 버튼을 누르면 특정 시간 간격으로 지정 범위부터 최근 날짜까지 업무 기록을 따라 흘러가게. (결정) 이번에는 History만, Planner는 "준비 중"으로 두고 다음에.',
  criteria: [
    'Projects 탭에 Gantt Chart(내 프로젝트와 Mapping 사이), 그 안에 Planner(준비 중) · History 탭, History가 먼저 열림.',
    'History: 세로는 프로젝트(기간 안에서 처음 기록한 순서, Non-Work 제외), 가로는 시간. 기본은 최근 2주 · 일 단위. 이어진 칸은 한 막대, 칸마다 시간.',
    '단위 1시간 · 2시간 · 4시간 · 일 · 주 · 월로 바꾸면 가로 칸이 그 단위로. 시간 단위는 기록이 있는 시간대만.',
    '줄 앞 손잡이를 끌어 프로젝트를 위아래로 옮기고, 새로고침해도 그 순서.',
    '재생: 기간의 처음부터 기록이 있는 칸만 차례로(지나간 칸까지만 보임, 지금 칸과 프로젝트 표시) 가장 최근 기록까지. 일시정지 · 이어서 재생 · 전체 보기, 간격 0.2–2초.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 금 17:30), 데모 모드(관리자), 가상의 기록`)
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
  const gantt = page.getByTestId('gantt')
  const rows = () => page.getByTestId('gantt-row').evaluateAll((els) => els.map((e) => ({ key: e.dataset.key, name: e.dataset.name, hours: e.querySelector('[data-reorder] span:last-child').textContent.trim(), bars: [...e.querySelectorAll('[data-testid="gantt-bar"]')].map((b) => `${b.dataset.start}+${b.dataset.len}`), cells: [...e.querySelectorAll('[data-testid="gantt-cell"]')].map((c) => Number(c.dataset.i)) })))
  const attr = (name) => gantt.getAttribute(name)

  await page.clock.setFixedTime(new Date(`${DAY}T17:30:00`))
  await page.goto(BASE + `/projects?date=${DAY}`)
  await page.getByTestId('dock').waitFor()
  const s0 = await state()
  const id = (key) => s0.projects.find((p) => p.system_key === key).id
  const [G, M, S, X] = [id('general'), id('meeting'), id('support'), '~사내 개선']
  const tag = (k) => ({ [G]: '일반', [M]: '회의', [S]: 'Support', [X]: '사내 개선' })[k] ?? k
  // my Daily Log of two weeks (and one record in October): [day, project, first half hour, how many]
  const plan = [
    ['2026-10-15', G, 18, 2],
    ['2026-11-24', G, 18, 4], ['2026-11-24', M, 26, 2],
    ['2026-11-25', G, 18, 2], ['2026-11-25', S, 20, 4],
    ['2026-11-26', S, 18, 6],
    ['2026-11-30', M, 18, 2], ['2026-11-30', null, 20, 2],
    ['2026-12-01', G, 28, 8],
    ['2026-12-03', S, 18, 2], ['2026-12-03', G, 20, 2],
    ['2026-12-04', G, 18, 6], ['2026-12-04', M, 32, 2],
  ]
  const slots = plan.flatMap(([d, p, first, n]) => Array.from({ length: n }, (_, k) => ({ user_id: 'demo-admin', work_date: d, slot_index: first + k, kind: 'work', group_project_id: p, label: p ? '' : '사내 개선', description: '검토', details: '', focus: null, work_type_id: null })))
  // lunch (Non-Work) is not a project
  slots.push({ user_id: 'demo-admin', work_date: '2026-11-26', slot_index: 24, kind: 'nonwork', group_project_id: null, label: '점심', description: '', details: '', focus: null, work_type_id: null })
  await patch('s.slots.push(...a)', slots)

  // ── 1. the tab, Planner (준비 중) and History ──
  await page.goto(BASE + `/projects?date=${DAY}`)
  const tabs = (await page.locator('main nav').first().getByRole('link').allInnerTexts()).map((t) => t.trim())
  await page.getByRole('link', { name: 'Gantt Chart' }).click()
  await gantt.waitFor()
  const sub = await page.getByRole('tablist', { name: 'Gantt Chart' }).getByRole('tab').evaluateAll((els) => els.map((e) => `${e.textContent.trim()}${e.getAttribute('aria-selected') === 'true' ? '*' : ''}`))
  await page.getByRole('tab', { name: /Planner/ }).click()
  await page.getByTestId('plan-controls').waitFor()
  const planner = (await page.getByTestId('plan-empty').innerText()).trim()
  await page.getByRole('tab', { name: 'History' }).click()
  await gantt.waitFor()
  report.check({
    name: 'Projects 탭에 Gantt Chart, 그 안에 Planner · History — History가 먼저',
    expected: '탭 Project hub | My projects | Gantt Chart | Mapping, 안쪽 Planner · History*(선택), Planner는 일정이 없을 때 안내',
    actual: `탭 ${tabs.join(' | ')}, 안쪽 ${sub.join(' · ')}, Planner: ${planner.slice(0, 12)}`,
    how: 'main nav 링크, tablist Gantt Chart, plan-controls · plan-empty',
    pass: tabs.join('|') === 'Project hub|My projects|Gantt Chart|Mapping' && sub.join('|') === 'Planner|History*' && planner.length > 0,
  })

  // ── 2. History: two weeks by the day ──
  const r2 = await rows()
  const groups = (await page.getByTestId('gantt-group').allInnerTexts()).map((t) => t.trim())
  const period = (await page.getByTestId('gantt-period').innerText()).replace(/\s+/g, ' ').trim()
  const total = (await page.getByTestId('gantt-total').innerText()).trim()
  const text2 = r2.map((r) => `${tag(r.key)} ${r.hours} [${r.bars.join(',')}]`).join(' / ')
  const c2 = report.check({
    name: 'History 기본: 최근 2주 · 일 단위, 세로는 프로젝트(처음 기록한 순서, 점심은 없음), 이어진 날은 한 막대',
    expected: '~ 2026-12-04 · 14일, 칸 14개(2026년 11월 | 2026년 12월), 합계 21h: 일반 11h [3+2,10+1,12+2] / 회의 3h [3+1,9+1,13+1] / Support 6h [4+2,12+1] / 사내 개선 1h [9+1]',
    actual: `${period}, 칸 ${await attr('data-buckets')}개(${groups.join(' | ')}), 합계 ${total}: ${text2}`,
    how: 'gantt-period, data-buckets, gantt-group, gantt-row · gantt-bar(시작 칸+길이)',
    pass: period === '~ 2026-12-04 · 14일' && (await attr('data-buckets')) === '14' && groups.join('|') === '2026년 11월|2026년 12월' && total === '21h' && text2 === '일반 11h [3+2,10+1,12+2] / 회의 3h [3+1,9+1,13+1] / Support 6h [4+2,12+1] / 사내 개선 1h [9+1]',
  })
  await report.shot(page, { caption: 'Gantt Chart → History: 최근 2주, 일 단위 (가로 시간, 세로 프로젝트)', marks: [{ target: gantt, n: c2, label: 'History' }, { target: page.getByTestId('gantt-controls'), n: c2 + 1, label: '기간 · 단위 · 애니메이션' }] })

  // ── 3. every scale ──
  const seen = {}
  for (const sc of ['1h', '2h', '4h', 'day', 'week', 'month']) {
    await page.locator(`button[data-scale="${sc}"]`).click()
    await page.waitForFunction((v) => document.querySelector('[data-testid="gantt"]')?.dataset.scale === v, sc)
    const heads = (await page.getByTestId('gantt-head').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
    const general = (await rows()).find((r) => r.key === G)
    seen[sc] = `${await attr('data-buckets')}칸 ${heads.slice(0, 3).join(',')}… 일반[${general.bars.slice(0, 2).join(',')}]`
    if (sc === '1h') await report.shot(page, { caption: '1시간 단위: 날짜마다 기록이 있는 시간대(09–18시)만', marks: [{ target: page.locator('button[data-scale="1h"]'), n: c2 + 2, label: '단위' }] })
  }
  // three months by the month: the October record comes in
  await page.getByRole('button', { name: '3달', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('[data-testid="gantt"]')?.dataset.buckets === '4')
  const months = `${(await page.getByTestId('gantt-head').allInnerTexts()).map((t) => t.trim()).join(',')} 일반[${(await rows()).find((r) => r.key === G).bars.join(',')}]`
  const want = {
    '1h': '126칸 09,10,11… 일반[27+2,36+1]',
    '2h': '70칸 08,10,12… 일반[15+2,20+1]',
    '4h': '42칸 08,12,16… 일반[9+1,12+1]',
    day: '14칸 21 토,22 일,23 월… 일반[3+2,10+1]',
    week: '3칸 11/16 W47,11/23 W48,11/30 W49… 일반[1+2]',
    month: '2칸 11월,12월… 일반[0+2]',
  }
  report.check({
    name: '단위 1시간 · 2시간 · 4시간 · 일 · 주 · 월, 기간 3달',
    expected: `${Object.entries(want).map(([k, v]) => `${k}: ${v}`).join(' / ')} / 3달 · 월: 9월,10월,11월,12월 일반[1+3]`,
    actual: `${Object.entries(seen).map(([k, v]) => `${k}: ${v}`).join(' / ')} / 3달 · 월: ${months}`,
    how: 'data-scale 버튼 → data-buckets, gantt-head, 일반업무 줄의 gantt-bar',
    pass: Object.keys(want).every((k) => seen[k] === want[k]) && months === '9월,10월,11월,12월 일반[1+3]',
  })
  await page.getByRole('button', { name: '2주', exact: true }).click()
  await page.locator('button[data-scale="day"]').click()
  await page.waitForFunction(() => document.querySelector('[data-testid="gantt"]')?.dataset.buckets === '14')

  // ── 4. move a project up: the order is kept ──
  const before = (await rows()).map((r) => tag(r.key)).join(' > ')
  const handle = page.getByRole('button', { name: 'Move 사내 개선' })
  const from = await handle.boundingBox()
  const first = await page.locator('[data-testid="gantt-row"] [data-reorder]').first().boundingBox()
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, first.y + first.height / 2 + 20, { steps: 6 })
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2, { steps: 6 })
  await page.mouse.up()
  await page.waitForFunction((x) => document.querySelector('[data-testid="gantt-row"]')?.dataset.key === x, X)
  const after = (await rows()).map((r) => tag(r.key)).join(' > ')
  const kept = (await state()).profiles.find((p) => p.id === 'demo-admin').preferences.ganttOrder
  await page.reload()
  await gantt.waitFor()
  const reloaded = (await rows()).map((r) => tag(r.key)).join(' > ')
  const c4 = report.check({
    name: '손잡이를 끌어 프로젝트를 위로 옮기면 그 순서가 저장되고 새로고침해도 그대로',
    expected: '일반 > 회의 > Support > 사내 개선 → 사내 개선 > 일반 > 회의 > Support (저장 · 새로고침 뒤에도)',
    actual: `${before} → ${after} (저장 ${(kept ?? []).map(tag).join(' > ')}, 새로고침 뒤 ${reloaded})`,
    how: 'Move 사내 개선 손잡이를 첫 줄로 끌기, 내 설정 ganttOrder, reload',
    pass: before === '일반 > 회의 > Support > 사내 개선' && after === '사내 개선 > 일반 > 회의 > Support' && (kept ?? []).map(tag).join() === '사내 개선,일반,회의,Support' && reloaded === after,
  })
  await report.shot(page, { caption: '프로젝트 줄을 손잡이로 끌어 맨 위로 옮긴 뒤', marks: [{ target: page.locator('[data-testid="gantt-row"] [data-reorder]').first(), n: c4, label: '옮긴 줄' }] })

  // ── 5. the animation ──
  const all = (await rows()).flatMap((r) => r.cells).length
  await page.getByLabel('재생 간격').selectOption('1000')
  await page.getByRole('button', { name: '재생', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('[data-testid="gantt"]')?.dataset.pos === '3')
  await page.getByRole('button', { name: '일시정지' }).click()
  const now1 = (await page.getByTestId('gantt-now').innerText()).replace(/\s+/g, ' ').trim()
  const shown1 = (await rows()).flatMap((r) => r.cells)
  const resume = await page.getByRole('button', { name: '이어서 재생' }).count()
  const c5 = report.check({
    name: '재생: 기간의 처음부터, 첫 기록이 있는 칸(11/24)에서 지금 칸과 프로젝트를 알려 주고 그 뒤 칸은 아직 안 보임',
    expected: '지금: 2026-11-24 (화) · 일반업무(…) 2h · 회의(…) 1h, 보이는 칸 2개(3번 칸), 이어서 재생 버튼 1개',
    actual: `지금: ${now1}, 보이는 칸 ${shown1.length}개(${[...new Set(shown1)].join(',')}번 칸), 이어서 재생 버튼 ${resume}개`,
    how: '간격 1초 → 재생 → data-pos 3에서 일시정지, gantt-now, gantt-cell',
    pass: /^2026-11-24 \(화\) · 일반업무.* 2h · 회의.* 1h$/.test(now1) && shown1.length === 2 && shown1.every((i) => i === 3) && resume === 1,
  })
  await report.shot(page, { caption: '재생 중(일시정지): 지금 칸(11/24)까지만 보이고, 위에 지금 칸의 프로젝트와 시간', marks: [{ target: page.getByTestId('gantt-now'), n: c5, label: '지금' }, { target: page.getByTestId('gantt-playhead'), n: c5 + 1, label: '재생 위치' }] })

  // the rest at 0.2 s a step: only the buckets that have a record, up to the latest one
  await page.getByLabel('재생 간격').selectOption('200')
  await page.evaluate(() => {
    window.__pos = []
    const el = document.querySelector('[data-testid="gantt"]')
    new MutationObserver(() => window.__pos.push(el.dataset.pos)).observe(el, { attributes: true, attributeFilter: ['data-pos'] })
  })
  await page.getByRole('button', { name: '이어서 재생' }).click()
  await page.getByRole('button', { name: '재생', exact: true }).waitFor()
  const steps = await page.evaluate(() => window.__pos.join(','))
  const endCells = (await rows()).flatMap((r) => r.cells).length
  const endNow = (await page.getByTestId('gantt-now').innerText()).replace(/\s+/g, ' ').trim()
  await page.getByRole('button', { name: '전체 보기' }).click()
  const back = { pos: await attr('data-pos'), now: await page.getByTestId('gantt-now').count() }
  report.check({
    name: '이어서 재생: 기록이 있는 칸만 차례로 가장 최근 기록(12/04)까지 흐르고 멈춤. 전체 보기로 돌아감',
    expected: `칸 4,5,9,10,12,13 → 끝: 2026-12-04 (금), 칸 ${all}개 모두 보임 → 전체 보기: 재생 위치 없음`,
    actual: `칸 ${steps} → 끝: ${endNow.slice(0, 14)}, 칸 ${endCells}개 보임 → 전체 보기: 재생 위치 ${back.pos === '' && back.now === 0 ? '없음' : '있음'}`,
    how: '간격 0.2초 → 이어서 재생, data-pos 변화 기록, 끝난 뒤 gantt-cell 수, 전체 보기',
    pass: steps === '4,5,9,10,12,13' && endNow.startsWith('2026-12-04 (금)') && endCells === all && back.pos === '' && back.now === 0,
  })

  // ── 6. a phone: the chart scrolls inside its box, the page does not ──
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await gantt.waitFor()
  const phone = await page.evaluate(() => ({ page: document.documentElement.scrollWidth <= window.innerWidth + 1, chart: (() => { const el = document.querySelector('[data-testid="gantt"]'); return el.scrollWidth > el.clientWidth })() }))
  report.check({ name: '휴대폰 폭(390px): 페이지는 옆으로 밀리지 않고 차트만 상자 안에서 옆으로 스크롤', expected: '페이지 넘침 없음, 차트 안 스크롤', actual: `페이지 넘침 ${phone.page ? '없음' : '있음'}, 차트 ${phone.chart ? '안 스크롤' : '스크롤 없음'}`, how: 'scrollWidth 비교', pass: phone.page && phone.chart })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('gantt: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
