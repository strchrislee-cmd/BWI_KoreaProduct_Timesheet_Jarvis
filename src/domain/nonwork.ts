// Non-Work items (2026-11-29): the Daily Log's 점심 · 휴식 · 퇴근 …, a list admins add to in
// Projects → Mapping (DB 0018 nonwork_items). Each item has its own colour per person ("내 색"),
// falling back to the shared Non-Work colour.
import { projectNameKey } from './projects.js'

export interface NonworkItem {
  id: string
  name: string
  sort_order: number
}

/** the starting list (and the list before 0018 is run) */
export const DEFAULT_NONWORK = ['점심', '휴식', '퇴근']

export const defaultNonworkItems = (): NonworkItem[] => DEFAULT_NONWORK.map((name, i) => ({ id: `default-${name}`, name, sort_order: i + 1 }))

export const sortNonwork = (list: NonworkItem[]): NonworkItem[] => [...list].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))

/** colour preference key of one item (the shared fallback is NONWORK_KEY) */
export const nonworkColorKey = (name: string) => `nonwork:${name}`
/** the item name of a colour key, or null when it is not one */
export const nonworkNameOf = (key: string): string | null => (key.startsWith('nonwork:') ? key.slice('nonwork:'.length) : null)

export const NONWORK_NAME_MAX = 40

export function nonworkNameProblem(name: string, list: NonworkItem[]): string | null {
  const clean = name.replace(/\s+/g, ' ').trim()
  if (!clean) return 'Non-Work 이름을 입력하세요.'
  if (clean.length > NONWORK_NAME_MAX) return `Non-Work 이름은 ${NONWORK_NAME_MAX}자까지입니다.`
  if (list.some((x) => projectNameKey(x.name) === projectNameKey(clean))) return `이미 있는 Non-Work입니다: ${clean}`
  return null
}
