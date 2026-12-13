// 2026-12-13: Projects → Wiki (DB 0046). Work log has a Moment column after Content and an M button right of
// ↵ / ×: M opens the moment popup for the row's card (the row's Content is kept with the moment). A moment gets a
// number in its project (M1, M2 …); a row shows the moments of its card whose Content is the same, like a Type chip,
// with the title on hover; a click opens the moment in the project's wiki. The wiki: pages (one level of sub-pages),
// comments, the writer and admins change and delete; a new page shows in 새로운 소식 → 위키.
// 2026-12-14: the wiki is its own tab (/projects/wiki, after Galaxy; the old ?view=wiki goes there), every project
// that is not hidden has one (PROJECT NON-RND too), names without the ID code, the moment shows where it sits
// (project › Task ID). A pasted picture opens 사진 편집 (shapes · 글자 · 타임스탬프); the moment shows it small with its
// ratio kept, and a click shows it big on the same page. Later the same day: each project in the list is its colour
// chip (as in Work log) with its 글 n · 모멘트 n, and the writer gets 사진 편집 on a moment picture (hover) to add arrows,
// shapes or text afterwards.
// Demo mode with the made-up example (예시 은하 만들기: project NOVA). REPORT=1 writes docs/test-reports/<date>-wiki/.
const { chromium, devices } = require('playwright')
const { createReport } = require('./report.cjs')
const { autoConfirm } = require('./confirm.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'
const DAY = '2026-12-11'

/** a plain grey 1600×1200 picture pasted into the moment text (grey, so the red marks are easy to find) */
async function pastePhoto(page) {
  await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 1600
    c.height = 1200
    const g = c.getContext('2d')
    g.fillStyle = '#8a8a8a'
    g.fillRect(0, 0, 1600, 1200)
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
    const dt = new DataTransfer()
    dt.items.add(new File([blob], 'shot.png', { type: 'image/png' }))
    document.querySelector('textarea[aria-label="모멘트 내용"]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  })
}

/** how many pixels of a picture or canvas are red (the marks) or dark (the time stamp's box), in boxes given as parts of its size */
const pixels = (el, boxes) =>
  el.evaluate(async (e, boxes) => {
    if (e.decode) await e.decode()
    const w = e.naturalWidth ?? e.width
    const h = e.naturalHeight ?? e.height
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const g = c.getContext('2d')
    g.drawImage(e, 0, 0)
    const ok = { red: (r, gr, b) => r > 190 && gr < 110 && b < 110, dark: (r, gr, b) => r < 90 && gr < 90 && b < 90 }
    return {
      size: `${w}×${h}`,
      counts: boxes.map(([fx, fy, fw, fh, kind]) => {
        const d = g.getImageData(Math.round(w * fx), Math.round(h * fy), Math.max(1, Math.round(w * fw)), Math.max(1, Math.round(h * fh))).data
        let n = 0
        for (let i = 0; i < d.length; i += 4) if (ok[kind](d[i], d[i + 1], d[i + 2])) n++
        return n
      }),
    }
  }, boxes)
/** the boxes: the box's left side (drawn from 20 % to 60 %), the text (written at 70 % · 30 %), the time stamp (bottom right); an arrow added later (bottom left) */
const BOXES = [
  [0.18, 0.35, 0.04, 0.1, 'red'],
  [0.7, 0.24, 0.28, 0.12, 'red'],
  [0.6, 0.85, 0.4, 0.15, 'dark'],
  [0.04, 0.66, 0.14, 0.18, 'red'],
]

const report = createReport({
  id: 'wiki',
  title: '위키: Work log Moment 칸 · M 버튼 팝업 · 사진 편집 · M1 칩(마우스오버 제목 · 클릭하면 위키 탭) · 작은 사진 · 큰 사진 팝업 · 위키 글 · 하위 글 · 댓글 · 새로운 소식 위키 탭 · 프로젝트 색 칩 · 글/모멘트 수 · 사진 위 사진 편집',
  suite: 'tests/e2e/wiki.e2e.cjs',
  request:
    '프로젝트 하위에 갤럭시 페이지에 위키를 생성해주세요 — 프로젝트와 관련 정보를 기록하기 위한 글쓰기 기능(기존 게시판과 유사), 모멘트로 쓴 글은 위키의 해당 프로젝트 하위로. 모멘트 작성 UI는 팝업, 워크로그 가장 우측 버튼 오른쪽에 M. 워크로그에 프로젝트 - 타입 - 타스크 - 콘텐츠 - 모멘트 칸. 같은 프로젝트 · 타입이면 M 넘버링을 공유하고, 콘텐츠가 같은 줄에만 그 모멘트를 타입처럼 표시, 마우스오버로 제목, 클릭하면 위키의 그 모멘트로. (결정) 위키 고치기는 쓴 사람 · 관리자만, 댓글 · 하위 글 · 새로운 소식 아래 위키 탭. / 2026-12-14: Gantt 옆에 Galaxy 있는건 괜찮습니다. 그 옆에 위키를 새로이 추가 해주세요. M1 을 클릭해서 해당 페이지로 이동한 화면인데, 어느 위키페이지에 추가됐는지 해당 위키페이지가 열려야 합니다. 추가한 사진은 ratio 로 줄여서 작게, 사진을 클릭했을때 현재 페이지에서 팝업처럼 큰 이미지. 위키 제목 앞 고유 코드는 안보이게. 사진을 추가할경우 바로 편집기(화살표, 네모, 세모, 동그라미 점선 도형, 타임스탬프 on / off, 글). / 이미지 위에 마우스를 가져다 대면, 이미지 수정하기 기능을 사용할 수 있게 추가해주시겠어요? 추가해놓고 화살표나 텍스트를 추가하는것도 좋을것 같아서요. 위키에서도 현재 몇개의 글이 있고 몇개의 모멘트가 있는지 미리 알 수 있게 표현해주세요. 위키에서도 미리 선택한 색상이 반영된 형태(Work log 프로젝트 칩)로 보이게 해주세요.',
  criteria: [
    'Work log 머리줄: Project · Type · Task · Content · Moment 순서, 오른쪽 끝에 ↵ / × 칸, 그 오른쪽에 M 칸.',
    '프로젝트가 있는 카드의 줄(내 시트)에만 M 버튼. 누르면 팝업 "모멘트 쓰기"에 그 줄의 업무내용(Content)이 보이고, 저장하면 그 프로젝트의 다음 번호(M n)가 붙음.',
    '같은 카드 · 같은 Content의 줄에는 M n 칩(타입 칩처럼), Content가 다른 줄에는 없음. 칩 위에 마우스를 올리면 "M n · 제목".',
    '팝업에 사진을 붙여 넣으면 바로 "사진 편집": 도구 화살표 · 네모 · 세모 · 동그라미 · 글자 · 점선 · 타임스탬프 · 되돌리기. 네모와 글자는 사진에 그려지고, 타임스탬프를 끄면 사진 오른쪽 아래가 바뀜. 사진 넣기 → 사진 1.',
    'M n 칩을 누르면 Projects › Wiki 탭(주소 /projects/wiki?project=…&moment=…)에서 그 모멘트(업무내용 줄 · 사진 포함), 위에 "프로젝트 이름 › Task ID 이름"(코드 없음). 왼쪽 목차에는 프로젝트 → 글 · 모멘트(Task ID → M 번호).',
    '모멘트의 사진은 원래 비율 그대로 작게(높이 112px), 누르면 같은 화면에 큰 사진 팝업(새 탭 없음), Esc · × 로 닫힘.',
    '위키 새 글 → 저장하면 글 화면, 하위 글 쓰기 → "← 위 글", 댓글 등록. 새 글은 새로운 소식 → 위키 탭에 뜨고, 누르면 그 글(프로젝트를 몰라도 찾아감).',
    '쓴 사람이 맨 위 글을 지우면 확인 후 지워지고, 하위 글은 맨 위 글이 되며 그 글의 새로운 소식도 사라짐.',
    '탭: Gantt · Galaxy · Wiki 순서, Galaxy에는 은하 | 위키 전환 없음, 옛 주소 view=wiki는 Wiki 탭으로. 위키 목차에 PROJECT NON-RND(일반업무)도 이름만. 폰(iPhone 13)에서 위키는 옆 스크롤 없음.',
    '위키 목차: 프로젝트마다 내가 고른 색의 칩(Work log와 같은 모양)과 "글 n · 모멘트 n". 모멘트 위 자리(프로젝트 › Task ID)도 칩.',
    '모멘트 사진에 마우스를 올리면 "사진 편집"(쓴 사람 · 관리자): 편집 창에서 화살표 등을 더해 사진 넣기 → 사진이 바뀌고 옛 사진은 지워짐. 타임스탬프는 처음에 꺼짐(이미 찍힌 것은 그대로).',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  const page = await ctx.newPage()
  await autoConfirm(page)
  report.env(`Chromium ${browser.version()}`, `1440×1000 · iPhone 13, 가짜 시계(${DAY} 금 17:30), 데모 모드(관리자), 가상의 예시 프로젝트`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const cell = (i, col) => page.getByTestId('grid-scroll').locator(`[data-cell="${i}:${col}"]`)
  const rowOf = (i) => cell(i, 'category').locator('xpath=..')
  const chipsOf = async (i) => rowOf(i).locator('[data-testid="row-moment"]').allInnerTexts()
  const time = (i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`

  await page.clock.setFixedTime(new Date(`${DAY}T17:30:00`))

  // ── 0. the example project ──
  await page.goto(BASE + `/projects/galaxy?date=${DAY}`)
  await page.getByRole('button', { name: '예시 은하 만들기' }).click()
  await page.getByRole('group', { name: '별 지도' }).locator('g[role="button"]').first().waitFor()
  const s0 = await state()
  const nova = s0.projects.find((p) => p.id_code === 'NOVA')
  const novaCards = new Set(s0.kanbanCards.filter((c) => c.group_project_id === nova.id).map((c) => c.id))
  const seqs = s0.moments.filter((m) => novaCards.has(m.card_id)).map((m) => m.seq)
  const next = Math.max(...seqs) + 1

  // ── 1. Work log: the columns, three rows of the same task (two with the same Content) ──
  await page.goto(BASE + `/work?date=${DAY}`)
  await page.getByTestId('grid-scroll').waitFor()
  const used = new Set(s0.slots.filter((x) => x.user_id === 'demo-admin' && x.work_date === DAY).map((x) => x.slot_index))
  const row = [18, 20, 22, 24, 26, 28, 30, 32].find((i) => !used.has(i) && !used.has(i + 1) && !used.has(i + 2))
  const typeName = s0.workTypes.find((w) => w.id === s0.kanbanCards.find((c) => c.group_project_id === nova.id && c.description === '온도 시험').work_type_id).name
  const line = (content) => ['NOVA 센서 모듈', typeName, '온도 시험', content].join('\t')
  await cell(row, 'category').click()
  await page.evaluate((t) => navigator.clipboard.writeText(t), [line('챔버 -20℃ 재측정'), line('챔버 -20℃ 재측정'), line('챔버 정리')].join('\n'))
  await page.keyboard.press('Control+V')
  await page.waitForTimeout(1200)
  const head = (await page.locator('[aria-label="Resize Time column"]').locator('xpath=../..').innerText()).split('\n').map((t) => t.trim()).filter(Boolean)
  const mBtn = page.getByRole('button', { name: `Write a moment for ${time(row)}` })
  await mBtn.waitFor()
  const order = await page.evaluate((r) => {
    const x = (sel) => document.querySelector(sel)?.getBoundingClientRect().left ?? -1
    const rowEl = document.querySelector(`[data-cell="${r}:category"]`).parentElement
    const left = (sel) => rowEl.querySelector(sel)?.getBoundingClientRect().left ?? -1
    return { details: left(`[data-cell="${r}:details"]`), moments: left('[data-row-moments]'), cont: left('[data-row-continue]'), m: left('[data-row-moment-add]'), w: x('body') }
  }, row)
  const mCount = await page.getByRole('button', { name: /^Write a moment for / }).count()
  const c1 = report.check({
    name: 'Work log: Content 다음 Moment 칸, ↵ / × 칸 오른쪽에 M 칸 — 프로젝트 카드가 있는 줄에만 M',
    expected: `머리줄에 Project · Type · Task · Content · Moment 순서, 줄 안 왼쪽 위치 Content < Moment < ↵/× < M, M 버튼은 붙여 넣은 3줄(${time(row)}–${time(row + 2)}) 이상`,
    actual: `머리줄 [${head.join(', ')}], 위치 ${Math.round(order.details)} < ${Math.round(order.moments)} < ${Math.round(order.cont)} < ${Math.round(order.m)}, M 버튼 ${mCount}개`,
    how: 'columnheader 글, [data-cell=details] · [data-row-moments] · [data-row-continue] · [data-row-moment-add] 왼쪽 x, Write a moment 버튼 수',
    pass: /(Project|프로젝트), (Type|타입), (Task|타스크|업무), (Content|콘텐츠|업무내용), (Moment|모멘트)$/.test(head.join(', ')) && order.details < order.moments && order.moments < order.cont && order.cont < order.m && mCount >= 3,
  })

  // ── 2. M → the popup with the row's Content → M n ──
  await rowOf(row).hover()
  await mBtn.click()
  const dialog = page.getByRole('dialog', { name: '모멘트 쓰기' })
  await dialog.waitFor()
  const contentLine = (await dialog.getByTestId('moment-content').innerText()).replace(/\s+/g, ' ').trim()
  const starLine = (await dialog.locator('p').first().innerText()).replace(/\s+/g, ' ')
  await dialog.getByLabel('제목').fill('챔버 재측정: -20℃ 오차 0.5℃')
  await dialog.getByLabel('모멘트 내용').fill('보정값을 바꾸고 다시 재니 0.5℃ 벗어납니다.')
  const s2a = await state()
  const momentsBefore = s2a.moments.length

  // ── 2b. a pasted picture opens 사진 편집: a box, a text, the time stamp off and on, 사진 넣기 ──
  await pastePhoto(page)
  const markup = page.getByTestId('photo-markup')
  await markup.waitFor()
  const tools = (await markup.getByRole('toolbar', { name: '그리기 도구' }).innerText()).split('\n').map((t) => t.trim()).filter(Boolean)
  const canvas = markup.getByLabel('편집할 사진')
  await page.waitForFunction(() => document.querySelector('canvas[aria-label="편집할 사진"]')?.width > 300)
  await markup.getByRole('button', { name: '네모' }).click()
  const box = await canvas.boundingBox()
  const pt = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy]
  await page.mouse.move(...pt(0.2, 0.2))
  await page.mouse.down()
  await page.mouse.move(...pt(0.4, 0.4), { steps: 4 })
  await page.mouse.move(...pt(0.6, 0.6), { steps: 4 })
  await page.mouse.up()
  await markup.getByRole('button', { name: '글자' }).click()
  await page.mouse.click(...pt(0.7, 0.3))
  await markup.getByLabel('사진에 넣을 글자').fill('오차 0.5℃')
  await page.keyboard.press('Enter')
  const withStamp = await pixels(canvas, BOXES)
  await markup.getByLabel('타임스탬프').uncheck()
  const noStamp = await pixels(canvas, BOXES)
  await markup.getByLabel('타임스탬프').check()
  const note2 = (await markup.locator('p.text-xs').innerText()).trim()
  const cMark = report.check({
    name: '사진을 붙여 넣으면 바로 사진 편집: 도구, 네모 · 글자가 사진에 그려지고 타임스탬프는 끄고 켤 수 있음',
    expected: "도구 [화살표, 네모, 세모, 동그라미, 글자, 점선, 타임스탬프, 되돌리기], 네모 왼쪽 변 · 글자 자리에 빨간 점, 타임스탬프 켜면 오른쪽 아래 어두운 상자 · 끄면 없음, 시각 '2026-12-11 17:30'",
    actual: `도구 [${tools.join(', ')}], 빨강(네모 ${withStamp.counts[0]} · 글자 ${withStamp.counts[1]}), 어두운 점 켬 ${withStamp.counts[2]} / 끔 ${noStamp.counts[2]}, '${note2.slice(0, 60)}'`,
    how: 'toolbar 글, 마우스로 네모 끌기 · 글자 누르기, canvas 픽셀 수(빨강 r>190 · 어두움 <90), 타임스탬프 체크 끄고 켜기',
    pass:
      ['화살표', '네모', '세모', '동그라미', '글자', '점선', '타임스탬프', '되돌리기'].every((t) => tools.includes(t)) &&
      withStamp.counts[0] > 10 && withStamp.counts[1] > 10 &&
      withStamp.counts[2] > 200 && noStamp.counts[2] === 0 &&
      note2.includes('2026-12-11 17:30'),
  })
  await report.shot(page, { caption: '사진을 붙여 넣으면 바로 사진 편집: 네모 · 글자 · 타임스탬프(오른쪽 아래)', marks: [{ target: markup.getByRole('toolbar', { name: '그리기 도구' }), n: cMark, label: '도구' }, { target: canvas, n: cMark, label: '사진' }] })
  await markup.getByRole('button', { name: '사진 넣기' }).click()
  await markup.waitFor({ state: 'detached' })
  const pic = dialog.locator('img[alt="사진 1"]')
  await pic.waitFor()
  const kept = await pixels(pic, BOXES)
  report.check({
    name: '사진 넣기 → 모멘트 쓰기에 사진 1(그린 표시 · 타임스탬프 그대로)',
    expected: '사진 1 크기 720×540(데모: 1600×1200을 960×540 안으로), 네모 · 글자 빨간 점, 오른쪽 아래 어두운 상자',
    actual: `사진 1 ${kept.size}, [네모 ${kept.counts[0]}, 글자 ${kept.counts[1]}, 타임스탬프 ${kept.counts[2]}]`,
    how: 'img[alt="사진 1"] naturalWidth/Height, 픽셀 수',
    pass: kept.size === '720×540' && kept.counts[0] > 10 && kept.counts[1] > 10 && kept.counts[2] > 200,
  })
  await dialog.getByRole('button', { name: '저장' }).click()
  await dialog.waitFor({ state: 'detached' })
  await rowOf(row).locator('[data-testid="row-moment"]').first().waitFor()
  const s2 = await state()
  const mine = s2.moments.find((m) => m.title === '챔버 재측정: -20℃ 오차 0.5℃')
  const added = s2.moments.length - momentsBefore
  const onNova = s2.kanbanCards.find((c) => c.id === mine?.card_id)?.group_project_id === nova.id
  const chips2 = [await chipsOf(row), await chipsOf(row + 1), await chipsOf(row + 2)]
  const c2 = report.check({
    name: 'M 버튼 → 팝업 "모멘트 쓰기"(그 줄의 업무내용) → 저장하면 프로젝트의 다음 번호',
    expected: `팝업에 'NOVA-… 온도 시험'과 '업무내용 챔버 -20℃ 재측정', 모멘트 1개 저장 · seq ${next}(예시의 M${next - 1} 다음) · content '챔버 -20℃ 재측정' · 사진 1장 · 그 줄의 NOVA 카드`,
    actual: `팝업 '${starLine.slice(0, 28)}…' · '${contentLine}', 저장 ${added}개 · seq ${mine?.seq} · content '${mine?.content}' · 사진 ${mine?.images.length}장 · 카드 ${onNova ? 'NOVA' : '다른 프로젝트'}`,
    how: 'dialog 모멘트 쓰기의 첫 줄 · moment-content, localStorage moments',
    pass: /NOVA-\d{4} 온도 시험/.test(starLine) && contentLine === '업무내용 챔버 -20℃ 재측정' && added === 1 && mine?.seq === next && mine?.content === '챔버 -20℃ 재측정' && mine?.images.length === 1 && onNova,
  })
  const c3 = report.check({
    name: '같은 카드 · 같은 Content 줄에만 M 칩, Content가 다른 줄에는 없음',
    expected: `${time(row)} [M${next}] · ${time(row + 1)} [M${next}] · ${time(row + 2)}(챔버 정리) []`,
    actual: `${time(row)} [${chips2[0]}] · ${time(row + 1)} [${chips2[1]}] · ${time(row + 2)} [${chips2[2]}]`,
    how: '줄마다 data-testid=row-moment 글',
    pass: chips2[0].join() === `M${next}` && chips2[1].join() === `M${next}` && chips2[2].length === 0,
  })

  // ── 3. hover and click the chip ──
  const chip = rowOf(row).getByTestId('row-moment')
  await chip.hover()
  const tip = await chip.getAttribute('title')
  const chipColor = await chip.evaluate((e) => getComputedStyle(e).backgroundColor)
  const typeChipColor = await cell(row, 'mid').locator('span').first().evaluate((e) => getComputedStyle(e).backgroundColor).catch(() => '')
  const c4 = report.check({
    name: 'M 칩: 타입 칩 모양, 마우스를 올리면 "M n · 제목"',
    expected: `title 'M${next} · 챔버 재측정: -20℃ 오차 0.5℃', 배경색 있음(보라)`,
    actual: `title '${tip}', 배경 ${chipColor} (Type 칩 ${typeChipColor || '-'})`,
    how: 'row-moment hover 후 title · computed backgroundColor',
    pass: tip === `M${next} · 챔버 재측정: -20℃ 오차 0.5℃` && chipColor !== 'rgba(0, 0, 0, 0)',
  })
  await report.shot(page, { caption: `Work log: Moment 칸의 M${next} 칩(같은 Content 두 줄), 오른쪽 끝 M 버튼`, marks: [{ target: rowOf(row).locator('[data-row-moments]'), n: c3, label: 'Moment' }, { target: rowOf(row).locator('[data-row-moment-add]'), n: c1, label: 'M' }] })
  await chip.click()
  await page.waitForURL((u) => u.pathname === '/projects/wiki')
  const wm = page.getByTestId('wiki-moment')
  await wm.waitFor()
  const u3 = new URL(page.url())
  const wmText = (await wm.innerText()).replace(/\s+/g, ' ')
  const treeMoment = await page.getByTestId('wiki-moment-link').filter({ hasText: '챔버 재측정' }).innerText()
  const activeTab = (await page.locator('a[aria-current="page"]').allInnerTexts()).map((t) => t.trim())
  const place = (await page.getByTestId('wiki-moment-place').innerText()).replace(/\s+/g, ' ').trim()
  const openName = (await page.getByTestId('wiki-project').getByRole('button').first().locator('span[title]').innerText()).trim()
  const c5 = report.check({
    name: 'M 칩을 누르면 Projects › Wiki 탭의 그 모멘트, 위에 "프로젝트 › Task ID" (목차: 프로젝트 → 글 · 모멘트)',
    expected: `주소 /projects/wiki · project=NOVA · moment=그 id · view 없음, Wiki 탭 켜짐, 위에 '${nova.name} › NOVA-… 온도 시험', 목차의 열린 프로젝트 '${nova.name}'(코드 없이), 본문에 M${next} · 제목 · 업무내용 줄, 목차 모멘트에 'M${next} 챔버 재측정…'`,
    actual: `주소 ${u3.pathname} · project ${u3.searchParams.get('project') === nova.id ? '= NOVA' : '다름'} · moment ${u3.searchParams.get('moment') === mine.id ? '= 그 id' : '다름'} · view ${u3.searchParams.get('view') ?? '없음'}, 켜진 탭 [${activeTab.join(', ')}], 위 '${place}', 목차 '${openName}', 본문 '${wmText.slice(0, 70)}', 목차 '${treeMoment.replace(/\s+/g, ' ')}'`,
    how: 'URL, aria-current 탭, wiki-moment-place 글, wiki-project 첫 버튼, wiki-moment 글, wiki-moment-link',
    pass:
      u3.searchParams.get('project') === nova.id &&
      u3.searchParams.get('moment') === mine.id &&
      !u3.searchParams.has('view') &&
      activeTab.some((t) => /^(Wiki|위키)$/.test(t)) &&
      new RegExp(`^${nova.name} › NOVA-\\d{4} 온도 시험$`).test(place) &&
      openName === nova.name &&
      wmText.includes(`M${next}`) && wmText.includes('챔버 재측정') && wmText.includes('챔버 -20℃ 재측정') &&
      new RegExp(`^M${next}\\s*챔버 재측정`).test(treeMoment),
  })
  await report.shot(page, { caption: `위키 탭: 왼쪽 목차(글 · 모멘트), 오른쪽에 M${next} 모멘트와 그 자리(프로젝트 › Task ID)`, marks: [{ target: page.getByRole('navigation', { name: '위키 목차' }), n: c5, label: '목차' }, { target: page.getByTestId('wiki-moment-place'), n: c5, label: '자리' }] })

  // ── 3b. the picture: small with its ratio kept; a click shows it big on the same page ──
  const thumb = wm.getByTestId('moment-images').locator('img').first()
  await thumb.waitFor()
  const t3 = await thumb.evaluate(async (img) => {
    await img.decode()
    const r = img.getBoundingClientRect()
    return { nw: img.naturalWidth, nh: img.naturalHeight, w: Math.round(r.width), h: Math.round(r.height), fit: getComputedStyle(img).objectFit }
  })
  const pagesBefore = ctx.pages().length
  const urlBefore = page.url()
  await wm.getByRole('button', { name: '사진 크게 보기' }).first().click()
  const viewer = page.getByRole('dialog', { name: '사진 크게 보기' })
  await viewer.waitFor()
  const bigBox = await viewer.locator('img').boundingBox()
  await report.shot(page, { caption: '사진을 누르면 같은 화면에 큰 사진(새 탭 없음)', marks: [{ target: viewer.locator('img'), n: c5 + 1, label: '큰 사진' }] })
  const sameTab = ctx.pages().length === pagesBefore && page.url() === urlBefore
  await page.keyboard.press('Escape')
  await viewer.waitFor({ state: 'detached' })
  await wm.getByRole('button', { name: '사진 크게 보기' }).first().click()
  await viewer.waitFor()
  await viewer.getByRole('button', { name: '사진 닫기' }).click()
  await viewer.waitFor({ state: 'detached' })
  report.check({
    name: '모멘트 사진: 원래 비율 그대로 작게, 누르면 같은 화면에 큰 사진 팝업(새 탭 없음) · Esc · × 로 닫힘',
    expected: '사진 720×540, 보이는 높이 112px · 너비 149px 안팎(4:3), object-fit contain, 누르면 같은 탭 · 같은 주소에 큰 사진(작은 사진보다 큼), Esc 와 × 로 닫힘',
    actual: `사진 ${t3.nw}×${t3.nh}, 보이는 ${t3.w}×${t3.h} (${t3.fit}), 큰 사진 ${Math.round(bigBox.width)}×${Math.round(bigBox.height)}, 탭 ${ctx.pages().length}개 · 주소 ${sameTab ? '그대로' : '바뀜'}, Esc · × 닫힘`,
    how: 'moment-images img naturalWidth · getBoundingClientRect · objectFit, 사진 크게 보기 dialog, ctx.pages() 수, Escape · 사진 닫기',
    pass: t3.nw === 720 && t3.nh === 540 && t3.h === 112 && Math.abs(t3.w / t3.h - 4 / 3) < 0.02 && t3.fit === 'contain' && sameTab && bigBox.height > t3.h * 2,
  })

  // ── 3c. later on 2026-12-14: the list shows colour chips with 글 n · 모멘트 n; 사진 편집 on the picture (hover) adds an arrow ──
  const s3c = await state()
  const novaCardIds = new Set(s3c.kanbanCards.filter((c) => c.group_project_id === nova.id).map((c) => c.id))
  const wantNova = `글 ${s3c.wikiPages.filter((p) => p.group_project_id === nova.id).length} · 모멘트 ${s3c.moments.filter((m) => novaCardIds.has(m.card_id)).length}`
  const nav3 = page.getByRole('navigation', { name: '위키 목차' })
  await nav3.getByTestId('wiki-count').filter({ hasText: /^글 \d/ }).nth(1).waitFor()
  const rows3 = await nav3.locator('button:has([data-testid="wiki-count"])').evaluateAll((els) =>
    els.map((e) => {
      const chip = e.querySelector('span[title]')
      return { name: chip.textContent, bg: getComputedStyle(chip).backgroundColor, count: e.querySelector('[data-testid="wiki-count"]').textContent }
    }),
  )
  const novaRow = rows3.find((r) => r.name === nova.name)
  const chipOfNova = await page.getByTestId('wiki-moment-place').locator('span[title]').first().innerText()
  const c3c = report.check({
    name: '위키 목차: 프로젝트마다 색 칩(Work log와 같은 모양)과 "글 n · 모멘트 n"',
    expected: `NOVA '${nova.name}' 칩 옆 '${wantNova}', 다른 프로젝트는 '글 0 · 모멘트 0', 모든 칩에 배경색, 모멘트 위 자리도 칩 '${nova.name}'`,
    actual: `${rows3.length}개 프로젝트, NOVA '${novaRow?.count}', 다른 프로젝트 [${[...new Set(rows3.filter((r) => r !== novaRow).map((r) => r.count))].join(', ')}], 배경 없는 칩 ${rows3.filter((r) => r.bg === 'rgba(0, 0, 0, 0)').length}개, 자리 칩 '${chipOfNova}'`,
    how: '위키 목차의 버튼 안 span[title] 칩 · computed backgroundColor · wiki-count, localStorage wikiPages · moments',
    pass: novaRow?.count === wantNova && rows3.filter((r) => r !== novaRow).every((r) => r.count === '글 0 · 모멘트 0') && rows3.every((r) => r.bg !== 'rgba(0, 0, 0, 0)') && chipOfNova === nova.name && rows3.length > 5,
  })
  await report.shot(page, { caption: '위키 목차: 프로젝트마다 색 칩과 글 · 모멘트 수', marks: [{ target: nav3, n: c3c, label: '칩 · 개수' }] })
  const before3c = s3c.moments.find((m) => m.id === mine.id).images[0]
  const holder = wm.getByTestId('moment-images').locator('> div').first()
  const editPic = holder.getByRole('button', { name: '사진 편집' })
  const op0 = await editPic.evaluate((e) => getComputedStyle(e).opacity)
  await holder.hover()
  await page.waitForTimeout(250)
  const op1 = await editPic.evaluate((e) => getComputedStyle(e).opacity)
  await editPic.click()
  const markup3 = page.getByTestId('photo-markup')
  await markup3.waitFor()
  await page.waitForFunction(() => document.querySelector('canvas[aria-label="편집할 사진"]')?.width > 300)
  const stamp3 = await markup3.getByLabel('타임스탬프').isChecked()
  const canvas3 = markup3.getByLabel('편집할 사진')
  const arrowBefore = (await pixels(canvas3, BOXES)).counts[3]
  await markup3.getByRole('button', { name: '화살표' }).click()
  const b3 = await canvas3.boundingBox()
  await page.mouse.move(b3.x + b3.width * 0.06, b3.y + b3.height * 0.7)
  await page.mouse.down()
  await page.mouse.move(b3.x + b3.width * 0.11, b3.y + b3.height * 0.76, { steps: 4 })
  await page.mouse.move(b3.x + b3.width * 0.16, b3.y + b3.height * 0.82, { steps: 4 })
  await page.mouse.up()
  await markup3.getByRole('button', { name: '사진 넣기' }).click()
  await markup3.waitFor({ state: 'detached' })
  await page.waitForFunction(([id, old]) => {
    const m = JSON.parse(localStorage.getItem('timecrumbs-demo-v1')).moments.find((x) => x.id === id)
    return m && m.images.length === 1 && m.images[0] !== old
  }, [mine.id, before3c])
  await page.waitForTimeout(300)
  const after3 = await pixels(wm.getByTestId('moment-images').locator('img').first(), BOXES)
  const s3d = await state()
  const keptImgs = Object.keys(s3d.momentImages ?? {})
  const nowPath = s3d.moments.find((m) => m.id === mine.id).images[0]
  report.check({
    name: '위키의 모멘트 사진: 마우스를 올리면 "사진 편집" → 화살표를 그려 사진 넣기 → 사진이 바뀜(그 전 표시도 그대로)',
    expected: '버튼 투명도 0 → 1, 편집 창 타임스탬프 꺼짐(이미 찍힌 것은 그대로), 화살표 자리 빨간 점 0 → 10 넘게, 새 사진에 네모 · 글자 그대로, 저장 경로 바뀜 · 옛 사진은 저장소에서 지워짐',
    actual: `투명도 ${op0} → ${op1}, 타임스탬프 ${stamp3 ? '켜짐' : '꺼짐'}, 화살표 자리 ${arrowBefore} → ${after3.counts[3]}, 새 사진 ${after3.size} [네모 ${after3.counts[0]}, 글자 ${after3.counts[1]}], 경로 ${nowPath !== before3c ? '바뀜' : '그대로'} · 옛 사진 ${keptImgs.includes(before3c) ? '남음' : '지워짐'}`,
    how: '사진 편집 버튼 opacity(hover 전후), photo-markup 타임스탬프 · 화살표 끌기 · 사진 넣기, img 픽셀 수, localStorage moments · momentImages',
    pass: op0 === '0' && op1 === '1' && !stamp3 && arrowBefore === 0 && after3.counts[3] > 10 && after3.counts[0] > 10 && after3.counts[1] > 10 && nowPath !== before3c && !keptImgs.includes(before3c),
  })

  // ── 4. a page, a sub-page, a comment ──
  await page.getByTestId('wiki-project').getByRole('button', { name: '새 글' }).click()
  const form = page.getByTestId('wiki-form')
  await form.waitFor()
  await form.getByLabel('위키 글 제목').fill('EMC 시험 메모')
  await form.getByTestId('post-editor').click()
  await page.keyboard.type('사전시험은 30MHz 근처를 먼저 봅니다.')
  await form.getByRole('button', { name: '저장' }).click()
  const art = page.getByTestId('wiki-page')
  await art.waitFor()
  const t4 = (await art.locator('h2').innerText()).trim()
  const b4 = (await art.innerText()).includes('사전시험은 30MHz 근처를 먼저 봅니다.')
  await art.getByRole('button', { name: '하위 글 쓰기' }).click()
  await form.waitFor()
  const parentLine = (await form.innerText()).includes('상위 글: EMC 시험 메모')
  await form.getByLabel('위키 글 제목').fill('접지 경로 확인')
  await form.getByTestId('post-editor').click()
  await page.keyboard.type('전원부 접지를 따로 뺍니다.')
  await form.getByRole('button', { name: '저장' }).click()
  await art.getByRole('button', { name: '← EMC 시험 메모' }).waitFor()
  const subHasSub = await art.getByRole('button', { name: '하위 글 쓰기' }).count()
  await page.getByRole('textbox', { name: '댓글' }).fill('측정 장비 예약했습니다.')
  await page.getByRole('button', { name: '등록' }).click()
  await page.getByTestId('wiki-comment').first().waitFor()
  const comment = (await page.getByTestId('wiki-comment').first().innerText()).replace(/\s+/g, ' ')
  const tree4 = (await page.getByRole('list', { name: '위키 글' }).innerText()).split('\n').map((x) => x.trim()).filter(Boolean)
  const s4 = await state()
  const top = s4.wikiPages.find((p) => p.title === 'EMC 시험 메모')
  const sub = s4.wikiPages.find((p) => p.title === '접지 경로 확인')
  const c6 = report.check({
    name: '위키 글 쓰기 → 하위 글(← 위 글, 하위 글 아래 하위 글 없음) → 댓글',
    expected: "글 'EMC 시험 메모'와 본문, 하위 글 폼에 '상위 글: EMC 시험 메모', 하위 글 화면에 '← EMC 시험 메모' · 하위 글 쓰기 버튼 없음, 댓글 '나 … 측정 장비 예약했습니다.', 목차 글 4개(예시 2 + 새 2), 하위 글 parent = 새 글",
    actual: `글 '${t4}' 본문 ${b4 ? '있음' : '없음'}, 상위 글 줄 ${parentLine ? '있음' : '없음'}, 하위 글 쓰기 버튼 ${subHasSub}개, 댓글 '${comment.slice(0, 40)}', 목차 [${tree4.join(' / ')}], parent ${sub?.parent_id === top?.id ? '= 새 글' : '다름'}`,
    how: 'wiki-form · wiki-page · wiki-comment 글, 위키 글 목록, localStorage wikiPages',
    pass: t4 === 'EMC 시험 메모' && b4 && parentLine && subHasSub === 0 && comment.includes('측정 장비 예약했습니다.') && tree4.length === 4 && sub?.parent_id === top?.id,
  })
  await report.shot(page, { caption: '위키 하위 글과 댓글', marks: [{ target: art, n: c6, label: '하위 글' }, { target: page.getByTestId('wiki-comment').first(), n: c6, label: '댓글' }] })

  // ── 5. 새로운 소식 → 위키 ──
  await page.goto(BASE + `/?date=${DAY}`)
  const news = page.getByTestId('news')
  await news.waitFor()
  await news.getByRole('tab', { name: /위키/ }).click()
  const items = (await news.getByTestId('news-item').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '))
  const tabs = (await news.getByRole('tab').allInnerTexts()).map((t) => t.replace(/\s*\d+$/, '').trim())
  await news.getByTestId('news-item').filter({ hasText: 'EMC 시험 메모' }).first().click()
  await page.getByTestId('wiki-page').waitFor()
  const u5 = new URL(page.url())
  const t5 = (await page.getByTestId('wiki-page').locator('h2').innerText()).trim()
  const c7 = report.check({
    name: '새로운 소식에 위키 탭: 새 글 두 개, 누르면 그 글(주소에 프로젝트가 없어도 찾아감)',
    expected: "탭에 '위키'(TimeLog수정제안 앞), 목록에 'EMC 시험 메모' · '접지 경로 확인'(NOVA 센서 모듈), 누르면 /projects/wiki · page=그 id · project=NOVA, 제목 'EMC 시험 메모'",
    actual: `탭 [${tabs.join(', ')}], 목록 [${items.map((x) => x.slice(0, 40)).join(' / ')}], 주소 ${u5.pathname} · page ${u5.searchParams.get('page') === top.id ? '= 그 id' : '다름'} · project ${u5.searchParams.get('project') === nova.id ? '= NOVA' : u5.searchParams.get('project')}, 제목 '${t5}'`,
    how: 'news 탭 글, news-item 글, 누른 뒤 URL · wiki-page h2',
    pass: tabs.at(-2) === '위키' && items.some((x) => x.includes('EMC 시험 메모')) && items.some((x) => x.includes('접지 경로 확인')) && u5.pathname === '/projects/wiki' && u5.searchParams.get('page') === top.id && u5.searchParams.get('project') === nova.id && t5 === 'EMC 시험 메모',
  })

  // ── 6. delete the top page: the sub-page becomes a top page ──
  await page.getByTestId('wiki-page').getByRole('button', { name: '지우기' }).click()
  await page.getByTestId('wiki-page').waitFor({ state: 'detached' })
  await page.waitForTimeout(300)
  const s6 = await state()
  const tree6 = await page.getByRole('list', { name: '위키 글' }).evaluate((ul) => [...ul.children].map((li) => li.querySelector('button')?.textContent.trim()))
  const c8 = report.check({
    name: '쓴 사람이 맨 위 글을 지우면(확인 후) 하위 글은 맨 위 글이 되고 그 글의 소식 · 댓글도 사라짐',
    expected: "'EMC 시험 메모' 없음, '접지 경로 확인' parent null · 목차 맨 위 줄에, 위키 소식은 '접지 경로 확인'만, 하위 글 댓글 1개 그대로",
    actual: `글 ${s6.wikiPages.some((p) => p.id === top.id) ? '남음' : '없음'}, parent ${s6.wikiPages.find((p) => p.id === sub.id)?.parent_id}, 목차 맨 위 [${tree6.join(', ')}], 위키 소식 [${s6.teamNews.filter((n) => n.kind === 'wiki').map((n) => n.title).join(', ')}], 댓글 ${s6.wikiComments.filter((c) => c.page_id === sub.id).length}`,
    how: '지우기 + 확인, localStorage wikiPages · teamNews · wikiComments, 위키 글 목록의 맨 위 li',
    pass:
      !s6.wikiPages.some((p) => p.id === top.id) &&
      s6.wikiPages.find((p) => p.id === sub.id)?.parent_id === null &&
      tree6.includes('접지 경로 확인') &&
      s6.teamNews.filter((n) => n.kind === 'wiki').map((n) => n.title).join() === '접지 경로 확인' &&
      s6.wikiComments.filter((c) => c.page_id === sub.id).length === 1,
  })

  // ── 7. the tabs, Galaxy without 은하 | 위키, the old address, PROJECT NON-RND in the list; the phone ──
  const tabNames = (await page.locator('main nav a').allInnerTexts()).map((t) => t.trim())
  const general = s6.projects.find((p) => p.kind === 'local_section' && !p.hidden && p.system_key === 'general')
  const navText = (await page.getByRole('navigation', { name: '위키 목차' }).innerText()).split('\n').map((t) => t.trim()).filter(Boolean)
  await page.goto(BASE + `/projects/galaxy?project=${nova.id}&date=${DAY}`)
  await page.getByRole('group', { name: '별 지도' }).locator('g[role="button"]').first().waitFor()
  const toggle = await page.getByRole('group', { name: '은하 · 위키' }).count()
  await page.goto(BASE + `/projects/galaxy?view=wiki&project=${nova.id}&page=${sub.id}&date=${DAY}`)
  await page.waitForURL((u) => u.pathname === '/projects/wiki')
  await page.getByTestId('wiki-page').waitFor()
  const u7 = new URL(page.url())
  const t7 = (await page.getByTestId('wiki-page').locator('h2').innerText()).trim()
  const phone = await browser.newContext({ ...devices['iPhone 13'], reducedMotion: 'reduce' })
  const pp = await phone.newPage()
  pp.on('pageerror', (e) => errors.push(e.message))
  await pp.clock.setFixedTime(new Date(`${DAY}T17:30:00`))
  await pp.goto(BASE + `/projects/galaxy?date=${DAY}`)
  await pp.getByRole('button', { name: '예시 은하 만들기' }).click()
  await pp.getByRole('group', { name: '별 지도' }).locator('g[role="button"]').first().waitFor()
  await pp.goto(BASE + `/projects/wiki?date=${DAY}`)
  await pp.getByRole('navigation', { name: '위키 목차' }).getByRole('button', { name: nova.name, exact: true }).first().click()
  await pp.getByTestId('wiki-page-link').first().click()
  await pp.getByTestId('wiki-page').waitFor()
  const sw = await pp.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
  const c9 = report.check({
    name: '탭 Gantt · Galaxy · Wiki, Galaxy에는 은하 | 위키 없음, 옛 주소 view=wiki → Wiki 탭, 목차에 일반업무(이름만), 폰에서 옆 스크롤 없음',
    expected: `탭 순서 … Gantt, Galaxy, Wiki …, Galaxy의 은하 · 위키 0개, 옛 주소 → /projects/wiki · view 없음 · 글 '접지 경로 확인', 목차에 '${general.name}'(앞에 "코드 · " 없음) · NOVA도 이름만, 폰: 문서 너비 = 화면 너비 390, 글이 열림`,
    actual: `탭 [${tabNames.join(', ')}], 은하 · 위키 ${toggle}개, 옛 주소 → ${u7.pathname} · view ${u7.searchParams.get('view') ?? '없음'} · 글 '${t7}', 목차에 일반업무 ${navText.includes(general.name) ? '이름만' : navText.find((t) => t.includes(general.name)) ?? '없음'} · NOVA ${navText.includes(nova.name) ? '이름만' : '다름'}, 폰 문서 ${sw[0]} / 화면 ${sw[1]}, 글 '${(await pp.getByTestId('wiki-page').locator('h2').innerText()).trim()}'`,
    how: 'main nav 링크 글, 은하 · 위키 group 수, 옛 주소 goto 뒤 URL · wiki-page h2, 위키 목차 줄, scrollWidth · innerWidth',
    pass:
      /Gantt\|Galaxy\|(Wiki|위키)/.test(tabNames.join('|')) &&
      toggle === 0 &&
      u7.pathname === '/projects/wiki' && !u7.searchParams.has('view') && t7 === '접지 경로 확인' &&
      navText.includes(general.name) && !navText.some((t) => t.endsWith(` · ${general.name}`) || t.endsWith(` · ${nova.name}`)) && navText.includes(nova.name) &&
      sw[0] === sw[1] && sw[1] === 390,
  })
  await report.shot(pp, { caption: '폰: 위키 목차 아래에 글', marks: [{ target: pp.getByTestId('wiki-page'), n: c9, label: '글' }] })
  await phone.close()

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('wiki: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
