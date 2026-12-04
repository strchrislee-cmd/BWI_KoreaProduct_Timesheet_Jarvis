// 2026-12-04: 게시판 편집기 — a link shows a name instead of its address (표시 이름 + 주소, click a link to change
// it), 정렬 왼쪽 · 가운데 · 오른쪽 for text and the selected picture, a picture resized by dragging a corner (kept as
// % of the post width), and a caption under a clicked picture in small grey text numbered FIG. 1, 2 …
// Demo mode, made-up post. REPORT=1 writes docs/test-reports/<date>-board-edit/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'board-edit',
  title: '게시판 편집기: 링크 이름 · 사진 크기 끌기 · 정렬 · FIG 캡션',
  suite: 'tests/e2e/boardedit.e2e.cjs',
  request:
    '게시판에 하이퍼링크를 주소 그대로 노출하던데, 주소를 감싸는 이름을 만들어주세요. 게시글에서 이미지 사이즈를 마우스로 늘렸다 줄였다 할 수 있게. 게시글에 정렬 기능. 이미지를 클릭하면 이미지 아래 FIG 같은 캡션을 작은 회색 글자로. (결정) 링크는 표시 이름 + 주소 두 칸 · 링크를 누르면 고치기, 정렬은 글 + 사진, 크기는 모서리 끌기(비율 유지 · 글 폭의 %), 캡션은 FIG. 번호 자동 + 설명.',
  criteria: [
    '링크 버튼: 표시 이름 · 주소 두 칸. 글에는 이름이 보이고 주소는 링크(새 탭). 이름 뒤에 이어 쓴 글은 링크가 아님.',
    '본문의 링크를 누르면 링크 칸이 그 링크의 이름 · 주소로 열리고, 이름을 바꾸면 주소는 그대로.',
    '정렬 버튼(왼쪽 · 가운데 · 오른쪽): 커서가 있는 문단에, 사진을 누른 상태면 그 사진에.',
    '사진을 누르면 아래 모서리에 손잡이. 끌면 비율을 지킨 채 크기가 바뀌고 글 폭의 %로 저장, 글 화면에서도 같은 %.',
    '사진을 누르면 아래에 캡션 칸. 적은 캡션은 작은 회색 글자로 FIG. 1, FIG. 2 … 순서대로(캡션 없는 사진은 번호 없음).',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, '1440×900, 데모 모드, 가상의 글')
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const editor = () => page.getByTestId('post-editor')
  const paste = (color, label) =>
    editor().evaluate(
      async (el, [color, label]) => {
        const c = document.createElement('canvas')
        c.width = 800
        c.height = 400
        const g = c.getContext('2d')
        g.fillStyle = color
        g.fillRect(0, 0, 800, 400)
        g.fillStyle = '#fff'
        g.font = 'bold 48px sans-serif'
        g.fillText(label, 60, 220)
        const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
        const dt = new DataTransfer()
        dt.items.add(new File([blob], 'shot.png', { type: 'image/png' }))
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
      },
      [color, label],
    )
  /** the captions as shown: FIG. n, the text (the caption box while editing), size and colour */
  const captions = (root) =>
    root.locator('.te-fig-cap').evaluateAll((els) =>
      els.map((e) => {
        const no = e.querySelector('.te-fig-no')?.textContent ?? ''
        const text = e.querySelector('input')?.value ?? e.textContent.replace(no, '')
        return { no, text: text.trim(), size: getComputedStyle(e).fontSize, color: getComputedStyle(e).color }
      }),
    )
  const figLabels = async (root) => (await captions(root)).filter((c) => c.text).map((c) => `${c.no} ${c.text}`.trim())

  await page.goto(BASE + '/board/new')
  await editor().waitFor()
  await page.getByLabel('제목').fill('시험실 장비 배치 안내')

  // ── 1. alignment of text ──
  await editor().click()
  await page.keyboard.type('시험실 장비 배치')
  await page.getByRole('button', { name: '가운데 정렬' }).click()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: '왼쪽 정렬' }).click()
  await page.keyboard.type('자세한 내용은 ')

  // ── 2. a link with a name ──
  await page.getByRole('button', { name: '링크' }).click()
  await page.getByLabel('링크 이름').fill('장비 사용 안내서')
  await page.getByLabel('링크 주소').fill('example.com/lab-guide')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => document.activeElement?.closest('[data-testid="post-editor"]')) // focus returns on the next frame
  await page.keyboard.type('를 보세요.')
  const linkEl = editor().locator('a[href="https://example.com/lab-guide"]')
  const c2 = report.check({
    name: '링크: 표시 이름이 글에, 주소는 링크로 · 이어 쓴 글은 링크 아님',
    expected: "링크 글자 '장비 사용 안내서' → https://example.com/lab-guide, 뒤 '를 보세요.'는 보통 글",
    actual: `링크 글자 '${await linkEl.innerText()}' · 문단 '${await editor().locator('p').nth(1).innerText()}'`,
    how: 'post-editor 안의 a[href]',
    pass: (await linkEl.innerText()) === '장비 사용 안내서' && (await editor().locator('p').nth(1).innerText()) === '자세한 내용은 장비 사용 안내서를 보세요.',
  })

  // ── 3. two pictures; the first resized, centred, captioned ──
  await page.keyboard.press('Enter')
  await paste('#1971C2', '장비 사진 A')
  await editor().locator('img').first().waitFor()
  await paste('#2B8A3E', '장비 사진 B')
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="post-editor"] img').length === 2)
  const figA = editor().locator('.te-fig').first()
  await editor().locator('img').first().click()
  const handles = await figA.getByRole('button', { name: /사진 크기 조절/ }).count()
  const capBox = figA.getByLabel('사진 캡션')
  const capShown = await capBox.isVisible()
  const wrapW = await editor().locator('.te-fig-wrap').first().evaluate((e) => e.clientWidth)
  const before = await figA.evaluate((e) => e.getBoundingClientRect().width)
  const h = await figA.getByRole('button', { name: '사진 크기 조절 (오른쪽 모서리)' }).boundingBox()
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
  await page.mouse.down()
  await page.mouse.move(h.x + h.width / 2 - 120, h.y + h.height / 2, { steps: 6 })
  const live = await figA.locator('.te-fig-size').innerText().catch(() => '')
  await page.mouse.move(h.x + h.width / 2 - 240, h.y + h.height / 2, { steps: 6 })
  await page.mouse.up()
  const after = await figA.evaluate((e) => e.getBoundingClientRect().width)
  const pct = Number(await figA.getAttribute('data-width'))
  const imgRatio = await figA.locator('img').evaluate((i) => (i.getBoundingClientRect().width / i.getBoundingClientRect().height).toFixed(2))
  const c3 = report.check({
    name: '사진을 누르면 모서리 손잡이 · 캡션 칸, 끌면 비율 유지한 채 줄어듦(글 폭의 %)',
    expected: '손잡이 2개 · 캡션 칸 보임 · 끄는 동안 % 표시 · 240px 줄임 → 폭 % 저장, 가로:세로 2.00 그대로',
    actual: `손잡이 ${handles} · 캡션 칸 ${capShown} · 끄는 중 '${live}' · ${Math.round(before)}px → ${Math.round(after)}px (글 폭 ${wrapW}px의 ${pct}%) · 비율 ${imgRatio}`,
    how: '첫 사진 클릭 → 오른쪽 모서리 손잡이를 마우스로 왼쪽 240px',
    pass: handles === 2 && capShown && /%$/.test(live) && after < before - 200 && Math.abs(pct - Math.round((after / wrapW) * 100)) <= 1 && imgRatio === '2.00',
  })
  await page.getByRole('button', { name: '가운데 정렬' }).click()
  await capBox.fill('시험 장비 배치')
  await report.shot(page, { caption: '사진을 누르면 모서리 손잡이와 캡션 칸 — 크기를 줄이고 가운데 정렬, 캡션 입력', marks: [{ target: figA, n: c3, label: '줄인 사진 · 캡션' }] })
  // the second picture: right-aligned, captioned
  await editor().locator('img').nth(1).click()
  await page.getByRole('button', { name: '오른쪽 정렬' }).click()
  await editor().locator('.te-fig').nth(1).getByLabel('사진 캡션').fill('측정 결과')
  const editCaps = await figLabels(editor())
  const aligns = await editor().locator('.te-fig-wrap').evaluateAll((els) => els.map((e) => e.getAttribute('data-align') ?? 'left'))
  const p0 = await editor().locator('p').first().evaluate((e) => getComputedStyle(e).textAlign)
  const p1 = await editor().locator('p').nth(1).evaluate((e) => getComputedStyle(e).textAlign)
  const c4 = report.check({
    name: '정렬: 문단은 커서가 있는 곳, 사진은 누른 사진 · 캡션 FIG. 번호 순서대로',
    expected: '첫 문단 center · 둘째 문단 left(start) · 사진 center / right · FIG. 1 시험 장비 배치, FIG. 2 측정 결과',
    actual: `문단 ${p0} / ${p1} · 사진 ${aligns.join(' / ')} · ${editCaps.join(', ')}`,
    how: 'computed text-align, .te-fig-wrap[data-align], 캡션의 FIG. 번호 글자',
    pass: p0 === 'center' && ['left', 'start'].includes(p1) && aligns.join('/') === 'center/right' && editCaps.join('|') === 'FIG. 1 시험 장비 배치|FIG. 2 측정 결과',
  })

  // ── 4. saved post shows the same ──
  await page.getByRole('button', { name: '저장' }).click()
  await page.getByTestId('post-title').waitFor()
  const body = page.getByTestId('post-body')
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="post-body"] img')].filter((i) => i.complete && i.naturalWidth > 0).length === 2)
  const vLink = body.locator('a[href="https://example.com/lab-guide"]')
  const vFigA = body.locator('.te-fig').first()
  const vPct = await vFigA.evaluate((f) => Math.round((f.getBoundingClientRect().width / f.parentElement.clientWidth) * 100))
  const vCaps = await captions(body)
  const vLabels = await figLabels(body)
  const vAligns = await body.locator('.te-fig-wrap').evaluateAll((els) => els.map((e) => e.getAttribute('data-align') ?? 'left'))
  const bodyText = (await body.innerText()).replace(/\s+/g, ' ')
  const c5 = report.check({
    name: '저장한 글: 이름 링크(새 탭, 주소 안 보임) · 정렬 · 사진 크기 % · 회색 작은 FIG 캡션',
    expected: `'장비 사용 안내서' target=_blank · 'example.com' 글자 없음 · 첫 사진 글 폭의 ${pct}% · center / right · FIG. 1 · FIG. 2 · 캡션 12px 회색`,
    actual: `'${await vLink.innerText()}' target=${await vLink.getAttribute('target')} · 주소 글자 ${bodyText.includes('example.com')} · 첫 사진 ${vPct}% · ${vAligns.join(' / ')} · ${vLabels.join(', ')} · 캡션 ${vCaps[0]?.size} ${vCaps[0]?.color}`,
    how: 'post-body DOM · figure 폭 / 글 폭 · computed style',
    pass:
      (await vLink.innerText()) === '장비 사용 안내서' &&
      (await vLink.getAttribute('target')) === '_blank' &&
      !bodyText.includes('example.com') &&
      Math.abs(vPct - pct) <= 1 &&
      vAligns.join('/') === 'center/right' &&
      vLabels.join('|') === 'FIG. 1 시험 장비 배치|FIG. 2 측정 결과' &&
      vCaps[0]?.size === '12px' &&
      vCaps[0]?.color === 'rgb(107, 107, 107)',
  })
  await report.shot(page, { caption: '저장한 글: 가운데 제목 · 이름 링크 · 줄인 사진(가운데) · 오른쪽 사진 · FIG 캡션', marks: [{ target: vLink, n: c5, label: '이름 링크' }, { target: vFigA, n: c5, label: 'FIG. 1' }] })
  const saved = (await state()).boardPosts.find((p) => p.title === '시험실 장비 배치 안내').body
  const imgs = saved.content.filter((n) => n.type === 'image').map((n) => n.attrs)
  report.check({
    name: '저장 모양: 사진은 경로 · 폭(%) · 정렬 · 캡션만, 문단은 가운데 정렬만',
    expected: `[{path, width ${pct}, align center, caption '시험 장비 배치'}, {path, align right, caption '측정 결과'}] · 첫 문단 textAlign center`,
    actual: `${JSON.stringify(imgs.map(({ path, ...rest }) => ({ path: !!path, ...rest })))} · 첫 문단 ${JSON.stringify(saved.content[0].attrs)}`,
    how: 'localStorage boardPosts',
    pass:
      JSON.stringify(imgs.map((a) => Object.keys(a).sort())) === JSON.stringify([['align', 'caption', 'path', 'width'], ['align', 'caption', 'path']]) &&
      imgs[0].width === pct &&
      imgs[0].caption === '시험 장비 배치' &&
      imgs[1].align === 'right' &&
      saved.content[0].attrs?.textAlign === 'center',
  })

  // ── 5. click a link to rename it; remove the first caption → the second becomes FIG. 1 ──
  await page.getByRole('link', { name: '수정' }).click()
  await editor().locator('a').waitFor()
  await editor().locator('a').click()
  await page.getByLabel('링크 이름').waitFor()
  const pre = `${await page.getByLabel('링크 이름').inputValue()} · ${await page.getByLabel('링크 주소').inputValue()}`
  await page.getByLabel('링크 이름').fill('장비 안내서 (PDF)')
  await page.keyboard.press('Enter')
  await editor().locator('img').first().click()
  await editor().locator('.te-fig').first().getByLabel('사진 캡션').fill('')
  await editor().locator('p').first().click()
  const renum = await figLabels(editor())
  const firstCapGone = (await editor().locator('.te-fig').first().getByLabel('사진 캡션').count()) === 0
  await page.getByRole('button', { name: '저장' }).click()
  await page.getByTestId('post-title').waitFor()
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="post-body"] img').length === 2)
  const vLink2 = page.getByTestId('post-body').locator('a')
  const vLabels2 = await figLabels(page.getByTestId('post-body'))
  const c6 = report.check({
    name: '링크를 누르면 이름 · 주소로 열림 → 이름만 바꿈 · 캡션 지우면 번호 다시 매김',
    expected: "열린 칸 '장비 사용 안내서 · https://example.com/lab-guide' → '장비 안내서 (PDF)' 같은 주소 · 남은 캡션 FIG. 1 측정 결과",
    actual: `열린 칸 '${pre}' → '${await vLink2.innerText()}' ${await vLink2.getAttribute('href')} · 편집기 ${renum.join(', ')} (첫 캡션 칸 숨김 ${firstCapGone}) · 글 ${vLabels2.join(', ')}`,
    how: '수정 → 본문 링크 클릭 → 링크 이름 바꾸고 Enter, 첫 사진 캡션 비움',
    pass:
      pre === '장비 사용 안내서 · https://example.com/lab-guide' &&
      (await vLink2.innerText()) === '장비 안내서 (PDF)' &&
      (await vLink2.getAttribute('href')) === 'https://example.com/lab-guide' &&
      renum.join('|') === 'FIG. 1 측정 결과' &&
      firstCapGone &&
      vLabels2.join('|') === 'FIG. 1 측정 결과',
  })
  await report.shot(page, { caption: '링크 이름을 바꾸고 첫 캡션을 지운 뒤: 남은 캡션이 FIG. 1', marks: [{ target: vLink2, n: c6, label: '바꾼 이름' }] })

  // ── 6. phone width: the picture keeps its % ──
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(300)
  const mPct = await page.getByTestId('post-body').locator('.te-fig').first().evaluate((f) => Math.round((f.getBoundingClientRect().width / f.parentElement.clientWidth) * 100))
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  report.check({ name: '휴대폰 폭(390px)에서도 사진은 같은 %, 가로 넘침 없음', expected: `${pct}% · 넘침 0`, actual: `${mPct}% · 넘침 ${overflow}px`, how: 'viewport 390×844', pass: Math.abs(mPct - pct) <= 1 && overflow <= 0 })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('boardedit: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
