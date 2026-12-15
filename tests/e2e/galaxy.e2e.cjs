// 2026-12-13: Projects → Galaxy (DB 0042 · 0043). One project as a spiral galaxy: a star per task (Project · Type ·
// Task of anyone), an arm per Type, later tasks further out, size = days put in (8h = 1 day). Solid lines from the
// records (이어짐 · 요청 · 모멘트 링크), dashed blue AI suggestions answered with 맞아요 / 아니에요. A moment = title,
// text ([[ picks a Task ID), pasted pictures (shrunk before they are kept) and the writer's tags; AI tags can be
// removed by the writer and admins. Demo mode with the made-up example (예시 은하 만들기: project NOVA).
// 2026-12-14: the galaxy fits the window (no page scroll on a wide screen); stars sit on their Type's arm, which starts at
// the inner ring; month rings named on the right; a project picker with colour chips (name only) and star counts; the
// wheel zooms round the pointer, a drag moves, + − · 처음 크기 · 전체 화면; the picked star gets a white star; 사진 편집 on
// a moment picture (hover).
// 2026-12-15: no dashed edge on a star (a Paused star is fainter); 팔 is called 궤적; the open project list is above the
// galaxy, so the wheel scrolls the list; who worked on a star: up to two first letters in the people's colours, then +n;
// the people are on/off chips like the line chips (a star of only people turned off fades, their lines hide; 모두).
// REPORT=1 writes docs/test-reports/<date>-galaxy/.
const { chromium, devices } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'
const DAY = '2026-12-11'

const report = createReport({
  id: 'galaxy',
  title: 'Galaxy: 빛나는 별 · 나선 팔 · 선 4종 · 되감기 · 모멘트(사진 붙여 넣기 · [[ 링크 · 태그) · AI 제안 판단 · 화면 맞춤 · 확대/축소 · 프로젝트 칩(별 개수) · 사진 편집 · 사람 글자 배지 · 사람 필터',
  suite: 'tests/e2e/galaxy.e2e.cjs',
  request:
    '궁극적으로 현재 Galaxy 의 UI 가 너무 촌스럽습니다 — 스스로 빛나는 별, 우주의 은하처럼. 매일 AI 위키 태그, 매주 연결. 모멘트는 자연스럽게 wiki 에 들어가야 합니다. 모멘트에 기록되는 이미지는 복사-붙여넣기 할 수 있어야 하며 720p 가 적당하다고 봅니다. 압축량 높은 이미지 파일 규격으로 하면 됩니다. (결정) AI 태그는 바로 붙이고 쓴 사람과 관리자가 지움 · AI는 글만 봄 · 연결은 한 프로젝트 안에서만 · 맞아요/아니에요는 프로젝트를 볼 수 있는 누구나. / 2026-12-14: 갤럭시 UI 가 화면을 넘어가지 않도록 조정해주세요. 프로젝트 옆 앞의 4글자 코드는 삭제해주세요. 프로젝트에 현재 몇개의 별이 있는지 숫자로 미리 표현해주세요. 갤럭시 UI 화면 안에 마우스를 두고 휠마우스를 누르면 줌인, 줌아웃이 되게 해주세요. 회색선이랑 별이랑 연결도 안되어있고 저건 뭘 표현하려고 하는거죠? 추가한 사진처럼 저런 디자인으로 해달라고 했는데 … 수정해주세요. 이미지 위에 마우스를 가져다 대면 이미지 수정하기 기능. / 2026-12-15: 별 모양이 너무 촌스럽습니다. 외곽 테두리에 점선은 무엇인가요? 점선 없애주세요. 팔 = type 인데 팔이라고 표현하지말고, 궤적이라고 표현하는게 어떨까요? 갤럭시에 누가 작업을 했는지 알 수 없는 부분이 조금 답답합니다. 사람도 구분할 수 있게 아이디어를 주세요. (결정: 이니셜 배지) 다른 프로젝트로 넘어가고 싶은데 휠마우스로 아래로 내려가지지가 않습니다. 개선해주세요. / 2026-12-15(2): 갤럭시에, 요청, 모멘트링크 등 클릭해서 on/off 시키는 기능이 아주 좋은것 같습니다. 사람마다도 업무를 볼 수 있게 사람마다도 필터를 만들어주세요, 해당 프로젝트에 누가 어떤 업무를 어떻게 했는지 보기 좋을것 같습니다.',
  criteria: [
    'Projects 탭에 Galaxy(Gantt와 Wiki 사이). 데모에 예시가 없으면 "예시 은하 만들기"가 보이고, 누르면 NOVA 프로젝트가 골라짐.',
    '별 하나 = 업무(Project · Type · Task) 하나, 사람이 여럿이어도 한 별. 별 이름표 = Task ID · 이름 · 투입 일수(8시간 = 1일). 반복(Repeat) 업무도 별.',
    '선 4종과 개수: 이어짐(사람의 앞 30분 → 다음 업무의 첫 시작, 반복 업무 제외) · 요청(보낸 사람의 직전 업무 → 요청이 된 카드) · 모멘트 링크([[Task ID]]) · AI 제안(아니에요는 숨김). 칩을 누르면 그 종류만 끄고 켬.',
    '별을 누르거나(Enter도) 큰 별 목록을 누르면 오른쪽 칸에 업무 · 투입 · 사람 · 모멘트 · 연결. 모멘트 본문의 [[링크]]를 누르면 그 별로.',
    '모멘트 쓰기: [[ 를 쓰면 이 프로젝트의 Task ID 목록(6개까지, ↑↓ · Enter), Ctrl+V 사진은 저장 전에 줄임(운영 1280×720 WebP · 데모 960×540), 내 태그. 제목이 없으면 저장 안 됨.',
    'AI 태그(점선 보라 · AI)는 쓴 사람과 관리자가 × 로 지움. 고치면 "고침", 지우기는 확인 후.',
    'AI 제안: 맞아요 → "맞아요로 확인됨 · 판단한 사람 · 날짜 · 되돌리기", 아니에요 → 선이 숨겨짐, 되돌리기로 다시 제안.',
    '되감기: 슬라이더로 첫 기록일 ~ 오늘, 그날까지 시작한 별만. 재생은 처음부터 오늘까지 흐르고 멈춤.',
    '폰(iPhone 13): 옆 스크롤 없음, 별을 누르면 오른쪽 칸이 은하 아래에.',
    '화면 맞춤(1440×1000): 페이지 세로 스크롤 없음, 은하 칸 · 오른쪽 칸의 아래 ≤ 창 높이.',
    '모양: 별은 모두 팔 위(팔 선에서 1.5 안), 팔은 안쪽 고리에서 시작, 고리 이름은 오른쪽 가로줄에 겹치지 않게, 칩 팔 n · 별 n, 슬라이더 아래 10월 · 11월 · 12월.',
    '프로젝트 고르기: 버튼은 색 칩(이름만, 코드 없음), 목록에 프로젝트마다 별 n(NOVA 13), Esc로 닫힘.',
    '확대/축소: 은하 위에서 휠 → 마우스 자리는 그대로 두고 확대(%), 끌어서 이동(끈 뒤에는 별이 골라지지 않음), + − · 처음 크기.',
    '고른 별: 흰 별 표시 · 빛 고리 · 굵은 Task ID.',
    '사진 편집: 모멘트 사진에 마우스를 올리면 "사진 편집" → 사진 편집 창(타임스탬프 꺼짐) → 사진 넣기 → 사진이 바뀌고 옛 사진은 지워짐.',
    '궤적: 칩 · 설명 · 목록 이름이 팔 대신 궤적. 프로젝트 목록 위에서 휠 → 목록이 내려가고 은하는 확대되지 않음.',
    '사람: 별마다 오른쪽 위에 한 사람의 이름 첫 글자(사람 색, 많이 한 순서로 둘까지, 더 있으면 +n), 배지는 모든 별 위의 한 층, 아래에 사람 목록(글자 · 이름).',
    'Paused 별: 점선 테두리 없이 흐리게(별 0.5). 어떤 별에도 점선 없음.',
    '사람 필터: 사람 칩(글자 · 이름 · 별 수)을 누르면 끄고 켬. 켠 사람이 한 별만 밝고 나머지는 흐림(글자 없음), 꺼진 사람의 선과 흐린 별에 닿은 선은 숨김, 칩 별 n도 따라감. 모두 → 다 끄고 다시 누르면 다 켬.',
  ],
})

/** a 4032×3024 picture (a phone photo's size) pasted into the moment text */
async function pastePhoto(page) {
  await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 4032
    c.height = 3024
    const g = c.getContext('2d')
    const gr = g.createLinearGradient(0, 0, 4032, 3024)
    gr.addColorStop(0, '#123')
    gr.addColorStop(1, '#f80')
    g.fillStyle = gr
    g.fillRect(0, 0, 4032, 3024)
    for (let i = 0; i < 400; i++) {
      g.fillStyle = `hsl(${i},70%,50%)`
      g.fillRect((i * 997) % 4032, (i * 613) % 3024, 80, 80)
    }
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
    const dt = new DataTransfer()
    dt.items.add(new File([blob], 'shot.png', { type: 'image/png' }))
    document.querySelector('textarea[aria-label="모멘트 내용"]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  })
}

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×1000 · iPhone 13, 가짜 시계(${DAY} 금 17:30), 데모 모드(관리자), 가상의 예시 프로젝트`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const map = page.getByRole('group', { name: '별 지도' })
  const starsShown = () => map.locator('g[role="button"]').count()
  const star = (name) => map.getByRole('button', { name: new RegExp(` ${name}, 투입`) })
  const panel = page.locator('[aria-label="별 자세히"]')
  const chips = () => page.getByRole('group', { name: '선 종류' }).getByRole('button').evaluateAll((els) => els.map((e) => `${e.textContent.trim()}${e.getAttribute('aria-pressed') === 'true' ? '' : '(꺼짐)'}`))
  const paths = (kind) => map.locator(`path[data-kind="${kind}"]`).count()
  const dateText = () => page.locator('.galaxy-stage span[aria-live]').getAttribute('data-date')

  await page.clock.setFixedTime(new Date(`${DAY}T17:30:00`))

  // ── 1. the tab and the example ──
  await page.goto(BASE + `/projects?date=${DAY}`)
  await page.getByTestId('dock').waitFor()
  const tabs = (await page.locator('main nav').first().getByRole('link').allInnerTexts()).map((t) => t.trim())
  await page.getByRole('link', { name: 'Galaxy', exact: true }).click()
  await page.waitForURL((u) => u.pathname === '/projects/galaxy')
  const seedBtn = page.getByRole('button', { name: '예시 은하 만들기' })
  await seedBtn.waitFor()
  await seedBtn.click()
  await map.locator('g[role="button"]').first().waitFor()
  const picked = await page.getByTestId('project-picker').locator('span[title]').innerText()
  const s1 = await state()
  const nova = s1.projects.find((p) => p.id_code === 'NOVA')
  const c1 = report.check({
    name: 'Projects 탭에 Galaxy, 예시 은하 만들기 → NOVA 프로젝트가 골라짐',
    expected: "탭 Project hub | My projects | Gantt | Galaxy | Wiki | Mapping, 고른 프로젝트 칩 'NOVA 센서 모듈'(코드 없이), 주소 project=그 id, 버튼은 사라짐",
    actual: `탭 ${tabs.join(' | ')}, 고른 프로젝트 '${picked}', 주소 project ${new URL(page.url()).searchParams.get('project') === nova?.id ? '= NOVA id' : '다름'}, 버튼 ${await seedBtn.count()}개`,
    how: 'main nav 링크, Galaxy 프로젝트 버튼의 칩, URL ?project, localStorage projects',
    pass: tabs.join('|') === 'Project hub|My projects|Gantt|Galaxy|Wiki|Mapping' && picked === 'NOVA 센서 모듈' && new URL(page.url()).searchParams.get('project') === nova?.id && (await seedBtn.count()) === 0,
  })

  // ── 2. stars and lines ──
  const novaCards = s1.kanbanCards.filter((c) => c.group_project_id === nova.id)
  const tasks = new Set(novaCards.map((c) => c.description))
  const labels = await map.locator('g[role="button"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  const sumText = (await page.getByRole('heading', { name: '은하 한눈에' }).locator('..').innerText()).replace(/\s+/g, ' ')
  const chips2 = await chips()
  const want2 = ['이어짐 9', '요청 1', '모멘트 링크 4', 'AI 제안 2']
  const c2 = report.check({
    name: '별 = 업무 하나(사람이 여럿이어도 한 별, 반복 업무 포함), 선 4종의 개수',
    expected: `별 ${tasks.size}개(카드 ${novaCards.length}장의 업무 수), 센서 선정은 'NOVA-0002 센서 선정, 투입 4일 · 윤도현, 서지아'(두 사람 · (6+3)일×3h=27h, 많이 한 순서) · 온도 시험 'NOVA-0012 … 투입 3일 · 오하린', 칩 [${want2.join(', ')}], 한눈에: 별 13 · 사람 6 · 선 16`,
    actual: `별 ${labels.length}개, ${labels.find((l) => l.includes('센서 선정'))} · ${labels.find((l) => l.includes('온도 시험'))}, 칩 [${chips2.join(', ')}], 한눈에: ${sumText.slice(0, 60)}`,
    how: '별 지도 안의 role=button 수 · aria-label, 선 종류 칩, 은하 한눈에 칸',
    pass:
      labels.length === tasks.size &&
      labels.length === 13 &&
      labels.includes('NOVA-0002 센서 선정, 투입 4일 · 윤도현, 서지아') &&
      labels.includes('NOVA-0012 온도 시험, 투입 3일 · 오하린') &&
      chips2.join('|') === want2.join('|') &&
      /별 13 투입 [\d.]+h 사람 6 선 16/.test(sumText),
  })
  await report.shot(page, { caption: 'Galaxy: 예시 프로젝트 NOVA — 별 13개, 팔은 Type, 선 4종', marks: [{ target: map, n: c2, label: '별 지도' }, { target: page.getByRole('group', { name: '선 종류' }), n: c2, label: '선 종류' }, { target: page.getByLabel('Galaxy 프로젝트'), n: c1, label: '프로젝트' }] })

  // ── 3. line kinds on and off ──
  const before3 = { flow: await paths('flow'), request: await paths('request'), moment: await paths('moment'), ai: await paths('ai') }
  await page.getByRole('group', { name: '선 종류' }).getByRole('button', { name: /이어짐/ }).click()
  const off3 = { chips: await chips(), flow: await paths('flow'), moment: await paths('moment') }
  await page.getByRole('group', { name: '선 종류' }).getByRole('button', { name: /이어짐/ }).click()
  const back3 = await paths('flow')
  report.check({
    name: '선 종류 칩: 이어짐을 끄면 그 선만 사라지고, 다시 켜면 돌아옴',
    expected: '처음 이어짐 9 · 요청 1 · 모멘트 링크 4 · AI 제안 2 줄 → 끄면 이어짐 0(칩 꺼짐), 모멘트 링크 4 그대로 → 켜면 이어짐 9',
    actual: `처음 이어짐 ${before3.flow} · 요청 ${before3.request} · 모멘트 링크 ${before3.moment} · AI 제안 ${before3.ai} → 끄면 이어짐 ${off3.flow}(${off3.chips[0]}), 모멘트 링크 ${off3.moment} → 켜면 ${back3}`,
    how: 'path[data-kind] 수, 칩 aria-pressed',
    pass: before3.flow === 9 && before3.request === 1 && before3.moment === 4 && before3.ai === 2 && off3.flow === 0 && off3.chips[0].endsWith('(꺼짐)') && off3.moment === 4 && back3 === 9,
  })

  // ── 3b. 2026-12-14: fits the window; stars on the arms, arms from the inner ring, ring names apart, chips, ticks ──
  const fit = await page.evaluate(() => ({
    sh: document.documentElement.scrollHeight,
    ih: window.innerHeight,
    stage: Math.round(document.querySelector('.galaxy-stage').getBoundingClientRect().bottom),
    side: Math.round(document.querySelector('.galaxy-stage').parentElement.lastElementChild.getBoundingClientRect().bottom),
  }))
  const look = await map.evaluate((svg) => {
    const nums = (d) => d.replace(/[ML]/g, ' ').trim().split(/\s+/).map(Number)
    const arms = [...svg.querySelectorAll('g[data-arm]')].map((g) => [...g.querySelectorAll('path')].map((p) => nums(p.getAttribute('d'))))
    const lines = arms.flat()
    const dist = (x, y) => {
      let best = Infinity
      for (const n of lines)
        for (let i = 0; i + 3 < n.length; i += 2) {
          const [ax, ay, bx, by] = [n[i], n[i + 1], n[i + 2], n[i + 3]]
          const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)))
          best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)))
        }
      return best
    }
    const off = [...svg.querySelectorAll('g[role="button"]')].map((g) => {
      const c = g.querySelector('circle')
      return dist(Number(c.getAttribute('cx')), Number(c.getAttribute('cy')))
    })
    const starts = arms.map((ps) => Math.hypot(ps[0][0] - 360, ps[0][1] - 360))
    const names = [...svg.querySelectorAll('text[data-ring]')].map((t) => ({ text: t.textContent, box: t.getBBox() }))
    const apart = names.every((n, i) => i === 0 || n.box.x >= names[i - 1].box.x + names[i - 1].box.width)
    return { arms: arms.length, worst: Math.max(...off), starts: [Math.min(...starts), Math.max(...starts)], names: names.map((n) => n.text), apart }
  })
  const armChip = (await page.getByTestId('galaxy-arms').innerText()).trim()
  const starChip = (await page.getByTestId('galaxy-count').innerText()).trim()
  const ticks = (await page.getByTestId('galaxy-ticks').innerText()).split(/\s+/).filter(Boolean)
  const c3b = report.check({
    name: '화면 맞춤 · 모양: 스크롤 없음, 별은 궤적 위, 궤적은 안쪽 고리(반지름 50.9)에서 시작, 고리 이름은 겹치지 않음, 칩 · 눈금',
    expected: '문서 높이 = 창 1000, 은하 칸 · 오른쪽 칸 아래 ≤ 1000, 궤적 8개 · 별과 궤적 선 거리 최대 ≤ 1.5, 궤적 시작 50.9±1.5, 고리 이름 첫 번째 9월 18일 · 11월 · 12월 포함 · 서로 겹치지 않음, 칩 궤적 8 · 별 13, 눈금 10월 11월 12월',
    actual: `문서 ${fit.sh} / 창 ${fit.ih}, 은하 칸 아래 ${fit.stage} · 오른쪽 칸 아래 ${fit.side}, 궤적 ${look.arms}개 · 최대 거리 ${look.worst.toFixed(2)}, 궤적 시작 ${look.starts.map((v) => v.toFixed(1)).join('~')}, 고리 이름 [${look.names.join(', ')}] ${look.apart ? '겹침 없음' : '겹침'}, 칩 ${armChip} · ${starChip}, 눈금 ${ticks.join(' ')}`,
    how: 'scrollHeight · innerHeight · boundingClientRect, g[data-arm] path 점과 별 중심의 거리, text[data-ring] getBBox, galaxy-arms · galaxy-count · galaxy-ticks',
    pass:
      fit.sh === fit.ih && fit.stage <= fit.ih && fit.side <= fit.ih &&
      look.arms === 8 && look.worst <= 1.5 && Math.abs(look.starts[0] - 50.9) < 1.5 && Math.abs(look.starts[1] - 50.9) < 1.5 &&
      look.names[0] === '9월 18일' && look.names.includes('11월') && look.names.includes('12월') && look.apart &&
      armChip === '궤적 8' && starChip === '별 13' && ticks.join(' ') === '10월 11월 12월',
  })
  await report.shot(page, { caption: '화면에 맞춘 Galaxy: 안쪽 고리에서 시작하는 궤적 위의 별, 오른쪽 가로줄의 달 이름, 아래 슬라이더 눈금', marks: [{ target: page.getByTestId('galaxy-count'), n: c3b, label: '별 수' }, { target: page.getByTestId('galaxy-ticks'), n: c3b, label: '눈금' }] })

  // ── 3c. the project picker: colour chip (name only), each project's star count ──
  const pickerBtn = page.getByTestId('project-picker')
  const chipBg = await pickerBtn.locator('span[title]').evaluate((e) => getComputedStyle(e).backgroundColor)
  await pickerBtn.click()
  const list = page.getByRole('listbox', { name: 'Galaxy 프로젝트 목록' })
  await list.waitFor()
  await list.getByTestId('project-count').filter({ hasText: '별 13' }).waitFor()
  const opts = await list.getByTestId('project-option').evaluateAll((els) =>
    els.map((e) => ({ name: e.querySelector('span[title]').textContent, count: e.querySelector('[data-testid="project-count"]').textContent, on: e.getAttribute('aria-selected') === 'true' })),
  )
  // 2026-12-15: the open list is above the galaxy, so the wheel scrolls the list (it used to zoom the galaxy under it)
  const lb = await list.boundingBox()
  const [lx, ly] = [lb.x + lb.width / 2, lb.y + lb.height - 24]
  const onList = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[role="listbox"]'), [lx, ly])
  const listRoom = await list.evaluate((el) => el.scrollHeight - el.clientHeight)
  await page.mouse.move(lx, ly)
  await page.mouse.wheel(0, 200)
  await page.waitForTimeout(150)
  const listWheel = { top: await list.evaluate((el) => el.scrollTop), zoom: await page.getByTestId('galaxy-zoom').innerText(), view: await map.getAttribute('data-view') }
  await page.keyboard.press('Escape')
  const closed = await list.count()
  const novaOpt = opts.find((o) => o.name === 'NOVA 센서 모듈')
  const c3c = report.check({
    name: '프로젝트 고르기: 색 칩(이름만), 열면 프로젝트마다 별 개수, Esc로 닫힘',
    expected: "버튼 칩 배경색 있음, 목록에 'NOVA 센서 모듈 · 별 13'(골라짐), 다른 프로젝트는 '별 0', 이름에 'NOVA · ' 같은 코드 없음, Esc → 목록 0개",
    actual: `칩 배경 ${chipBg}, 목록 ${opts.length}개: ${opts.slice(0, 4).map((o) => `${o.name} · ${o.count}${o.on ? '(골라짐)' : ''}`).join(' | ')} …, Esc → 목록 ${closed}개`,
    how: 'project-picker 칩 computed backgroundColor, listbox의 project-option · project-count, Escape',
    pass: chipBg !== 'rgba(0, 0, 0, 0)' && novaOpt?.count === '별 13' && novaOpt.on && opts.filter((o) => o !== novaOpt).every((o) => o.count === '별 0') && !opts.some((o) => / · /.test(o.name)) && closed === 0,
  })
  report.check({
    name: '프로젝트 목록 위에서 휠: 목록이 내려가고 은하는 그대로(목록이 은하 위에 있음)',
    expected: "목록 아래쪽 점이 목록(은하 아님), 목록에 더 내려갈 자리 > 0, 휠 아래로 → 목록 scrollTop > 0 · 은하 '100%' · 보기 '0 0 720'",
    actual: `그 점: ${onList ? '목록' : '목록 아님'}, 남은 자리 ${listRoom}px, 휠 → scrollTop ${listWheel.top} · 은하 ${listWheel.zoom} · 보기 '${listWheel.view}'`,
    how: 'elementFromPoint, listbox scrollHeight − clientHeight, mouse.wheel(0, 200) 뒤 scrollTop · galaxy-zoom · svg data-view',
    pass: onList && listRoom > 0 && listWheel.top > 0 && listWheel.zoom === '100%' && listWheel.view === '0 0 720',
  })

  // ── 3d. zoom: the wheel round the pointer, a drag, + − 처음 크기 ──
  const svgPoint = (x, y) => map.evaluate((svg, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM().inverse())
    return [p.x, p.y]
  }, [x, y])
  const view = () => map.getAttribute('data-view')
  const zoomText = () => page.getByTestId('galaxy-zoom').innerText()
  const box = await map.boundingBox()
  const mx = box.x + box.width * 0.62
  const my = box.y + box.height * 0.4
  const under0 = await svgPoint(mx, my)
  await page.mouse.move(mx, my)
  await page.mouse.wheel(0, -400)
  await page.waitForTimeout(150)
  const wheel = { view: await view(), zoom: await zoomText(), under: await svgPoint(mx, my), scroll: await page.evaluate(() => window.scrollY) }
  const v0 = wheel.view.split(' ').map(Number)
  await page.mouse.move(box.x + 30, box.y + box.height - 30)
  await page.mouse.down()
  await page.mouse.move(box.x + 150, box.y + box.height - 30, { steps: 6 })
  await page.mouse.up()
  const dragged = (await view()).split(' ').map(Number)
  const panelAfterDrag = await panel.count()
  const zoomGroup = page.getByRole('group', { name: '보기' })
  await zoomGroup.getByRole('button', { name: '확대' }).click()
  const plus = await zoomText()
  await zoomGroup.getByRole('button', { name: '축소' }).click()
  await zoomGroup.getByRole('button', { name: '처음 크기' }).click()
  const reset = { view: await view(), zoom: await zoomText(), minus: await zoomGroup.getByRole('button', { name: '축소' }).isDisabled() }
  const fullBtn = await zoomGroup.getByRole('button', { name: '전체 화면' }).count()
  const c3d = report.check({
    name: '확대/축소: 휠은 마우스 자리 기준(그 자리 그대로), 끌어서 이동(별 안 골라짐), + · − · 처음 크기, 전체 화면 버튼',
    expected: "휠 위로 → % > 100 · 보기 너비 < 720 · 마우스 아래 점 0.5 안 · 페이지 안 움직임, 오른쪽으로 끌면 보기 x 줄어듦 · 오른쪽 칸 안 열림, + → % 더 큼, 처음 크기 → '100%' · '0 0 720' · − 꺼짐, 전체 화면 버튼 1개",
    actual: `휠 → ${wheel.zoom} · 보기 '${wheel.view}' · 점 ${under0.map((v) => v.toFixed(1)).join(',')} → ${wheel.under.map((v) => v.toFixed(1)).join(',')} · 스크롤 ${wheel.scroll}, 끌기 → x ${v0[0]} → ${dragged[0]} · 오른쪽 칸 ${panelAfterDrag}개, + → ${plus}, 처음 크기 → ${reset.zoom} · '${reset.view}' · − ${reset.minus ? '꺼짐' : '켜짐'}, 전체 화면 ${fullBtn}개`,
    how: 'mouse.wheel · down/move/up, svg data-view · getScreenCTM, galaxy-zoom, 보기 group 버튼',
    pass:
      parseInt(wheel.zoom) > 100 && v0[2] < 720 && Math.hypot(wheel.under[0] - under0[0], wheel.under[1] - under0[1]) < 0.5 && wheel.scroll === 0 &&
      dragged[0] < v0[0] && panelAfterDrag === 0 &&
      parseInt(plus) > parseInt(wheel.zoom) &&
      reset.zoom === '100%' && reset.view === '0 0 720' && reset.minus && fullBtn === 1,
  })
  await page.mouse.move(mx, my)
  await page.mouse.wheel(0, -300)
  await page.waitForTimeout(150)
  await report.shot(page, { caption: '휠로 확대한 은하 (마우스 자리 기준) — 오른쪽 위에 % · + · − · 처음 크기 · 전체 화면', marks: [{ target: zoomGroup, n: c3d, label: '보기' }, { target: pickerBtn, n: c3c, label: '프로젝트 칩' }] })
  await zoomGroup.getByRole('button', { name: '처음 크기' }).click()

  // ── 3e. 2026-12-15: who worked on a star — first letters in the people's colours (two, then +n), one layer on top ──
  const people = await page.getByTestId('galaxy-people').locator('button[data-person]').evaluateAll((els) =>
    els.map((e) => ({ letter: e.firstElementChild.textContent, name: e.getAttribute('data-person'), color: getComputedStyle(e.firstElementChild).backgroundColor })),
  )
  const badges = await map.evaluate((svg) => {
    const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`
    const groups = [...svg.querySelectorAll('[data-testid="star-people"]')]
    const stars = [...svg.querySelectorAll('g[role="button"]')]
    return {
      stars: stars.length,
      groups: groups.map((g) => [...g.querySelectorAll('[data-person]')].map((b) => ({ name: b.getAttribute('data-person'), letter: b.querySelector('text').textContent, color: rgb(b.querySelector('circle').getAttribute('fill')) }))),
      onTop: groups.length > 0 && !!(stars[stars.length - 1].compareDocumentPosition(groups[0]) & Node.DOCUMENT_POSITION_FOLLOWING) && !stars.some((s) => s.querySelector('[data-person]')),
      dashed: svg.querySelectorAll('g[role="button"] [stroke-dasharray]').length,
    }
  })
  const allBadges = badges.groups.flat()
  const known = new Map(people.map((p) => [p.name, p]))
  const badgeOk = allBadges.every((b) => (b.letter.startsWith('+') ? b.name === b.letter : known.get(b.name)?.letter === b.letter && known.get(b.name)?.color === b.color))
  const tempLabel = await star('온도 시험').getAttribute('aria-label')
  const describe = await page.getByText(/글자 = 사람/).count()
  const c3e = report.check({
    name: '사람 글자 배지: 별마다 이름 첫 글자(사람 색) 둘까지 + n, 모든 별 위의 한 층, 아래 사람 목록, 별 이름에 사람',
    expected: "사람 목록 6명(나 포함, 글자 = 이름 첫 글자), 배지 묶음 13개 = 별 13개 · 묶음마다 1~3개, 글자와 색이 목록과 같음, 셋 넘는 별에 '+n', 배지는 마지막 별 뒤(별 안에 없음), 별에 점선 0개, 온도 시험 별 이름에 '오하린', 설명에 '글자 = 사람'",
    actual: `사람 ${people.length}명: ${people.map((p) => `${p.letter} ${p.name}`).join(', ')} · 배지 묶음 ${badges.groups.length}개 / 별 ${badges.stars}개 · 개수 ${badges.groups.map((g) => g.length).join('')} · 글자·색 ${badgeOk ? '목록과 같음' : '다름'} · +n ${allBadges.filter((b) => b.letter.startsWith('+')).map((b) => b.letter).join(',') || '없음'} · ${badges.onTop ? '별 위 한 층' : '별 안'} · 점선 ${badges.dashed}개 · '${tempLabel}' · 설명 ${describe}곳`,
    how: 'galaxy-people button[data-person], svg [data-testid=star-people] [data-person] circle fill · text, compareDocumentPosition, g[role=button] [stroke-dasharray], 별 aria-label',
    pass:
      people.length === 6 && people.some((p) => p.name === '나' && p.letter === '나') && people.every((p) => p.letter === p.name.charAt(0).toUpperCase()) &&
      badges.groups.length === 13 && badges.stars === 13 && badges.groups.every((g) => g.length >= 1 && g.length <= 3) && badgeOk &&
      allBadges.some((b) => /^\+\d$/.test(b.letter)) && badges.onTop && badges.dashed === 0 && /오하린/.test(tempLabel) && describe >= 1,
  })
  await report.shot(page, { caption: '별 오른쪽 위 사람 글자(사람 색, 둘까지 + n), 아래 사람 목록', marks: [{ target: page.getByTestId('galaxy-people'), n: c3e, label: '사람' }, { target: star('온도 시험'), n: c3e, label: '오하린' }] })

  // ── 3f. 2026-12-15: the people as on/off chips — a star of only people turned off fades, their lines hide ──
  const peopleBox = page.getByTestId('galaxy-people')
  const allBtn = peopleBox.getByRole('button', { name: '모두', exact: true })
  const personBtn = (name) => peopleBox.locator(`button[data-person="${name}"]`)
  const lookPeople = () =>
    map.evaluate((svg) => {
      const stars = [...svg.querySelectorAll('g[role="button"]')]
      return {
        lit: stars.filter((g) => g.getAttribute('opacity') !== '0.15').map((g) => g.getAttribute('aria-label')),
        dim: stars.filter((g) => g.getAttribute('opacity') === '0.15').map((g) => g.getAttribute('aria-label')),
        lines: svg.querySelectorAll('path[data-kind]').length,
        badges: svg.querySelectorAll('[data-testid="star-people"]').length,
      }
    })
  const countChip = () => page.getByTestId('galaxy-count').innerText()
  const pressed = () => peopleBox.getByRole('button').evaluateAll((els) => els.filter((e) => e.getAttribute('aria-pressed') === 'true').map((e) => e.getAttribute('data-person') || e.textContent.trim()))
  const f0 = await lookPeople()
  const ohaStars = Number((await personBtn('오하린').locator('span').last().innerText()).trim())
  await allBtn.click()
  const fOff = { ...(await lookPeople()), chip: (await countChip()).trim(), pressed: await pressed() }
  await personBtn('오하린').click()
  const fOne = { ...(await lookPeople()), chip: (await countChip()).trim(), pressed: await pressed() }
  await personBtn('윤도현').click()
  const fTwo = await lookPeople()
  await allBtn.click()
  const fBack = { ...(await lookPeople()), chip: (await countChip()).trim(), pressed: await pressed() }
  const c3f = report.check({
    name: '사람 필터: 사람 칩으로 끄고 켬 — 켠 사람의 별만 밝게, 꺼진 사람의 선은 숨김, 모두',
    expected: `처음 별 13개 모두 밝음 · 모두 → 밝은 별 0 · 선 0 · 글자 0 · 별 0 · 눌린 칩 없음; 오하린만 → 밝은 별 = 칩의 수(${ohaStars}) · 모두 오하린 · 흐린 별에는 오하린 없음 · 글자 묶음 = 밝은 별 · 별 ${ohaStars} · 눌린 칩 오하린; + 윤도현 → 밝은 별 = 오하린 또는 윤도현; 모두 → 처음과 같음(별 13 · 선 ${f0.lines})`,
    actual: `처음 밝음 ${f0.lit.length}/${f0.lit.length + f0.dim.length} · 선 ${f0.lines}; 모두 끔 → 밝음 ${fOff.lit.length} · 선 ${fOff.lines} · 글자 ${fOff.badges} · '${fOff.chip}' · 눌림 [${fOff.pressed.join(',')}]; 오하린 → 밝음 ${fOne.lit.length} · 선 ${fOne.lines} · 글자 ${fOne.badges} · '${fOne.chip}' · 눌림 [${fOne.pressed.join(',')}]; + 윤도현 → 밝음 ${fTwo.lit.length}; 모두 → 밝음 ${fBack.lit.length} · 선 ${fBack.lines} · '${fBack.chip}' · 눌림 ${fBack.pressed.length}개`,
    how: "galaxy-people 버튼 aria-pressed, 별 g[role=button] opacity='0.15', path[data-kind] 수, [data-testid=star-people] 수, galaxy-count, 별 aria-label",
    pass:
      f0.dim.length === 0 && f0.lit.length === 13 &&
      fOff.lit.length === 0 && fOff.lines === 0 && fOff.badges === 0 && fOff.chip === '별 0' && fOff.pressed.length === 0 &&
      ohaStars >= 1 && fOne.lit.length === ohaStars && fOne.lit.every((l) => /오하린/.test(l)) && fOne.dim.every((l) => !/오하린/.test(l)) && fOne.badges === fOne.lit.length && fOne.chip === `별 ${ohaStars}` && fOne.lines <= f0.lines &&
      fOne.pressed.length === 1 && fOne.pressed[0] === '오하린' &&
      fTwo.lit.length > fOne.lit.length && fTwo.lit.every((l) => /오하린|윤도현/.test(l)) && fTwo.dim.every((l) => !/오하린|윤도현/.test(l)) &&
      fBack.lit.length === 13 && fBack.lines === f0.lines && fBack.chip === '별 13' && fBack.pressed.length === 7,
  })
  await allBtn.click()
  await personBtn('오하린').click()
  await report.shot(page, { caption: '사람 필터: 모두 → 오하린만 켬 — 오하린이 한 별만 밝고 나머지는 흐림, 오하린의 선만', marks: [{ target: personBtn('오하린'), n: c3f, label: '오하린만' }] })
  await allBtn.click()

  // ── 4. a star's panel (keyboard), a [[link]] in a moment, the big-star list ──
  await star('온도 시험').focus()
  await page.keyboard.press('Enter')
  await panel.waitFor()
  const head4 = (await panel.locator('h2').innerText()).trim()
  const id4 = (await panel.locator('.font-mono').first().innerText()).trim()
  const moments4 = await page.getByTestId('moment').count()
  const sugg4 = (await page.getByTestId('suggestion').first().innerText()).replace(/\s+/g, ' ')
  const conn4 = (await panel.locator('section').nth(1).innerText()).replace(/\s+/g, ' ')
  const c4 = report.check({
    name: '별에서 Enter → 오른쪽 칸: Task ID · 이름 · 모멘트 · 연결(모멘트 링크 · AI 제안)',
    expected: "NOVA-0012 온도 시험, 모멘트 1개, 연결에 '모멘트 링크 NOVA-0008 센서 보정 펌웨어', AI 제안 'NOVA-0002 센서 선정' + 맞아요 · 아니에요",
    actual: `${id4} ${head4}, 모멘트 ${moments4}개, 연결: ${conn4.slice(0, 90)} · 제안: ${sugg4.slice(0, 40)}`,
    how: '별 focus + Enter, 별 자세히 칸의 h2 · moment · suggestion',
    pass: id4 === 'NOVA-0012' && head4 === '온도 시험' && moments4 === 1 && /모멘트 링크\s*NOVA-0008\s*센서 보정 펌웨어/.test(conn4) && sugg4.includes('NOVA-0002 센서 선정') && sugg4.includes('맞아요') && sugg4.includes('아니에요'),
  })
  const glyph = page.getByTestId('galaxy-picked')
  const g4 = { star: await glyph.locator('polygon').getAttribute('fill'), rings: await glyph.locator('circle').count(), label: (await glyph.locator('text').textContent()).trim(), weight: await glyph.locator('text').getAttribute('font-weight') }
  report.check({
    name: '고른 별: 흰 별 표시 · 빛 고리 · 굵은 Task ID',
    expected: "흰 별(polygon #fff), 고리 2개, 이름표 'NOVA-0012' 굵기 800",
    actual: `별 ${g4.star}, 고리 ${g4.rings}개, 이름표 '${g4.label}' 굵기 ${g4.weight}`,
    how: 'galaxy-picked 안의 polygon · circle · text',
    pass: g4.star === '#fff' && g4.rings === 2 && g4.label === 'NOVA-0012' && g4.weight === '800',
  })
  await report.shot(page, { caption: '별 하나를 고른 모습: 흰 별 · 빛 고리 · 굵은 Task ID, 오른쪽 칸에 모멘트와 연결(AI 제안)', marks: [{ target: panel, n: c4, label: '별 자세히' }, { target: glyph, n: c4, label: '고른 별' }] })
  await page.getByTestId('moment').first().getByRole('button', { name: /센서 보정/ }).click()
  const jumped = (await panel.locator('h2').innerText()).trim()
  await page.getByRole('button', { name: '별 닫기' }).click()
  await page.getByRole('heading', { name: '은하 한눈에' }).locator('..').getByRole('button', { name: /회로도 1차/ }).click()
  const fromList = (await panel.locator('h2').innerText()).trim()
  report.check({
    name: '모멘트 본문의 [[링크]]를 누르면 그 별로, 별 닫기 → 한눈에, 큰 별 목록으로도 고름',
    expected: "[[NOVA-0008 센서 보정]] → '센서 보정 펌웨어', 닫고 큰 별 '회로도 1차' → '회로도 1차'",
    actual: `링크 → '${jumped}', 큰 별 → '${fromList}'`,
    how: 'moment 안의 링크 버튼, 별 닫기, 은하 한눈에의 큰 별 버튼',
    pass: jumped === '센서 보정 펌웨어' && fromList === '회로도 1차',
  })

  // ── 5. write a moment: no title, [[ list, a pasted photo, tags ──
  await star('온도 시험').click()
  await page.getByRole('button', { name: '모멘트 쓰기' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '저장', exact: true }).click()
  const noTitle = (await dialog.getByRole('alert').innerText().catch(() => '')).trim()
  await dialog.getByLabel('제목').fill('재측정 결과')
  const area = dialog.getByLabel('모멘트 내용')
  await area.click()
  await area.pressSequentially('다시 쟀습니다. [[NOVA-000')
  const options = await dialog.getByRole('option').allInnerTexts()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  const body5 = await area.inputValue()
  await pastePhoto(page)
  // 2026-12-14: a pasted picture opens 사진 편집 first; 사진 넣기 keeps it as it is
  const markup = page.getByTestId('photo-markup')
  await markup.getByRole('button', { name: '사진 넣기' }).click()
  await markup.waitFor({ state: 'detached' })
  await dialog.locator('img[alt="사진 1"]').waitFor()
  const dims = await dialog.locator('img[alt="사진 1"]').evaluate(async (img) => (await img.decode(), [img.naturalWidth, img.naturalHeight]))
  const note = (await dialog.locator('li:has(img[alt="사진 1"]) span').innerText()).trim()
  await dialog.getByLabel('내 태그').fill('#측정 #재측정')
  await dialog.getByRole('button', { name: '+ #센서-온도특성' }).click()
  const tagText = await dialog.getByLabel('내 태그').inputValue()
  const c5 = report.check({
    name: '모멘트 쓰기: 제목 없으면 안내, [[ → Task ID 목록 · ↓ Enter로 넣기, 붙여 넣은 사진은 줄여서, 내 태그',
    expected: "제목 없이 저장 → '제목을 써 주세요.', [[NOVA-000 → 목록 6개(NOVA-0001 …), ↓ Enter → '[[NOVA-0002 센서 선정]]', 4032×3024 사진 → 960×540 이하 WebP(데모), 태그 '#측정 #재측정 #센서-온도특성'",
    actual: `'${noTitle}', 목록 ${options.length}개(${options[0]?.replace(/\s+/g, ' ')} …), 본문 '${body5}', 사진 ${dims.join('×')} (${note}), 태그 '${tagText}'`,
    how: 'dialog alert, role=option 수, textarea 값, img naturalWidth/Height · 배지, 내 태그 값',
    pass:
      noTitle === '제목을 써 주세요.' &&
      options.length === 6 &&
      options[0].includes('NOVA-0001') &&
      body5 === '다시 쟀습니다. [[NOVA-0002 센서 선정]]' &&
      dims[0] <= 960 && dims[1] <= 540 && Math.abs(dims[0] / dims[1] - 4 / 3) < 0.01 &&
      /WebP · \d+KB/.test(note) &&
      tagText === '#측정 #재측정 #센서-온도특성',
  })
  await report.shot(page, { caption: '모멘트 쓰기: [[ 링크, 붙여 넣은 사진(줄인 크기 · 형식 · 용량), 태그', marks: [{ target: area, n: c5, label: '내용 · [[' }, { target: dialog.locator('img[alt="사진 1"]'), n: c5, label: '사진' }] })
  await dialog.getByRole('button', { name: '저장', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  await page.getByTestId('moment').nth(1).waitFor()
  const mine = page.getByTestId('moment').first()
  const mineText = (await mine.innerText()).replace(/\s+/g, ' ')
  const s5 = await state()
  const saved = s5.moments.find((m) => m.title === '재측정 결과')
  const img5 = await mine.locator('img[alt="모멘트 사진"]').count()
  const chips5 = await chips()
  report.check({
    name: '저장하면 맨 위에 내 모멘트(사진 · 태그 · 링크), 모멘트 링크 선이 하나 늘어남',
    expected: "모멘트 2개, 맨 위 'M7 재측정 결과 · Demo User · 날짜'(M7 = 예시 모멘트 6개 다음 번호, 0046), 사진 1장, #측정 #재측정 #센서-온도특성, 저장된 사진 1장 · 온도 시험 카드에, 칩 '모멘트 링크 5'",
    actual: `모멘트 ${await page.getByTestId('moment').count()}개, '${mineText.slice(0, 70)}', 사진 ${img5}장, 저장: 사진 ${saved?.images.length}장 · 카드 ${novaCards.find((c) => c.id === saved?.card_id)?.description}, 칩 '${chips5[2]}'`,
    how: 'moment 목록, localStorage moments, 선 종류 칩',
    pass: (await page.getByTestId('moment').count()) === 2 && /^M7\s*재측정 결과/.test(mineText) && mineText.includes('Demo User') && ['#측정', '#재측정', '#센서-온도특성'].every((t) => mineText.includes(t)) && img5 === 1 && saved?.images.length === 1 && novaCards.find((c) => c.id === saved?.card_id)?.description === '온도 시험' && chips5[2] === '모멘트 링크 5',
  })

  // ── 5b. 2026-12-14: 사진 편집 on my moment's picture (hover) → the editor (time stamp off) → 사진 넣기 → a new picture ──
  const thumb = mine.locator('[data-testid="moment-images"] > div').first()
  const editBtn = thumb.getByRole('button', { name: '사진 편집' })
  const hidden5 = await editBtn.evaluate((e) => getComputedStyle(e).opacity)
  await thumb.hover()
  await page.waitForTimeout(250)
  const shown5 = await editBtn.evaluate((e) => getComputedStyle(e).opacity)
  await editBtn.click()
  const markup5 = page.getByTestId('photo-markup')
  await markup5.waitFor()
  const stamp5 = await markup5.getByLabel('타임스탬프').isChecked()
  await markup5.getByRole('button', { name: '사진 넣기' }).click()
  await markup5.waitFor({ state: 'detached' })
  await page.waitForFunction((t) => {
    const m = JSON.parse(localStorage.getItem('timecrumbs-demo-v1')).moments.find((x) => x.title === t)
    return m && m.images.length === 1
  }, '재측정 결과')
  await page.waitForTimeout(300)
  const s5b = await state()
  const after5 = s5b.moments.find((m) => m.title === '재측정 결과')
  const imgs5b = Object.keys(s5b.momentImages ?? {})
  report.check({
    name: '사진 편집: 내 모멘트 사진에 마우스를 올리면 "사진 편집" → 편집 창(타임스탬프 꺼짐) → 사진 넣기 → 새 사진으로 바뀜',
    expected: '버튼 투명도 0 → 마우스 올리면 1, 편집 창의 타임스탬프 꺼짐, 저장된 사진 1장 · 경로가 바뀜 · 데모 사진 저장소에는 새 사진만',
    actual: `투명도 ${hidden5} → ${shown5}, 타임스탬프 ${stamp5 ? '켜짐' : '꺼짐'}, 사진 ${after5?.images.length}장 · 경로 ${after5?.images[0] !== saved?.images[0] ? '바뀜' : '그대로'} · 저장소 ${imgs5b.length}장 (${imgs5b.includes(after5?.images[0]) ? '새 사진' : '없음'})`,
    how: '사진 편집 버튼 computed opacity(hover 전후), photo-markup 타임스탬프 체크, localStorage moments · momentImages',
    pass: hidden5 === '0' && shown5 === '1' && !stamp5 && after5?.images.length === 1 && after5.images[0] !== saved?.images[0] && imgs5b.length === 1 && imgs5b[0] === after5.images[0],
  })

  // ── 6. AI tags: removed by an admin; edit and delete my moment ──
  const theirs = page.getByTestId('moment').nth(1)
  const ai6 = await theirs.getByRole('button', { name: /^AI 태그 .* 지우기$/ }).count()
  await theirs.getByRole('button', { name: 'AI 태그 센서-온도특성 지우기' }).click()
  await theirs.getByRole('button', { name: /^AI 태그/ }).first().waitFor({ state: 'detached' })
  const s6 = await state()
  const theirsSaved = s6.moments.find((m) => m.title === '-20℃에서 오차 0.8℃')
  await mine.getByRole('button', { name: '모멘트 고치기' }).click()
  await dialog.getByLabel('제목').fill('재측정 결과 (2차)')
  const keptPic = await dialog.locator('img[alt="사진 1"]').count()
  await dialog.getByRole('button', { name: '저장', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  await page.waitForTimeout(200)
  const edited = (await page.getByTestId('moment').first().innerText()).replace(/\s+/g, ' ')
  report.check({
    name: 'AI 태그는 관리자가 × 로 지움(남의 글), 내 모멘트 고치기 → "고침", 사진은 그대로',
    expected: "남의 모멘트 AI 태그 × 1개 → 지우면 0개, 저장된 ai_tags [], 고치기 창에 사진 1장, 저장 후 'M7 재측정 결과 (2차) … · 고침'",
    actual: `AI × ${ai6}개 → ${await theirs.getByRole('button', { name: /^AI 태그/ }).count()}개, 저장 ai_tags [${theirsSaved?.ai_tags.join(', ')}], 사진 ${keptPic}장, '${edited.slice(0, 50)}'`,
    how: 'AI 태그 … 지우기 버튼, localStorage moments, 모멘트 고치기 창',
    pass: ai6 === 1 && (await theirs.getByRole('button', { name: /^AI 태그/ }).count()) === 0 && theirsSaved?.ai_tags.length === 0 && keptPic === 1 && /^M7\s*재측정 결과 \(2차\)/.test(edited) && edited.includes('· 고침'),
  })

  // ── 7. AI suggestion: 맞아요 / 되돌리기 / 아니에요 ──
  const sugg = page.getByTestId('suggestion').first()
  await sugg.getByRole('button', { name: '맞아요' }).click()
  await sugg.getByRole('button', { name: '되돌리기' }).waitFor()
  const yes7 = (await sugg.innerText()).replace(/\s+/g, ' ')
  await sugg.getByRole('button', { name: '되돌리기' }).click()
  await sugg.getByRole('button', { name: '아니에요' }).click()
  await sugg.getByRole('button', { name: '되돌리기' }).waitFor()
  const no7 = { text: (await sugg.innerText()).replace(/\s+/g, ' '), ai: await paths('ai'), chip: (await chips())[3] }
  await sugg.getByRole('button', { name: '되돌리기' }).click()
  await sugg.getByRole('button', { name: '맞아요' }).waitFor()
  const back7 = await paths('ai')
  const c7 = report.check({
    name: 'AI 제안: 맞아요 → 확인됨 · 사람 · 날짜, 아니에요 → 선이 숨겨짐, 되돌리기 → 다시 제안',
    expected: `맞아요 → '맞아요로 확인됨 Demo User · ${DAY} 되돌리기', 아니에요 → '아니에요 (선이 숨겨짐)', AI 선 1 · 칩 'AI 제안 1', 되돌리기 → AI 선 2`,
    actual: `맞아요 → '${yes7.slice(yes7.indexOf('맞아요로'))}', 아니에요 → '${no7.text.includes('아니에요 (선이 숨겨짐)') ? '아니에요 (선이 숨겨짐)' : no7.text}', AI 선 ${no7.ai} · 칩 '${no7.chip}', 되돌리기 → ${back7}`,
    how: 'suggestion 안의 버튼 · 글, path[data-kind=ai] 수, 칩',
    pass: new RegExp(`맞아요로 확인됨\\s*Demo User · ${DAY}\\s*되돌리기`).test(yes7) && no7.text.includes('아니에요 (선이 숨겨짐)') && no7.ai === 1 && no7.chip === 'AI 제안 1' && back7 === 2,
  })

  // delete my moment (asks first)
  await page.getByTestId('moment').first().getByRole('button', { name: '모멘트 지우기' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '지우기', exact: true }).click()
  await page.waitForTimeout(300)
  const s7 = await state()
  report.check({
    name: '내 모멘트 지우기: 확인 후 지워지고 사진도 함께, 모멘트 링크 선이 원래대로',
    expected: '모멘트 1개, 저장된 그 모멘트 없음 · 데모 사진 0장 남음, 칩 모멘트 링크 4',
    actual: `모멘트 ${await page.getByTestId('moment').count()}개, 저장 ${s7.moments.some((m) => m.title.startsWith('재측정')) ? '남음' : '없음'} · 사진 ${Object.keys(s7.momentImages ?? {}).length}장, 칩 ${(await chips())[2]}`,
    how: '모멘트 지우기 → 확인 창 지우기, localStorage moments · momentImages',
    pass: (await page.getByTestId('moment').count()) === 1 && !s7.moments.some((m) => m.title.startsWith('재측정')) && Object.keys(s7.momentImages ?? {}).length === 0 && (await chips())[2] === '모멘트 링크 4',
  })
  await report.shot(page, { caption: 'AI 제안을 판단한 뒤(되돌리기로 다시 제안) — 지운 AI 태그는 사라짐', marks: [{ target: sugg, n: c7, label: 'AI 제안' }] })

  // ── 8. the replay ──
  await page.getByRole('button', { name: '별 닫기' }).click()
  const slider = page.getByLabel('은하 되감기 날짜')
  const max = Number(await slider.getAttribute('max'))
  await slider.fill('0')
  const at0 = { date: await dateText(), stars: await starsShown() }
  await slider.fill(String(Math.round(max / 2)))
  const mid = { date: await dateText(), stars: await starsShown() }
  await page.getByRole('button', { name: '처음부터 재생' }).click()
  const playing = await page.getByRole('button', { name: '멈춤' }).count()
  await page.getByRole('button', { name: '처음부터 재생' }).waitFor({ timeout: 20000 })
  const end8 = { date: await dateText(), stars: await starsShown() }
  const c8 = report.check({
    name: '되감기: 첫 기록일엔 별 1개, 가운데쯤엔 일부, 재생하면 오늘까지 흐르고 멈춤',
    expected: `0 → 2026-09-18(12주 전 첫 기록) · 별 1개, 가운데 → 1 < 별 < 13, 재생 중 '멈춤' → 끝나면 ${DAY} · 별 13개 · '처음부터 재생'`,
    actual: `0 → ${at0.date} · 별 ${at0.stars}개, 가운데(${mid.date}) → 별 ${mid.stars}개, 재생 중 버튼 ${playing ? "'멈춤'" : '없음'} → ${end8.date} · 별 ${end8.stars}개`,
    how: '은하 되감기 날짜 range fill, 날짜 글, 별 수, 재생 버튼 aria-label',
    pass: max === 84 && at0.date === '2026-09-18' && at0.stars === 1 && mid.stars > 1 && mid.stars < 13 && playing === 1 && end8.date === DAY && end8.stars === 13,
  })
  await slider.fill(String(Math.round(max / 2)))
  await report.shot(page, { caption: `되감기: ${mid.date}까지의 은하 (그날까지 시작한 별만)`, marks: [{ target: slider, n: c8, label: '되감기' }] })

  // ── 8b. 2026-12-15: a Paused star is fainter, with no dashed edge ──
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key))
    for (const c of s.kanbanCards) if (c.description === '온도 시험') c.status = 'wait'
    localStorage.setItem(key, JSON.stringify(s))
  }, STORE)
  await page.reload()
  await star('온도 시험').waitFor()
  const paused = await star('온도 시험').evaluate((g) => ({ faded: [...g.querySelectorAll('circle')].some((c) => c.getAttribute('opacity') === '0.5'), dashed: g.querySelectorAll('[stroke-dasharray]').length }))
  const faded = await map.locator('g[role="button"] circle[opacity="0.5"]').count()
  const dashedAll = await map.locator('g[role="button"] [stroke-dasharray]').count()
  const c8b = report.check({
    name: 'Paused 별: 점선 테두리 없이 흐리게',
    expected: '온도 시험(Paused로 바꿈) 별 0.5로 흐림 · 점선 0개, 흐린 별은 그 하나, 모든 별 점선 0개',
    actual: `온도 시험 ${paused.faded ? '흐림' : '안 흐림'} · 점선 ${paused.dashed}개, 흐린 별 ${faded}개, 모든 별 점선 ${dashedAll}개`,
    how: "데모 저장소에서 온도 시험 카드를 wait로 → 새로고침, 별 g의 circle opacity · [stroke-dasharray]",
    pass: paused.faded && paused.dashed === 0 && faded === 1 && dashedAll === 0,
  })
  await report.shot(page, { caption: 'Paused 별(온도 시험): 점선 없이 흐리게', marks: [{ target: star('온도 시험'), n: c8b, label: 'Paused' }] })

  // ── 9. phone ──
  const phone = await browser.newContext({ ...devices['iPhone 13'], reducedMotion: 'reduce' })
  const pp = await phone.newPage()
  pp.on('pageerror', (e) => errors.push(e.message))
  await pp.clock.setFixedTime(new Date(`${DAY}T17:30:00`))
  await pp.goto(BASE + `/projects/galaxy?date=${DAY}`)
  await pp.getByRole('button', { name: '예시 은하 만들기' }).click()
  const pmap = pp.getByRole('group', { name: '별 지도' })
  await pmap.locator('g[role="button"]').first().waitFor()
  await pmap.getByRole('button', { name: / 센서 보정 펌웨어, 투입/ }).click()
  const ppanel = pp.locator('[aria-label="별 자세히"]')
  await ppanel.waitFor()
  const sw = await pp.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  const stageBox = await pp.locator('.galaxy-stage').boundingBox()
  const panelBox = await ppanel.boundingBox()
  const c9 = report.check({
    name: '폰(iPhone 13): 옆 스크롤 없음, 별을 누르면 오른쪽 칸이 은하 아래에',
    expected: '문서 너비 = 화면 너비 390, 센서 보정 펌웨어 칸의 위 > 은하의 아래',
    actual: `문서 ${sw[0]} / 화면 ${sw[1]}, 칸 위 ${Math.round(panelBox.y)} · 은하 아래 ${Math.round(stageBox.y + stageBox.height)}, 칸 제목 '${(await ppanel.locator('h2').innerText()).trim()}'`,
    how: 'scrollWidth · innerWidth, galaxy-stage · 별 자세히 boundingBox',
    pass: sw[0] === sw[1] && sw[1] === 390 && panelBox.y > stageBox.y + stageBox.height && (await ppanel.locator('h2').innerText()).trim() === '센서 보정 펌웨어',
  })
  await report.shot(pp, { caption: '폰: 은하 아래에 고른 별의 칸', marks: [{ target: pp.locator('.galaxy-stage'), n: c9, label: '은하' }] })
  await phone.close()

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('galaxy: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
