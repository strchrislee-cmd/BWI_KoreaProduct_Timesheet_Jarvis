// 2026-12-13: Projects → Galaxy (DB 0042 · 0043). One project as a spiral galaxy: a star per task (Project · Type ·
// Task of anyone), an arm per Type, later tasks further out, size = days put in (8h = 1 day). Solid lines from the
// records (이어짐 · 요청 · 모멘트 링크), dashed blue AI suggestions answered with 맞아요 / 아니에요. A moment = title,
// text ([[ picks a Task ID), pasted pictures (shrunk before they are kept) and the writer's tags; AI tags can be
// removed by the writer and admins. Demo mode with the made-up example (예시 은하 만들기: project NOVA).
// REPORT=1 writes docs/test-reports/<date>-galaxy/.
const { chromium, devices } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'
const DAY = '2026-12-11'

const report = createReport({
  id: 'galaxy',
  title: 'Galaxy: 빛나는 별 · 나선 팔 · 선 4종 · 되감기 · 모멘트(사진 붙여 넣기 · [[ 링크 · 태그) · AI 제안 판단',
  suite: 'tests/e2e/galaxy.e2e.cjs',
  request:
    '궁극적으로 현재 Galaxy 의 UI 가 너무 촌스럽습니다 — 스스로 빛나는 별, 우주의 은하처럼. 매일 AI 위키 태그, 매주 연결. 모멘트는 자연스럽게 wiki 에 들어가야 합니다. 모멘트에 기록되는 이미지는 복사-붙여넣기 할 수 있어야 하며 720p 가 적당하다고 봅니다. 압축량 높은 이미지 파일 규격으로 하면 됩니다. (결정) AI 태그는 바로 붙이고 쓴 사람과 관리자가 지움 · AI는 글만 봄 · 연결은 한 프로젝트 안에서만 · 맞아요/아니에요는 프로젝트를 볼 수 있는 누구나.',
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
  const dateText = () => page.locator('.galaxy-stage span[aria-live]').innerText()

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
  const picked = await page.getByLabel('Galaxy 프로젝트').evaluate((s) => s.selectedOptions[0].textContent)
  const s1 = await state()
  const nova = s1.projects.find((p) => p.id_code === 'NOVA')
  const c1 = report.check({
    name: 'Projects 탭에 Galaxy, 예시 은하 만들기 → NOVA 프로젝트가 골라짐',
    expected: "탭 Project hub | My projects | Gantt | Galaxy | Wiki | Mapping, 고른 프로젝트 'NOVA · NOVA 센서 모듈', 주소 project=그 id, 버튼은 사라짐",
    actual: `탭 ${tabs.join(' | ')}, 고른 프로젝트 '${picked}', 주소 project ${new URL(page.url()).searchParams.get('project') === nova?.id ? '= NOVA id' : '다름'}, 버튼 ${await seedBtn.count()}개`,
    how: 'main nav 링크, Galaxy 프로젝트 select, URL ?project, localStorage projects',
    pass: tabs.join('|') === 'Project hub|My projects|Gantt|Galaxy|Wiki|Mapping' && picked === 'NOVA · NOVA 센서 모듈' && new URL(page.url()).searchParams.get('project') === nova?.id && (await seedBtn.count()) === 0,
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
    expected: `별 ${tasks.size}개(카드 ${novaCards.length}장의 업무 수), 센서 선정은 'NOVA-0002 센서 선정, 투입 4일'(두 사람 · (6+3)일×3h=27h) · 온도 시험 'NOVA-0012 … 투입 3일', 칩 [${want2.join(', ')}], 한눈에: 별 13 · 사람 6 · 선 16`,
    actual: `별 ${labels.length}개, ${labels.find((l) => l.includes('센서 선정'))} · ${labels.find((l) => l.includes('온도 시험'))}, 칩 [${chips2.join(', ')}], 한눈에: ${sumText.slice(0, 60)}`,
    how: '별 지도 안의 role=button 수 · aria-label, 선 종류 칩, 은하 한눈에 칸',
    pass:
      labels.length === tasks.size &&
      labels.length === 13 &&
      labels.includes('NOVA-0002 센서 선정, 투입 4일') &&
      labels.includes('NOVA-0012 온도 시험, 투입 3일') &&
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
  await report.shot(page, { caption: '별 하나를 고른 모습: 오른쪽 칸에 모멘트와 연결(AI 제안)', marks: [{ target: panel, n: c4, label: '별 자세히' }] })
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
