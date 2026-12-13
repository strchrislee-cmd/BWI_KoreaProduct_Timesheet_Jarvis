import { describe, expect, it } from 'vitest'
import {
  GALAXY_INNER,
  STAR_GAP,
  armAngles,
  armPoint,
  cleanTag,
  flowLines,
  galaxyRings,
  galaxySpan,
  galaxyStars,
  hoursUntil,
  linkQueryAt,
  momentLabel,
  momentLines,
  momentLinkIds,
  momentParts,
  momentProblem,
  momentsByStar,
  parseTags,
  requestLines,
  rowMoments,
  spiralPoint,
  starCounts,
  starDays,
  starPlaces,
  suggestionLines,
  type GalaxySuggestion,
  type TaskMoment,
} from '../src/domain/galaxy'
import { taskKey, type KanbanCard } from '../src/domain/kanban'
import type { WorkRequest } from '../src/domain/requests'
import type { TimeSlot } from '../src/domain/types'
import { shrinkScale } from '../src/lib/imageShrink'

const P = 'nova'
const projects = new Map([[P, { id_code: 'NOVA' }]])
const slot = (user: string, date: string, index: number, task: string, extra: Partial<TimeSlot> = {}): TimeSlot => ({
  user_id: user,
  work_date: date,
  slot_index: index,
  kind: 'work',
  group_project_id: P,
  label: '',
  description: task,
  details: '',
  focus: null,
  work_type_id: 'fw',
  ...extra,
})
const card = (id: string, user: string, task: string, no: number, extra: Partial<KanbanCard> = {}): KanbanCard => ({
  id,
  user_id: user,
  group_project_id: P,
  label: '',
  work_type_id: 'fw',
  description: task,
  status: 'doing',
  sort_order: 1,
  created_at: '2026-10-01T01:00:00Z',
  updated_at: '2026-10-01T01:00:00Z',
  done_at: null,
  project_no: no,
  ...extra,
})
const key = (task: string, type: string | null = 'fw') => taskKey({ group_project_id: P, label: '', work_type_id: type, description: task })
const moment = (id: string, cardId: string, body: string, at = '2026-11-12T02:00:00Z', extra: Partial<TaskMoment> = {}): TaskMoment => ({
  id,
  card_id: cardId,
  author_id: 'u2',
  title: '필터 값 변경',
  body,
  images: [],
  tags: [],
  ai_tags: [],
  ai_tagged_at: null,
  created_at: at,
  edited_at: null,
  seq: 1,
  content: null,
  ...extra,
})

describe('Galaxy · 모멘트 글 (2026-12-13)', () => {
  it('tags are stored without #, spaces or commas, each once', () => {
    expect(cleanTag(' #결정 ')).toBe('결정')
    expect(parseTags('#결정 보정, #EMC #결정')).toEqual(['결정', '보정', 'EMC'])
    expect(parseTags('   ')).toEqual([])
    expect(cleanTag('가'.repeat(30))).toHaveLength(20)
  })

  it('checks a moment like the database does', () => {
    const ok = { title: '필터 값 변경', body: '', images: [], tags: ['결정'] }
    expect(momentProblem(ok)).toBeNull()
    expect(momentProblem({ ...ok, title: '  ' })).toBe('제목을 써 주세요.')
    expect(momentProblem({ ...ok, body: '가'.repeat(2001) })).toBe('내용은 2000자까지입니다.')
    expect(momentProblem({ ...ok, images: ['a', 'b', 'c', 'd', 'e'] })).toBe('사진은 4장까지입니다.')
    expect(momentProblem({ ...ok, tags: ['#결정'] })).toBe('태그에는 # · 띄어쓰기 · 쉼표를 쓸 수 없습니다.')
  })

  it('[[NOVA-0004 …]] is a link; the text keeps it as written', () => {
    const body = '[[NOVA-0004 회로도 1차]]의 RC 필터 값을 바꿈. [[NOVA-0004]] 다시, [[nova-1]] 아님'
    expect(momentLinkIds(body)).toEqual(['NOVA-0004'])
    const parts = momentParts(body)
    expect(parts[0]).toEqual({ text: '[[NOVA-0004 회로도 1차]]', link: 'NOVA-0004' })
    expect(parts.map((p) => p.text).join('')).toBe(body)
    expect(parts.filter((p) => p.link).length).toBe(2)
  })

  it('finds the Task ID being typed after [[', () => {
    expect(linkQueryAt('다음은 [[NOVA-00', 14)).toEqual({ start: 4, query: 'NOVA-00' })
    expect(linkQueryAt('다음은 [[NOVA-0004]] 끝', 18)).toBeNull()
    expect(linkQueryAt('그냥 글', 4)).toBeNull()
  })

  it('a picture shrinks to 720p, never up', () => {
    expect(shrinkScale(4032, 3024, 1280, 720)).toBeCloseTo(720 / 3024)
    expect(shrinkScale(1920, 1080, 1280, 720)).toBeCloseTo(2 / 3)
    expect(shrinkScale(800, 600, 1280, 720)).toBe(1)
    // the board: the long side only
    expect(shrinkScale(3200, 1000, 1600)).toBe(0.5)
  })
})

describe('Galaxy · 별 (one star per Project · Type · Task)', () => {
  const slots = [
    slot('u1', '2026-10-14', 18, '센서 보정'),
    slot('u1', '2026-10-14', 19, '센서 보정'),
    slot('u2', '2026-10-15', 20, '센서 보정'),
    slot('u1', '2026-10-16', 18, '부트로더'),
  ]
  const cards = [card('c1', 'u1', '센서 보정', 7), card('c2', 'u2', '센서 보정', 9, { updated_at: '2026-10-20T00:00:00Z', status: 'wait' }), card('c3', 'u1', '부트로더', 6), card('c4', 'u1', '양산 BOM', 12), card('c5', 'u2', '지운 일', 13, { deleted_at: '2026-10-02T00:00:00Z' })]
  const stars = galaxyStars(slots, cards, projects)

  it('two people on the same task make one star with both cards; its Task ID is the first card', () => {
    const s = stars.find((x) => x.name === '센서 보정')!
    expect(s.cardIds).toEqual(['c1', 'c2'])
    expect(s.taskId).toBe('NOVA-0007')
    expect(s.hours).toBe(1.5)
    expect(s.people).toEqual([{ userId: 'u1', hours: 1 }, { userId: 'u2', hours: 0.5 }])
    expect(s.days).toEqual([{ date: '2026-10-14', hours: 1 }, { date: '2026-10-15', hours: 0.5 }])
    expect(s.status).toBe('wait')
    expect([s.first, s.last]).toEqual(['2026-10-14', '2026-10-15'])
  })

  it('a card nobody logged yet is a star from the day it was made; a deleted one without a log is not', () => {
    const bom = stars.find((x) => x.name === '양산 BOM')!
    expect([bom.hours, bom.first]).toEqual([0, '2026-10-01'])
    expect(stars.some((x) => x.name === '지운 일')).toBe(false)
    expect(stars.map((x) => x.name)).toEqual(['양산 BOM', '센서 보정', '부트로더'])
  })

  it('the replay adds hours up to a day; 8 hours = 1 day', () => {
    const s = stars.find((x) => x.name === '센서 보정')!
    expect(hoursUntil(s, '2026-10-14')).toBe(1)
    expect(hoursUntil(s, '2026-10-13')).toBe(0)
    expect([starDays(0), starDays(0.5), starDays(8), starDays(54)]).toEqual([0, 1, 1, 7])
  })
})

describe('Galaxy · 선', () => {
  it('이어짐: a person starts a task right after another; one line per pair; Repeat tasks draw none', () => {
    const slots = [
      slot('u1', '2026-08-21', 18, '요구사항'),
      slot('u1', '2026-08-21', 19, '주간 회의'),
      slot('u1', '2026-08-22', 18, '센서 선정'),
      slot('u1', '2026-08-22', 19, '요구사항'),
      slot('u1', '2026-08-23', 18, '센서 선정'),
      slot('u2', '2026-08-25', 18, '요구사항'),
      slot('u2', '2026-08-25', 19, '센서 선정'),
      slot('u2', '2026-08-25', 20, '회로도'),
    ]
    const lines = flowLines(slots, new Set([key('주간 회의')]))
    expect(lines.map((l) => `${l.from.split('|')[3]}→${l.to.split('|')[3]} ${l.who} ${l.date}`)).toEqual([
      '요구사항→센서 선정 u1 2026-08-22',
      '센서 선정→회로도 u2 2026-08-25',
    ])
  })

  it('요청: from what the sender logged last before sending (Korean time) to the card it became', () => {
    const slots = [slot('u2', '2026-10-12', 18, '센서 보정'), slot('u2', '2026-10-12', 22, '부트로더'), slot('u3', '2026-10-13', 18, '보정 지그')]
    const cards = [card('c8', 'u3', '보정 지그', 8)]
    const req = (id: string, extra: Partial<WorkRequest>): WorkRequest => ({ id, from_id: 'u2', to_id: 'u3', group_project_id: P, label: '', work_type_id: 'fw', task: '보정 지그', reason: '', priority: 'normal', due_date: null, budget_hours: null, status: 'accepted', answer: '', answered_at: null, card_id: 'c8', created_at: '2026-10-12T01:40:00Z', ...extra })
    // 01:40Z = 10:40 in Korea (half hour 21): the 09:00 task is the last before it, not the 11:00 one
    const lines = requestLines([req('r1', {}), req('r2', { card_id: null }), req('r3', { created_at: '2026-10-11T00:00:00Z' })], slots, cards)
    expect(lines).toEqual([{ kind: 'request', from: key('센서 보정'), to: key('보정 지그'), who: 'u2', date: '2026-10-12', ref: 'r1' }])
  })

  it('모멘트 링크: to Task IDs of this project; not to itself, not to unknown IDs, one per pair', () => {
    const stars = galaxyStars([], [card('c7', 'u1', '센서 보정', 7), card('c4', 'u1', '회로도 1차', 4)], projects)
    const lines = momentLines(
      [moment('m1', 'c7', '[[NOVA-0004 회로도 1차]]의 값을 바꿈'), moment('m2', 'c7', '[[NOVA-0007]] [[NOVA-0099]] [[NOVA-0004]]', '2026-11-13T02:00:00Z')],
      stars,
    )
    expect(lines).toEqual([{ kind: 'moment', from: key('센서 보정'), to: key('회로도 1차'), who: 'u2', date: '2026-11-12', ref: 'm1' }])
  })

  it('AI 제안선: open and confirmed ones draw a line, dismissed ones none', () => {
    const stars = galaxyStars([], [card('c2', 'u1', '센서 선정', 2), card('c7', 'u1', '센서 보정', 7)], projects)
    const g = (id: string, status: GalaxySuggestion['status']): GalaxySuggestion => ({ id, group_project_id: P, card_a: 'c2', card_b: 'c7', reason: '같은 센서', tags: ['센서-온도특성'], sources: [], status, decided_by: null, decided_at: null, created_at: '2026-12-14T00:00:00Z' })
    expect(suggestionLines([g('s1', 'suggested'), g('s2', 'confirmed'), g('s3', 'dismissed')], stars).map((l) => l.ref)).toEqual(['s1', 's2'])
  })
})

describe('Galaxy · 배치', () => {
  it('Type arms are spread evenly round, the first at the top', () => {
    expect([...armAngles(['a', 'b', 'a', null, 'c']).entries()]).toEqual([
      ['a', -90],
      ['b', 0],
      [null, 90],
      ['c', 180],
    ])
  })

  it('later days sit further out and turn further (a spiral), from the inner ring', () => {
    const p0 = spiralPoint(-90, 0, 100)
    expect(p0.x).toBeCloseTo(0)
    expect(p0.y).toBeCloseTo(-GALAXY_INNER)
    const end = spiralPoint(-90, 100, 100)
    expect(Math.hypot(end.x, end.y)).toBeCloseTo(1)
    expect((Math.atan2(end.y, end.x) * 180) / Math.PI).toBeCloseTo(60)
  })

  it('places are the same every time, and the span reaches today', () => {
    const stars = galaxyStars([slot('u1', '2026-08-03', 18, '요구사항'), slot('u1', '2026-10-01', 18, '센서 보정')], [], projects)
    const span = galaxySpan(stars, '2026-12-11')
    expect(span).toEqual({ start: '2026-08-03', end: '2026-12-11' })
    const a = starPlaces(stars, span.start, span.end, armAngles(['fw']))
    const b = starPlaces(stars, span.start, span.end, armAngles(['fw']))
    expect(a).toEqual(b)
    expect(Math.hypot(a.get(key('요구사항'))!.x, a.get(key('요구사항'))!.y)).toBeCloseTo(GALAXY_INNER)
    expect(galaxySpan([], '2026-12-11')).toEqual({ start: '2026-12-11', end: '2026-12-18' })
  })

  it('stars sit ON their arm, at their first day when there is room (2026-12-14: no sideways turn)', () => {
    const stars = galaxyStars([slot('u1', '2026-08-03', 18, '요구사항'), slot('u1', '2026-09-20', 18, '회로도'), slot('u1', '2026-10-01', 18, '센서 보정', { work_type_id: 'hw' })], [], projects)
    const angles = armAngles(['fw', 'hw'])
    const places = starPlaces(stars, '2026-08-03', '2026-12-11', angles)
    for (const s of stars) {
      const p = places.get(s.key)!
      const on = armPoint(angles.get(s.typeId)!, p.f)
      expect(p.x).toBeCloseTo(on.x, 6)
      expect(p.y).toBeCloseTo(on.y, 6)
    }
    // 회로도: day 48 of 130
    expect(places.get(key('회로도'))!.f).toBeCloseTo(48 / 130, 2)
  })

  it('stars of one arm on the same day move apart along the arm, and stay inside the edge', () => {
    const same = ['가', '나', '다', '라', '마'].map((t) => slot('u1', '2026-12-11', 18, t))
    const places = starPlaces(galaxyStars(same, [], projects), '2026-08-03', '2026-12-11', armAngles(['fw']))
    const list = [...places.values()].sort((a, b) => a.f - b.f)
    expect(list.at(-1)!.f).toBeLessThanOrEqual(1)
    for (let i = 1; i < list.length; i++) expect(Math.hypot(list[i].x - list[i - 1].x, list[i].y - list[i - 1].y)).toBeGreaterThan(STAR_GAP * 0.95)
    // a full arm: every star still on it, in order, none past the edge or before the start
    const many = Array.from({ length: 80 }, (_, i) => slot('u1', '2026-12-11', 18, `일 ${String(i).padStart(2, '0')}`))
    const fs = [...starPlaces(galaxyStars(many, [], projects), '2026-08-03', '2026-12-11', armAngles(['fw'])).values()].map((p) => p.f).sort((a, b) => a - b)
    expect(fs[0]).toBeGreaterThanOrEqual(0)
    expect(fs.at(-1)).toBeLessThanOrEqual(1)
    expect(new Set(fs.map((f) => f.toFixed(4))).size).toBe(80)
  })

  it('rings: each month start, or each Monday for 6 weeks or less', () => {
    expect(galaxyRings('2026-09-18', '2026-12-11').map((r) => [r.date, r.kind])).toEqual([
      ['2026-10-01', 'month'],
      ['2026-11-01', 'month'],
      ['2026-12-01', 'month'],
    ])
    const short = galaxyRings('2026-12-02', '2026-12-20')
    expect(short.map((r) => r.date)).toEqual(['2026-12-07', '2026-12-14'])
    expect(short[0].f).toBeCloseTo(5 / 18)
  })

  it('star counts per project: tasks with half hours and live cards (a deleted card only through its half hours)', () => {
    const counts = starCounts(
      [slot('u1', '2026-10-01', 18, '요구사항'), slot('u2', '2026-10-02', 18, '요구사항'), slot('u1', '2026-10-01', 19, '회로도', { group_project_id: 'other' })],
      [card('c1', 'u1', '요구사항', 1), card('c2', 'u1', '보드 준비', 2), card('c3', 'u1', '지운 카드', 3, { deleted_at: '2026-10-05T00:00:00Z' })],
    )
    expect(Object.fromEntries(counts)).toEqual({ nova: 2, other: 1 })
  })
})

describe('Galaxy · 모멘트 번호와 Work log 줄 (0046)', () => {
  const m1 = moment('m1', 'c1', '', '2026-11-01T01:00:00Z', { seq: 1, content: '측정 셋업', title: '첫 측정' })
  const m2 = moment('m2', 'c2', '', '2026-11-02T01:00:00Z', { seq: 2, content: '측정 셋업' })
  const m3 = moment('m3', 'c1', '', '2026-11-03T01:00:00Z', { seq: 3, content: '지그 설계' })
  const m4 = moment('m4', 'c1', '', '2026-11-04T01:00:00Z', { seq: 4, content: null })
  const m5 = moment('m5', 'c3', '', '2026-11-05T01:00:00Z', { seq: 5, content: '측정 셋업' })

  it('a moment is called M and its number', () => {
    expect(momentLabel(m3)).toBe('M3')
  })
  it('a row shows the moments on its card (merged cards too) written with the same Content, by number', () => {
    expect(rowMoments([m3, m2, m1, m4, m5], ['c1', 'c2'], '  측정 셋업 ').map((m) => m.id)).toEqual(['m1', 'm2'])
    expect(rowMoments([m3, m2, m1, m4, m5], ['c1'], '지그 설계').map((m) => m.id)).toEqual(['m3'])
  })
  it('a new Content, an empty Content or a row with no card shows none (the wiki has them all)', () => {
    expect(rowMoments([m1, m2, m3, m4], ['c1'], '새 콘텐츠')).toEqual([])
    expect(rowMoments([m1, m2, m3, m4], ['c1'], '  ')).toEqual([])
    expect(rowMoments([m1, m2, m3, m4], [], '측정 셋업')).toEqual([])
  })
  it('the wiki lists moments under their star, stars by their first moment, moments by number', () => {
    const cards = [card('c1', 'u1', '센서 보정', 1), card('c2', 'u2', '센서 보정', 2), card('c3', 'u1', '회로도 1차', 3)]
    const stars = galaxyStars([], cards, projects)
    const groups = momentsByStar([m5, m3, m1, m2, moment('mx', 'gone', '', '2026-11-06T01:00:00Z', { seq: 6 })], stars)
    expect(groups.map((g) => [g.star?.taskId ?? null, g.moments.map((m) => m.id)])).toEqual([
      ['NOVA-0001', ['m1', 'm2', 'm3']],
      ['NOVA-0003', ['m5']],
      [null, ['mx']],
    ])
  })
})
