// 2026-11-30: Home 퀵링크 (0021) — my links and team links (same Org Chart team) as cards: one line adds
// a link ("이름 주소 설명"), 허브에서 copies a project hub link, … opens the details (change the link, the
// history: made on …, then dated memos, delete). Demo mode, made-up names and addresses (example.com).
// REPORT=1 writes docs/test-reports/<date>-quicklinks/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const { autoConfirm } = require('./confirm.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'quicklinks',
  title: 'Home 퀵링크 (내 링크 · 팀 링크, 한 줄 추가, 허브에서 가져오기, … 수정 · 히스토리 메모)',
  suite: 'tests/e2e/quicklinks.e2e.cjs',
  request:
    '홈판에 Quicklink: 프로젝트 허브에 추가한 내용을 불러오고, 주소를 따로 링크로 만들어 퀵링크로. 한 줄로 만들고 카드 형식(이름, 작은 글자로 설명). 우측 … 으로 링크 수정, 카드에 히스토리(우선 생성일, 나중에 메모로 추가). (결정) 나만 보는 내 링크 + 같은 Org Chart 팀과 공유하는 팀 링크(고치기·지우기는 만든 사람과 admin), 허브 링크는 복사, 날짜와 함께 쌓이는 메모, 위젯 하나에 탭 내 링크 / 팀 링크.',
  criteria: [
    '홈 기본 위젯에 퀵링크(2×2). 위쪽 탭 내 링크 / 팀 링크(Org Chart 팀 이름).',
    '한 줄로 추가: "이름 주소 설명" → 카드(굵은 이름, 작은 글씨 설명), 주소만 넣으면 사이트 이름이 이름. 주소가 없으면 안내. 카드를 누르면 새 탭으로 열림.',
    '… → 링크 상세: 이름 · 설명 · 주소 수정(만든 사람; 팀 링크는 admin도), 히스토리(만든 날 · 만든 사람, 날짜와 함께 쌓이는 메모, 메모 지우기), 삭제.',
    '허브에서: 프로젝트 허브에 추가한 링크를 골라 복사(설명 = 프로젝트 이름, 히스토리에 "프로젝트 허브에서 가져옴").',
    '팀 링크: 같은 팀 사람에게 보이고, 만든 사람이 아니면(관리자 제외) 읽기 전용 + 메모만. 팀이 없으면 안내.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  report.env(`Chromium ${browser.version()}`, '1440×1000, 데모 모드, 가상의 이름과 주소(example.com)')
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => void d.accept())
  await autoConfirm(page)
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const edit = (fn) => page.evaluate(([key, f]) => {
    const s = JSON.parse(localStorage.getItem(key))
    new Function('s', f)(s)
    localStorage.setItem(key, JSON.stringify(s))
  }, [STORE, `(${fn.toString()})(s)`])
  const w = page.getByTestId('quicklinks')
  const card = (title) => w.locator(`[data-testid=quick-card][data-title="${title}"]`)
  const addLine = async (text) => {
    await w.getByLabel('New quick link').fill(text)
    await w.getByRole('button', { name: 'Add quick link' }).click()
  }

  await page.goto(BASE + '/')
  await w.waitFor()
  const widgets = await page.$$eval('[data-widget]', (els) => els.map((e) => `${e.dataset.widget} ${e.dataset.w}×${e.dataset.h}`))
  const tabs = (await w.getByRole('tab').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
  report.check({ name: '홈 기본 위젯에 퀵링크 · 탭 내 링크 / 팀 링크', expected: "위젯 목록에 'quicklinks 4×2'(8칸 격자, 그 뒤 최근 공지), 탭 '내 링크 0 / 팀 링크 0'", actual: `[${widgets.join(', ')}] · 탭 [${tabs.join(' / ')}]`, how: 'data-widget, role=tab', pass: widgets.includes('quicklinks 4×2') && tabs.join('|') === '내 링크 0|팀 링크 0' })

  // one line → a card
  await addLine('Atlas Sharepoint https://example.sharepoint.com/sites/atlas 아틀라스 개발을 위한 프로젝트 전체폴더')
  await card('Atlas Sharepoint').waitFor()
  await addLine('https://www.example.com/wiki')
  await card('example.com').waitFor()
  await addLine('회의록 폴더')
  const noUrl = await w.getByRole('alert').innerText()
  const atlas = card('Atlas Sharepoint')
  const face = (await atlas.innerText()).split('\n').map((t) => t.trim()).filter(Boolean)
  const href = await atlas.getByRole('link').evaluate((a) => ({ href: a.href, target: a.target, rel: a.rel }))
  const c2 = report.check({
    name: '한 줄로 추가 → 카드 (굵은 이름 · 작은 설명), 누르면 새 탭',
    expected: "카드 'Atlas Sharepoint' / '아틀라스 개발을 위한 프로젝트 전체폴더', 링크 새 탭(noopener) · 주소만 → 이름 'example.com' · 주소 없으면 '주소(https://…)를 넣어 주세요'",
    actual: `카드 '${face.join(' / ')}', ${href.target} ${href.rel} · 두 번째 '${await card('example.com').count()}개' · 안내 '${noUrl}'`,
    how: '한 줄 입력 → Add quick link, quick-card 글자와 링크',
    pass: face[0] === 'Atlas Sharepoint' && face[1] === '아틀라스 개발을 위한 프로젝트 전체폴더' && href.href === 'https://example.sharepoint.com/sites/atlas' && href.target === '_blank' && href.rel.includes('noopener') && noUrl.includes('주소'),
  })
  await w.getByLabel('New quick link').fill('')
  await page.locator('[data-widget="quicklinks"]').scrollIntoViewIfNeeded()
  await report.shot(page, { caption: '홈 퀵링크: 한 줄로 추가한 카드 (이름 · 작은 글씨 설명)', marks: [{ target: atlas, n: c2, label: '카드' }] })

  // … → change the description, history memos
  await atlas.getByRole('button', { name: 'More Atlas Sharepoint' }).click()
  const detail = page.getByTestId('quick-detail')
  await detail.waitFor()
  await detail.getByLabel('Link description').fill('아틀라스 설계 · 개발 전체 폴더')
  await detail.getByRole('button', { name: '저장' }).click()
  await detail.getByText('저장됨').waitFor()
  await detail.getByLabel('New memo').fill('폴더 구조가 바뀜 (설계 → 개발)')
  await detail.getByRole('button', { name: '추가' }).click()
  await detail.getByText('폴더 구조가 바뀜').waitFor()
  await detail.getByLabel('New memo').fill('지울 메모')
  await detail.getByRole('button', { name: '추가' }).click()
  await detail.getByText('지울 메모').waitFor()
  await detail.getByRole('button', { name: 'Remove memo' }).last().click()
  await detail.getByText('지울 메모').waitFor({ state: 'detached' })
  const history = (await detail.getByTestId('quick-history-item').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim())
  const c3 = report.check({
    name: '… → 링크 수정 · 히스토리(만든 날, 날짜와 함께 쌓이는 메모, 지우기)',
    expected: "설명 저장됨 · 히스토리 ['YYYY-MM-DD hh:mm 만듦 · Demo User', 'YYYY-MM-DD hh:mm Demo User: 폴더 구조가 바뀜 (설계 → 개발)'] (지운 메모 없음)",
    actual: `[${history.join(' | ')}]`,
    how: 'More → Link description → 저장, New memo → 추가 ×2, Remove memo',
    pass: history.length === 2 && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} 만듦 · Demo User$/.test(history[0]) && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2} Demo User: 폴더 구조가 바뀜 \(설계 → 개발\)$/.test(history[1]),
  })
  await report.shot(page, { caption: '… → 링크 상세: 이름 · 설명 · 주소 수정, 히스토리(만든 날 + 메모)', marks: [{ target: detail.getByTestId('quick-history'), n: c3, label: '히스토리' }] })

  // 주소 복사 (2026-12-07): the saved address to the clipboard, the button says 복사됨 for a moment
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE })
  await detail.getByRole('button', { name: '주소 복사' }).click()
  const copiedBtn = detail.getByRole('button', { name: '복사됨' })
  await copiedBtn.waitFor()
  const clip = await page.evaluate(() => navigator.clipboard.readText())
  const cCopy = report.check({
    name: '링크 상세 → 주소 복사: 저장된 주소가 클립보드에, 버튼은 잠깐 "복사됨"',
    expected: "클립보드 'https://example.sharepoint.com/sites/atlas', 버튼 '복사됨'",
    actual: `클립보드 '${clip}', 버튼 '${(await copiedBtn.innerText()).trim()}'`,
    how: '주소 복사 → navigator.clipboard.readText()',
    pass: clip === 'https://example.sharepoint.com/sites/atlas',
  })
  await report.shot(page, { caption: '링크 상세: 링크 열기 옆 주소 복사 (누르면 잠깐 복사됨)', marks: [{ target: copiedBtn, n: cCopy, label: '주소 복사' }] })
  await detail.getByRole('button', { name: '주소 복사' }).waitFor({ timeout: 5000 })
  await page.getByRole('dialog', { name: '링크 상세' }).getByRole('button', { name: '닫기' }).click()
  report.check({ name: '고친 설명이 카드에', expected: "'아틀라스 설계 · 개발 전체 폴더'", actual: (await atlas.innerText()).split('\n').map((t) => t.trim()).filter(Boolean)[1], how: 'quick-card 둘째 줄', pass: (await atlas.innerText()).includes('아틀라스 설계 · 개발 전체 폴더') })

  // 허브에서: a link on a project page → a copy
  await edit((s) => {
    const p = s.projects.find((x) => x.system_key === 'general')
    s.projectLinks.push({ id: 'hub-link-1', project_id: p.id, url: 'https://example.sharepoint.com/sites/general/specs', title: '공통 사양서 폴더', created_by: 'demo-admin', created_at: new Date().toISOString() })
  })
  await page.reload()
  await w.getByRole('button', { name: '허브에서' }).click()
  const hub = page.getByRole('dialog', { name: '프로젝트 허브에서 가져오기' })
  const hubRow = hub.getByTestId('hub-link').filter({ hasText: '공통 사양서 폴더' })
  const hubText = (await hubRow.innerText()).replace(/\s+/g, ' ')
  await hubRow.getByRole('button', { name: '가져오기' }).click()
  await hubRow.getByRole('button', { name: '가져옴' }).waitFor()
  const c5 = report.check({ name: '허브에서: 프로젝트 허브의 링크를 골라 복사', expected: "'공통 사양서 폴더 · (프로젝트 이름)' → 가져오기 → 가져옴", actual: `'${hubText.replace('가져오기', '').trim()}' → ${await hubRow.getByRole('button').innerText()}`, how: '허브에서 → hub-link → 가져오기', pass: hubText.includes('공통 사양서 폴더') && (await hubRow.getByRole('button', { name: '가져옴' }).count()) === 1 })
  await report.shot(page, { caption: '허브에서: 프로젝트 페이지에 추가한 링크를 퀵링크로 가져오기', marks: [{ target: hubRow, n: c5, label: '가져옴' }] })
  await hub.getByRole('button', { name: 'Close' }).click()
  const imported = card('공통 사양서 폴더')
  await imported.getByRole('button', { name: 'More 공통 사양서 폴더' }).click()
  const importedHistory = (await page.getByTestId('quick-history-item').first().innerText()).replace(/\s+/g, ' ')
  await page.getByRole('dialog', { name: '링크 상세' }).getByRole('button', { name: '닫기' }).click()
  report.check({ name: '가져온 카드: 설명은 프로젝트 이름, 히스토리에 "프로젝트 허브에서 가져옴"', expected: "카드 설명 = 그 프로젝트 이름, 히스토리 '… 만듦 · Demo User · 프로젝트 허브에서 가져옴'", actual: `'${(await imported.innerText()).replace(/\s+/g, ' ')}' · '${importedHistory}'`, how: 'quick-card, quick-history 첫 줄', pass: importedHistory.endsWith('프로젝트 허브에서 가져옴') && (await imported.innerText()).includes('일반') })

  // team links: no team yet → a note; with the demo team (설계팀) → shared
  await w.getByRole('tab', { name: /팀 링크/ }).click()
  const noTeam = await w.innerText()
  await page.goto(BASE + '/team/org')
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.getByRole('button', { name: '데모 팀원 만들기' }).waitFor({ state: 'detached' })
  await edit((s) => {
    const now = new Date().toISOString()
    s.quickLinks.push({ id: 'mate-link', user_id: 'demo-team-3', team: '설계팀', title: '설계 체크 시트', description: '팀 공용 체크리스트', url: 'https://example.com/team/check', source_link_id: null, sort_order: 1, created_at: now, updated_at: now })
    s.quickLinks.push({ id: 'other-team', user_id: 'demo-team-2', team: '시험팀', title: '시험팀 일정', description: '', url: 'https://example.com/test/plan', source_link_id: null, sort_order: 1, created_at: now, updated_at: now })
  })
  await page.goto(BASE + '/')
  await w.getByRole('tab', { name: /팀 링크/ }).click()
  await card('설계 체크 시트').waitFor()
  await addLine('팀 회의록 https://example.com/team/minutes 주간 회의록 모음')
  await card('팀 회의록').waitFor()
  const teamTab = (await w.getByRole('tab', { name: /팀 링크/ }).innerText()).replace(/\s+/g, ' ')
  const saved = (await state()).quickLinks.find((l) => l.title === '팀 회의록')
  const c7 = report.check({
    name: '팀 링크: 같은 팀(설계팀) 것만, 팀 탭에서 추가하면 팀 링크',
    expected: "팀이 없을 때 'Org Chart에서 내 팀이 정해지면…' · 설계팀: '설계 체크 시트'(윤도현) + 새 '팀 회의록'(team 설계팀), 시험팀 링크는 안 보임",
    actual: `팀 없음 안내 ${noTeam.includes('Org Chart에서 내 팀이 정해지면')} · 탭 '${teamTab}', 새 링크 team ${saved?.team}, 시험팀 ${await card('시험팀 일정').count()}`,
    how: '팀 링크 탭, 데모 팀원 만들기(데모 사용자 = 설계팀), 한 줄 추가, quick_links.team',
    pass: noTeam.includes('Org Chart에서 내 팀이 정해지면') && teamTab.includes('설계팀') && saved?.team === '설계팀' && (await card('시험팀 일정').count()) === 0,
  })
  await page.locator('[data-widget="quicklinks"]').scrollIntoViewIfNeeded()
  await report.shot(page, { caption: '팀 링크 탭: 같은 Org Chart 팀(설계팀)과 함께 쓰는 링크', marks: [{ target: w, n: c7, label: '팀 링크 · 설계팀' }] })

  // a teammate's link: read-only for an L1, memos allowed; the admin may change it
  await page.goto(BASE + '/')
  await edit((s) => (s.profiles.find((p) => p.id === 'demo-admin').role = 'l1'))
  await page.reload()
  await w.getByRole('tab', { name: /팀 링크/ }).click()
  await card('설계 체크 시트').getByRole('button', { name: 'More 설계 체크 시트' }).click()
  const ro = page.getByTestId('quick-detail')
  const roText = (await ro.innerText()).replace(/\s+/g, ' ')
  await ro.getByLabel('New memo').fill('항목 3번 추가됨')
  await ro.getByRole('button', { name: '추가' }).click()
  await ro.getByText('항목 3번 추가됨').waitFor()
  await ro.getByRole('button', { name: '주소 복사' }).click()
  await ro.getByRole('button', { name: '복사됨' }).waitFor()
  const roClip = await page.evaluate(() => navigator.clipboard.readText())
  const roState = { fields: await ro.getByLabel('Link name').count(), del: await ro.getByRole('button', { name: '삭제' }).count() }
  await page.getByRole('dialog', { name: '링크 상세' }).getByRole('button', { name: '닫기' }).click()
  report.check({
    name: '남이 만든 팀 링크: 읽기 전용(만든 사람 · 관리자만 고침), 메모는 남김',
    expected: "수정 칸 0 · 삭제 0 · '윤도현님이 만든 팀 링크 · 만든 사람과 관리자가 고칩니다' · 메모 추가됨",
    actual: `수정 칸 ${roState.fields} · 삭제 ${roState.del} · 안내 ${roText.includes('윤도현님이 만든 팀 링크')} · 메모 ${(await state()).quickLinkNotes.some((n) => n.body === '항목 3번 추가됨')}`,
    how: '데모 레벨 L1 → 팀 링크 → More 설계 체크 시트',
    pass: roState.fields === 0 && roState.del === 0 && roText.includes('윤도현님이 만든 팀 링크') && (await state()).quickLinkNotes.some((n) => n.body === '항목 3번 추가됨'),
  })
  report.check({ name: '읽기 전용 팀 링크에도 주소 복사', expected: "클립보드 'https://example.com/team/check'", actual: `클립보드 '${roClip}'`, how: '데모 레벨 L1 → 팀 링크 상세 → 주소 복사', pass: roClip === 'https://example.com/team/check' })
  await edit((s) => (s.profiles.find((p) => p.id === 'demo-admin').role = 'admin'))
  await page.reload()
  await w.getByRole('tab', { name: /팀 링크/ }).click()
  await card('설계 체크 시트').getByRole('button', { name: 'More 설계 체크 시트' }).click()
  const adminFields = await page.getByTestId('quick-detail').getByLabel('Link name').count()
  await page.getByRole('dialog', { name: '링크 상세' }).getByRole('button', { name: '닫기' }).click()

  // delete my own link
  await w.getByRole('tab', { name: /내 링크/ }).click()
  await card('example.com').getByRole('button', { name: 'More example.com' }).click()
  await page.getByTestId('quick-detail').getByRole('button', { name: '삭제' }).click()
  await card('example.com').waitFor({ state: 'detached' })
  report.check({ name: '관리자는 팀 링크도 고침 · 내 링크는 … → 삭제', expected: '관리자에게 수정 칸 있음 · example.com 카드 사라짐', actual: `수정 칸 ${adminFields} · example.com ${await card('example.com').count()}개`, how: '데모 레벨 admin, More → 삭제 (확인)', pass: adminFields === 1 && (await card('example.com').count()) === 0 })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('quicklinks: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
