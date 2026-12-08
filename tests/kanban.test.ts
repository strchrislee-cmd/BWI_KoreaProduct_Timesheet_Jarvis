import { describe, expect, it } from 'vitest'
import { boardColumns, cardHistory, cardKey, collapseCards, dayBoard, dayCount, doingSince, draftCandidates, isRepeat, lastLoggedEnd, offDoing, pastTaskNames, periodActivity, planKanbanSync, repeatAfter, replayDay, showsRepeatMark, taskKey, teamBlocks, nextSortOrder, type KanbanCard, type KanbanMove } from '../src/domain/kanban'
import { personColor, personColorKey } from '../src/pages/timesheets/colors'
import { readPrefs } from '../src/data/preferences'
import type { TimeSlot } from '../src/domain/types'

const slot = (i: number, p: Partial<TimeSlot>): TimeSlot =>
  ({ user_id: 'u', work_date: '2026-11-26', slot_index: i, kind: 'work', group_project_id: null, label: '', description: '', details: '', focus: null, work_type_id: null, ...p }) as TimeSlot
const card = (id: string, status: KanbanCard['status'], p: Partial<KanbanCard>): KanbanCard => ({
  id,
  user_id: 'u',
  group_project_id: null,
  label: '',
  work_type_id: null,
  description: '',
  status,
  sort_order: 1,
  created_at: '',
  updated_at: '',
  done_at: null,
  ...p,
})

describe('Task suggestions in the Daily Log (2026-12-01)', () => {
  const cards = [
    card('a', 'wait', { group_project_id: 'p', work_type_id: 't', description: '주간 보고 준비', updated_at: '2026-11-30T09:00:00Z' }),
    card('b', 'done', { group_project_id: 'p', work_type_id: 't', description: '고객 회의 준비', updated_at: '2026-12-01T09:00:00Z' }),
    card('c', 'wait', { group_project_id: 'p', work_type_id: 'other', description: '다른 Type 준비' }),
    card('d', 'wait', { group_project_id: 'q', work_type_id: 't', description: '다른 프로젝트 준비' }),
    card('e', 'wait', { group_project_id: 'p', work_type_id: 't', description: '', updated_at: '2026-12-01T10:00:00Z' }),
    card('f', 'wait', { group_project_id: 'p', work_type_id: 't', description: '지운 카드 준비', deleted_at: '2026-12-01T08:00:00Z' }),
  ]
  it('my earlier Tasks of the same Project · Type, the latest first; not empty, not deleted', () => {
    expect(pastTaskNames(cards, { group_project_id: 'p', label: '', work_type_id: 't' }, '')).toEqual(['고객 회의 준비', '주간 보고 준비'])
  })
  it('what is typed narrows them (any part, any case); unmapped project text counts as the project', () => {
    expect(pastTaskNames(cards, { group_project_id: 'p', label: '', work_type_id: 't' }, '주간')).toEqual(['주간 보고 준비'])
    const typed = [card('u', 'wait', { label: '사내 교육', description: 'Safety Day' })]
    expect(pastTaskNames(typed, { group_project_id: null, label: ' 사내 교육 ', work_type_id: null }, 'safety')).toEqual(['Safety Day'])
  })
})

describe('카드 삭제 (0030): a deleted card keeps its task', () => {
  it("logging a deleted card's task again makes no new card and moves nothing; the card that was Doing waits", () => {
    const gone = card('gone', 'wait', { group_project_id: 'p', description: '잘못 만든 카드', deleted_at: '2026-12-01T07:00:00Z' })
    const doing = card('doing', 'doing', { group_project_id: 'p', description: '설계' })
    const plan = planKanbanSync([gone, doing], [slot(20, { group_project_id: 'p', description: '잘못 만든 카드' })], 20)
    expect(plan.create).toEqual([])
    expect(plan.moves).toEqual([{ id: 'doing', to: 'wait' }])
  })

  it('a deleted card is never taken for a draft', () => {
    const now = new Date('2026-12-01T10:12:00')
    const at = new Date('2026-12-01T10:10:00').toISOString()
    const moves: KanbanMove[] = [{ id: 1, card_id: 'gone', user_id: 'u', from_status: null, to_status: 'wait', reason: 'log', moved_at: at }]
    expect(draftCandidates([card('gone', 'wait', { group_project_id: 'p', created_at: at, deleted_at: at })], moves, [], now)).toEqual([])
  })
})

describe('drafts: cards made while a row was being written (2026-12-01)', () => {
  const at = (hm: string) => new Date(`2026-12-01T${hm}:00`).toISOString()
  const task = (p: Partial<KanbanCard>) => ({ group_project_id: 'p', label: '', work_type_id: null, description: '', ...p })

  it('Project, then Type, then Task: the first card takes over each step and keeps its Task ID', () => {
    // 1) Project chosen: a card for Project · (no Type) · (no Task)
    const one = planKanbanSync([], [slot(19, { group_project_id: 'p' })], 20)
    expect(one.create).toEqual([{ task: task({}), status: 'doing' }])
    // 2) Type chosen: that card (a draft now) becomes Project · Type — no second card
    const d1 = card('d1', 'doing', { ...task({}), created_at: at('10:10'), task_no: 1 })
    const two = planKanbanSync([d1], [slot(19, { group_project_id: 'p', work_type_id: 't' })], 20, [], ['d1'])
    expect(two.create).toEqual([])
    expect(two.retarget).toEqual([{ id: 'd1', task: task({ work_type_id: 't' }), status: 'doing' }])
    expect(two.remove).toEqual([])
    expect(two.moves).toEqual([])
    // 3) Task written: the same card again
    const three = planKanbanSync([{ ...d1, work_type_id: 't' }], [slot(19, { group_project_id: 'p', work_type_id: 't', description: '주간 회의' })], 20, [], ['d1'])
    expect(three.retarget).toEqual([{ id: 'd1', task: task({ work_type_id: 't', description: '주간 회의' }), status: 'doing' }])
    expect(three.create).toEqual([])
  })

  it('a draft of another project is removed (the Task ID belongs to its project); the oldest of two drafts is the one kept', () => {
    const other = planKanbanSync([card('q1', 'doing', { ...task({ group_project_id: 'q' }), created_at: at('10:10') })], [slot(19, { group_project_id: 'p' })], 20, [], ['q1'])
    expect(other.create).toEqual([{ task: task({}), status: 'doing' }])
    expect(other.remove).toEqual(['q1'])
    const two = [card('late', 'wait', { ...task({ work_type_id: 't' }), created_at: at('10:11'), task_no: 2 }), card('early', 'doing', { ...task({}), created_at: at('10:10'), task_no: 1 })]
    const plan = planKanbanSync(two, [slot(19, { group_project_id: 'p', work_type_id: 't', description: '도면' })], 20, [], ['late', 'early'])
    expect(plan.retarget.map((r) => r.id)).toEqual(['early'])
    expect(plan.remove).toEqual(['late'])
  })

  it('a draft that becomes a task of an earlier half hour waits; the card of the task now stays Doing', () => {
    const now = card('n', 'doing', { description: '지금 일' })
    const d = card('d', 'doing', { ...task({}), created_at: at('10:10') })
    const plan = planKanbanSync([now, d], [slot(18, { group_project_id: 'p', description: '앞의 일' }), slot(20, { description: '지금 일' })], 20, [], ['d'])
    expect(plan.retarget).toEqual([{ id: 'd', task: task({ description: '앞의 일' }), status: 'wait' }])
    expect(plan.moves).toEqual([])
  })

  it('candidates: made by the Daily Log today, never moved or made by hand, not in the day', () => {
    const now = new Date('2026-12-01T10:12:00')
    const move = (card_id: string, from: KanbanCard['status'] | null, reason: 'log' | 'manual'): KanbanMove => ({ id: 1, card_id, user_id: 'u', from_status: from, to_status: 'wait', reason, moved_at: at('10:10') })
    const cards = [
      card('draft', 'wait', { ...task({}), created_at: at('10:10') }),
      card('yesterday', 'wait', { ...task({ description: '어제' }), created_at: new Date('2026-11-30T17:00:00').toISOString() }),
      card('byHand', 'backlog', { ...task({ description: '손으로' }), created_at: at('10:10') }),
      card('moved', 'done', { ...task({ description: '옮김' }), created_at: at('10:10') }),
      card('logged', 'doing', { ...task({ description: '오늘 줄' }), created_at: at('10:10') }),
    ]
    const moves = [move('draft', null, 'log'), move('byHand', null, 'manual'), move('moved', null, 'log'), move('moved', 'wait', 'manual'), move('logged', null, 'log')]
    const day = [slot(20, { group_project_id: 'p', description: '오늘 줄' })]
    expect(draftCandidates(cards, moves, day, now).map((c) => c.id)).toEqual(['draft'])
  })
})

describe('Daily Kanban from the Daily Log', () => {
  it('one card per Project · Type · Task (unmapped text counts, mapped projects ignore the typed text)', () => {
    expect(taskKey({ group_project_id: 'p1', label: '아무 별칭', work_type_id: 't', description: ' 도면 ' })).toBe(taskKey({ group_project_id: 'p1', label: '', work_type_id: 't', description: '도면' }))
    expect(taskKey({ group_project_id: null, label: '품질', work_type_id: null, description: 'A' })).not.toBe(taskKey({ group_project_id: null, label: '설계', work_type_id: null, description: 'A' }))
    expect(taskKey({ group_project_id: 'p1', label: '', work_type_id: 't1', description: 'A' })).not.toBe(taskKey({ group_project_id: 'p1', label: '', work_type_id: 't2', description: 'A' }))
  })

  it('the latest half hour that has started is Doing; the Doing before it goes to Wait', () => {
    const cards = [card('old', 'doing', { label: '회의', description: '주간 회의' }), card('b', 'todo', { label: '설계', description: '도면 검토' })]
    const day = [slot(18, { label: '회의', description: '주간 회의' }), slot(19, { label: '설계', description: '도면 검토' }), slot(30, { label: '품질', description: '나중 일' })]
    const plan = planKanbanSync(cards, day, 20) // now = 10:00, 15:00 has not started
    expect(plan.moves).toEqual([
      { id: 'b', to: 'doing' },
      { id: 'old', to: 'wait' },
    ])
    // a new task seen in the log gets a card in Wait (it is not the one being done now)
    expect(plan.create).toEqual([{ task: { group_project_id: null, label: '품질', work_type_id: null, description: '나중 일' }, status: 'wait' }])
  })

  it('a new task logged now gets its card straight in Doing', () => {
    const plan = planKanbanSync([card('old', 'doing', { description: 'A' })], [slot(20, { label: '품질', description: 'B' })], 20)
    expect(plan.create).toEqual([{ task: { group_project_id: null, label: '품질', work_type_id: null, description: 'B' }, status: 'doing' }])
    expect(plan.moves).toEqual([{ id: 'old', to: 'wait' }])
  })

  it('nothing moves when the task now is already Doing; a finished task logged again comes back to Doing', () => {
    expect(planKanbanSync([card('a', 'doing', { description: 'A' }), card('x', 'doing', { description: 'X' })], [slot(20, { description: 'A' })], 21).moves).toEqual([])
    expect(planKanbanSync([card('a', 'done', { description: 'A' })], [slot(20, { description: 'A' })], 21).moves).toEqual([{ id: 'a', to: 'doing' }])
  })

  it('another day only adds cards; lunch, breaks and empty rows are not tasks', () => {
    const plan = planKanbanSync([card('old', 'doing', { description: 'A' })], [slot(20, { description: 'B' }), slot(24, { kind: 'nonwork', label: '점심' }), slot(25, {})], null)
    expect(plan.moves).toEqual([])
    expect(plan.create.map((c) => [c.task.description, c.status])).toEqual([['B', 'wait']])
  })

  it('a board with teammates: the owner first, then the people in check order, each by place; filters apply', () => {
    const mine = { ...card('m2', 'wait', { sort_order: 2 }), user_id: 'me' }
    const mine1 = { ...card('m1', 'wait', { sort_order: 1 }), user_id: 'me' }
    const jia = { ...card('j1', 'wait', { sort_order: 1 }), user_id: 'jia' }
    const dh = { ...card('d1', 'wait', { sort_order: 1 }), user_id: 'dh' }
    const done = { ...card('d2', 'done', { sort_order: 1 }), user_id: 'dh' }
    const cols = boardColumns([jia, mine, dh, mine1, done], ['me', 'dh', 'jia'])
    expect(cols.get('wait')!.map((c) => c.id)).toEqual(['m1', 'm2', 'd1', 'j1'])
    expect(cols.get('done')!.map((c) => c.id)).toEqual(['d2'])
    expect(boardColumns([jia, mine, dh], ['me', 'dh', 'jia'], (c) => c.user_id === 'jia').get('wait')!.map((c) => c.id)).toEqual(['j1'])
  })

  it('a person keeps the colour you gave them; otherwise a named colour from their id (never gray)', () => {
    const prefs = readPrefs({ categoryColors: { [personColorKey('jia')]: '#123456' } })
    expect(personColor('jia', prefs)).toBe('#123456')
    expect(personColor('dh', prefs)).toBe(personColor('dh', readPrefs({})))
    expect(personColor('dh', prefs)).not.toBe('#787774')
    // by Org Chart place: neighbours get different colours, gray is never a default
    const order = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
    expect(new Set(order.map((id) => personColor(id, prefs, order))).size).toBe(8)
    expect(order.map((id) => personColor(id, prefs, order))).not.toContain('#787774')
    expect(readPrefs({ kanbanTeam: ['a', 'a', 1, 'b'] }).kanbanTeam).toEqual(['a', 'b'])
    expect(readPrefs({}).kanbanTeam).toEqual([])
  })

  it('replaying a day: Doing follows the Daily Log half hour by half hour; moves by hand count when made', () => {
    const day = new Date('2026-11-27T00:00:00')
    const at = (hhmm: string) => new Date(day.getTime() + (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))) * 60_000).toISOString()
    const move = (card_id: string, from: KanbanCard['status'] | null, to: KanbanCard['status'], reason: 'log' | 'manual', time: string): KanbanMove => ({ id: 1, card_id, user_id: 'u', from_status: from, to_status: to, reason, moved_at: at(time) })
    const cards = [
      card('old', 'wait', { label: '회의', description: '지난주 회의' }),
      card('B', 'doing', { label: '설계', description: '도면' }),
      card('C', 'done', { label: '품질', description: '8D' }),
      card('D', 'backlog', { description: '다음 할 일' }),
      card('Y', 'doing', { description: '어제 하던 일' }),
      card('N', 'backlog', { description: '오늘 만든 할 일' }),
    ]
    const moves = [move('B', 'wait', 'doing', 'log', '09:05'), move('C', 'wait', 'done', 'manual', '15:10'), move('N', null, 'backlog', 'manual', '10:05')]
    const daySlots = [
      slot(18, { label: '설계', description: '도면' }),
      slot(19, { label: '설계', description: '도면' }),
      slot(20, { label: '품질', description: '8D' }),
      slot(24, { kind: 'nonwork', label: '점심' }),
      slot(26, { label: '설계', description: '도면' }),
      slot(28, { label: '지원', description: '지운 카드' }),
    ]
    const r = replayDay(cards, moves, daySlots, day, 'u')
    const statusAt = (i: number, id: string) => r.at[i].find((x) => x.card.id === id)?.status
    expect([statusAt(17, 'B'), statusAt(18, 'B'), statusAt(18, 'C')]).toEqual(['wait', 'doing', 'wait']) // the day starts before B's first move
    expect(statusAt(0, 'Y')).toBe('wait') // left Doing from yesterday: the day starts with nothing in Doing
    expect(r.at[18].find((x) => x.card.id === 'B')?.moved).toBe(true)
    expect(r.at[19].find((x) => x.card.id === 'B')?.moved).toBe(false)
    expect([statusAt(20, 'C'), statusAt(20, 'B'), statusAt(24, 'C')]).toEqual(['doing', 'wait', 'doing']) // lunch keeps Doing
    expect([statusAt(26, 'B'), statusAt(26, 'C')]).toEqual(['doing', 'wait'])
    expect(statusAt(30, 'C')).toBe('done') // moved to Done by hand at 15:10
    const gone = r.at[28].find((x) => x.card.id.startsWith('day:'))
    expect([gone?.card.description, gone?.status]).toEqual(['지운 카드', 'doing']) // its card was deleted, the day still shows it
    expect([...r.since]).toEqual([['B', 18], ['C', 20], ['N', 20], [gone!.card.id, 28]])
    // the day's board: the Doing card and what changed in that half hour; never another day's card
    const ids = (xs: { card: { id: string } }[]) => xs.map((x) => x.card.id)
    expect(ids(dayBoard(r, 18, false))).toEqual(['B'])
    expect(ids(dayBoard(r, 20, false))).toEqual(['B', 'C', 'N']) // Doing switched to C (B waits), N made by hand
    expect(ids(dayBoard(r, 21, false))).toEqual(['C'])
    expect(ids(dayBoard(r, 21, true))).toEqual(['B', 'C', 'N']) // 지난 카드도 보기: the day's cards so far
    expect(ids(dayBoard(r, 21, false, 20))).toEqual(['B', 'C', 'N']) // live board: changes since the last logged half hour
    expect(ids(dayBoard(r, 30, false))).toEqual(['C', gone!.card.id]) // C moved to Done by hand at 15:10
    expect(ids(dayBoard(r, 47, true))).toEqual(['B', 'C', 'N', gone!.card.id]) // not last week's, nor yesterday's, nor an old Backlog card
    expect(dayBoard(undefined, 20, true)).toEqual([])
  })

  it('the board: one card per Project · Type · Task (2026-12-08); only the same task makes one card', () => {
    expect(cardKey({ group_project_id: 'p1', label: '별칭', work_type_id: 't1', description: '도면' })).toBe(cardKey({ group_project_id: 'p1', label: '', work_type_id: 't1', description: '도면' }))
    expect(cardKey({ group_project_id: null, label: '품질', work_type_id: null, description: '' })).not.toBe(cardKey({ group_project_id: null, label: '설계', work_type_id: null, description: '' }))
    // the same Project · Type with another Task is another card (before 2026-12-08 they were one)
    expect(cardKey({ group_project_id: 'p1', label: '', work_type_id: 't1', description: '도면' })).not.toBe(cardKey({ group_project_id: 'p1', label: '', work_type_id: 't1', description: '3D' }))
    const rows = [
      card('a', 'wait', { group_project_id: 'p1', work_type_id: 't1', description: '도면', updated_at: '2026-11-27T10:00:00Z' }),
      card('b', 'done', { group_project_id: 'p1', work_type_id: 't1', description: '3D', updated_at: '2026-11-27T11:00:00Z' }),
      card('c', 'doing', { group_project_id: 'p1', work_type_id: 't2', description: '회의', updated_at: '2026-11-27T09:00:00Z' }),
      { ...card('d', 'wait', { group_project_id: 'p1', work_type_id: 't1', description: '도면' }), user_id: 'other' },
    ]
    const g = collapseCards(rows)
    expect(g.map((x) => [x.id, x.description, x.status, x.memberIds.join(','), x.lastActive])).toEqual([
      ['a', '도면', 'wait', 'a', '2026-11-27T10:00:00Z'],
      ['b', '3D', 'done', 'b', '2026-11-27T11:00:00Z'], // same Project · Type, another Task: its own card
      ['c', '회의', 'doing', 'c', '2026-11-27T09:00:00Z'],
      ['d', '도면', 'wait', 'd', ''], // another person's card stays apart
    ])
    // rows of the same task are one card: the latest change leads, a row in Doing leads even when another changed later
    const twin = card('a2', 'done', { group_project_id: 'p1', work_type_id: 't1', description: '도면', updated_at: '2026-11-27T12:00:00Z' })
    expect(collapseCards([rows[0], twin]).map((x) => [x.id, x.memberIds.join(',')])).toEqual([['a2', 'a2,a']])
    expect(collapseCards([{ ...rows[0], status: 'doing' }, twin]).map((x) => [x.id, x.status])).toEqual([['a', 'doing']])
  })

  it("a card's history: its Content per stretch of half hours, latest first; Doing since and the last record", () => {
    const k = cardKey({ group_project_id: null, label: '설계', work_type_id: null, description: '도면 검토' })
    const day1 = [
      slot(18, { label: '설계', description: '도면 검토', details: '1차' }),
      slot(19, { label: '설계', description: '도면 검토', details: '1차' }),
      slot(20, { label: '설계', description: '도면 검토', details: '2차' }),
      slot(21, { label: '품질', description: '8D' }),
    ]
    const day2 = [slot(26, { label: '설계', description: '3D 모델링', details: '' })].map((x) => ({ ...x, work_date: '2026-11-27' }))
    expect(cardHistory([...day1, ...day2], k)).toEqual([
      { date: '2026-11-26', from: 20, to: 21, task: '도면 검토', content: '2차' },
      { date: '2026-11-26', from: 18, to: 20, task: '도면 검토', content: '1차' },
    ])
    // another Task of the same Project · Type is another card with its own history (2026-12-08)
    expect(cardHistory([...day1, ...day2], cardKey({ group_project_id: null, label: '설계', work_type_id: null, description: '3D 모델링' }))).toEqual([
      { date: '2026-11-27', from: 26, to: 27, task: '3D 모델링', content: '' },
    ])
    const today = [
      slot(18, { label: '설계', description: 'A' }),
      slot(20, { label: '품질', description: 'B' }),
      slot(22, { label: '설계', description: 'A' }),
      slot(23, { label: '설계', description: 'C' }),
      slot(24, { kind: 'nonwork', label: '점심' }),
      slot(26, { label: '설계', description: 'A' }),
    ]
    const A = cardKey({ group_project_id: null, label: '설계', work_type_id: null, description: 'A' })
    expect(doingSince(today, A)).toBe(26) // C at 23 is another task and ends the stretch
    expect(doingSince(today.filter((x) => x.slot_index !== 23), A)).toBe(22) // 22 → 26: lunch in between does not break it
    expect(doingSince(today, cardKey({ group_project_id: null, label: '설계', work_type_id: null, description: 'C' }))).toBe(23)
    expect(doingSince(today, cardKey({ group_project_id: null, label: '품질', work_type_id: null, description: 'B' }))).toBe(20)
    expect(doingSince(today, 'none')).toBe(null)
    expect([lastLoggedEnd(today), lastLoggedEnd([])]).toEqual([27, null])
  })

  it('a period: the cards logged or moved by hand in it, from their first day; n일째', () => {
    const groups = collapseCards([
      card('a', 'wait', { label: '설계', description: 'A' }),
      card('b', 'todo', { label: '품질', description: 'B' }),
      card('c', 'done', { label: '구매', description: 'C' }),
      card('d', 'backlog', { label: '구매', description: 'D' }),
    ])
    const slots = [slot(18, { label: '설계', description: 'A' }), { ...slot(20, { label: '설계', description: 'X' }), work_date: '2026-11-20' }, { ...slot(18, { label: '기타' }), work_date: '2026-11-25' }]
    const moves: KanbanMove[] = [
      { id: 1, card_id: 'b', user_id: 'u', from_status: 'backlog', to_status: 'todo', reason: 'manual', moved_at: '2026-11-24T01:00:00Z' },
      { id: 2, card_id: 'd', user_id: 'u', from_status: null, to_status: 'backlog', reason: 'manual', moved_at: '2026-11-10T01:00:00Z' }, // before the period
      { id: 3, card_id: 'c', user_id: 'u', from_status: 'wait', to_status: 'done', reason: 'log', moved_at: '2026-11-24T01:00:00Z' }, // not by hand
    ]
    const act = periodActivity(groups, slots, moves, '2026-11-20', '2026-11-26', (iso) => iso.slice(0, 10))
    expect([...act].sort()).toEqual([['a', '2026-11-26'], ['b', '2026-11-24']]) // c·d (구매) only moved by the log or before; X on 11-20 is another task, not a's
    expect([dayCount('2026-11-20', '2026-11-26'), dayCount('2026-11-26', '2026-11-26'), dayCount('2026-10-31', '2026-11-01')]).toEqual([7, 1, 2])
  })

  it('team board: my cards everywhere, teammates only while Doing, one block per task with everyone Doing it', () => {
    const mine = { ...card('m1', 'doing', { label: '회의', description: '주간 회의' }), user_id: 'me' }
    const myWait = { ...card('m2', 'wait', { description: '도면' }), user_id: 'me' }
    const dhSame = { ...card('d1', 'doing', { label: '회의', description: '주간 회의' }), user_id: 'dh' }
    const jiaOther = { ...card('j1', 'doing', { description: '시험 지원' }), user_id: 'jia' }
    const kangSame = { ...card('k1', 'doing', { description: '시험 지원' }), user_id: 'kang' }
    const jiaWait = { ...card('j2', 'wait', { description: '데이터' }), user_id: 'jia' }
    const blocks = teamBlocks([mine, myWait, dhSame, jiaOther, kangSame, jiaWait], 'me', ['me', 'jia', 'dh', 'kang'])
    expect(blocks.map((b) => [b.id, b.status, b.people.join('+')])).toEqual([
      ['m1', 'doing', 'me+dh'],
      ['m2', 'wait', 'me'],
      ['j1', 'doing', 'jia+kang'],
    ])
    // filtered out by colour: not shown, nor counted on a shared block
    expect(teamBlocks([mine, dhSame], 'me', ['me']).map((b) => b.people.join('+'))).toEqual(['me'])
    expect(teamBlocks([mine, dhSame], 'me', ['dh']).map((b) => [b.id, b.people.join('+')])).toEqual([['d1', 'dh']])
  })

  it('new cards go to the end of their column', () => {
    expect(nextSortOrder([card('a', 'wait', { sort_order: 4 }), card('b', 'doing', { sort_order: 9 })], 'wait')).toBe(5)
    expect(nextSortOrder([], 'backlog')).toBe(1)
  })
})

describe('Repeat (0039): work that comes back every time', () => {
  const weekly = { label: '회의', description: '위클리' }
  it('a Repeat card is in Repeat, or Doing for now; Doing gives it back to Repeat, other moves end it', () => {
    expect([isRepeat({ status: 'repeat' }), isRepeat({ status: 'doing', repeat: true }), isRepeat({ status: 'doing' }), isRepeat({ status: 'wait', repeat: false })]).toEqual([true, true, false, false])
    expect([offDoing({ status: 'doing', repeat: true }), offDoing({ status: 'doing' })]).toEqual(['repeat', 'wait'])
    expect(repeatAfter({ status: 'repeat', repeat: true }, 'doing')).toBe(true) // logged: Doing, still a Repeat card
    expect(repeatAfter({ status: 'doing', repeat: true }, 'done')).toBe(false) // moved by hand anywhere else: no longer
    expect(repeatAfter({ status: 'wait' }, 'repeat')).toBe(true)
    expect(repeatAfter({ status: 'todo' }, 'doing')).toBe(false)
    // no n일째 for a Repeat card; "Repeat" in its place only while it is Doing (in the Repeat column the column says it)
    expect([showsRepeatMark({ status: 'doing', repeat: true }), showsRepeatMark({ status: 'repeat', repeat: true }), showsRepeatMark({ status: 'doing' })]).toEqual([true, false, false])
  })

  it('logged, a Repeat card is Doing; when the next task is logged it goes back to Repeat, not Paused', () => {
    const cards = [card('R', 'repeat', { ...weekly, repeat: true }), card('B', 'todo', { label: '설계', description: '도면' })]
    const day = [slot(18, weekly), slot(19, { label: '설계', description: '도면' })]
    expect(planKanbanSync(cards, day, 18).moves).toEqual([{ id: 'R', to: 'doing' }])
    const after = [card('R', 'doing', { ...weekly, repeat: true }), card('B', 'todo', { label: '설계', description: '도면' })]
    expect(planKanbanSync(after, day, 19).moves).toEqual([
      { id: 'B', to: 'doing' },
      { id: 'R', to: 'repeat' },
    ])
  })

  it("a new Task under a Repeat card's Project · Type is a card of its own (2026-12-08): Doing now, otherwise Paused", () => {
    const cards = [card('R', 'repeat', { ...weekly, repeat: true })]
    const next = { label: '회의', description: '위클리 (안건 정리)' }
    const task = { group_project_id: null, label: '회의', work_type_id: null, description: '위클리 (안건 정리)' }
    expect(planKanbanSync(cards, [slot(20, next)], 20).create).toEqual([{ task, status: 'doing' }])
    expect(planKanbanSync(cards, [slot(20, next), slot(21, { label: '설계', description: '도면' })], 21).create).toEqual([
      { task, status: 'wait' },
      { task: { group_project_id: null, label: '설계', work_type_id: null, description: '도면' }, status: 'doing' },
    ])
  })

  it('replaying a day: a Repeat card is Doing while logged and back in Repeat after; moved out by hand it waits like any card', () => {
    const day = new Date('2026-11-27T00:00:00')
    const at = (hhmm: string) => new Date(day.getTime() + (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))) * 60_000).toISOString()
    const cards = [card('R', 'repeat', { ...weekly, repeat: true }), card('B', 'doing', { label: '설계', description: '도면' })]
    const daySlots = [slot(18, weekly), slot(19, { label: '설계', description: '도면' }), slot(22, weekly), slot(24, { label: '설계', description: '도면' })]
    const statusAt = (r: ReturnType<typeof replayDay>, i: number, id: string) => r.at[i].find((x) => x.card.id === id)?.status
    const r = replayDay(cards, [], daySlots, day, 'u')
    expect([statusAt(r, 0, 'R'), statusAt(r, 18, 'R'), statusAt(r, 19, 'R'), statusAt(r, 22, 'R'), statusAt(r, 24, 'R')]).toEqual(['repeat', 'doing', 'repeat', 'doing', 'repeat'])
    // moved out of Repeat by hand at 09:40 (to Done): logged again at 11:00 it is an ordinary card, so it waits after
    const moves: KanbanMove[] = [
      { id: 1, card_id: 'R', user_id: 'u', from_status: 'repeat', to_status: 'doing', reason: 'log', moved_at: at('09:00') },
      { id: 2, card_id: 'R', user_id: 'u', from_status: 'repeat', to_status: 'done', reason: 'manual', moved_at: at('09:40') },
    ]
    const moved = replayDay([card('R', 'wait', weekly), cards[1]], moves, daySlots, day, 'u')
    expect([statusAt(moved, 18, 'R'), statusAt(moved, 19, 'R'), statusAt(moved, 22, 'R'), statusAt(moved, 24, 'R')]).toEqual(['doing', 'done', 'doing', 'wait'])
  })
})
