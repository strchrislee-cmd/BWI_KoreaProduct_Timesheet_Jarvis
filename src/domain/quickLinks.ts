// Home 퀵링크 (2026-11-30): my own links and team links (everyone with the same Org Chart team name).
// A link is a card — name, a short description, the address — with a history: the day it was made,
// then dated memos. Mirrors supabase/migrations/0021_quick_links.sql.
import type { Profile } from './types.js'

export interface QuickLink {
  id: string
  user_id: string
  /** null: only its maker sees it; a team name: everyone in that Org Chart team */
  team: string | null
  title: string
  description: string
  url: string
  /** the project hub link it was copied from (for reference) */
  source_link_id: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

export interface QuickLinkNote {
  id: string
  link_id: string
  user_id: string | null
  body: string
  created_at: string
}

export const QUICK_TITLE_MAX = 80
export const QUICK_DESC_MAX = 200
export const QUICK_NOTE_MAX = 500

const URL_IN_TEXT = /(https?:\/\/\S+)|((?:^|\s)www\.\S+)/i

/** "example.sharepoint.com" for an address (www. left out); the address itself when it cannot be read */
export function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** What is wrong with a link (null: nothing). */
export function quickLinkProblem(l: { title: string; description: string; url: string }): string | null {
  const url = l.url.trim()
  if (!/^https?:\/\/\S+$/i.test(url)) return '주소는 http:// 또는 https:// 로 시작해야 합니다'
  if (url.length > 2000) return '주소가 너무 깁니다'
  if (!l.title.trim()) return '이름을 적어 주세요'
  if (l.title.trim().length > QUICK_TITLE_MAX) return `이름은 ${QUICK_TITLE_MAX}자까지입니다`
  if (l.description.length > QUICK_DESC_MAX) return `설명은 ${QUICK_DESC_MAX}자까지입니다`
  return null
}

/**
 * One line → a link: the address anywhere in the line; the words before it are the name, the words
 * after it the description. "Atlas Sharepoint https://… 아틀라스 개발을 위한 프로젝트 전체폴더". Only an
 * address: its site name is the name (change it with …). "www.…" gets https:// in front.
 */
export function parseQuickLine(text: string): { title: string; description: string; url: string } | { error: string } {
  const line = text.replace(/\s+/g, ' ').trim()
  const m = URL_IN_TEXT.exec(line)
  if (!m) return { error: '주소(https://…)를 넣어 주세요' }
  const found = m[0].trim()
  const at = line.indexOf(found)
  const url = /^www\./i.test(found) ? `https://${found}` : found
  const title = line.slice(0, at).trim() || linkHost(url)
  const description = line.slice(at + found.length).trim()
  const link = { title: title.slice(0, QUICK_TITLE_MAX), description: description.slice(0, QUICK_DESC_MAX), url }
  const problem = quickLinkProblem(link)
  return problem ? { error: problem } : link
}

/** in the order they were put (then the oldest first) */
export const sortQuickLinks = (list: QuickLink[]) => [...list].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))

/** my own links, and the team links of my Org Chart team (admins see other teams' links too, not here) */
export function splitQuickLinks(list: QuickLink[], me: Pick<Profile, 'id' | 'team'>): { mine: QuickLink[]; team: QuickLink[] } {
  const myTeam = (me.team ?? '').trim()
  return {
    mine: sortQuickLinks(list.filter((l) => l.team === null && l.user_id === me.id)),
    team: myTeam ? sortQuickLinks(list.filter((l) => l.team === myTeam)) : [],
  }
}

/** change or delete a link: its maker; admins also a team link */
export const canEditQuickLink = (l: Pick<QuickLink, 'user_id' | 'team'>, me: Pick<Profile, 'id' | 'role'>) => l.user_id === me.id || (l.team !== null && me.role === 'admin')

/** 내 링크 → 팀 링크 (0029): the person who made it, when they have a team in the Org Chart */
export const canShareQuickLink = (l: Pick<QuickLink, 'user_id' | 'team'>, me: Pick<Profile, 'id' | 'team'>) => l.team === null && l.user_id === me.id && !!(me.team ?? '').trim()

/** remove a memo: its author, the link's maker, admins */
export const canDeleteQuickNote = (n: Pick<QuickLinkNote, 'user_id'>, l: Pick<QuickLink, 'user_id'>, me: Pick<Profile, 'id' | 'role'>) =>
  n.user_id === me.id || l.user_id === me.id || me.role === 'admin'
