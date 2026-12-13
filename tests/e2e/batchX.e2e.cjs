// 2026-11-28 (0단계 A): test accounts stay but out of sight (admins can show them in Settings), and one
// 30-minute reminder setting (off / 직접 입력 / Doing 카드로 기록) that Daily Kanban → Log Enable shares.
// REPORT=1 writes docs/test-reports/<date>-cleanup/ (see report.cjs).
const { chromium } = require('playwright')
const { openTile } = require('./settingsTile.cjs')
const { createReport } = require('./report.cjs')
const BASE = process.env.BASE || 'http://localhost:4173'
const DAY = '2026-11-27'
const STORE = 'timecrumbs-demo-v1'

const report = createReport({
  id: 'cleanup',
  title: '0단계 A: 테스트 계정 숨기기, 30분 기록 알림 하나로',
  suite: 'tests/e2e/batchX.e2e.cjs',
  request:
    '임시(테스트) 계정은 테스트용으로 있는 게 맞다. 굳이 정리가 필요하면 설정에 "테스트 데이터 보기" 체크박스를 만들어 어드민만 보이게. (정리 목록) 30분 알림과 Log Enable을 설정 하나로.',
  criteria: [
    '테스트 계정(이메일 @teamembedded.test)은 지우지 않고, 일반 직원 화면(조직도·팀원 줄·사람 고르기)에는 보이지 않는다.',
    '관리자만 Settings에 "테스트 데이터 보기"가 있고, 켜면 테스트 계정이 보인다. 관리자가 아니면 켜 둔 값이 있어도 안 보인다.',
    '30분 기록 알림은 설정 하나: 끔 / 직접 입력 / Doing 카드로 기록. Daily Kanban의 Log Enable은 같은 설정(켜면 Doing 카드로 기록, 끄면 끔).',
    '예전에 켜 둔 30분 알림·Log Enable 값은 그대로 이어진다.',
  ],
})

// headless Chromium has no notifications: permission granted when asked
const fakeNotification = () => {
  class FakeNotification {
    static get permission() {
      return localStorage.getItem('__notification_permission') || 'default'
    }
    static async requestPermission() {
      localStorage.setItem('__notification_permission', 'granted')
      return 'granted'
    }
    constructor() {}
    close() {}
  }
  window.Notification = FakeNotification
}

;(async () => {
  const browser = await chromium.launch()
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(fakeNotification)
  const page = await ctx.newPage()
  await page.clock.setFixedTime(new Date(`${DAY}T10:10:00`))
  report.env(`Chromium ${browser.version()}`, `1440×900, 시계 ${DAY} 10:10 고정, 데모 모드(가상 팀원, 그중 윤도현을 테스트 계정으로)`)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const state = (fn, arg) => page.evaluate(([key, f, a]) => new Function('st', 'a', f)(JSON.parse(localStorage.getItem(key)), a), [STORE, `return (${fn})(st, a)`, arg])
  const write = (fn, arg) =>
    page.evaluate(
      ([key, f, a]) => {
        const st = JSON.parse(localStorage.getItem(key))
        new Function('st', 'a', f)(st, a)
        localStorage.setItem(key, JSON.stringify(st))
      },
      [STORE, `(${fn})(st, a)`, arg],
    )
  const orgPeople = async () => {
    await page.goto(BASE + `/timesheets/org?date=${DAY}`)
    await page.getByTestId('org-row').first().waitFor()
    return page.getByTestId('org-row').evaluateAll((els) => els.map((e) => e.dataset.person))
  }
  const teamRow = async () => {
    await page.goto(BASE + `/timesheets/kanban?date=${DAY}`)
    await page.getByTestId('kanban-board').waitFor()
    await page.waitForTimeout(300)
    return page.getByTestId('kanban-team').locator('input[type="checkbox"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
  }

  // the demo team, with 윤도현 as a test account (as the real ones are: …@teamembedded.test, "(테스트)")
  await page.goto(BASE + `/timesheets/org?date=${DAY}`)
  await page.getByRole('button', { name: '데모 팀원 만들기' }).click()
  await page.waitForTimeout(400)
  await write((st) => {
    const p = st.profiles.find((x) => x.name === '윤도현')
    p.email = 'tester.l1@teamembedded.test'
    p.name = '윤도현 (테스트)'
  })

  // ── test accounts ──
  const hidden = { org: await orgPeople(), team: await teamRow() }
  await page.goto(BASE + '/settings')
  await openTile(page, 'testdata')
  const card = page.getByRole('checkbox', { name: 'Show test data' })
  const adminSees = await card.count()
  await card.check()
  await page.waitForTimeout(300)
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '관리자 Settings: 테스트 데이터 보기 (관리자에게만 보이는 체크)', marks: [{ target: card.locator('xpath=ancestor::*[@role="dialog"][1]'), n: 2, label: '관리자만' }] })
  const shown = { org: await orgPeople(), team: await teamRow() }
  const c1 = report.check({
    name: '테스트 계정은 기본으로 숨김, 관리자가 테스트 데이터 보기를 켜면 보임',
    expected: "숨김: 조직도·팀원 줄에 '윤도현 (테스트)' 없음 (다른 팀원 4명은 그대로) / 관리자 Settings에 체크 있음 → 켜면 조직도·팀원 줄에 보임",
    actual: `숨김 조직도 [${hidden.org}] · 팀원 줄 [${hidden.team}] / 체크 ${adminSees}개 → 켠 뒤 조직도 [${shown.org}] · 팀원 줄 [${shown.team}]`,
    how: 'org-row 의 data-person, kanban-team 체크박스 이름, Settings 의 Show test data 체크',
    pass:
      !hidden.org.includes('윤도현 (테스트)') &&
      !hidden.team.includes('윤도현 (테스트)') &&
      hidden.team.length === 4 &&
      adminSees === 1 &&
      shown.org.includes('윤도현 (테스트)') &&
      shown.team.includes('윤도현 (테스트)'),
  })
  await page.goto(BASE + `/timesheets/org?date=${DAY}`)
  await page.getByTestId('org-row').first().waitFor()
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: '테스트 데이터 보기를 켠 관리자의 조직도: 윤도현 (테스트) 표시', marks: [{ target: page.locator('[data-testid="org-row"][data-person="윤도현 (테스트)"]'), n: c1, label: '테스트 계정' }] })

  // not an admin: no switch, never shown (even with the saved value on)
  await page.goto(BASE + '/settings')
  await page.getByLabel('Demo role').selectOption('l3')
  await page.waitForTimeout(300)
  const l3 = { card: await page.getByRole('checkbox', { name: 'Show test data' }).count(), saved: await state((st) => st.profiles[0].preferences.showTestData) }
  await write((st) => {
    // as an L3, the demo user reads the people below (the test account reports to them)
    st.profiles.find((x) => x.name === '윤도현 (테스트)').manager_id = st.profiles[0].id
  })
  l3.team = await teamRow()
  await page.goto(BASE + '/settings')
  await page.getByLabel('Demo role').selectOption('admin')
  await page.waitForTimeout(300)
  report.check({
    name: '관리자가 아니면 체크도 없고, 켜 둔 값이 있어도 테스트 계정은 안 보임',
    expected: "L3: Settings에 테스트 데이터 보기 없음, 저장된 값은 true여도 팀원 줄에 '윤도현 (테스트)' 없음",
    actual: `체크 ${l3.card}개, 저장된 값 ${l3.saved}, 팀원 줄 [${l3.team}]`,
    how: 'Demo role l3 로 바꾼 뒤 Show test data 수, preferences.showTestData, kanban-team 체크박스 이름',
    pass: l3.card === 0 && l3.saved === true && !l3.team.includes('윤도현 (테스트)'),
  })

  // ── one 30-minute reminder setting ──
  await page.goto(BASE + '/settings')
  await openTile(page, 'notifications')
  const reminders = page.getByRole('checkbox', { name: '30-minute reminders' })
  const style = page.getByLabel('Reminder style')
  const before = { on: await reminders.isChecked(), style: await style.count() }
  await reminders.check()
  await page.waitForTimeout(300)
  const onInput = { style: await style.inputValue(), saved: await state((st) => st.profiles[0].preferences.reminder) }
  await style.selectOption('doing')
  await page.waitForTimeout(300)
  await page.mouse.move(700, 10)
  await report.shot(page, { caption: 'Settings → 알림: 30분마다 기록 알림 하나, 방식은 직접 입력 / Doing 카드로 기록', marks: [{ target: reminders.locator('xpath=ancestor::*[@role="dialog"][1]'), n: 3, label: '설정 하나' }] })
  await page.goto(BASE + `/timesheets/kanban?date=${DAY}`)
  const logEnable = page.getByRole('checkbox', { name: 'Log Enable' })
  await logEnable.waitFor()
  const kanbanOn = await logEnable.isChecked()
  await logEnable.uncheck()
  await page.waitForTimeout(300)
  await page.goto(BASE + '/settings')
  await openTile(page, 'notifications')
  const afterOff = { on: await reminders.isChecked(), saved: await state((st) => st.profiles[0].preferences.reminder) }
  report.check({
    name: '30분 기록 알림은 설정 하나: 끔 / 직접 입력 / Doing 카드로 기록, Log Enable은 같은 설정',
    expected: "처음 꺼짐(방식 선택 없음) → 켜면 '직접 입력' → 'Doing 카드로 기록'으로 바꾸면 Daily Kanban의 Log Enable 켜짐 → Log Enable을 끄면 Settings도 꺼짐",
    actual: `처음 ${before.on ? '켜짐' : '꺼짐'}(방식 ${before.style}개) → 켠 뒤 '${onInput.style}'(저장 ${onInput.saved}) → Log Enable ${kanbanOn ? '켜짐' : '꺼짐'} → 끈 뒤 Settings ${afterOff.on ? '켜짐' : '꺼짐'}(저장 ${afterOff.saved})`,
    how: '30-minute reminders / Reminder style / Log Enable, 저장된 preferences.reminder',
    pass: !before.on && before.style === 0 && onInput.style === 'input' && onInput.saved === 'input' && kanbanOn && !afterOff.on && afterOff.saved === 'off',
  })

  // what people had switched on before keeps working
  const legacy = async (prefs) => {
    await write((st, p) => {
      const me = st.profiles[0]
      me.preferences = { ...me.preferences, ...p }
      delete me.preferences.reminder
    }, prefs)
    await page.goto(BASE + '/settings')
    await openTile(page, 'notifications')
    const on = await reminders.isChecked()
    const s = on ? await style.inputValue() : ''
    await page.goto(BASE + `/timesheets/kanban?date=${DAY}`)
    await logEnable.waitFor()
    return `${on ? s : 'off'}/LogEnable ${(await logEnable.isChecked()) ? 'on' : 'off'}`
  }
  const oldInput = await legacy({ notifications: true, kanbanLog: false })
  const oldDoing = await legacy({ notifications: false, kanbanLog: true })
  report.check({
    name: '예전에 켜 둔 값은 그대로 이어짐',
    expected: "예전 30분 알림만 켬 → 직접 입력, Log Enable 꺼짐 / 예전 Log Enable 켬 → Doing 카드로 기록, Log Enable 켜짐",
    actual: `30분 알림만 → ${oldInput} / Log Enable → ${oldDoing}`,
    how: 'reminder 없이 notifications·kanbanLog 만 저장한 뒤 Settings 와 Daily Kanban',
    pass: oldInput === 'input/LogEnable off' && oldDoing === 'doing/LogEnable on',
  })

  report.check({ name: '페이지 오류 없음', expected: '0건', actual: `${errors.length}건${errors.length ? ': ' + errors.join(' | ') : ''}`, how: 'pageerror 수 === 0', pass: errors.length === 0 })
  report.save()
  await browser.close()
  console.log('batchX: all checks passed')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
