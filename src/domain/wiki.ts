// 위키 (2026-12-13, DB 0046): each project's Galaxy has a wiki. People write pages about the project (the board's
// editor: formatted text and pasted pictures), one level of sub-pages under a top page, and comments. Everyone signed
// in reads them; the writer and admins change and delete them. The project's moments sit under it too (by Task ID).
// A new page is news in 새로운 소식 → 위키. Pure helpers, tested in tests/wiki.test.ts.
import type { Role } from './types.js'

export interface WikiPage {
  id: string
  group_project_id: string
  /** a top page of the same project (sub-pages go one level deep); null = a top page */
  parent_id: string | null
  author_id: string
  title: string
  /** the editor's document (TipTap JSON), cleaned like a board post */
  body: unknown
  body_text: string
  created_at: string
  updated_at: string
}

export interface WikiComment {
  id: string
  page_id: string
  author_id: string
  body: string
  created_at: string
}

export const WIKI_LIMITS = { title: 200, text: 20000, comment: 2000 } as const

/** what is wrong with a page (null = fine); the same limits as the database */
export function wikiPageProblem(p: { title: string; body_text: string }): string | null {
  if (!p.title.trim()) return '제목을 써 주세요.'
  if (p.title.trim().length > WIKI_LIMITS.title) return `제목은 ${WIKI_LIMITS.title}자까지입니다.`
  if (p.body_text.length > WIKI_LIMITS.text) return `본문은 ${WIKI_LIMITS.text}자까지입니다.`
  return null
}

/** the writer and admins change and delete a page or a comment */
export const canChangeWiki = (x: { author_id: string }, me: { id: string; role: Role }) => x.author_id === me.id || me.role === 'admin'

/** the wiki's 글: top pages (oldest first) with their sub-pages (oldest first); a sub-page whose top page is gone is a top page */
export function wikiTree<T extends Pick<WikiPage, 'id' | 'parent_id' | 'created_at'>>(pages: T[]): { page: T; children: T[] }[] {
  const ids = new Set(pages.map((p) => p.id))
  const byTime = [...pages].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
  const tops = byTime.filter((p) => !p.parent_id || !ids.has(p.parent_id))
  return tops.map((page) => ({ page, children: byTime.filter((c) => c.parent_id === page.id) }))
}

/** where a wiki page or moment opens: Projects › Wiki (2026-12-14; before, Galaxy's ?view=wiki) */
export function wikiHref(at: { project?: string | null; page?: string | null; moment?: string | null }): string {
  const q = new URLSearchParams()
  if (at.project) q.set('project', at.project)
  if (at.page) q.set('page', at.page)
  if (at.moment) q.set('moment', at.moment)
  return `/projects/wiki?${q}`
}
