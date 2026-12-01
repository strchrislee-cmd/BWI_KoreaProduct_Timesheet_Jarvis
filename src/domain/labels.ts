import { projectNameKey, shortProjectName } from './projects.js'
import type { GroupProject, ProjectAlias, SlotKind } from './types.js'

/** Labels from personal 30-min sheets that are not work (CONTEXT.md §4-C). */
export const NONWORK_LABELS = [
  '출근전', '출근 전', '출근', '퇴근', '퇴근후', '퇴근 후', '점심', '저녁', '식사', '간식',
  '수면', '휴식', '정비', '여가', '폰', '셀폰', '독서', '공부', '운동',
]
const NONWORK = new Set(NONWORK_LABELS.map((l) => l.replace(/\s+/g, '')))

/**
 * Text that is only a Non-Work name, maybe with a time (2026-12-01): '출근 08:55', '퇴근 18:10', '점심(12:00~13:00)', '출근 9시'.
 * Such a row with no project is not a task, so it makes no Daily Kanban card. `nonwork`: the admins' Non-Work items.
 */
export function isNonworkText(text: string, nonwork: readonly string[] = []): boolean {
  const bare = text.replace(/\d+\s*[시분]/g, '').replace(/[\s\d:~\-–.()]/g, '')
  return bare !== '' && (NONWORK.has(bare) || nonwork.some((n) => n.replace(/\s+/g, '') === bare))
}

export interface ResolvedLabel {
  kind: SlotKind
  group_project_id: string | null
}

/**
 * Resolve a free-text category label to a group project.
 * Order: non-work words → personal alias → team alias → project name / short name / code → unmapped work.
 * `aliases` are the ones that apply to the person whose time it is (team + their own).
 * `nonwork`: the Non-Work items admins added (Projects → Mapping), besides the built-in words.
 */
export function resolveLabel(
  label: string,
  aliases: ProjectAlias[],
  projects: GroupProject[],
  nonwork: string[] = [],
): ResolvedLabel | null {
  const text = label.trim()
  if (!text) return null
  const bare = text.replace(/\s+/g, '')
  if (NONWORK.has(bare) || nonwork.some((n) => n.replace(/\s+/g, '') === bare)) return { kind: 'nonwork', group_project_id: null }

  const key = projectNameKey(text)
  // a personal alias (your own setting) wins over a team alias with the same text
  const alias = aliases.find((a) => a.user_id && projectNameKey(a.alias) === key) ?? aliases.find((a) => projectNameKey(a.alias) === key)
  if (alias) return { kind: 'work', group_project_id: alias.group_project_id }

  const project = projects.find(
    (p) =>
      projectNameKey(p.name) === key ||
      projectNameKey(shortProjectName(p)) === key ||
      (p.code !== null && p.code.toLowerCase() === key),
  )
  if (project) return { kind: 'work', group_project_id: project.id }

  return { kind: 'work', group_project_id: null }
}
