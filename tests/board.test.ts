import { describe, expect, it } from 'vitest'
import { BACKGROUND_COLORS, BOARD_TAGS, NOTICE_POPUP_DAYS, canCheckReads, noticesHiddenToday, popupNotices, readCheck, canDeleteComment, canDeletePost, canEditPost, canPin, docText, editChanges, imagePaths, isUnread, keepsEditHistory, keepsOnboardingTag, postProblem, sanitizeDoc, sortPosts, withImageUrls } from '../src/domain/board'

const p = (content: unknown[]) => ({ type: 'paragraph', content })
const t = (text: string, marks?: unknown[]) => ({ type: 'text', text, ...(marks ? { marks } : {}) })

describe('게시판 (0027)', () => {
  it('keeps what the editor makes: bold, italic, size, colour, http(s)/mailto links, pictures as storage paths', () => {
    const doc = {
      type: 'doc',
      content: [
        p([t('굵게', [{ type: 'bold' }]), t('기울임', [{ type: 'italic' }]), t('크고 빨강', [{ type: 'textStyle', attrs: { fontSize: '18px', color: '#D92D20' } }])]),
        p([t('링크', [{ type: 'link', attrs: { href: 'https://example.com/a?b=1', target: '_blank' } }])]),
        { type: 'image', attrs: { path: 'u-1/abc-123.webp', src: 'blob:http://x/1' } },
      ],
    }
    const clean = sanitizeDoc(doc)
    expect(clean.content?.[0].content?.[2].marks).toEqual([{ type: 'textStyle', attrs: { color: '#D92D20', fontSize: '18px' } }])
    expect(clean.content?.[1].content?.[0].marks).toEqual([{ type: 'link', attrs: { href: 'https://example.com/a?b=1' } }])
    expect(clean.content?.[2]).toEqual({ type: 'image', attrs: { path: 'u-1/abc-123.webp' } }) // the blob link is not saved
  })

  it('drops what could run code or load other things: javascript links, odd styles, outside pictures, unknown nodes', () => {
    const doc = {
      type: 'doc',
      content: [
        p([t('x', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }]), t('y', [{ type: 'textStyle', attrs: { color: 'red; background:url(x)', fontSize: '999px' } }])]),
        { type: 'image', attrs: { src: 'https://evil.example/p.png' } },
        { type: 'image', attrs: { path: '../../etc/passwd' } },
        { type: 'iframe', attrs: { src: 'https://evil.example' } },
        { type: 'heading', attrs: { level: 9 }, content: [t('제목')] },
      ],
    }
    const clean = sanitizeDoc(doc)
    expect(clean.content).toEqual([p([t('x'), t('y')]), { type: 'heading', attrs: { level: 2 }, content: [t('제목')] }])
    expect(sanitizeDoc({ type: 'script' })).toEqual({ type: 'doc', content: [] })
    expect(sanitizeDoc(null)).toEqual({ type: 'doc', content: [] })
  })

  it('plain text for the list, picture paths, and the document with picture links to show', () => {
    const doc = { type: 'doc', content: [p([t('첫 줄')]), { type: 'image', attrs: { path: 'u-1/a-1.webp' } }, { type: 'bulletList', content: [{ type: 'listItem', content: [p([t('항목')])] }] }] }
    expect(docText(doc)).toBe('첫 줄\n[사진]\n항목')
    expect(imagePaths(doc)).toEqual(['u-1/a-1.webp'])
    expect(withImageUrls(doc, { 'u-1/a-1.webp': 'https://signed/1' }).content?.[1]).toEqual({ type: 'image', attrs: { path: 'u-1/a-1.webp', src: 'https://signed/1' } })
    expect(withImageUrls(doc, {}).content?.map((n) => n.type)).toEqual(['paragraph', 'bulletList']) // no link yet: not shown
  })

  it('(2026-12-04) keeps 가운데 · 오른쪽 on text and pictures, a picture\'s width % (10–100) and caption; drops the rest', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', attrs: { textAlign: 'center' }, content: [t('가운데')] },
        { type: 'heading', attrs: { level: 2, textAlign: 'right' }, content: [t('오른쪽 제목')] },
        { type: 'paragraph', attrs: { textAlign: 'left' }, content: [t('왼쪽은 기본')] },
        { type: 'paragraph', attrs: { textAlign: 'justify;color:red' }, content: [t('이상한 값')] },
        { type: 'image', attrs: { path: 'u-1/a-1.webp', src: 'blob:x', width: 55.4, align: 'center', caption: '  시험 장비\n 배치  ', alt: 'x', title: 'y' } },
        { type: 'image', attrs: { path: 'u-1/a-2.webp', width: 500, align: 'middle', caption: '   ' } },
        { type: 'image', attrs: { path: 'u-1/a-3.webp', width: 3, caption: 'x'.repeat(300) } },
        { type: 'image', attrs: { path: 'u-1/a-4.webp', width: null, align: null, caption: null } },
      ],
    }
    const c = sanitizeDoc(doc).content ?? []
    expect(c[0].attrs).toEqual({ textAlign: 'center' })
    expect(c[1].attrs).toEqual({ level: 2, textAlign: 'right' })
    expect(c[2].attrs).toBeUndefined()
    expect(c[3].attrs).toBeUndefined()
    expect(c[4]).toEqual({ type: 'image', attrs: { path: 'u-1/a-1.webp', width: 55, align: 'center', caption: '시험 장비 배치' } })
    expect(c[5]).toEqual({ type: 'image', attrs: { path: 'u-1/a-2.webp', width: 100 } })
    expect(c[6].attrs).toEqual({ path: 'u-1/a-3.webp', width: 10, caption: 'x'.repeat(200) })
    expect(c[7]).toEqual({ type: 'image', attrs: { path: 'u-1/a-4.webp' } })
    // shown with its link and keeps width · align · caption
    expect(withImageUrls(doc, { 'u-1/a-1.webp': 'https://signed/1' }).content?.find((n) => n.type === 'image')).toEqual({ type: 'image', attrs: { path: 'u-1/a-1.webp', width: 55, align: 'center', caption: '시험 장비 배치', src: 'https://signed/1' } })
  })

  it('(2026-12-07) keeps • and 1. 2. lists, a line break inside a paragraph, and a text background colour (only a #colour)', () => {
    const li = (text: string) => ({ type: 'listItem', content: [p([t(text)])] })
    const doc = {
      type: 'doc',
      content: [
        { type: 'bulletList', content: [li('하나'), li('둘')] },
        { type: 'orderedList', attrs: { start: 1 }, content: [li('첫째'), li('둘째')] },
        p([t('윗줄'), { type: 'hardBreak' }, t('아랫줄')]),
        p([t('노랑 배경', [{ type: 'textStyle', attrs: { backgroundColor: '#FFF3BF', color: '#D92D20' } }]), t('나쁜 배경', [{ type: 'textStyle', attrs: { backgroundColor: 'url(x)' } }])]),
      ],
    }
    const c = sanitizeDoc(doc).content!
    expect(c[0]).toEqual({ type: 'bulletList', content: [li('하나'), li('둘')] })
    expect(c[1]).toEqual({ type: 'orderedList', content: [li('첫째'), li('둘째')] }) // start 1 is the default, not kept
    expect(c[2].content?.map((n) => n.type)).toEqual(['text', 'hardBreak', 'text'])
    expect(c[3].content?.[0].marks).toEqual([{ type: 'textStyle', attrs: { color: '#D92D20', backgroundColor: '#FFF3BF' } }])
    expect(c[3].content?.[1].marks).toBeUndefined()
    expect(docText(sanitizeDoc(doc))).toContain('윗줄\n아랫줄')
    expect(BACKGROUND_COLORS.every((b) => /^#[0-9A-F]{6}$/.test(b.value))).toBe(true)
  })

  it('a post needs a title and one to three known tags', () => {
    expect(postProblem({ title: ' ', tags: ['일반'], text: '' })).toBe('제목을 입력하세요.')
    expect(postProblem({ title: '공지', tags: [], text: '' })).toBe('태그를 하나 이상 고르세요.')
    expect(postProblem({ title: '공지', tags: ['자유'], text: '' })).toBe('없는 태그입니다.')
    expect(postProblem({ title: '공지', tags: ['공지사항', '업데이트 히스토리'], text: 'x' })).toBeNull()
  })

  it('pinned first then newest; unread = not mine and not opened; who edits, pins and deletes comments', () => {
    const posts = [
      { id: 'a', pinned: false, created_at: '2026-12-01T03:00:00Z', author_id: 'me' },
      { id: 'b', pinned: true, created_at: '2026-11-20T03:00:00Z', author_id: 'x' },
      { id: 'c', pinned: false, created_at: '2026-12-01T05:00:00Z', author_id: 'x' },
    ]
    expect(sortPosts(posts).map((x) => x.id)).toEqual(['b', 'c', 'a'])
    expect(posts.filter((x) => isUnread(x, new Set(['b']), 'me')).map((x) => x.id)).toEqual(['c'])
    const me = { id: 'me', role: 'l1' as const }
    expect([canEditPost({ author_id: 'me', tags: ['일반'] }, me), canEditPost({ author_id: 'x', tags: ['일반'] }, me), canEditPost({ author_id: 'x', tags: ['일반'] }, { id: 'a', role: 'admin' })]).toEqual([true, false, true])
    expect([canPin({ role: 'l3' }), canPin({ role: 'admin' }), canPin({ role: 'l2' })]).toEqual([true, true, false])
    expect([canDeleteComment({ author_id: 'me' }, me), canDeleteComment({ author_id: 'x' }, me)]).toEqual([true, false])
  })

  it('온보딩안내서 (0033): a tab after 공지사항; everyone edits, only the author or an admin deletes; the tag stays; what an edit changes', () => {
    expect(BOARD_TAGS).toEqual(['공지사항', '온보딩안내서', '업데이트 히스토리', '일반'])
    const me = { id: 'me', role: 'l1' as const }
    const guide = { author_id: 'x', tags: ['온보딩안내서' as const] }
    expect([canEditPost(guide, me), canDeletePost(guide, me), canDeletePost(guide, { id: 'a', role: 'admin' })]).toEqual([true, false, true])
    expect([keepsOnboardingTag(guide, me), keepsOnboardingTag({ ...guide, author_id: 'me' }, me), keepsOnboardingTag(guide, { id: 'a', role: 'admin' })]).toEqual([true, false, false])
    expect([keepsEditHistory(['온보딩안내서'], ['일반']), keepsEditHistory(['일반'], ['일반', '온보딩안내서']), keepsEditHistory(['일반'], ['공지사항'])]).toEqual([true, true, false])
    const before = { title: '첫 출근', body: { type: 'doc', content: [] }, body_text: '사원증', tags: ['온보딩안내서'] }
    expect(editChanges(before, { ...before, title: ' 첫 출근 ' })).toEqual([]) // spaces around the title only
    expect(editChanges(before, { ...before, body_text: '사원증 · 노트북' })).toEqual(['본문'])
    expect(editChanges(before, { ...before, title: '첫 출근 (12월)', tags: ['온보딩안내서', '공지사항'] })).toEqual(['제목', '태그'])
  })
})

describe('공지 팝업 (2026-12-06)', () => {
  const now = new Date('2026-12-06T09:00:00.000Z')
  const post = (id: string, daysAgo: number, tags: string[] = ['공지사항'], pinned = false) => ({ id, tags: tags as never, pinned, created_at: new Date(now.getTime() - daysAgo * 86_400_000).toISOString() })

  it('pops up the 공지사항 of the last week — pinned first, then the newest — and nothing else', () => {
    expect(NOTICE_POPUP_DAYS).toBe(7)
    const posts = [post('old', 7.1), post('week', 6.9), post('new', 0.1), post('pin', 3, ['공지사항'], true), post('talk', 1, ['일반']), post('guide', 1, ['온보딩안내서']), post('both', 2, ['일반', '공지사항']), post('later', -1)]
    expect(popupNotices(posts, now).map((p) => p.id)).toEqual(['pin', 'new', 'both', 'week'])
  })

  it('leaves out the ones closed or hidden', () => {
    const posts = [post('a', 1), post('b', 2), post('c', 3)]
    expect(popupNotices(posts, now, ['a', 'c']).map((p) => p.id)).toEqual(['b'])
    expect(popupNotices(posts, now, new Set(['a', 'b', 'c']))).toEqual([])
  })

  it('오늘은 그만보기 holds for that day only, and reads what the browser kept defensively', () => {
    const kept = JSON.stringify({ day: '2026-12-06', ids: ['a', 'b', 3] })
    expect(noticesHiddenToday(kept, '2026-12-06')).toEqual(['a', 'b'])
    expect(noticesHiddenToday(kept, '2026-12-07')).toEqual([])
    expect(noticesHiddenToday(null, '2026-12-06')).toEqual([])
    expect(noticesHiddenToday('not json', '2026-12-06')).toEqual([])
    expect(noticesHiddenToday('{"day":"2026-12-06"}', '2026-12-06')).toEqual([])
  })
})

describe('공지 읽음 확인 · 다시 알림 (2026-12-06, 0037)', () => {
  const now = new Date('2026-12-06T09:00:00.000Z')
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString()
  const post = (id: string, created: number, renotified: number | null) => ({ id, tags: ['공지사항'] as never, pinned: false, created_at: ago(created), renotified_at: renotified === null ? null : ago(renotified) })

  it('a notice sent again pops up for a week more — only for those who had not read it', () => {
    const posts = [post('again', 20, 1), post('stale', 20, 8), post('plain', 20, null), post('fresh', 2, null)]
    const unread = new Set(['again', 'stale', 'plain'])
    expect(popupNotices(posts, now, [], (p) => unread.has(p.id)).map((p) => p.id)).toEqual(['fresh', 'again'])
    expect(popupNotices(posts, now).map((p) => p.id)).toEqual(['fresh']) // read (or no reads known): no second time
    expect(popupNotices(posts, now, ['again'], () => true).map((p) => p.id)).toEqual(['fresh']) // closed / 오늘은 그만보기
  })

  it('the reads of a 공지사항 post: its author, admins and L3s', () => {
    const notice = { author_id: 'w', tags: ['공지사항'] as never }
    expect(canCheckReads(notice, { id: 'w', role: 'l1' })).toBe(true)
    expect(canCheckReads(notice, { id: 'x', role: 'admin' })).toBe(true)
    expect(canCheckReads(notice, { id: 'x', role: 'l3' })).toBe(true)
    expect(canCheckReads(notice, { id: 'x', role: 'l2' })).toBe(false)
    expect(canCheckReads({ author_id: 'w', tags: ['일반'] as never }, { id: 'w', role: 'admin' })).toBe(false)
  })

  it('read soonest first, not read by name; the author is left out', () => {
    const people = [
      { id: 'w', name: '한서윤' },
      { id: 'a', name: '윤도현' },
      { id: 'b', name: '서지아' },
      { id: 'c', name: '오하린 알렉산드라' },
      { id: 'd', name: '선우하늘빛' },
    ]
    const r = readCheck({ author_id: 'w' }, people, [
      { user_id: 'b', read_at: '2026-12-06T02:00:00Z' },
      { user_id: 'a', read_at: '2026-12-06T01:00:00Z' },
      { user_id: 'w', read_at: '2026-12-06T00:00:00Z' },
      { user_id: 'gone', read_at: '2026-12-06T00:30:00Z' },
    ])
    expect(r.read.map((x) => [x.person.id, x.at])).toEqual([
      ['a', '2026-12-06T01:00:00Z'],
      ['b', '2026-12-06T02:00:00Z'],
    ])
    expect(r.unread.map((p) => p.name)).toEqual(['선우하늘빛', '오하린 알렉산드라'])
  })
})
