// 2026-12-06: Projects → Gantt (named Gantt Chart until the same day). History: the Daily Log as bars — one row per
// project (Non-Work left out), time by 1 · 2 · 4 hours, day, week or month, from a start day to the date above; rows
// move up and down by their handle (the order is kept); 재생 steps through the buckets that have a record up to the
// latest one. (2) Labels: hours + Type · Task (the same Task in a bar once; cut where the row's next record begins,
// whole when nothing follows; a card on hover), flow lines in time order that slide with the rows.
// (2026-12-07) The name column's width: drag the line after it (saved; double-click: back), and the flow lines get
// rounded corners — out of a record's end, a few px over, down, into the next one (inside one day: the left ends).
// (2026-12-07, 2nd) A 30-minute scale before 1 hour: one column per half hour (header 09 · :30 · 10 …).
// (2026-12-07, 3rd) 사람: L1–L3 pick a teammate whose time they may read (the Org Chart's level rules) — L3 the L2s and
// L1s below, L2 the L1s below, L1 no picker; admins keep the Engineer picker above.
// Planner (0037) has its own suite (planner.e2e.cjs); here only its tab. Demo mode, made-up records. REPORT=1 writes docs/test-reports/<date>-gantt-history/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'
const DAY = '2026-12-04'

const report = createReport({
  id: 'gantt-history',
  title: 'Gantt: History(시간 단위 · 프로젝트 순서 · 애니메이션 · Type · Task 글자 · 연결선 · 이름 칸 너비) · Planner 탭',
  suite: 'tests/e2e/gantt.e2e.cjs',
  request:
    'Project 탭에 Gantt Chart 기능 추가. Planner와 History 두 가지. History는 프로젝트별로 내 업무 흐름을 1시간 · 2시간 · 4시간 · 일 · 주 · 월 단위로. 가로축은 시계열, 세로축은 프로젝트, 세로축의 프로젝트는 위아래로 이동 가능. 기준 시간대별 애니메이션 버튼을 누르면 특정 시간 간격으로 지정 범위부터 최근 날짜까지 업무 기록을 따라 흘러가게. (결정) 이번에는 History만, Planner는 "준비 중"으로 두고 다음에. / (같은 날 2차) Gantt Chart 이름을 Gantt로. Chart Item이 시간별로 어디로 연결되는지 연결선도 표시, 세로축 위치가 바뀌면 바뀐 위치로 연결선이 따라가게. 시간만 표시하지 말고 Type과 Task도 같이, 뒤에 데이터가 없으면 글자를 자르지 말고 전체를 표시, 뒤에 데이터가 있으면 데이터 기준으로 자르고 마우스 오버하면 카드로. (결정) 시간 순서 흐름, 같은 Task면 한 번만, 가장 오래 한 것 + 외 N, Planner도 같은 규칙. / (2026-12-07) 1번 항목(프로젝트 이름 칸)은 길이 조절이 가능하게 — 우측으로 더 길게 넘겨서 봐야 할 수도. 2번 항목(연결선)은 너무 90도로 떨어짐 — 작은 r이라도 넣고, r만큼 몇 픽셀 우측으로 간격이 있어도 좋으니 더 자연스럽고 예쁘게. / (2026-12-07) Gantt 단위를 30분 단위도 만들어주세요 / (2026-12-07) Projects Gantt에 등급별로 팀원 Gantt도 볼 수 있게. (결정) 등급 규칙 그대로(Daily Log 팀 창 · Kanban과 같음), 사람 고르기',
  criteria: [
    'Projects 탭에 Gantt(내 프로젝트와 Mapping 사이), 그 안에 Planner · History 탭, History가 먼저 열림.',
    'History: 세로는 프로젝트(기간 안에서 처음 기록한 순서, Non-Work 제외), 가로는 시간. 기본은 최근 2주 · 일 단위. 이어진 칸은 한 막대, 칸마다 진하기.',
    '막대 글자 = 시간 + Type · Task(가장 오래 한 것 + 외 N). 한 막대 안에서 이어진 칸의 Task가 같으면 한 번만(시간 합계). 줄의 다음 기록 앞에서 잘리고, 뒤에 기록이 없으면 전체(막대 · 차트 끝을 넘어서도). 마우스를 올리면 카드에 전부.',
    '연결선: 시간 순서로 다음 기록이 다른 프로젝트 줄이면 앞 칸 → 다음 칸. 줄을 옮기면 선이 새 위치로 따라가고, 움직임이 있을 때는 줄과 함께 미끄러짐.',
    '(2026-12-07) 연결선 모양: 막대 끝에서 나와 몇 px 옆에서 둥글게(r) 꺾여 내려가고(올라가고), 다음 막대 앞 끝으로 둥글게 들어가거나(→) 바로 다음 칸이면 막대 위 · 아래로(↓ · ↑). 같은 날(칸) 안에서는 막대 왼쪽 끝으로 나가 다음 막대 왼쪽 끝으로(→). 선의 양 끝은 늘 막대에 붙음.',
    '(2026-12-07) 이름 칸 너비: 이름 칸 오른쪽 선을 끌어 넓히면 긴 이름이 다 보임, 내 설정에 저장(새로고침해도 그대로), 키보드 ← → 로 20px씩, 더블클릭하면 처음 너비. 옆으로 스크롤해도 선은 이름 칸 옆에 그대로.',
    '단위 30분(2026-12-07) · 1시간 · 2시간 · 4시간 · 일 · 주 · 월로 바꾸면 가로 칸이 그 단위로. 시간 단위는 기록이 있는 시간대만. 30분은 칸 머리에 09 · :30 · 10 …',
    '줄 앞 손잡이를 끌어 프로젝트를 위아래로 옮기고, 새로고침해도 그 순서.',
    '재생: 기간의 처음부터 기록이 있는 칸만 차례로(지나간 칸까지만 보임, 지금 칸과 프로젝트 표시) 가장 최근 기록까지. 일시정지 · 이어서 재생 · 전체 보기, 간격 0.2–2초.',
    '(2026-12-07) 사람: 등급 규칙대로 팀원 Gantt — L3는 아래 L2 · L1, L2는 아래 L1(등급별로 묶은 목록), L1은 고르는 칸 없음, 관리자는 위쪽 Engineer. 고르면 그 사람의 History(제목에 이름), 나로 돌아오기.',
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
  const type = (name) => s0.workTypes.find((t) => t.name === name).id
  // my Daily Log of two weeks (and one record in October): [day, project, first half hour, how many, Type, Task]
  const plan = [
    ['2026-10-15', G, 18, 2, '개발-신규', '설계 검토'],
    ['2026-11-24', G, 18, 4, '개발-신규', '설계 검토'], ['2026-11-24', M, 26, 2, '회의-INT', '주간 회의'],
    ['2026-11-25', G, 18, 2, '개발-신규', '설계 검토'], ['2026-11-25', S, 20, 4, '지원-생산', '라인 지원'],
    ['2026-11-26', S, 18, 6, '지원-생산', '라인 지원'],
    ['2026-11-30', M, 18, 2, '회의-INT', '주간 회의'], ['2026-11-30', null, 20, 2, null, '개선 아이디어'],
    ['2026-12-01', G, 28, 8, '일반-이메일 및 일반업무', '메일 정리'],
    // 12/3: half an hour each of two Tasks (the one begun first is written) — the same Task as 12/4, so one label
    ['2026-12-03', S, 18, 2, '지원-8D', '불량 분석'], ['2026-12-03', G, 20, 1, '검증-시제품', '시제품 검토'], ['2026-12-03', G, 21, 1, '개발-신규', '도면 정리'],
    ['2026-12-04', G, 18, 6, '검증-시제품', '시제품 검토'], ['2026-12-04', M, 32, 2, '회의-EXT', '고객 미팅'],
  ]
  const slots = plan.flatMap(([d, p, first, n, ty, task]) => Array.from({ length: n }, (_, k) => ({ user_id: 'demo-admin', work_date: d, slot_index: first + k, kind: 'work', group_project_id: p, label: p ? '' : '사내 개선', description: task, details: '', focus: null, work_type_id: ty && type(ty) })))
  // lunch (Non-Work) is not a project
  slots.push({ user_id: 'demo-admin', work_date: '2026-11-26', slot_index: 24, kind: 'nonwork', group_project_id: null, label: '점심', description: '', details: '', focus: null, work_type_id: null })
  await patch('s.slots.push(...a)', slots)

  // ── 1. the tab, Planner (준비 중) and History ──
  await page.goto(BASE + `/projects?date=${DAY}`)
  const tabs = (await page.locator('main nav').first().getByRole('link').allInnerTexts()).map((t) => t.trim())
  await page.getByRole('link', { name: 'Gantt', exact: true }).click()
  await gantt.waitFor()
  const sub = await page.getByRole('tablist', { name: 'Gantt' }).getByRole('tab').evaluateAll((els) => els.map((e) => `${e.textContent.trim()}${e.getAttribute('aria-selected') === 'true' ? '*' : ''}`))
  await page.getByRole('tab', { name: /Planner/ }).click()
  await page.getByTestId('plan-controls').waitFor()
  const planner = (await page.getByTestId('plan-empty').innerText()).trim()
  await page.getByRole('tab', { name: 'History' }).click()
  await gantt.waitFor()
  report.check({
    name: 'Projects 탭에 Gantt(이름 바꿈), 그 안에 Planner · History — History가 먼저',
    expected: '탭 Project hub | My projects | Gantt | Galaxy | Wiki | Mapping, 안쪽 Planner · History*(선택), Planner는 일정이 없을 때 안내',
    actual: `탭 ${tabs.join(' | ')}, 안쪽 ${sub.join(' · ')}, Planner: ${planner.slice(0, 12)}`,
    how: 'main nav 링크, tablist Gantt, plan-controls · plan-empty',
    pass: tabs.join('|') === 'Project hub|My projects|Gantt|Galaxy|Wiki|Mapping' && sub.join('|') === 'Planner|History*' && planner.length > 0,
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
  await report.shot(page, { caption: 'Gantt → History: 최근 2주, 일 단위 (가로 시간, 세로 프로젝트)', marks: [{ target: gantt, n: c2, label: 'History' }, { target: page.getByTestId('gantt-controls'), n: c2 + 1, label: '기간 · 단위 · 애니메이션' }] })

  // ── 2b. labels: hours + Type · Task; the same Task once; cut at the row's next record, whole when nothing follows ──
  const labels = () =>
    page.getByTestId('gantt-label').evaluateAll((els) =>
      els.map((e) => {
        const span = e.firstElementChild
        const chart = e.parentElement.getBoundingClientRect()
        return { key: e.dataset.key, start: Number(e.dataset.start), room: e.dataset.room, text: span.textContent, cut: span.scrollWidth > span.clientWidth + 1, width: e.getBoundingClientRect().width, pastChart: e.getBoundingClientRect().right > chart.right + 1 }
      }),
    )
  const l2 = await labels()
  const text2b = l2.map((l) => `${tag(l.key)}@${l.start} ${l.text}${l.room ? ` (${l.room}칸)` : ''}`).join(' / ')
  const want2b = [
    '일반@3 3h 개발-신규 · 설계 검토 (7칸)',
    '일반@10 4h 일반-이메일 및 일반업무 · 메일 정리 (2칸)',
    '일반@12 4h 검증-시제품 · 시제품 검토 외 1',
    '회의@3 1h 회의-INT · 주간 회의 (6칸)',
    '회의@9 1h 회의-INT · 주간 회의 (4칸)',
    '회의@13 1h 회의-EXT · 고객 미팅',
    'Support@4 5h 지원-생산 · 라인 지원 (8칸)',
    'Support@12 1h 지원-8D · 불량 분석',
    '사내 개선@9 1h 개선 아이디어',
  ].join(' / ')
  const mail = l2.find((l) => l.key === G && l.start === 10)
  const proto = l2.find((l) => l.key === G && l.start === 12)
  const idea = l2.find((l) => l.key === X)
  const c2b = report.check({
    name: '막대 글자: 시간 + Type · Task, 이어진 칸의 Task가 같으면 한 번(합계), 여럿이면 가장 오래 한 것 + 외 N. 다음 기록 앞에서 자르고, 뒤에 없으면 전체',
    expected: `${want2b} · '메일 정리'는 2칸(66px) 안에서 잘림(…), 12/3–12/4 '시제품 검토 외 1'과 '개선 아이디어'는 안 잘리고, '시제품 검토'는 차트 끝을 넘어서까지 전체`,
    actual: `${text2b} · 메일 정리 ${mail.cut ? '잘림' : '안 잘림'}(${Math.round(mail.width)}px), 시제품 ${proto.cut ? '잘림' : '전체'}${proto.pastChart ? '(차트 끝 넘음)' : ''}, 개선 아이디어 ${idea.cut ? '잘림' : '전체'}`,
    how: 'gantt-label의 data-start · data-room · 글자, 잘림 = 글자 scrollWidth > clientWidth, 차트 끝 = 글자 오른쪽 > 글자 칸 오른쪽',
    pass: text2b === want2b && mail.cut && mail.width <= 66.5 && !proto.cut && proto.pastChart && !idea.cut,
  })

  // the card on hover: all of it
  const cardOf = async (key, start) => {
    await page.locator(`[data-testid="gantt-label"][data-key="${key}"][data-start="${start}"]`).hover()
    const card = page.getByTestId('gantt-card')
    await card.waitFor()
    return (await card.innerText()).replace(/\s+/g, ' ').trim()
  }
  const card1 = await cardOf(G, 10)
  await report.shot(page, { caption: '잘린 글자에 마우스를 올리면 카드로 전부(프로젝트 · 날짜 · Type · Task · 시간)', marks: [{ target: page.getByTestId('gantt-card'), n: c2b, label: '카드' }] })
  const card2 = await cardOf(G, 12)
  await page.mouse.move(5, 5)
  const gone = await page.getByTestId('gantt-card').count()
  report.check({
    name: '글자에 마우스를 올리면 카드: 프로젝트 · 기간 · 합계, Type · Task별 시간(많은 순). 벗어나면 사라짐',
    expected: "12/1: '일반업무… 4h · 2026-12-01 (화) · 일반-이메일 및 일반업무 · 메일 정리 4h' / 12/3–12/4: '… 4h · 2026-12-03 (목) – 2026-12-04 (금) · 검증-시제품 · 시제품 검토 3.5h · 개발-신규 · 도면 정리 0.5h' / 벗어나면 카드 0개",
    actual: `12/1: '${card1}' / 12/3–12/4: '${card2}' / 벗어나면 카드 ${gone}개`,
    how: 'gantt-label hover → gantt-card 글자, 마우스를 치운 뒤 gantt-card 수',
    pass: /^일반업무.* 4h 2026-12-01 \(화\) 일반-이메일 및 일반업무 · 메일 정리 4h$/.test(card1) && /^일반업무.* 4h 2026-12-03 \(목\) – 2026-12-04 \(금\) 검증-시제품 · 시제품 검토 3\.5h 개발-신규 · 도면 정리 0\.5h$/.test(card2) && gone === 0,
  })

  // ── 2c. flow lines in time order; their ends sit on the rows where they are drawn ──
  // (2026-12-07) a line's ends sit on a bar: on its left / right end at the middle of the row, or on its top / bottom
  // edge; every bend is rounded (a Q curve); inside one day the line goes out of and into the left ends
  const lines = () =>
    page.evaluate(() => {
      const W = 34
      const near = (a, b) => Math.abs(a - b) < 0.6
      const rowsBy = Object.fromEntries([...document.querySelectorAll('[data-testid="gantt-row"]')].map((r) => [r.dataset.key, { top: r.offsetTop, bars: [...r.querySelectorAll('[data-testid="gantt-bar"]')].map((b) => ({ start: Number(b.dataset.start), len: Number(b.dataset.len) })) }]))
      const onBar = (p, end) => {
        const row = rowsBy[end.key]
        const bar = row.bars.find((b) => b.start <= end.i && end.i < b.start + b.len)
        if (!bar) return false
        const [left, right] = [bar.start * W + 1, (bar.start + bar.len) * W - 1]
        const atEnd = (near(p.x, left) || near(p.x, right)) && near(p.y, row.top + 17)
        const atEdge = p.x > left - 0.6 && p.x < right + 0.6 && (near(p.y, row.top + 5) || near(p.y, row.top + 29))
        return atEnd || atEdge
      }
      return [...document.querySelectorAll('[data-testid="gantt-link"]')].map((p) => {
        const [from, to] = [p.dataset.from, p.dataset.to].map((v) => ({ key: v.slice(0, v.lastIndexOf(':')), i: Number(v.slice(v.lastIndexOf(':') + 1)) }))
        const len = p.getTotalLength()
        const [a, b] = [p.getPointAtLength(0), p.getPointAtLength(len)]
        const xs = Array.from({ length: 41 }, (_, k) => p.getPointAtLength((len * k) / 40).x)
        const d = p.getAttribute('d')
        const round = d.includes('Q') || near(a.x, b.x)
        const sameDay = from.i === to.i && from.i > 0
        const leftSide = !sameDay || Math.min(...xs) < from.i * W + 1 - 5
        return { from, to, ok: onBar(a, from) && onBar(b, to) && round && leftSide, round, sameDay, leftSide }
      })
    })
  const k2 = await lines()
  const text2c = k2.map((l) => `${tag(l.from.key)}${l.from.i}>${tag(l.to.key)}${l.to.i}`).join(', ')
  const want2c = '일반3>회의3, 회의3>일반4, 일반4>Support4, Support5>회의9, 회의9>사내 개선9, 사내 개선9>일반10, 일반10>Support12, Support12>일반12, 일반13>회의13'
  const c2c = report.check({
    name: '연결선: 시간 순서로 다음 기록이 다른 프로젝트 줄이면 이어짐(같은 줄이면 없음, 같은 날 안에서는 먼저 한 순서로). 선의 끝은 그 줄의 막대에, 꺾이는 곳은 둥글게(2026-12-07), 같은 날은 막대 왼쪽 끝으로 나가고 들어옴',
    expected: `${want2c} (9개), 모두 끝이 막대(앞 · 뒤 끝 가운데 또는 위 · 아래 가장자리)에 맞음, 둥근 모서리 9개, 같은 날 5개는 왼쪽으로`,
    actual: `${text2c} (${k2.length}개), 끝이 맞는 선 ${k2.filter((l) => l.ok).length}개, 둥근 모서리 ${k2.filter((l) => l.round).length}개, 같은 날 ${k2.filter((l) => l.sameDay).length}개 중 왼쪽 ${k2.filter((l) => l.sameDay && l.leftSide).length}개`,
    how: 'gantt-link의 data-from · data-to(줄:칸), getPointAtLength로 선의 양 끝 ↔ 그 칸의 막대(data-start · data-len, 칸 34px, 줄 offsetTop +17 가운데 · +5/+29 위아래), d에 Q(곡선), 같은 날 선은 41곳을 재서 가장 왼쪽 x < 칸 왼쪽 − 5px',
    pass: text2c === want2c && k2.every((l) => l.ok) && k2.filter((l) => l.sameDay).length === 5,
  })
  await report.shot(page, { caption: '막대에 시간 + Type · Task, 시간 순서 연결선(둥근 모서리, 같은 날은 왼쪽 끝으로), 뒤에 기록이 없는 글자는 전체', marks: [{ target: page.getByTestId('gantt-links'), n: c2c, label: '연결선' }, { target: page.locator(`[data-testid="gantt-label"][data-key="${G}"][data-start="12"]`), n: c2b, label: '전체 표시' }] })

  // ── 2d. the name column's width (2026-12-07): drag the line after the names; saved; ← →; double-click: back ──
  const resizer = page.getByTestId('gantt-name-resize')
  const nameOf = (k) => page.locator(`[data-testid="gantt-row"][data-key="${k}"] [data-reorder] span[title]`)
  const cutName = () => nameOf(G).evaluate((e) => e.scrollWidth > e.clientWidth + 1)
  const wNow = async () => Number(await resizer.getAttribute('aria-valuenow'))
  const w0 = await wNow()
  const cut0 = await cutName()
  const hb = await resizer.boundingBox()
  await page.mouse.move(hb.x + hb.width / 2, hb.y + 60)
  await page.mouse.down()
  await page.mouse.move(hb.x + hb.width / 2 + 120, hb.y + 60, { steps: 4 })
  await page.mouse.move(hb.x + hb.width / 2 + 200, hb.y + 60, { steps: 4 })
  await page.mouse.up()
  await page.waitForTimeout(300)
  const w1 = await wNow()
  const cell1 = await nameOf(G).evaluate((e) => e.closest('[data-reorder]').getBoundingClientRect().width)
  const cut1 = await cutName()
  const saved1 = (await state()).profiles.find((p) => p.id === 'demo-admin').preferences.ganttNameWidth
  const c2d = report.check({
    name: '이름 칸 너비: 이름 칸 오른쪽 선을 끌어 넓히면 긴 이름이 다 보이고 내 설정에 저장',
    expected: `${w0}px(일반업무 이름 잘림) → 오른쪽으로 200px 끌기 → ${w0 + 200}px(이름 칸 ${w0 + 200}px, 안 잘림), 저장 ${w0 + 200}`,
    actual: `${w0}px(${cut0 ? '잘림' : '안 잘림'}) → ${w1}px(이름 칸 ${Math.round(cell1)}px, ${cut1 ? '잘림' : '안 잘림'}), 저장 ${saved1}`,
    how: 'gantt-name-resize(role=separator)를 마우스로 끌기, aria-valuenow, 이름 span scrollWidth > clientWidth, 내 설정 ganttNameWidth',
    pass: w0 === 230 && cut0 && w1 === w0 + 200 && Math.round(cell1) === w1 && !cut1 && saved1 === w1,
  })
  await report.shot(page, { caption: '이름 칸 오른쪽 선을 끌어 넓힌 뒤 — 긴 프로젝트 이름이 다 보임', marks: [{ target: resizer, n: c2d, label: '너비 조절 선' }, { target: nameOf(G), n: c2d, label: '안 잘린 이름' }] })
  await page.reload()
  await gantt.waitFor()
  const w2 = await wNow()
  await resizer.focus()
  await page.keyboard.press('ArrowLeft')
  const w3 = await wNow()
  await resizer.dblclick()
  await page.waitForTimeout(300)
  const w4 = await wNow()
  const saved4 = (await state()).profiles.find((p) => p.id === 'demo-admin').preferences.ganttNameWidth
  const c2e = report.check({
    name: '이름 칸 너비: 새로고침해도 그대로, 키보드 ←로 20px 줄이기, 더블클릭하면 처음 너비(저장값도 지움)',
    expected: `새로고침 ${w0 + 200}px → ← ${w0 + 180}px → 더블클릭 ${w0}px, 저장 null`,
    actual: `새로고침 ${w2}px → ← ${w3}px → 더블클릭 ${w4}px, 저장 ${saved4}`,
    how: 'reload 뒤 aria-valuenow, 선에 focus 후 ArrowLeft, dblclick, 내 설정 ganttNameWidth',
    pass: w2 === w0 + 200 && w3 === w0 + 180 && w4 === w0 && saved4 === null,
  })

  // ── 3. every scale ──
  const seen = {}
  for (const sc of ['30m', '1h', '2h', '4h', 'day', 'week', 'month']) {
    await page.locator(`button[data-scale="${sc}"]`).click()
    await page.waitForFunction((v) => document.querySelector('[data-testid="gantt"]')?.dataset.scale === v, sc)
    const heads = (await page.getByTestId('gantt-head').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
    const general = (await rows()).find((r) => r.key === G)
    seen[sc] = `${await attr('data-buckets')}칸 ${heads.slice(0, 3).join(',')}… 일반[${general.bars.slice(0, 2).join(',')}]`
    if (sc === '30m') {
      // scrolled to the first record (the period starts on a weekend with none)
      await page.getByTestId('gantt').evaluate((el) => {
        const left = Math.min(...[...el.querySelectorAll('[data-testid="gantt-bar"]')].map((b) => b.getBoundingClientRect().left))
        el.scrollLeft += left - el.getBoundingClientRect().left - 300
      })
      await report.shot(page, { caption: '30분 단위: 칸 하나가 30분(09 · :30 · 10 …), 기록이 있는 시간대만 (첫 기록으로 스크롤)', marks: [{ target: page.locator('button[data-scale="30m"]'), n: c2e + 1, label: '30분' }] })
      await page.getByTestId('gantt').evaluate((el) => (el.scrollLeft = 0))
    }
    if (sc === '1h') await report.shot(page, { caption: '1시간 단위: 날짜마다 기록이 있는 시간대(09–18시)만', marks: [{ target: page.locator('button[data-scale="1h"]'), n: c2e + 1, label: '단위' }] })
  }
  // three months by the month: the October record comes in
  await page.getByRole('button', { name: '3달', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('[data-testid="gantt"]')?.dataset.buckets === '4')
  const months = `${(await page.getByTestId('gantt-head').allInnerTexts()).map((t) => t.trim()).join(',')} 일반[${(await rows()).find((r) => r.key === G).bars.join(',')}]`
  const want = {
    '30m': '252칸 09,:30,10… 일반[54+4,72+2]',
    '1h': '126칸 09,10,11… 일반[27+2,36+1]',
    '2h': '70칸 08,10,12… 일반[15+2,20+1]',
    '4h': '42칸 08,12,16… 일반[9+1,12+1]',
    day: '14칸 21 토,22 일,23 월… 일반[3+2,10+1]',
    week: '3칸 11/16 W47,11/23 W48,11/30 W49… 일반[1+2]',
    month: '2칸 11월,12월… 일반[0+2]',
  }
  report.check({
    name: '단위 30분 · 1시간 · 2시간 · 4시간 · 일 · 주 · 월, 기간 3달',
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
  await report.shot(page, { caption: '프로젝트 줄을 손잡이로 끌어 맨 위로 옮긴 뒤 — 연결선도 새 위치로', marks: [{ target: page.locator('[data-testid="gantt-row"] [data-reorder]').first(), n: c4, label: '옮긴 줄' }] })
  const k4 = await lines()
  const moved = k4.find((l) => l.from.key === X)
  report.check({
    name: '줄을 옮긴 뒤 연결선이 새 위치로 따라감',
    expected: `선 9개 그대로, 모두 끝이 새 줄 위치에 맞음, '사내 개선9>일반10'은 이제 맨 윗줄(0px)에서 시작`,
    actual: `선 ${k4.length}개, 끝이 맞는 선 ${k4.filter((l) => l.ok).length}개, 사내 개선9>일반10 시작 줄 ${await page.locator(`[data-testid="gantt-row"][data-key="${X}"]`).evaluate((e) => e.offsetTop)}px`,
    how: '새로고침 뒤 gantt-link 양 끝 ↔ gantt-row offsetTop',
    pass: k4.length === 9 && k4.every((l) => l.ok) && moved && (await page.locator(`[data-testid="gantt-row"][data-key="${X}"]`).evaluate((e) => e.offsetTop)) === 0,
  })

  // with motion (no reduced motion): moving it back down, the rows slide and the lines move with them every frame
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.evaluate((x) => {
    window.__frames = []
    const tick = () => {
      const row = document.querySelector(`[data-testid="gantt-row"][data-key="${CSS.escape(x)}"]`)
      const line = [...document.querySelectorAll('[data-testid="gantt-link"]')].find((p) => p.dataset.from.startsWith(x + ':'))
      if (row && line) window.__frames.push({ top: row.offsetTop, lineY: line.getPointAtLength(0).y })
      if (window.__frames.length < 180) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, X)
  const h4 = await page.getByRole('button', { name: 'Move 사내 개선' }).boundingBox()
  const last4 = await page.locator('[data-testid="gantt-row"] [data-reorder]').last().boundingBox()
  await page.mouse.move(h4.x + h4.width / 2, h4.y + h4.height / 2)
  await page.mouse.down()
  await page.mouse.move(h4.x + h4.width / 2, last4.y + last4.height / 2 - 20, { steps: 6 })
  await page.mouse.move(last4.x + last4.width / 2, last4.y + last4.height / 2, { steps: 6 })
  await page.mouse.up()
  await page.waitForFunction(() => window.__frames.length >= 180)
  const frames = await page.evaluate(() => window.__frames)
  const between = [...new Set(frames.map((f) => f.top).filter((t) => t > 0.5 && t < 101.5))]
  const followed = frames.every((f) => Math.abs(f.lineY - (f.top + 17)) < 0.6)
  const end4 = (await rows()).map((r) => tag(r.key)).join(' > ')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  report.check({
    name: '움직임이 있을 때: 줄이 새 자리로 미끄러지고(한 번에 뛰지 않음) 연결선이 매 화면마다 그 줄을 따라감',
    expected: "사내 개선 0px → 102px 사이에 중간 위치 여러 개(3개 이상), 모든 화면에서 선의 시작 = 줄 가운데(줄 위치 + 17px), 끝 순서 일반 > 회의 > Support > 사내 개선",
    actual: `중간 위치 ${between.length}개(${between.slice(0, 4).map((t) => Math.round(t)).join(', ')}…), 화면 ${frames.length}장에서 선이 줄을 ${followed ? '따라감' : '안 따라감'}, 끝 순서 ${end4}`,
    how: 'emulateMedia reducedMotion no-preference, 끌어 내리는 동안 requestAnimationFrame마다 사내 개선 줄 offsetTop과 그 줄에서 나가는 선의 시작 y 기록',
    pass: between.length >= 3 && followed && end4 === '일반 > 회의 > Support > 사내 개선',
  })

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
  // (2026-12-07) the line after the names sticks next to them while the chart scrolls sideways
  const rx0 = (await resizer.boundingBox()).x
  const pw = await resizer.getAttribute('aria-valuenow')
  const scrolled = await gantt.evaluate((e) => ((e.scrollLeft = 150), e.scrollLeft))
  const rx1 = (await resizer.boundingBox()).x
  report.check({
    name: '휴대폰 폭: 이름 칸은 처음에 좁게(124px), 차트를 옆으로 스크롤해도 너비 조절 선은 이름 칸 옆에 그대로',
    expected: '이름 칸 124px, 150px 스크롤 · 선 위치 그대로',
    actual: `이름 칸 ${pw}px, ${scrolled}px 스크롤 · 선 ${Math.abs(rx1 - rx0) < 1 ? '그대로' : `${Math.round(rx1 - rx0)}px 움직임`}`,
    how: 'aria-valuenow, 차트 scrollLeft 150 앞뒤로 gantt-name-resize의 x',
    pass: pw === '124' && scrolled === 150 && Math.abs(rx1 - rx0) < 1,
  })

  // ── 7. (2026-12-07) 사람: a teammate's Gantt by the level rules ──
  await page.setViewportSize({ width: 1440, height: 900 })
  const GANTT = BASE + `/projects/gantt?date=${DAY}`
  await page.goto(GANTT)
  await gantt.waitFor()
  const adminPicker = await page.getByLabel('Gantt person').count()
  await page.goto(BASE + `/team/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.getByRole('button', { name: '데모 팀원 만들기' }).waitFor({ state: 'detached' })
  const asRole = async (role) => {
    await page.goto(BASE + '/settings')
    await page.getByLabel('Demo role').selectOption(role)
    await page.waitForTimeout(300)
    await page.goto(GANTT)
    await gantt.or(page.getByTestId('gantt-empty')).first().waitFor()
  }
  const picker = page.getByLabel('Gantt person')
  const options = () => picker.evaluate((sel) => [sel.options[0].textContent.trim(), ...[...sel.querySelectorAll('optgroup')].map((g) => `${g.label}: ${[...g.children].map((o) => o.textContent.trim()).join(' ')}`)])
  await asRole('l2')
  const asL2 = await options()
  await asRole('l3')
  const asL3 = await options()
  const c7 = report.check({
    name: '사람: 등급 규칙대로 고르는 목록 — L3는 아래 L2 · L1, L2는 아래 L1, 등급별로 묶음 (관리자는 위쪽 Engineer라 없음)',
    expected: "관리자: 없음 · L2: '나 · …' | L1: 강민호 서지아 윤도현 · L3: '나 · …' | L2: 오하린 | L1: 강민호 서지아 윤도현",
    actual: `관리자: ${adminPicker ? '있음' : '없음'} · L2: ${asL2.join(' | ')} · L3: ${asL3.join(' | ')}`,
    how: 'Settings Demo role → /projects/gantt, Gantt person 선택 칸의 첫 option · optgroup',
    pass: adminPicker === 0 && asL2[0].startsWith('나 · ') && asL2.slice(1).join('|') === 'L1: 강민호 서지아 윤도현' && asL3[0].startsWith('나 · ') && asL3.slice(1).join('|') === 'L2: 오하린|L1: 강민호 서지아 윤도현',
  })
  await report.shot(page, { caption: 'Gantt History: 사람 — 등급별(L2 · L1)로 묶은 팀원 목록 (L3로 볼 때)', marks: [{ target: picker, n: c7, label: '사람' }] })

  const pickName = async (name) => {
    const value = await picker.evaluate((sel, n) => [...sel.options].find((o) => o.textContent.trim() === n || o.textContent.trim().startsWith(n)).value, name)
    await picker.selectOption(value)
    await page.getByTestId('gantt-row').first().waitFor()
    await page.waitForTimeout(200)
  }
  await pickName('윤도현')
  const title = async () => (await page.locator('section', { has: gantt }).getByRole('heading').first().innerText()).trim()
  const theirs = { title: await title(), rows: (await rows()).map((r) => `${tag(r.key)} ${r.hours}`).join(' / '), who: new URL(page.url()).searchParams.get('who') }
  await pickName('나 · ')
  const mine = { title: await title(), who: new URL(page.url()).searchParams.get('who'), rows: (await rows()).length }
  await asRole('l1')
  const asL1 = await picker.count()
  const c8 = report.check({
    name: '팀원을 고르면 그 사람의 History, 나를 고르면 다시 내 것 · L1은 고르는 칸 없음',
    expected: "윤도현: 제목 'History — 윤도현', 일반 4h / 회의 1h(데모 팀원 기록 12/04), 주소 who 있음 → 나: 제목 'History', who 없음, 내 줄 4개 · L1: 고르는 칸 없음",
    actual: `윤도현: 제목 '${theirs.title}', ${theirs.rows}, 주소 who ${theirs.who ? '있음' : '없음'} → 나: 제목 '${mine.title}', who ${mine.who ? '있음' : '없음'}, 내 줄 ${mine.rows}개 · L1: 고르는 칸 ${asL1 ? '있음' : '없음'}`,
    how: 'Gantt person 선택 → 카드 제목, gantt-row 이름 · 시간, URL who; Demo role l1 → Gantt person 수',
    pass: theirs.title === 'History — 윤도현' && theirs.rows === '일반 4h / 회의 1h' && !!theirs.who && mine.title === 'History' && !mine.who && mine.rows === 4 && asL1 === 0,
  })
  await page.goto(BASE + '/settings')
  await page.getByLabel('Demo role').selectOption('admin')
  await page.waitForTimeout(300)

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('gantt: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
