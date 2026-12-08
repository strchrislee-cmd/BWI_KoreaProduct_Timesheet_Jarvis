// 2026-12-08: Home 업무 기록 gets a 4th tab 완료 — done cards (Done · DoneCheck) are only there, the latest done
// first, and 이번 주 · 이번 달 · 전체 list the open ones; Repeat cards are in no tab. Hold is shown as Paused
// (the stored value stays 'wait'). Demo mode, made-up names. REPORT=1 writes docs/test-reports/<date>-worklog-done/.
const { chromium } = require('playwright')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-12-08'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'worklog-done',
  title: 'Home 업무 기록: 완료 탭 · Repeat 빼기 · Hold → Paused',
  suite: 'tests/e2e/worklogdone.e2e.cjs',
  request:
    'Doing 으로 현재 진행중이다가, 다른 업무로 치환되서 잠시 뒤로 밀린 업무를 Hold 라고 표현하고 있는데 표현을 바꿀 수 있는게 뭐가 있을까요? 두번째로, 홈판에 업무기록중에 이번주/이번달/전체/완료 형태로 완료된건 따로 완료로 빼주세요. 그리고 해당 업무 기록에는 Repeat 은 넣지 말아주세요. (결정) Hold → Paused.',
  criteria: [
    '업무 기록 탭이 이번 주 · 이번 달 · 전체 · 완료 네 개.',
    '이번 주 · 이번 달 · 전체에는 아직 안 끝난 카드만(걸린 날수 많은 순, n일째).',
    '완료에는 Done · DoneCheck 카드만, 최근에 끝낸 카드가 위(걸린 날수 순이 아님), "n일 걸림".',
    'Repeat 카드(위클리 회의)는 이번 주에 기록이 있어도 어느 탭에도 없음.',
    'Hold로 보이던 이름이 Paused: 업무 기록 상태 칩, Daily Kanban 칸 이름. 휴대폰 화면에서 가로로 넘치지 않음.',
  ],
})

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  report.env(`Chromium ${browser.version()}`, `1440×1000 · 390×844, 시계 ${DAY} 10:20 고정, 데모 모드(가상 업무 이름)`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORE)
  const patch = (src, arg) =>
    page.evaluate(
      ([key, code, a]) => {
        const s = JSON.parse(localStorage.getItem(key))
        new Function('s', 'a', code)(s, a)
        localStorage.setItem(key, JSON.stringify(s))
      },
      [STORE, src, arg],
    )
  /** the rows of 업무 기록: title, the right-hand text (n일째 / n일 걸림) and the status chip */
  const records = () =>
    page.getByTestId('work-record').evaluateAll((els) =>
      els.map((li) => ({ title: li.dataset.title, text: li.innerText.replace(/\s+/g, ' ').trim() })),
    )
  const show = (list) => list.map((r) => r.text.split(' ').slice(0, 3).join(' ')).join(' / ')
  const tab = (name) => page.getByRole('group', { name: 'Work period' }).getByRole('button', { name, exact: true })
  const pick = async (name) => {
    await tab(name).click()
    await page.waitForFunction((n) => document.querySelector('[aria-label="Work period"] [aria-pressed="true"]')?.textContent === n, name)
    await page.getByTestId('work-record').first().or(page.locator('[data-widget="worklog"] p.text-muted')).first().waitFor()
    await page.waitForTimeout(300)
    return records()
  }

  await page.clock.setFixedTime(new Date(`${DAY}T10:20:00`))
  await page.goto(BASE + `/timesheets?date=${DAY}`)
  await page.waitForTimeout(400)
  const s0 = await state()
  const meeting = s0.projects.find((p) => p.system_key === 'meeting')
  const general = s0.projects.find((p) => p.system_key === 'general')
  const card = (id, p) => ({ id, user_id: 'demo-admin', label: '', work_type_id: null, sort_order: 1, updated_at: `${DAY}T00:00:00.000Z`, done_at: null, task_no: null, ...p })
  const slot = (work_date, slot_index, group_project_id, description) => ({ user_id: 'demo-admin', work_date, slot_index, kind: 'work', group_project_id, label: '', description, details: '', focus: null, work_type_id: null })
  // two open cards (Doing · Paused), two done ones (the one done later took fewer days), a Repeat card logged this week
  await patch(
    `s.kanbanCards = s.kanbanCards.filter((c) => c.user_id !== 'demo-admin')
    s.kanbanCards.push(...a.cards)
    s.slots = s.slots.filter((x) => x.user_id !== 'demo-admin')
    s.slots.push(...a.slots)
    const me = s.profiles.find((x) => x.id === 'demo-admin')
    me.preferences.home = [{ type: 'worklog', w: 2, h: 2 }]
    delete me.preferences.homeKnown`,
    {
      cards: [
        card('wd-a', { group_project_id: meeting.id, description: '설계 검토', status: 'doing', created_at: '2026-11-20T00:00:00.000Z' }),
        card('wd-b', { group_project_id: general.id, description: '도면 정리', status: 'wait', created_at: '2026-12-07T00:00:00.000Z' }),
        card('wd-c', { group_project_id: general.id, description: '시험 보고서', status: 'done', created_at: '2026-12-01T00:00:00.000Z', done_at: '2026-12-07T09:00:00.000Z' }),
        card('wd-d', { group_project_id: general.id, description: '견적서 정리', status: 'donecheck', created_at: '2026-11-03T00:00:00.000Z', done_at: '2026-11-28T09:00:00.000Z' }),
        card('wd-r', { group_project_id: meeting.id, description: '위클리 회의', status: 'repeat', repeat: true, created_at: '2026-11-01T00:00:00.000Z' }),
      ],
      slots: [
        slot('2026-12-07', 18, meeting.id, '위클리 회의'),
        slot('2026-12-07', 19, general.id, '도면 정리'),
        slot('2026-12-07', 20, general.id, '시험 보고서'),
        slot('2026-12-08', 17, general.id, '도면 정리'), // on today's board too (a card shows on the day it is logged)
        slot('2026-12-08', 18, meeting.id, '설계 검토'),
        slot('2026-12-08', 19, meeting.id, '설계 검토'),
      ],
    },
  )

  // ── 1. Home: four tabs; this week has the open cards only, Paused as the chip ──
  await page.goto(BASE + '/')
  await page.getByTestId('work-record').first().waitFor()
  await page.waitForTimeout(600)
  const tabs = await page.getByRole('group', { name: 'Work period' }).getByRole('button').allInnerTexts()
  const week = await records()
  const c1 = report.check({
    name: '탭 네 개, 이번 주는 안 끝난 카드만 (Doing · Paused), Repeat 없음',
    expected: "탭 [이번 주, 이번 달, 전체, 완료] · 이번 주 [설계 검토 19일째 Doing, 도면 정리 2일째 Paused], 걸림 · 위클리 회의 없음",
    actual: `탭 [${tabs.join(', ')}] · 이번 주 [${week.map((r) => r.text).join(' / ')}]`,
    how: 'Work period 버튼 글자, work-record 순서 · 글자(상태 칩 포함)',
    pass:
      tabs.join('|') === '이번 주|이번 달|전체|완료' &&
      week.map((r) => r.title).join() === '설계 검토,도면 정리' &&
      week[0].text.includes('19일째') && week[0].text.includes('Doing') &&
      week[1].text.includes('2일째') && week[1].text.includes('Paused') && !week[1].text.includes('Hold') &&
      !week.some((r) => r.text.includes('걸림') || r.title === '위클리 회의'),
  })
  await page.mouse.move(5, 5)
  await report.shot(page, {
    caption: '업무 기록 이번 주: 안 끝난 카드만, 도면 정리의 상태는 Paused',
    marks: [
      { target: page.getByRole('group', { name: 'Work period' }), n: c1, label: '탭 4개' },
      { target: page.locator('[data-testid="work-record"][data-title="도면 정리"]'), n: c1, label: 'Paused' },
    ],
  })

  // ── 2. 이번 달 · 전체: still no done card, no Repeat ──
  const month = await pick('이번 달')
  const all = await pick('전체')
  const c2 = report.check({
    name: '이번 달 · 전체: 끝난 카드도 Repeat도 없음',
    expected: '이번 달 · 전체 모두 [설계 검토, 도면 정리] (시험 보고서 · 견적서 정리 · 위클리 회의 없음)',
    actual: `이번 달 [${show(month)}] · 전체 [${show(all)}]`,
    how: 'Work period → 이번 달 · 전체, work-record data-title',
    pass: [month, all].every((list) => list.map((r) => r.title).join() === '설계 검토,도면 정리'),
  })

  // ── 3. 완료: done and DoneCheck, the latest done first ──
  const done = await pick('완료')
  const c3 = report.check({
    name: '완료: Done · DoneCheck 카드만, 최근에 끝낸 순, n일 걸림',
    expected: "[시험 보고서 7일 걸림 Done (12/07 끝), 견적서 정리 26일 걸림 DoneCheck (11/28 끝)] — 걸린 날수 순이면 견적서 정리가 위",
    actual: `[${done.map((r) => r.text).join(' / ')}]`,
    how: 'Work period → 완료, work-record 순서 · 글자',
    pass:
      done.map((r) => r.title).join() === '시험 보고서,견적서 정리' &&
      done[0].text.includes('7일 걸림') && done[0].text.includes('Done') &&
      done[1].text.includes('26일 걸림') && done[1].text.includes('DoneCheck') &&
      !done.some((r) => r.title === '위클리 회의'),
  })
  await page.mouse.move(5, 5)
  await report.shot(page, {
    caption: '업무 기록 완료: 끝난 카드만, 최근에 끝낸 시험 보고서가 위',
    marks: [
      { target: tab('완료'), n: c3, label: '완료' },
      { target: page.locator('[data-testid="work-record"][data-title="시험 보고서"]'), n: c3, label: '최근에 끝냄' },
    ],
  })

  // ── 4. Daily Kanban: the column is named Paused, the stored value stays wait ──
  await page.goto(BASE + `/timesheets/kanban?date=${DAY}`)
  await page.getByTestId('kanban-board').waitFor()
  await page.locator('[data-column="doing"] [data-testid="kanban-card"]').first().waitFor()
  // 1일 with the day's earlier cards too (도면 정리 was Doing at 08:30, then 설계 검토)
  await page.getByRole('switch', { name: 'Show earlier cards' }).click()
  await page.locator('[data-column="wait"] [data-testid="kanban-card"]').first().waitFor()
  await page.waitForTimeout(300)
  const head = await page.locator('[data-column="wait"] h3').first().innerText()
  const inPaused = await page.locator('[data-column="wait"] [data-testid="kanban-card"]').evaluateAll((els) => els.map((e) => e.dataset.title))
  const stored = (await state()).kanbanCards.find((c) => c.id === 'wd-b')?.status
  const c4 = report.check({
    name: 'Daily Kanban: Hold 칸 이름이 Paused (저장 값은 wait 그대로)',
    expected: "칸 이름 'Paused', 그 칸에 도면 정리, 저장소 status 'wait'",
    actual: `칸 이름 '${head}', 카드 [${inPaused.join(', ')}], 저장소 '${stored}'`,
    how: '[data-column=wait] h3 글자, kanban-card data-title, localStorage kanbanCards',
    pass: head === 'Paused' && inPaused.includes('도면 정리') && stored === 'wait',
  })
  await report.shot(page, { caption: 'Daily Kanban: Paused 칸', marks: [{ target: page.locator('[data-column="wait"] h3').first(), n: c4, label: 'Paused' }] })

  // ── 5. phone: four tabs fit ──
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(BASE + '/')
  await page.getByTestId('work-record').first().waitFor()
  await page.waitForTimeout(500)
  const phone = await page.evaluate(() => {
    const g = document.querySelector('[aria-label="Work period"]').getBoundingClientRect()
    const w = document.querySelector('[data-widget="worklog"]').getBoundingClientRect()
    return { over: document.documentElement.scrollWidth - innerWidth, inside: g.left >= w.left && g.right <= w.right + 0.5 }
  })
  const c5 = report.check({
    name: '휴대폰(390px): 가로 넘침 없음, 탭 네 개가 위젯 안',
    expected: '넘침 0px, 탭 묶음이 위젯 안',
    actual: `넘침 ${phone.over}px, 위젯 안 ${phone.inside}`,
    how: 'scrollWidth − innerWidth, Work period 위치 ⊂ worklog 위젯',
    pass: phone.over <= 0 && phone.inside,
  })
  await page.locator('[data-widget="worklog"]').scrollIntoViewIfNeeded()
  await report.shot(page, { caption: '휴대폰: 업무 기록 탭 네 개', marks: [{ target: page.getByRole('group', { name: 'Work period' }), n: c5, label: '탭' }] })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('worklogdone: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
