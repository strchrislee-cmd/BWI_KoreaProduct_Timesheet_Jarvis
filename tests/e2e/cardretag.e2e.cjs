// 2026-12-04: (1) 내 프로젝트 — the numbers in the 합계 row open 전체 프로젝트: my cards of every project in that
// status, each with its Project chip (filter · select · move · card detail as on one project's page).
// (2) 카드 상세 — double-click the Project chip or the Type chip of my card → a search list like the Daily Log's
// (No, colour, alias search); picking one moves the card, every task in it and its past Daily Log records there
// (a same-name Task there takes it in; a new project gives a new Task ID number). (3) While a Task name is typed,
// my earlier Tasks of the same Project · Type are offered. Demo mode, made-up tasks.
// REPORT=1 writes docs/test-reports/<date>-card-retag/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const { autoConfirm } = require('./confirm.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27'
const PREV = '2026-11-26'
const NOW = `${DAY}T10:12:00`
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'card-retag',
  title: '내 프로젝트 합계 → 전체 프로젝트 · 카드 상세 Project · Type 바꾸기(칩 더블클릭 + 검색 목록) · Task 이름 제안',
  suite: 'tests/e2e/cardretag.e2e.cjs',
  request:
    '1) 내 프로젝트 맨 아래 합계 숫자를 눌렀을 때 모든 프로젝트의 그 상태 카드를 볼 수 있게. 2) 카드 상세에서 Task 이름처럼 Project와 Type도 고칠 수 있게. 3) Daily Log처럼 타이핑하면 연관 내용을 리스트업해서 클릭. (결정) 합계 → 전체 프로젝트 카드 화면, 카드 전체 + 지난 기록을 옮김(같은 Task 이름은 합침, 다른 프로젝트면 새 Task ID 번호, 내 카드만), 칩 더블클릭 + 검색 목록, Task 이름 칸도 같은 Project · Type의 이전 Task 제안.',
  criteria: [
    '합계 줄의 숫자(예: Paused)를 누르면 "전체 프로젝트" 화면이 그 상태로 걸러져 열리고, 여러 프로젝트의 내 카드가 카드마다 Project 칩과 함께 보인다.',
    '카드 상세에서 Project 칩을 더블클릭하면 검색 칸 + 목록(대분류 제목, No, 색 칩). 별칭으로 찾으면 그 프로젝트가 나온다.',
    '고르면 확인 후 카드와 지난 Daily Log 기록이 그 프로젝트로 옮겨지고, 새 프로젝트의 다음 Task ID 번호를 받는다. 상세는 열린 채 새 Project를 보여 준다.',
    'Type 칩을 더블클릭해 다른 Type을 고르면 카드와 기록의 Type이 바뀐다.',
    '옮긴 곳에 같은 Task 이름이 있으면 하나로 합쳐지고(이동 기록도 따라감), 옮긴 카드는 없어진다.',
    'Task 이름을 고치며 타이핑하면 같은 Project · Type의 내 이전 Task가 목록으로 나오고(다른 프로젝트 Task는 안 나옴), 누르면 그 이름으로 바뀐다.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×900, 가짜 시계(${DAY} 금 10:12), 데모 모드(관리자), 가상의 업무 이름`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const dialogs = []
  await autoConfirm(page, { log: dialogs })
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  await page.clock.setFixedTime(new Date(NOW))
  await page.goto(BASE + `/projects/mine?date=${DAY}`)
  await page.waitForFunction((k) => !!localStorage.getItem(k), STORE)
  const s0 = await state()
  const project = (key) => s0.projects.find((p) => p.system_key === key)
  const [meeting, general, support] = ['meeting', 'general', 'support'].map(project)
  const typeId = (name) => s0.workTypes.find((w) => w.name === name).id
  const [INT, DEV] = [typeId('회의-INT'), typeId('개발-신규')]

  // my cards: rt-a (회의 · 회의-INT, Paused, 2 half hours), rt-b and rt-m (일반 · 개발-신규 — one card on the board, Paused;
  // rt-m has the same Task name as rt-a), rt-x (회의 · 개발-신규 — another project, never suggested on 일반)
  await page.evaluate(
    ([key, m, g, int, dev, prev]) => {
      const s = JSON.parse(localStorage.getItem(key))
      const at = (t) => new Date(`${prev}T${t}:00`).toISOString()
      const add = (id, p, t, description, status, no) => {
        s.kanbanCards.push({ id, user_id: 'demo-admin', group_project_id: p, label: '', work_type_id: t, description, status, sort_order: 70 + no, created_at: at('09:0' + no), updated_at: at('09:0' + no), done_at: null, task_no: 950 + no, project_no: 950 + no })
        s.kanbanMoves.push({ id: `rt-move-${id}`, card_id: id, user_id: 'demo-admin', from_status: null, to_status: status, reason: 'log', moved_at: at('09:0' + no) })
      }
      add('rt-a', m, int, '설계 검토 회의', 'wait', 1)
      add('rt-b', g, dev, '부품 목록 정리', 'wait', 2)
      add('rt-m', g, dev, '설계 검토 회의', 'wait', 3)
      add('rt-x', m, dev, '부품 검사 기준', 'todo', 4)
      for (const [i, p, t, d] of [
        [20, m, int, '설계 검토 회의'],
        [21, m, int, '설계 검토 회의'],
        [22, g, dev, '부품 목록 정리'],
      ])
        s.slots.push({ user_id: 'demo-admin', work_date: prev, slot_index: i, kind: 'work', group_project_id: p, label: '', description: d, details: '', focus: null, work_type_id: t })
      localStorage.setItem(key, JSON.stringify(s))
    },
    [STORE, meeting.id, general.id, INT, DEV, PREV],
  )

  // ── 1. the 합계 row's Paused number → 전체 프로젝트 in Paused ──
  await page.goto(BASE + `/projects/mine?date=${DAY}`)
  const total = page.getByTestId('my-project-total')
  await total.waitFor()
  const holdTotal = Number(await total.locator('td[data-status="wait"]').innerText())
  const holdLink = total.locator('td[data-status="wait"] a')
  const linkCount = await total.locator('a').count()
  await report.shot(page, { caption: '내 프로젝트: 합계 줄의 숫자도 누를 수 있음', marks: [{ target: holdLink, n: 1, label: 'Paused 합계' }] })
  await holdLink.click()
  await page.getByTestId('my-project-page').waitFor()
  const title = await page.getByTestId('my-project-title').innerText()
  const pressed = await page.getByRole('group', { name: 'Card filter' }).locator('[aria-pressed="true"]').innerText()
  const tiles = await page.getByTestId('my-card').evaluateAll((els) => els.map((e) => ({ status: e.dataset.status, project: e.dataset.project, chip: !!e.querySelector('[data-chip="project"]') })))
  const projectsShown = new Set(tiles.map((t) => t.project))
  const c1 = report.check({
    name: '합계 줄 Paused 숫자 → "전체 프로젝트" 화면, Paused로 걸러짐, 여러 프로젝트의 카드에 Project 칩',
    expected: `주소 /projects/mine/all?status=wait, 제목 "전체 프로젝트", 필터 "Paused ${holdTotal}", 카드 ${holdTotal}장 모두 Paused · Project 칩, 프로젝트 2개 이상 (합계 줄 링크: 합계 + 0 아닌 숫자)`,
    actual: `주소 ${new URL(page.url()).pathname}?status=${new URL(page.url()).searchParams.get('status')}, 제목 "${title}", 필터 "${pressed}", 카드 ${tiles.length}장 (Paused ${tiles.filter((t) => t.status === 'wait').length} · 칩 ${tiles.filter((t) => t.chip).length}), 프로젝트 [${[...projectsShown].join(', ')}], 합계 줄 링크 ${linkCount}개`,
    how: '/projects/mine → my-project-total td[data-status=wait] a 클릭, my-project-title, Card filter aria-pressed, my-card data-status · data-project · [data-chip=project]',
    pass:
      new URL(page.url()).pathname === '/projects/mine/all' &&
      new URL(page.url()).searchParams.get('status') === 'wait' &&
      title === '전체 프로젝트' &&
      pressed === `Paused ${holdTotal}` &&
      tiles.length === holdTotal &&
      tiles.every((t) => t.status === 'wait' && t.chip) &&
      projectsShown.size >= 2,
  })
  await report.shot(page, { caption: '전체 프로젝트 (Paused): 카드마다 Project 칩', marks: [{ target: page.locator('[data-testid="my-card"] [data-chip="project"]'), n: c1, label: 'Project 칩' }, { target: page.getByTestId('my-project-title'), n: c1, label: '전체 프로젝트' }] })

  // ── 2. card detail: double-click the Project chip → search by alias ──
  // the same Task name on two projects: the Project chip tells them apart
  await page.locator('[data-testid="my-card"][data-project^="회의"]').getByRole('button', { name: 'Options for 설계 검토 회의' }).click()
  const detail = page.getByTestId('card-detail')
  await detail.waitFor()
  await detail.locator('[data-chip="project"]').dblclick()
  const search = page.getByRole('textbox', { name: 'Project 검색' })
  await search.waitFor()
  const listAll = page.getByRole('listbox', { name: 'Projects' })
  await listAll.getByRole('option').first().waitFor()
  const groupTitles = await listAll.locator('div.uppercase').allInnerTexts()
  await search.fill('지원')
  await page.waitForTimeout(200)
  const found = (await listAll.getByRole('option').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
  const supportOption = listAll.getByRole('option').filter({ hasText: 'Support (생산' })
  const c2 = report.check({
    name: 'Project 칩 더블클릭 → 검색 칸 + 목록(대분류 제목 · No · 색 칩), 별칭 "지원"으로 찾기',
    expected: '검색 칸에 포커스, 목록에 대분류 제목(PROJECT CO-WORK · PROJECT NON-RND), "지원" 입력 → 이름이나 별칭에 "지원"이 있는 프로젝트만, 그중 Support 줄은 No + 이름 + 별칭 "지원"',
    actual: `포커스 ${await search.evaluate((el) => el === document.activeElement)}, 대분류 [${groupTitles.join(', ')}], "지원" → [${found.join(' / ')}]`,
    how: 'card-detail [data-chip=project] 더블클릭, textbox "Project 검색", listbox "Projects" option',
    pass:
      (await search.evaluate((el) => el === document.activeElement)) &&
      groupTitles.includes('PROJECT NON-RND') &&
      found.length >= 1 &&
      found.every((t) => t.includes('지원')) &&
      found.some((t) => /^\d+ Support \(생산, SCM 등\) 지원$/.test(t)),
  })
  await report.shot(page, { caption: 'Project 칩 더블클릭 → 별칭으로 찾기 (Daily Log 목록과 같은 모양)', marks: [{ target: search, n: c2, label: '검색' }, { target: supportOption, n: c2, label: 'Support (지원)' }] })

  // pick → confirm → the card and its Daily Log half hours move to Support, with Support's next Task ID number
  const supportMax = Math.max(0, ...s0.kanbanCards.filter((c) => c.group_project_id === support.id).map((c) => c.project_no ?? 0))
  await supportOption.click()
  await page.waitForTimeout(700)
  const s2 = await state()
  const a2 = s2.kanbanCards.find((c) => c.id === 'rt-a')
  const slots2 = s2.slots.filter((x) => x.user_id === 'demo-admin' && x.work_date === PREV && [20, 21].includes(x.slot_index))
  const chipNow = await detail.locator('[data-chip="project"]').innerText()
  const c3 = report.check({
    name: '고르면 확인 → 카드와 지난 Daily Log 기록이 Support로, 새 프로젝트의 다음 Task ID 번호, 상세는 열린 채 새 Project',
    expected: `확인 창 1번("옮길까요"), rt-a: Support · label '' · Type 회의-INT 그대로 · project_no ${supportMax + 1}, 11-26 20·21번 칸: Support · label "지원", 상세 Project 칩 "Support…"`,
    actual: `확인 창 ${dialogs.length}번("${(dialogs[0] ?? '').split('\n')[0]}"), rt-a: ${a2.group_project_id === support.id ? 'Support' : a2.group_project_id} · label '${a2.label}' · Type ${a2.work_type_id === INT ? '회의-INT' : a2.work_type_id} · project_no ${a2.project_no}, 칸: ${slots2.map((x) => `${x.slot_index}=${x.group_project_id === support.id ? 'Support' : '?'}/${x.label}`).join(', ')}, 상세 칩 "${chipNow}"`,
    how: 'option 클릭 → confirm 수락, localStorage kanbanCards · slots, card-detail [data-chip=project]',
    pass:
      dialogs.length === 1 &&
      dialogs[0].includes('옮길까요') &&
      a2.group_project_id === support.id &&
      a2.label === '' &&
      a2.work_type_id === INT &&
      a2.project_no === supportMax + 1 &&
      slots2.length === 2 &&
      slots2.every((x) => x.group_project_id === support.id && x.label === '지원' && x.work_type_id === INT) &&
      chipNow.startsWith('Support'),
  })
  await report.shot(page, { caption: '카드 상세: Project가 Support로 바뀜 (Task ID 새 번호)', marks: [{ target: detail.locator('[data-chip="project"]'), n: c3, label: '새 Project' }, { target: detail.getByTestId('detail-task-id').first(), n: c3, label: '새 Task ID' }] })

  // ── 3. the Type chip → 개발-신규 ──
  await detail.locator('[data-chip="type"]').dblclick()
  const typeSearch = page.getByRole('textbox', { name: 'Type 검색' })
  await typeSearch.fill('개발-신')
  const typeList = page.getByRole('listbox', { name: 'Types' })
  await typeList.getByRole('option', { name: '개발-신규' }).waitFor()
  await report.shot(page, { caption: 'Type 칩 더블클릭 → Type 찾기', marks: [{ target: typeSearch, n: 4, label: 'Type 검색' }] })
  await typeList.getByRole('option', { name: '개발-신규' }).click()
  await page.waitForTimeout(700)
  const s3 = await state()
  const a3 = s3.kanbanCards.find((c) => c.id === 'rt-a')
  const slots3 = s3.slots.filter((x) => x.user_id === 'demo-admin' && x.work_date === PREV && [20, 21].includes(x.slot_index))
  report.check({
    name: 'Type 칩 더블클릭 → 개발-신규 → 카드와 기록의 Type이 바뀜 (Project · Task ID 번호 그대로)',
    expected: `확인 창 2번째, rt-a: Support · 개발-신규 · project_no ${supportMax + 1}, 20·21번 칸 Type 개발-신규, 상세 Type 칩 "개발-신규"`,
    actual: `확인 창 ${dialogs.length}번, rt-a: ${a3.group_project_id === support.id ? 'Support' : '?'} · ${a3.work_type_id === DEV ? '개발-신규' : a3.work_type_id} · project_no ${a3.project_no}, 칸 Type [${slots3.map((x) => (x.work_type_id === DEV ? '개발-신규' : x.work_type_id)).join(', ')}], 상세 칩 "${await detail.locator('[data-chip="type"]').innerText()}"`,
    how: 'card-detail [data-chip=type] 더블클릭, textbox "Type 검색", listbox "Types" option 개발-신규',
    pass: dialogs.length === 2 && a3.group_project_id === support.id && a3.work_type_id === DEV && a3.project_no === supportMax + 1 && slots3.every((x) => x.work_type_id === DEV) && (await detail.locator('[data-chip="type"]').innerText()) === '개발-신규',
  })

  // ── 4. → 일반 · 개발-신규, where rt-m has the same Task name: the two become one ──
  await detail.locator('[data-chip="project"]').dblclick()
  await search.fill('일반')
  await listAll.getByRole('option').first().waitFor()
  await listAll.getByRole('option').first().click()
  await page.waitForTimeout(700)
  const s4 = await state()
  const slots4 = s4.slots.filter((x) => x.user_id === 'demo-admin' && x.work_date === PREV && [20, 21].includes(x.slot_index))
  const m4 = s4.kanbanCards.find((c) => c.id === 'rt-m')
  const movedMove = s4.kanbanMoves.find((m) => m.id === 'rt-move-rt-a')
  report.check({
    name: '옮긴 곳(일반 · 개발-신규)에 같은 Task 이름 → 하나로 합쳐짐, 이동 기록도 따라감',
    expected: 'rt-a 없어짐, rt-m 그대로(Paused, project_no 953), rt-a의 이동 기록이 rt-m으로, 20·21번 칸: 일반 · 개발-신규 · label "일반"',
    actual: `rt-a ${s4.kanbanCards.some((c) => c.id === 'rt-a') ? '남아 있음' : '없어짐'}, rt-m ${m4 ? `${m4.status} · project_no ${m4.project_no}` : '없음'}, 이동 기록 card_id ${movedMove?.card_id}, 칸: ${slots4.map((x) => `${x.slot_index}=${x.group_project_id === general.id ? '일반' : '?'}·${x.work_type_id === DEV ? '개발-신규' : '?'}/${x.label}`).join(', ')}`,
    how: 'Project 칩 더블클릭 → "일반" → 첫 option, localStorage kanbanCards · kanbanMoves · slots',
    pass:
      !s4.kanbanCards.some((c) => c.id === 'rt-a') &&
      m4?.status === 'wait' &&
      m4.project_no === 953 &&
      movedMove?.card_id === 'rt-m' &&
      slots4.every((x) => x.group_project_id === general.id && x.work_type_id === DEV && x.label === '일반'),
  })

  // ── 5. Task name: typing offers my earlier Tasks of the same Project · Type ──
  const chipM = detail.getByTestId('detail-task-id').filter({ hasText: '설계 검토 회의' }).first()
  await chipM.dblclick()
  const nameBox = detail.getByRole('textbox', { name: /^Rename / })
  await nameBox.fill('부품')
  const suggest = page.getByRole('listbox', { name: 'Earlier tasks' })
  await suggest.getByRole('option').first().waitFor()
  const offered = await suggest.getByRole('option').allInnerTexts()
  const c6 = report.check({
    name: 'Task 이름을 고치며 "부품" 입력 → 같은 Project · Type의 내 이전 Task만 목록에 (다른 프로젝트의 "부품 검사 기준"은 안 나옴)',
    expected: '목록 제목 "이전 Task (같은 Project · Type)", 항목에 "부품 목록 정리", "부품 검사 기준" 없음',
    actual: `제목 "${await suggest.locator('div.uppercase').first().innerText().catch(() => '')}", 항목 [${offered.map((t) => t.trim()).join(', ')}]`,
    how: 'detail-task-id(설계 검토 회의) 더블클릭 → Rename 칸에 "부품", listbox "Earlier tasks"',
    pass: offered.map((t) => t.trim()).includes('부품 목록 정리') && !offered.some((t) => t.includes('부품 검사 기준')),
  })
  await report.shot(page, { caption: 'Task 이름 칸: 타이핑하면 같은 Project · Type의 이전 Task 제안', marks: [{ target: nameBox, n: c6, label: '타이핑' }, { target: suggest.getByRole('option').first(), n: c6, label: '이전 Task' }] })
  await suggest.getByRole('option', { name: '부품 목록 정리' }).click()
  await page.waitForTimeout(700)
  const s5 = await state()
  const slots5 = s5.slots.filter((x) => x.user_id === 'demo-admin' && x.work_date === PREV && [20, 21, 22].includes(x.slot_index))
  report.check({
    name: '제안을 누르면 그 이름으로 바뀜 (같은 이름이라 하나로 합쳐지고 Daily Log 기록도 그 이름)',
    expected: 'rt-m 없어짐, rt-b 남음, 20·21·22번 칸 Task 모두 "부품 목록 정리"',
    actual: `rt-m ${s5.kanbanCards.some((c) => c.id === 'rt-m') ? '남아 있음' : '없어짐'}, rt-b ${s5.kanbanCards.some((c) => c.id === 'rt-b') ? '남음' : '없음'}, 칸 [${slots5.map((x) => `${x.slot_index}=${x.description}`).join(', ')}]`,
    how: 'option "부품 목록 정리" 클릭, localStorage kanbanCards · slots',
    pass: !s5.kanbanCards.some((c) => c.id === 'rt-m') && s5.kanbanCards.some((c) => c.id === 'rt-b') && slots5.length === 3 && slots5.every((x) => x.description === '부품 목록 정리'),
  })

  // the Daily Log shows the moved half hours under their new Project · Type
  await page.keyboard.press('Escape')
  await page.goto(BASE + `/work?date=${PREV}`)
  const grid = page.getByTestId('grid-scroll')
  await grid.waitFor()
  const cellText = (i, col) => grid.locator(`[data-cell="${i}:${col}"]`).innerText()
  const row20 = [await cellText(20, 'category'), await cellText(20, 'mid'), await cellText(20, 'task')].map((t) => t.replace(/\s+/g, ' ').trim())
  const c8 = report.check({
    name: 'Daily Log(11-26) 20번 칸: 옮긴 Project · Type · Task로 보임',
    expected: 'Project "일반…", Type "개발-신규", Task "부품 목록 정리"',
    actual: `Project "${row20[0]}", Type "${row20[1]}", Task "${row20[2]}"`,
    how: `/work?date=${PREV}, grid-scroll [data-cell="20:category|mid|task"]`,
    pass: row20[0].startsWith('일반') && row20[1] === '개발-신규' && row20[2] === '부품 목록 정리',
  })
  await report.shot(page, { caption: 'Daily Log: 지난 기록도 새 Project · Type으로', marks: [{ target: grid.locator('[data-cell="20:category"]'), n: c8, label: 'Project' }, { target: grid.locator('[data-cell="20:mid"]'), n: c8, label: 'Type' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('cardretag: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
