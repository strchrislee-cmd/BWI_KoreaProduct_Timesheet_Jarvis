// Task ID (2026-11-29, DB 0019): the project's ID code + the task's number within the project,
// e.g. NOVA-0003, 2041-0007; tasks not mapped to a project share ETC. Before 0019 the old T-0012 shows.
import type { GroupProject } from './types.js'

export const UNMAPPED_ID_CODE = 'ETC'
export const ID_CODE_PATTERN = /^[A-Z0-9]{2,6}$/

/** the code a project gets by default — the same rule as default_id_code() in 0019 */
export function defaultIdCode(p: Pick<GroupProject, 'name' | 'kind' | 'system_key'>): string {
  if (p.system_key === 'general') return 'GEN'
  if (p.system_key === 'meeting') return 'MTG'
  const num = /^\s*([0-9]{2,6})\s*-/.exec(p.name)
  if (num) return num[1]
  const name = p.kind === 'timelog' ? p.name.replace(/^00\.?\s*Timelog\s*-+\s*/i, '') : p.name
  return name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'PRJ'
}

/** a code not used yet: the base, else its first 4 characters + 2, 3, … — as unique_id_code() in 0019 */
export function uniqueIdCode(base: string, taken: Set<string>): string {
  const b = base.length < 2 ? base.padEnd(2, 'X') : base.slice(0, 6)
  let candidate = b
  for (let n = 2; candidate === UNMAPPED_ID_CODE || taken.has(candidate); n++) candidate = `${b.slice(0, 4)}${n}`
  return candidate
}

/** what is wrong with a code an admin typed (null = fine); the code is compared in capitals */
export function idCodeProblem(code: string, projects: Pick<GroupProject, 'id' | 'id_code' | 'name'>[], exceptId: string): string | null {
  const c = code.trim().toUpperCase()
  if (!ID_CODE_PATTERN.test(c)) return 'ID 코드는 영문 대문자 · 숫자 2~6자입니다.'
  if (c === UNMAPPED_ID_CODE) return 'ETC는 프로젝트가 없는 업무에 씁니다.'
  const same = projects.find((p) => p.id !== exceptId && p.id_code === c)
  return same ? `이미 쓰는 코드입니다: ${same.name}` : null
}

/** the Task ID of a task row: CODE-0003, or T-0012 while the database has no project numbers yet */
export function taskIdText(
  row: { task_no?: number | null; project_no?: number | null; group_project_id: string | null },
  projectsById: Map<string, Pick<GroupProject, 'id_code'>>,
): string {
  const code = row.group_project_id ? projectsById.get(row.group_project_id)?.id_code : UNMAPPED_ID_CODE
  if (row.project_no && code) return `${code}-${String(row.project_no).padStart(4, '0')}`
  return row.task_no ? `T-${String(row.task_no).padStart(4, '0')}` : ''
}
