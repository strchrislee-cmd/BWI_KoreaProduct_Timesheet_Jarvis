// 2026-11-28 (0단계 C + 5차 이어서): menu groups 내 업무 / 팀 / 프로젝트 (old addresses still open the same
// screen), phone tab bar with 더보기, NON-WORK in Project mapping, Daily Log rows a little see-through,
// admin JSON backup. REPORT=1 writes docs/test-reports/<date>-structure/ (see report.cjs).
const fs = require('fs')
const { chromium } = require('playwright')
const { openTile } = require('./settingsTile.cjs')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-16'

const report = createReport({
  id: 'structure',
  title: '0단계 C: 메뉴 묶기(내 업무 · 팀 · 프로젝트), 백업 · Daily Log 칸 투명도 · NON-WORK',
  suite: 'tests/e2e/batchZ.e2e.cjs',
  request:
    '메뉴 묶기: 내 업무(Daily Log · Daily Kanban · Weekly Result) / 팀(Org Chart · Group Timesheet · Leave) / 프로젝트(Projects), Dock은 홈 · 내 업무 · 팀 · 프로젝트 · 설정 · 관리 · 도움말, 예전 주소는 새 주소로. (결정) 휴대폰은 5개 + 더보기. 백업: 관리자 화면에서 전체 데이터 JSON 내려받기. Daily Log 입력 칸 흰 바탕에 투명도도 어느 정도(결정: 패널보다 덜 투명). Project mapping 맨 아래에 드롭다운의 NON-WORK(점심 · 휴식 · 퇴근)도(결정: 표에 보이고 색만).',
  criteria: [
    'Dock 8개(관리자): 홈 · 내 업무 · 팀 · 프로젝트 · 게시판 · 설정 · 관리 · 도움말(게시판은 2026-12-01부터). 묶음마다 제목과 그 묶음의 탭만(프로젝트: 프로젝트 허브 · 내 프로젝트(2026-12-01) · 매핑). 2026-11-29부터 내 업무 이름은 Work log, Group Timesheet 탭은 꺼짐.',
    '예전 주소 /timesheets/… 는 같은 화면의 새 주소로(날짜 등 그대로).',
    '휴대폰 아래 탭: 홈 · 내 업무 · 팀 · 프로젝트 · 더보기(설정 · 관리 · 도움말).',
    'Project mapping 맨 아래 NON-WORK 묶음에 점심 · 휴식 · 퇴근, 색을 바꾸면 Daily Log의 점심 칩 색도 같이(2026-11-29부터 항목마다 내 색).',
    'Daily Log 칸은 흰색, 패널 투명도와 흰색의 중간(기본 58% → 0.79), 슬라이더를 바꾸면 따라 바뀜.',
    '관리자 백업: JSON 파일(앱 이름, 표별 기록), AI 키·초대 토큰 없음.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, '1440×900과 휴대폰 390×844, 데모 모드(관리자)')
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const dock = page.getByTestId('dock')
  const showDock = async () => {
    await page.mouse.move(720, 895)
    await page.waitForFunction(() => document.querySelector('[data-testid="dock"]')?.dataset.shown === 'true')
    await page.waitForFunction(() => document.querySelector('[data-testid="dock"]').getBoundingClientRect().bottom <= window.innerHeight)
    await page.waitForTimeout(350)
  }
  const tabsOf = () => page.locator('main nav').first().getByRole('link').allInnerTexts()
  const heading = () => page.locator('main h1').first().innerText()
  const sameBg = (locator, cssExpr) =>
    locator.evaluate((el, expr) => {
      const probe = document.createElement('span')
      probe.style.backgroundColor = expr
      document.body.append(probe)
      const want = getComputedStyle(probe).backgroundColor
      probe.remove()
      return getComputedStyle(el).backgroundColor === want
    }, cssExpr)

  // ── menu groups ──
  await page.goto(BASE + `/work?date=${DAY}`)
  await page.getByTestId('grid-scroll').waitFor()
  await showDock()
  const dockLinks = await dock.getByRole('link').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  const work = { title: await heading(), tabs: await tabsOf() }
  const c1 = report.check({
    name: 'Dock 8개와 묶음: 내 업무 = Daily Log · Daily Kanban · Weekly Result',
    expected: "Dock [Home · Olympus, Work log · Chronos, Projects · Prometheus, Team · Hermes, 게시판 · Iris, Settings · Hephaestus, Admin · Zeus, Help · Athena], 제목 'Work log', 탭 [Daily Log, Daily Kanban, Weekly Result]",
    actual: `Dock [${dockLinks.join(', ')}], 제목 '${work.title}', 탭 [${work.tabs.join(', ')}]`,
    how: 'Dock 링크 aria-label, main h1, 묶음 탭',
    pass:
      dockLinks.join('|') === 'Home · Olympus|Work log · Chronos|Projects · Prometheus|Team · Hermes|게시판 · Iris|Settings · Hephaestus|Admin · Zeus|Help · Athena' &&
      work.title === 'Work log' &&
      work.tabs.join('|') === 'Daily Log|Daily Kanban|Weekly Result',
  })
  await report.shot(page, { caption: 'Dock: 홈 · 내 업무 · 팀 · 프로젝트 · 게시판 · 설정 · 관리 · 도움말, 내 업무 묶음의 탭 3개', marks: [{ target: dock, n: c1, label: 'Dock 8개' }, { target: page.locator('main nav').first(), n: c1, label: '내 업무 탭' }] })

  await dock.getByRole('link', { name: 'Team · Hermes' }).click()
  await page.waitForURL((u) => u.pathname === '/team/calendar')
  await page.getByRole('link', { name: 'Org Chart' }).waitFor()
  const team = { url: new URL(page.url()).pathname, title: await heading(), tabs: await tabsOf() }
  await page.goto(BASE + `/projects/mapping?date=${DAY}`)
  await page.getByTestId('group-nonwork').waitFor()
  const projects = { title: await heading(), tabs: await tabsOf() }
  report.check({
    name: '팀 = Calendar · Requests · Org Chart (Group Timesheet 꺼짐, PM view · Weekly report 없음), 프로젝트 = 프로젝트 허브 · 매핑',
    expected: "Dock의 Team → /team/calendar, 제목 'Team', 탭 [Calendar, Requests, Org Chart] · /projects/mapping 제목 'Projects', 탭 [Project hub, My projects, Gantt, Galaxy, Wiki, Mapping]",
    actual: `${team.url}, 제목 '${team.title}', 탭 [${team.tabs.join(', ')}] · 제목 '${projects.title}', 탭 [${projects.tabs.join(', ')}]`,
    how: 'Dock 링크 누르기, main h1, 묶음 탭',
    pass: team.url === '/team/calendar' && team.title === 'Team' && team.tabs.join('|') === 'Calendar|Requests|Org Chart' && projects.title === 'Projects' && projects.tabs.join('|') === 'Project hub|My projects|Gantt|Galaxy|Wiki|Mapping',
  })

  // ── old addresses ──
  const old = []
  for (const [from, to] of [
    [`/timesheets?date=${DAY}`, `/work?date=${DAY}`],
    [`/timesheets/kanban?date=${DAY}`, `/work/kanban?date=${DAY}`],
    ['/timesheets/org', '/team/org'],
    [`/timesheets/projects?date=${DAY}`, `/projects/mapping?date=${DAY}`],
  ]) {
    await page.goto(BASE + from)
    await page.waitForURL((u) => u.pathname !== new URL(BASE + from).pathname)
    const u = new URL(page.url())
    old.push({ from, to, got: u.pathname + u.search })
  }
  report.check({
    name: '예전 주소는 같은 화면의 새 주소로 (날짜 그대로)',
    expected: old.map((o) => `${o.from} → ${o.to}`).join(', '),
    actual: old.map((o) => `${o.from} → ${o.got}`).join(', '),
    how: 'page.goto(예전 주소) 후 주소',
    pass: old.every((o) => o.got === o.to),
  })

  // ── NON-WORK in Project mapping, its colour shared with Daily Log ──
  await page.goto(BASE + `/projects/mapping?date=${DAY}`)
  const nonwork = await page.getByTestId('nonwork-row').evaluateAll((els) => els.map((e) => e.querySelectorAll('td')[2].textContent.trim()))
  await page.getByTestId('nonwork-row').first().getByLabel('Color of 점심').click()
  const menu = page.getByRole('dialog', { name: 'Option menu' })
  await menu.waitFor()
  await menu.getByRole('button', { name: '보라색' }).click()
  await page.waitForTimeout(200)
  const swatches = await page.getByTestId('nonwork-row').evaluateAll((els) => els.map((e) => getComputedStyle(e.querySelector('[aria-label^="Color of"]')).backgroundColor))
  await page.mouse.move(700, 10)
  const cNon = report.check({
    name: 'Project mapping 맨 아래 NON-WORK: 점심 · 휴식 · 퇴근, 항목마다 내 색',
    expected: '묶음 NON-WORK에 [점심, 휴식, 퇴근], 점심 색을 보라색으로 바꾸면 점심만 보라색',
    actual: `[${nonwork.join(', ')}], 색 [${swatches.join(' / ')}]`,
    how: 'nonwork-row 이름 칸, Color of 점심 → 보라색, 세 줄의 색 견본',
    pass: nonwork.join('|') === '점심|휴식|퇴근' && swatches[0] === 'rgb(144, 101, 176)' && swatches.slice(1).every((c) => c !== swatches[0]),
  })
  await report.shot(page, { caption: 'Projects → Project mapping 맨 아래 NON-WORK (항목마다 내 색)', marks: [{ target: menu, n: cNon, label: '색 바꾸기' }] })
  await page.keyboard.press('Escape')
  await page.mouse.click(5, 5)
  await page.goto(BASE + `/work?date=${DAY}`)
  const lunchChip = page.locator('[role="row"][data-slot="24"]').getByTestId('project-chip')
  await lunchChip.waitFor()
  const lunchPurple = await sameBg(lunchChip, 'color-mix(in srgb, #9065B0 42%, white)')

  // ── Daily Log rows: white, halfway between the panel opacity and solid ──
  const rowBg = () => page.locator('[role="row"][data-slot="16"]').evaluate((e) => getComputedStyle(e).backgroundColor)
  const at58 = await rowBg()
  await page.goto(BASE + '/settings')
  await openTile(page, 'ui-style')
  await page.getByLabel('Panel opacity').fill('90')
  await page.waitForTimeout(800) // the slider saves 400 ms after the last change
  await page.goto(BASE + `/work?date=${DAY}`)
  await page.locator('[role="row"][data-slot="16"]').waitFor()
  const at90 = await rowBg()
  const cRow = report.check({
    name: 'Daily Log 칸: 흰색, 패널 투명도와 흰색의 중간 · 점심 칩은 NON-WORK 색',
    expected: '기본(패널 58%) → rgba(255, 255, 255, 0.79), 패널 90% → 0.95, 점심(기본) 칩은 방금 고른 보라색',
    actual: `${at58} → ${at90}, 점심 칩 보라색 ${lunchPurple}`,
    how: '30분 행 background-color, Settings → Panel opacity, 12:00 행 project-chip 색',
    pass: at58 === 'rgba(255, 255, 255, 0.79)' && at90 === 'rgba(255, 255, 255, 0.95)' && lunchPurple,
  })
  await page.goto(BASE + '/settings')
  await openTile(page, 'ui-style')
  await page.getByLabel('Panel opacity').fill('58')
  await page.waitForTimeout(800)
  await page.goto(BASE + `/work?date=${DAY}`)
  await page.locator('[role="row"][data-slot="24"]').waitFor()
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: 'Daily Log: 흰 칸(배경이 살짝 비침), 색은 Project · Type 칩에만', marks: [{ target: page.locator('[role="row"][data-slot="24"]'), n: cRow, label: '점심 칩 = NON-WORK 색' }] })

  // ── admin backup ──
  await page.goto(BASE + '/admin')
  const button = page.getByRole('button', { name: '전체 데이터 내려받기 (JSON)' })
  await button.waitFor()
  const [download] = await Promise.all([page.waitForEvent('download'), button.click()])
  const file = await download.path()
  const text = fs.readFileSync(file, 'utf8')
  const backup = JSON.parse(text)
  const status = await page.getByTestId('backup-done').innerText()
  const cBackup = report.check({
    name: '관리자 백업: 전체 데이터 JSON (키·초대 토큰 없음)',
    expected: "파일 이름 teamembedded-backup-날짜.json, app 'TeamEmbedded', 표에 profiles 등, 'api_key' 없음, 화면에 '내려받음'",
    actual: `${download.suggestedFilename()}, app '${backup.app}', mode '${backup.mode}', 표 ${Object.keys(backup.tables).length}개(profiles ${backup.tables.profiles?.length ?? 0}명), api_key ${text.includes('api_key') ? '있음' : '없음'}, '${status}'`,
    how: 'download 이벤트, 파일 JSON.parse, backup-done 글자',
    pass:
      /^teamembedded-backup-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename()) &&
      backup.app === 'TeamEmbedded' &&
      (backup.tables.profiles?.length ?? 0) >= 1 &&
      !text.includes('api_key') &&
      status.startsWith('내려받음'),
  })
  await page.getByRole('button', { name: '전체 데이터 내려받기 (JSON)' }).scrollIntoViewIfNeeded()
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: 'Admin → 백업: 전체 데이터 내려받기, Supabase 무료 플랜 안내', marks: [{ target: page.getByTestId('backup-done'), n: cBackup, label: '내려받음' }] })

  // ── phones: 홈 · 내 업무 · 팀 · 프로젝트 · 더보기 ──
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  phone.on('pageerror', (e) => errors.push(e.message))
  await phone.goto(BASE + `/work?date=${DAY}`)
  const bar = phone.getByRole('navigation', { name: 'Mobile navigation' })
  await bar.waitFor()
  const tabs = await bar.getByRole('link').allInnerTexts()
  await bar.getByRole('button', { name: 'More' }).tap()
  const moreMenu = phone.getByRole('menu', { name: 'More' })
  await moreMenu.waitFor()
  const moreItems = await moreMenu.getByRole('menuitem').allInnerTexts()
  await report.shot(phone, { caption: '휴대폰: 홈 · 내 업무 · 팀 · 프로젝트 · 더보기 → 설정 · 관리 · 도움말', marks: [{ target: moreMenu, n: 7, label: '더보기' }] })
  await moreMenu.getByRole('menuitem', { name: 'Help' }).tap()
  await phone.waitForURL(/\/help/)
  const moreActive = await bar.getByRole('button', { name: 'More' }).evaluate((e) => e.className.includes('bg-primary'))
  report.check({
    name: '휴대폰 아래 탭: 홈 · 내 업무 · 팀 · 프로젝트 · 더보기(설정 · 관리 · 도움말)',
    expected: '탭 [Home, Work log, Projects, Team] + More → [게시판, Settings, Admin, Help], 도움말을 누르면 /help, 더보기가 선택된 색',
    actual: `탭 [${tabs.map((t) => t.trim()).join(', ')}] + More → [${moreItems.map((t) => t.trim()).join(', ')}], ${new URL(phone.url()).pathname}, 더보기 선택 ${moreActive}`,
    how: 'Mobile navigation 링크 · More 버튼 · More 메뉴 항목',
    pass: tabs.map((t) => t.trim()).join('|') === 'Home|Work log|Projects|Team' && moreItems.map((t) => t.trim()).join('|') === '게시판|Settings|Admin|Help' && new URL(phone.url()).pathname === '/help' && moreActive,
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('batchZ: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
