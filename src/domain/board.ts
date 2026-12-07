// 게시판 (2026-12-01, DB 0027 · 0028): posts with tags, formatted text and pasted pictures, pinned posts,
// comments and unread marks. The body is the editor's document (TipTap JSON). Before it is saved or shown it
// is cleaned (sanitizeDoc): only the nodes and marks the editor makes, links to http(s)/mailto only, colours
// and font sizes from a safe form, pictures only as this board's storage paths. (2026-12-04) text and pictures
// may be aligned (가운데 · 오른쪽), a picture keeps its width (% of the post width) and a caption (shown as
// FIG. n). Pure helpers, tested in tests/board.test.ts.
import type { Role } from './types'

export const BOARD_TAGS = ['공지사항', '온보딩안내서', '업데이트 히스토리', '일반'] as const
export type BoardTag = (typeof BOARD_TAGS)[number]
export const NOTICE_TAG: BoardTag = '공지사항'
/** (0033) everyone edits these posts, and each edit is kept */
export const ONBOARDING_TAG: BoardTag = '온보딩안내서'

export interface BoardPost {
  id: string
  author_id: string
  title: string
  body: unknown
  body_text: string
  tags: BoardTag[]
  pinned: boolean
  created_at: string
  updated_at: string
  comment_count: number
  /** 다시 알림 (0037): when the author, an admin or an L3 last sent the notice again */
  renotified_at?: string | null
}

export interface BoardComment {
  id: string
  post_id: string
  author_id: string
  body: string
  created_at: string
}

/** (0033) one edit of an 온보딩안내서 post: when, who, what changed (제목 · 본문 · 태그), 수정 내용 */
export interface BoardPostEdit {
  id: string
  post_id: string
  editor_id: string | null
  edited_at: string
  changed: string[]
  note: string
}

export interface DocNode {
  type: string
  attrs?: Record<string, unknown>
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  content?: DocNode[]
  text?: string
}

export const TITLE_MAX = 200
export const BODY_TEXT_MAX = 20000
export const COMMENT_MAX = 2000
export const EDIT_NOTE_MAX = 500
/** a picture's caption (shown under it as FIG. n …) */
export const CAPTION_MAX = 200
/** a picture's width, % of the post width */
export const IMAGE_WIDTH_MIN = 10
export const IMAGE_WIDTH_MAX = 100

/** font sizes the editor offers (기본 = none) */
export const FONT_SIZES = [
  { label: '작게', value: '13px' },
  { label: '크게', value: '18px' },
  { label: '아주 크게', value: '24px' },
] as const

/** text colours the editor offers (기본 = none) */
export const TEXT_COLORS = [
  { label: '빨강', value: '#D92D20' },
  { label: '주황', value: '#E8590C' },
  { label: '초록', value: '#2B8A3E' },
  { label: '파랑', value: '#1971C2' },
  { label: '보라', value: '#7048E8' },
  { label: '회색', value: '#868E96' },
] as const

/** text background colours the editor offers (2026-12-07; 없음 = none): light, so the text stays readable */
export const BACKGROUND_COLORS = [
  { label: '노랑', value: '#FFF3BF' },
  { label: '초록', value: '#D3F9D8' },
  { label: '파랑', value: '#D0EBFF' },
  { label: '분홍', value: '#FFDEEB' },
  { label: '보라', value: '#E5DBFF' },
  { label: '회색', value: '#E9ECEF' },
] as const

const NODES = new Set(['doc', 'paragraph', 'text', 'heading', 'bulletList', 'orderedList', 'listItem', 'blockquote', 'hardBreak', 'horizontalRule', 'image'])
const MARKS = new Set(['bold', 'italic', 'underline', 'strike', 'link', 'textStyle'])
/** a picture of this board: <user id>/<file>.<ext> in the "board" bucket (demo: the same shape) */
const IMAGE_PATH = /^[A-Za-z0-9-]{1,64}\/[A-Za-z0-9-]{1,64}\.(png|jpe?g|webp|gif)$/

export const safeHref = (href: unknown): string | null => {
  if (typeof href !== 'string') return null
  const h = href.trim()
  return /^(https?:\/\/|mailto:)[^\s"'<>]+$/i.test(h) ? h : null
}
export const safeColor = (c: unknown): string | null => (typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c.trim()) ? c.trim() : null)
export const safeFontSize = (s: unknown): string | null => (typeof s === 'string' && /^(1[0-9]|2[0-9]|3[0-2])px$/.test(s.trim()) ? s.trim() : null)
export const safeImagePath = (p: unknown): string | null => (typeof p === 'string' && IMAGE_PATH.test(p) ? p : null)
/** 가운데 · 오른쪽 (왼쪽 is the default, not kept) */
export const safeAlign = (a: unknown): 'center' | 'right' | null => (a === 'center' || a === 'right' ? a : null)
export const safeImageWidth = (w: unknown): number | null => {
  const n = Math.round(Number(w))
  return w !== null && w !== '' && Number.isFinite(n) ? Math.min(IMAGE_WIDTH_MAX, Math.max(IMAGE_WIDTH_MIN, n)) : null
}
export const safeCaption = (c: unknown): string | null => {
  if (typeof c !== 'string') return null
  const t = c.replace(/\s+/g, ' ').trim().slice(0, CAPTION_MAX)
  return t || null
}

function cleanMarks(marks: DocNode['marks']): DocNode['marks'] {
  const out: NonNullable<DocNode['marks']> = []
  for (const m of marks ?? []) {
    if (!m || !MARKS.has(m.type)) continue
    if (m.type === 'link') {
      const href = safeHref(m.attrs?.href)
      if (href) out.push({ type: 'link', attrs: { href } })
    } else if (m.type === 'textStyle') {
      const attrs: Record<string, string> = {}
      const color = safeColor(m.attrs?.color)
      const backgroundColor = safeColor(m.attrs?.backgroundColor)
      const fontSize = safeFontSize(m.attrs?.fontSize)
      if (color) attrs.color = color
      if (backgroundColor) attrs.backgroundColor = backgroundColor
      if (fontSize) attrs.fontSize = fontSize
      if (Object.keys(attrs).length) out.push({ type: 'textStyle', attrs })
    } else out.push({ type: m.type })
  }
  return out.length ? out : undefined
}

function cleanNode(n: unknown): DocNode | null {
  if (!n || typeof n !== 'object') return null
  const node = n as DocNode
  if (!NODES.has(node.type)) return null
  if (node.type === 'text') {
    if (typeof node.text !== 'string' || !node.text) return null
    const marks = cleanMarks(node.marks)
    return marks ? { type: 'text', text: node.text, marks } : { type: 'text', text: node.text }
  }
  if (node.type === 'image') {
    const path = safeImagePath(node.attrs?.path)
    if (!path) return null
    const attrs: Record<string, unknown> = { path }
    const width = safeImageWidth(node.attrs?.width)
    const align = safeAlign(node.attrs?.align)
    const caption = safeCaption(node.attrs?.caption)
    if (width) attrs.width = width
    if (align) attrs.align = align
    if (caption) attrs.caption = caption
    return { type: 'image', attrs }
  }
  const out: DocNode = { type: node.type }
  if (node.type === 'heading') {
    const level = Number(node.attrs?.level)
    out.attrs = { level: level >= 1 && level <= 3 ? level : 2 }
  }
  if (node.type === 'paragraph' || node.type === 'heading') {
    const textAlign = safeAlign(node.attrs?.textAlign)
    if (textAlign) out.attrs = { ...out.attrs, textAlign }
  }
  if (node.type === 'orderedList') {
    const start = Number(node.attrs?.start)
    if (Number.isInteger(start) && start > 1) out.attrs = { start }
  }
  if (Array.isArray(node.content)) {
    const content = node.content.map(cleanNode).filter((x): x is DocNode => !!x)
    if (content.length) out.content = content
  }
  return out
}

/** the document with only what the editor makes (safe links, colours, sizes; pictures as storage paths) */
export function sanitizeDoc(doc: unknown): DocNode {
  const d = cleanNode(doc)
  return d && d.type === 'doc' ? d : { type: 'doc', content: [] }
}

/** the plain text of a document (list previews), one line per paragraph or heading */
export function docText(doc: unknown): string {
  const lines: string[] = []
  const inline = (n: DocNode): string => (n.type === 'text' ? (n.text ?? '') : n.type === 'hardBreak' ? '\n' : n.type === 'image' ? '[사진]' : (n.content ?? []).map(inline).join(''))
  const block = (n: DocNode) => {
    if (n.type === 'paragraph' || n.type === 'heading') lines.push(inline(n))
    else if (n.type === 'image') lines.push('[사진]')
    else (n.content ?? []).forEach(block)
  }
  block(sanitizeDoc(doc))
  return lines.map((l) => l.trim()).filter(Boolean).join('\n').slice(0, BODY_TEXT_MAX)
}

/** the storage paths of a document's pictures */
export function imagePaths(doc: unknown): string[] {
  const out: string[] = []
  const walk = (n: DocNode) => {
    if (n.type === 'image' && typeof n.attrs?.path === 'string') out.push(n.attrs.path)
    n.content?.forEach(walk)
  }
  walk(sanitizeDoc(doc))
  return [...new Set(out)]
}

/** the document to show: each picture gets its link (`urls` by path); pictures without one are left out */
export function withImageUrls(doc: unknown, urls: Record<string, string>): DocNode {
  const map = (n: DocNode): DocNode | null => {
    if (n.type === 'image') {
      const path = n.attrs?.path as string
      return urls[path] ? { type: 'image', attrs: { ...n.attrs, src: urls[path] } } : null
    }
    return n.content ? { ...n, content: n.content.map(map).filter((x): x is DocNode => !!x) } : n
  }
  return map(sanitizeDoc(doc)) ?? { type: 'doc', content: [] }
}

/** problems with a post before it is saved (null = fine) */
export function postProblem(p: { title: string; tags: string[]; text: string }): string | null {
  if (!p.title.trim()) return '제목을 입력하세요.'
  if (p.title.trim().length > TITLE_MAX) return `제목은 ${TITLE_MAX}자까지입니다.`
  if (!p.tags.length) return '태그를 하나 이상 고르세요.'
  if (p.tags.some((t) => !(BOARD_TAGS as readonly string[]).includes(t))) return '없는 태그입니다.'
  if (p.text.length > BODY_TEXT_MAX) return `본문은 ${BODY_TEXT_MAX.toLocaleString()}자까지입니다.`
  return null
}

/** pinned first, then the newest */
export const sortPosts = <T extends Pick<BoardPost, 'pinned' | 'created_at'>>(posts: T[]): T[] =>
  [...posts].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at))

/** a post I have not opened (my own posts never count) */
export const isUnread = (p: Pick<BoardPost, 'id' | 'author_id'>, read: Set<string>, me: string) => p.author_id !== me && !read.has(p.id)

/** 공지 팝업 (2026-12-06): a 공지사항 post pops up when the app is opened, for this many days after it was written */
export const NOTICE_POPUP_DAYS = 7
/**
 * the notices to pop up now: 공지사항 written in the last NOTICE_POPUP_DAYS days, and (다시 알림, 0037) the ones sent
 * again in that time to those who have not read them (`unread`) — without `skip`, in the board's order
 */
export function popupNotices<T extends Pick<BoardPost, 'id' | 'tags' | 'pinned' | 'created_at' | 'renotified_at'>>(posts: T[], now: Date, skip: Iterable<string> = [], unread: (p: T) => boolean = () => false): T[] {
  const out = new Set(skip)
  const from = new Date(now.getTime() - NOTICE_POPUP_DAYS * 86_400_000).toISOString()
  const to = now.toISOString()
  const within = (t: string | null | undefined) => !!t && t >= from && t <= to
  return sortPosts(posts.filter((p) => p.tags.includes(NOTICE_TAG) && !out.has(p.id) && (within(p.created_at) || (within(p.renotified_at) && unread(p)))))
}
/** 오늘은 그만보기: the notices hidden for `today` (what the browser kept: {"day":"2026-12-06","ids":[…]}; another day = none) */
export function noticesHiddenToday(kept: string | null, today: string): string[] {
  try {
    const v = JSON.parse(kept ?? 'null') as { day?: unknown; ids?: unknown } | null
    return v && v.day === today && Array.isArray(v.ids) ? v.ids.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** delete: my own post, any as admin */
export const canDeletePost = (p: Pick<BoardPost, 'author_id'>, me: { id: string; role: Role }) => p.author_id === me.id || me.role === 'admin'
/** edit: what I may delete, and anyone's 온보딩안내서 post (0033) */
export const canEditPost = (p: Pick<BoardPost, 'author_id' | 'tags'>, me: { id: string; role: Role }) => canDeletePost(p, me) || p.tags.includes(ONBOARDING_TAG)
/** someone else's 온보딩안내서 post stays one when I edit it */
export const keepsOnboardingTag = (p: Pick<BoardPost, 'author_id' | 'tags'>, me: { id: string; role: Role }) => p.tags.includes(ONBOARDING_TAG) && !canDeletePost(p, me)
/** an edit that is kept: the post is, or becomes, an 온보딩안내서 post */
export const keepsEditHistory = (before: readonly string[], after: readonly string[]) => before.includes(ONBOARDING_TAG) || after.includes(ONBOARDING_TAG)
type Editable = { title: string; body: unknown; body_text: string; tags: readonly string[] }
/** what an edit changes, as the history says it: 제목 · 본문 · 태그 */
export function editChanges(before: Editable, after: Editable): string[] {
  const out: string[] = []
  if (before.title.trim() !== after.title.trim()) out.push('제목')
  if (before.body_text !== after.body_text || JSON.stringify(before.body) !== JSON.stringify(after.body)) out.push('본문')
  if (before.tags.join('\n') !== after.tags.join('\n')) out.push('태그')
  return out
}
export const canPin = (me: { role: Role }) => me.role === 'admin' || me.role === 'l3'
export const canDeleteComment = (c: Pick<BoardComment, 'author_id'>, me: { id: string; role: Role }) => c.author_id === me.id || me.role === 'admin'

/** 공지 읽음 확인 (2026-12-06, 0037): a 공지사항 post's author, admins and L3s see who has read it and send it again */
export const canCheckReads = (p: Pick<BoardPost, 'author_id' | 'tags'>, me: { id: string; role: Role }) =>
  p.tags.includes(NOTICE_TAG) && (p.author_id === me.id || me.role === 'admin' || me.role === 'l3')

/** someone who has opened a post, and when */
export interface BoardRead {
  user_id: string
  read_at: string
}

/** who has read the post (soonest first) and who has not (by name) — everyone in `people` but the author */
export function readCheck<P extends { id: string; name: string }>(post: Pick<BoardPost, 'author_id'>, people: P[], reads: BoardRead[]): { read: { person: P; at: string }[]; unread: P[] } {
  const at = new Map(reads.map((r) => [r.user_id, r.read_at]))
  const others = people.filter((p) => p.id !== post.author_id)
  return {
    read: others
      .filter((p) => at.has(p.id))
      .map((person) => ({ person, at: at.get(person.id)! }))
      .sort((a, b) => a.at.localeCompare(b.at)),
    unread: others.filter((p) => !at.has(p.id)).sort((a, b) => a.name.localeCompare(b.name, 'ko')),
  }
}
