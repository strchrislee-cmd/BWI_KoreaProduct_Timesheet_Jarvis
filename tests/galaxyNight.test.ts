import { describe, expect, it } from 'vitest'
import {
  galaxyNightCore,
  needsTags,
  pageFiles,
  projectTags,
  readTags,
  sha256,
  starOfCards,
  tagRequest,
  wikiFiles,
  wikiPlan,
  type NightCard,
  type NightData,
  type NightDeps,
  type NightMoment,
  type NightPage,
  type RunRow,
  type WikiRecord,
} from '../api/_lib/galaxyNightCore'
import { galaxyAiMonth, koreaMonthStart, nightText, type GalaxyAiRun } from '../src/domain/galaxy'

// 17:30 UTC on 12-13 = 02:30 on 12-14 in Seoul
const NIGHT = new Date('2026-12-13T17:30:00Z')
const P = { id: 'p1', name: 'NOVA 센서 모듈', id_code: 'NOVA' }
const card = (id: string, no: number, description: string, x: Partial<NightCard> = {}): NightCard => ({ id, group_project_id: 'p1', label: '', work_type_id: 't1', description, project_no: no, task_no: null, ...x })
const moment = (id: string, card_id: string, x: Partial<NightMoment> = {}): NightMoment => ({
  id,
  card_id,
  author_id: 'u1',
  title: `제목 ${id}`,
  body: '',
  images: [],
  tags: [],
  ai_tags: [],
  ai_tagged_at: null,
  created_at: '2026-12-09T05:20:00.000Z',
  edited_at: null,
  seq: 0,
  content: null,
  ...x,
})
const page = (id: string, x: Partial<NightPage> = {}): NightPage => ({
  id,
  group_project_id: 'p1',
  parent_id: null,
  author_id: 'u1',
  title: `글 ${id}`,
  body_text: '',
  created_at: '2026-12-09T05:20:00.000Z',
  updated_at: '2026-12-09T05:20:00.000Z',
  ...x,
})

describe('Galaxy 밤 작업: 고르기 · Task ID · 위키 파일', () => {
  it('tags the new moments and the ones changed after their tags', () => {
    expect(needsTags({ ai_tagged_at: null, created_at: '2026-12-09T05:20:00Z', edited_at: null })).toBe(true)
    expect(needsTags({ ai_tagged_at: '2026-12-09T17:30:00Z', created_at: '2026-12-09T05:20:00Z', edited_at: null })).toBe(false)
    // microseconds from the database and milliseconds from the app compare as times
    expect(needsTags({ ai_tagged_at: '2026-12-09T17:30:00.000Z', created_at: '2026-12-09T05:20:00.123456+00:00', edited_at: '2026-12-10T01:00:00.5+00:00' })).toBe(true)
  })

  it('counts this month from the 1st, 00:00 in Korea', () => {
    expect(koreaMonthStart(NIGHT)).toBe('2026-11-30T15:00:00.000Z')
    expect(koreaMonthStart(new Date('2026-11-30T15:00:00Z'))).toBe('2026-11-30T15:00:00.000Z')
    expect(koreaMonthStart(new Date('2026-11-30T14:59:00Z'))).toBe('2026-10-31T15:00:00.000Z')
  })

  it("gives every card its star's Task ID: the same task of anyone, its lowest number", () => {
    const stars = starOfCards([card('c2', 13, 'EMC 사전시험'), card('c1', 9, 'EMC 사전시험 ', { work_type_id: 't1' }), card('c3', 4, '회로도 1차'), card('c4', 2, 'EMC 사전시험', { work_type_id: 't2' })], [P])
    expect(stars.get('c2')).toEqual({ taskId: 'NOVA-0009', name: 'EMC 사전시험' })
    expect(stars.get('c1')?.taskId).toBe('NOVA-0009')
    expect(stars.get('c3')?.taskId).toBe('NOVA-0004')
    expect(stars.get('c4')?.taskId).toBe('NOVA-0002') // another Type: another star
  })

  it('writes one file per Task and month (Korea time) with the words unchanged', () => {
    const stars = starOfCards([card('c1', 13, 'EMC 사전시험')], [P])
    const files = wikiFiles(
      [
        moment('m2', 'c1', { title: '접지 다시', body: '접지 경로 B.', created_at: '2026-12-31T16:00:00Z' }), // 01-01 01:00 in Seoul
        moment('m1', 'c1', { title: 'EMC 첫 측정', body: '30MHz 근처 방사 노이즈가 기준을 넘음.\n\n접지 경로부터 확인.', tags: ['측정'], ai_tags: ['EMC', '접지'], images: ['a.webp'], edited_at: '2026-12-10T00:00:00Z', seq: 1, content: ' EMC 사전시험\n 1차 ' }),
        moment('m3', 'gone', { title: '카드 없음' }),
      ],
      stars,
      new Map([['u1', '하린']]),
    )
    expect([...files.keys()]).toEqual(['/moments/NOVA-0013/2026-12.md', '/moments/NOVA-0013/2027-01.md'])
    expect(files.get('/moments/NOVA-0013/2026-12.md')).toBe(
      [
        '# NOVA-0013 EMC 사전시험 · 2026-12',
        '',
        '<!-- TeamEmbedded가 매일 밤 모멘트 원문으로 다시 씁니다. -->',
        '',
        '## M1 · 2026-12-09 14:20 · EMC 첫 측정',
        '- 쓴 사람: 하린',
        '- 업무내용: EMC 사전시험 1차',
        '- 태그: #측정',
        '- AI 태그: #EMC #접지',
        '- 사진: 1장',
        '- 고침: 2026-12-10 09:00',
        '',
        '30MHz 근처 방사 노이즈가 기준을 넘음.\n\n접지 경로부터 확인.',
        '',
      ].join('\n'),
    )
    expect(files.get('/moments/NOVA-0013/2027-01.md')).toContain('## 2027-01-01 01:00 · 접지 다시')
  })

  it('writes every wiki page as /pages/<id>.md with its sub-page line and comments, words unchanged', () => {
    const files = pageFiles(
      [
        page('w1', { title: '시험 계획', body_text: '1. 사전시험\n2. 본시험', updated_at: '2026-12-10T00:00:00Z' }),
        page('w2', { title: '챔버 사용법', parent_id: 'w1', author_id: 'u2' }),
      ],
      [
        { id: 'k2', page_id: 'w1', author_id: 'u1', body: '일정 확인 부탁합니다.', created_at: '2026-12-11T00:00:00Z' },
        { id: 'k1', page_id: 'w1', author_id: 'u2', body: '본시험은\n다음 주.', created_at: '2026-12-10T01:00:00Z' },
        { id: 'k3', page_id: 'gone', author_id: 'u1', body: 'x', created_at: '2026-12-10T01:00:00Z' },
      ],
      new Map([
        ['u1', '하린'],
        ['u2', '도윤'],
      ]),
    )
    expect([...files.keys()]).toEqual(['/pages/w1.md', '/pages/w2.md'])
    expect(files.get('/pages/w1.md')).toBe(
      [
        '# 시험 계획',
        '',
        '<!-- TeamEmbedded가 매일 밤 위키 글 원문으로 다시 씁니다. -->',
        '',
        '- 쓴 사람: 하린',
        '- 쓴 날: 2026-12-09 14:20',
        '- 고침: 2026-12-10 09:00',
        '',
        '1. 사전시험\n2. 본시험',
        '',
        '## 댓글',
        '',
        '### 2026-12-10 10:00 · 도윤',
        '',
        '본시험은\n다음 주.',
        '',
        '### 2026-12-11 09:00 · 하린',
        '',
        '일정 확인 부탁합니다.',
        '',
      ].join('\n'),
    )
    expect(files.get('/pages/w2.md')).toContain('- 쓴 사람: 도윤\n- 쓴 날: 2026-12-09 14:20\n- 위 글: 시험 계획 (/pages/w1.md)\n')
    expect(files.get('/pages/w2.md')).not.toContain('고침')
  })

  it('writes only new or changed files and removes the ones with no moments left', () => {
    const want = new Map([
      ['/moments/A/2026-12.md', 'same'],
      ['/moments/B/2026-12.md', 'new text'],
      ['/moments/C/2026-12.md', 'brand new'],
    ])
    const have = { '/moments/A/2026-12.md': { id: 'mA', sha: sha256('same') }, '/moments/B/2026-12.md': { id: 'mB', sha: sha256('old text') }, '/moments/D/2026-11.md': { id: 'mD', sha: 'x' } }
    const plan = wikiPlan(want, have)
    expect(plan.write.map((f) => [f.path, f.id])).toEqual([
      ['/moments/B/2026-12.md', 'mB'],
      ['/moments/C/2026-12.md', null],
    ])
    expect(plan.remove).toEqual([{ path: '/moments/D/2026-11.md', id: 'mD' }])
  })
})

describe('Galaxy 밤 작업: AI 태그 요청과 답', () => {
  it("asks with the project's tags, most used first, and short moment ids", () => {
    const ms = [moment('a', 'c1', { tags: ['측정'], ai_tags: ['EMC'] }), moment('b', 'c1', { tags: ['측정', '결정'], body: '줄\n바꿈  여러 칸' })]
    expect(projectTags(ms)).toEqual([
      ['측정', 2],
      ['EMC', 1],
      ['결정', 1],
    ])
    const req = tagRequest(ms, starOfCards([card('c1', 13, 'EMC 사전시험')], [P]), projectTags(ms))
    expect(req.user).toContain('Existing tags: 측정 (2), EMC (1), 결정 (1)')
    expect(req.user).toContain('m2 | NOVA-0013 EMC 사전시험 | 제목 b | 측정 결정 | 줄 바꿈 여러 칸')
    expect(req.system).toMatch(/at most 3 tags/)
  })

  it("keeps 3 clean tags per moment, not the writer's own, and ignores unknown ids", () => {
    const batch = [moment('a', 'c1', { tags: ['측정'] }), moment('b', 'c1')]
    const out = readTags({ moments: [{ m: 'm1', tags: ['#측정', 'EMC', 'emc', '접지 경로', '노이즈', '방사'] }, { m: 'm9', tags: ['x'] }, { m: 'm2', tags: [7, ''] }] }, batch)
    expect(out.get('a')).toEqual(['EMC', '접지경로', '노이즈'])
    expect(out.get('b')).toEqual([])
    expect(readTags(null, batch).get('a')).toEqual([])
  })
})

function fake(data: Partial<NightData> = {}, x: Partial<NightDeps> = {}) {
  const rows: RunRow[] = []
  const tags = new Map<string, string[]>()
  const saved: WikiRecord[] = []
  const calls: string[] = []
  const stores = new Map<string, Map<string, string>>()
  let clock = 0
  const deps: NightDeps = {
    now: NIGHT,
    elapsed: () => clock,
    budgetMs: 90_000,
    secret: async () => 's3cret',
    settings: async () => ({ enabled: true, monthlyUsd: 10 }),
    apiKey: async () => 'sk-test',
    costSince: async () => 0,
    load: async () => ({ moments: [], cards: [card('c1', 13, 'EMC 사전시험')], projects: [P], people: [{ id: 'u1', name: '하린' }], wikis: [], pages: [], comments: [], ...data }),
    callModel: async (_key, req) => {
      calls.push(`model ${req.user.split('\n').filter((l) => /^m\d+ \|/.test(l)).length}`)
      clock += 1000
      return { json: { moments: [{ m: 'm1', tags: ['EMC'] }] }, refused: false, input_tokens: 2000, output_tokens: 100 }
    },
    saveTags: async (id, t) => void tags.set(id, t),
    saveWiki: async (w) => void saved.push(JSON.parse(JSON.stringify(w))),
    record: async (r) => void rows.push(r),
    wiki: () => ({
      createStore: async (p) => {
        calls.push(`store ${p.name}`)
        stores.set('memstore_1', new Map())
        return 'memstore_1'
      },
      write: async (s, path, content, id) => {
        calls.push(`write ${path}${id ? ` over ${id}` : ''}`)
        stores.get(s)!.set(path, content)
        return id ?? `mem_${path}`
      },
      remove: async (_s, id) => void calls.push(`remove ${id}`),
    }),
    ...x,
  }
  return { deps, rows, tags, saved, calls, stores, tick: (n: number) => (clock += n) }
}

describe('Galaxy 밤 작업: 한 번 돌기', () => {
  it('needs the schedule secret', async () => {
    const { deps, calls } = fake()
    expect((await galaxyNightCore('wrong', deps)).status).toBe(401)
    expect((await galaxyNightCore('', deps)).status).toBe(401)
    expect(calls).toEqual([])
  })

  it('does nothing and sends nothing while Galaxy AI is off', async () => {
    const { deps, rows, calls } = fake({ moments: [moment('a', 'c1')] }, { settings: async () => ({ enabled: false, monthlyUsd: 10 }) })
    expect(await galaxyNightCore('s3cret', deps)).toEqual({ status: 200, body: { skipped: 'off' } })
    expect(rows).toEqual([])
    expect(calls).toEqual([])
  })

  it('says so when there is no AI key', async () => {
    const { deps, rows, calls } = fake({ moments: [moment('a', 'c1')] }, { apiKey: async () => null })
    expect((await galaxyNightCore('s3cret', deps)).body).toMatchObject({ stopped: 'no-key' })
    expect(rows.map((r) => r.kind)).toEqual(['night'])
    expect(calls).toEqual([])
  })

  it('tags the changed moments, writes the wiki with the new tags and records the cost', async () => {
    const { deps, rows, tags, saved, calls, stores } = fake({ moments: [moment('a', 'c1'), moment('b', 'c1', { ai_tags: ['측정'], ai_tagged_at: '2026-12-10T17:30:00Z' })] })
    const out = await galaxyNightCore('s3cret', deps)
    expect(out.body).toMatchObject({ projects: 1, tagged: 1, written: 1, deleted: 0, stopped: null, errors: [] })
    expect(calls).toEqual(['model 1', 'store NOVA 센서 모듈', 'write /moments/NOVA-0013/2026-12.md'])
    expect(tags.get('a')).toEqual(['EMC'])
    expect(tags.has('b')).toBe(false)
    expect(stores.get('memstore_1')!.get('/moments/NOVA-0013/2026-12.md')).toContain('- AI 태그: #EMC')
    expect(saved.at(-1)).toEqual({ group_project_id: 'p1', store_id: 'memstore_1', files: { '/moments/NOVA-0013/2026-12.md': { id: 'mem_/moments/NOVA-0013/2026-12.md', sha: expect.any(String) } } })
    expect(rows[0]).toMatchObject({ kind: 'tags', group_project_id: 'p1', moments: 1, input_tokens: 2000, output_tokens: 100 })
    expect(rows[0].cost_usd).toBeCloseTo((2000 * 0.1 + 100 * 0.5) / 1e6, 9)
    expect(rows.at(-1)?.kind).toBe('night')
  })

  it('sends 25 moments per request', async () => {
    const many = Array.from({ length: 30 }, (_, i) => moment(`m${String(i).padStart(2, '0')}`, 'c1', { created_at: `2026-12-${String(1 + (i % 9)).padStart(2, '0')}T01:00:00Z` }))
    const { deps, calls } = fake({ moments: many })
    await galaxyNightCore('s3cret', deps)
    expect(calls.filter((c) => c.startsWith('model'))).toEqual(['model 25', 'model 5'])
  })

  it('starts no AI request at the monthly limit, but still writes the wiki', async () => {
    const { deps, calls, rows } = fake({ moments: [moment('a', 'c1')] }, { costSince: async () => 10 })
    const out = await galaxyNightCore('s3cret', deps)
    expect(out.body).toMatchObject({ stopped: 'limit', tagged: 0, written: 1 })
    expect(calls.some((c) => c.startsWith('model'))).toBe(false)
    expect(rows.map((r) => r.kind)).toEqual(['night'])
  })

  it('stops starting AI requests when the tagging time is up, and the wiki after twice that', async () => {
    const many = Array.from({ length: 60 }, (_, i) => moment(`m${i}`, 'c1'))
    const f = fake({ moments: many }, { budgetMs: 1500 })
    const out = await galaxyNightCore('s3cret', f.deps)
    // 2 requests of 25 (1 s each), then the wiki still has time
    expect(out.body).toMatchObject({ stopped: 'time', tagged: 50, written: 1 })
    expect(f.calls.filter((c) => c.startsWith('model'))).toHaveLength(2)
    const late = fake({ moments: many }, { budgetMs: 1000 })
    late.tick(2500)
    expect((await galaxyNightCore('s3cret', late.deps)).body).toMatchObject({ stopped: 'time', tagged: 0, written: 0 })
  })

  it('leaves unchanged files alone, writes over changed ones and removes emptied ones', async () => {
    const m = moment('a', 'c1', { ai_tagged_at: '2026-12-10T17:30:00Z' })
    const first = fake({ moments: [m] })
    await galaxyNightCore('s3cret', first.deps)
    const files = first.saved.at(-1)!.files
    // the next night: nothing changed
    const again = fake({ moments: [m], wikis: [{ group_project_id: 'p1', store_id: 'memstore_1', files }] })
    expect((await galaxyNightCore('s3cret', again.deps)).body).toMatchObject({ projects: 0, written: 0, deleted: 0 })
    expect(again.calls).toEqual([])
    // the moment was edited, then deleted
    const edited = fake({ moments: [{ ...m, body: '고친 글', edited_at: '2026-12-11T00:00:00Z', ai_tagged_at: '2026-12-11T17:30:00Z' }], wikis: [{ group_project_id: 'p1', store_id: 'memstore_1', files }] })
    edited.stores.set('memstore_1', new Map())
    await galaxyNightCore('s3cret', edited.deps)
    expect(edited.calls).toEqual(['write /moments/NOVA-0013/2026-12.md over mem_/moments/NOVA-0013/2026-12.md'])
    const gone = fake({ moments: [], wikis: [{ group_project_id: 'p1', store_id: 'memstore_1', files }] })
    expect((await galaxyNightCore('s3cret', gone.deps)).body).toMatchObject({ deleted: 1 })
    expect(gone.saved.at(-1)?.files).toEqual({})
  })

  it('writes the wiki of a project with pages and no moments, and removes a deleted page', async () => {
    const first = fake({ pages: [page('w1', { title: '시험 계획' })], comments: [{ id: 'k1', page_id: 'w1', author_id: 'u1', body: '좋아요', created_at: '2026-12-10T00:00:00Z' }] })
    expect((await galaxyNightCore('s3cret', first.deps)).body).toMatchObject({ projects: 1, tagged: 0, written: 1, deleted: 0 })
    expect(first.calls).toEqual(['store NOVA 센서 모듈', 'write /pages/w1.md'])
    expect(first.stores.get('memstore_1')!.get('/pages/w1.md')).toContain('### 2026-12-10 09:00 · 하린\n\n좋아요')
    const gone = fake({ pages: [], wikis: [{ group_project_id: 'p1', store_id: 'memstore_1', files: first.saved.at(-1)!.files }] })
    expect((await galaxyNightCore('s3cret', gone.deps)).body).toMatchObject({ written: 0, deleted: 1 })
    expect(gone.calls).toEqual(['remove mem_/pages/w1.md'])
  })

  it('keeps going when the AI or the wiki fails, and says why', async () => {
    const f = fake(
      { moments: [moment('a', 'c1')] },
      {
        callModel: async () => {
          throw new Error('AI 요청이 많습니다. 잠시 후 다시 해 주세요.')
        },
      },
    )
    const w = f.deps.wiki('k')
    f.deps.wiki = () => ({
      ...w,
      createStore: async () => {
        throw new Error('위키 저장소를 쓸 수 없습니다 (403). 키의 권한을 확인해 주세요.')
      },
    })
    const out = await galaxyNightCore('s3cret', f.deps)
    expect(out.body).toMatchObject({ stopped: 'error', tagged: 0, written: 0, errors: ['AI 요청이 많습니다. 잠시 후 다시 해 주세요.', 'NOVA 센서 모듈 위키: 위키 저장소를 쓸 수 없습니다 (403). 키의 권한을 확인해 주세요.'] })
    expect(f.saved).toEqual([])
    expect(f.rows.at(-1)?.kind).toBe('night')
  })
})

describe('관리 → Galaxy AI: 이번 달 · 지난 밤', () => {
  const run = (kind: GalaxyAiRun['kind'], created_at: string, x: Partial<GalaxyAiRun> = {}): GalaxyAiRun => ({ id: 1, kind, group_project_id: null, model: null, moments: 0, input_tokens: 0, output_tokens: 0, cost_usd: 0, summary: {}, created_at, ...x })
  it("adds this month's requests (Korea time) and finds the last night", () => {
    const runs = [
      run('tags', '2026-11-30T14:59:00Z', { cost_usd: 1, moments: 9 }), // 11-30 23:59 in Seoul: last month
      run('tags', '2026-11-30T15:00:00Z', { cost_usd: 0.25, moments: 25 }),
      run('tags', '2026-12-12T17:31:00Z', { cost_usd: 0.5, moments: 3 }),
      run('night', '2026-12-11T17:32:00Z', { summary: { tagged: 1 } }),
      run('night', '2026-12-12T17:32:00Z', { summary: { tagged: 3 } }),
    ]
    const m = galaxyAiMonth(runs, NIGHT)
    expect(m).toMatchObject({ cost: 0.75, requests: 2, moments: 28 })
    expect(m.lastNight?.summary.tagged).toBe(3)
    expect(galaxyAiMonth([], NIGHT).lastNight).toBeNull()
  })
  it('says what a night did, and why it stopped', () => {
    expect(nightText({ tagged: 6, written: 3, deleted: 1, stopped: null })).toBe('모멘트 6개 태그 · 위키 파일 3개 씀 · 1개 지움')
    expect(nightText({ tagged: 0, written: 2, stopped: 'limit' })).toBe('모멘트 0개 태그 · 위키 파일 2개 씀 · 이번 달 한도에 닿아 AI 태그를 멈춤')
  })
})
