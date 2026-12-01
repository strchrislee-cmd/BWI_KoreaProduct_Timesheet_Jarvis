// Who a project is for (적용범위) and who may change, open up, rename or delete it (2026-11-30).
// Mirrors supabase/migrations/0020_project_scope.sql so the demo and the screens follow the database rules.
//   나만 (me)        only its owner uses it
//   하위 조직 (below) its owner and everyone below them in the Org Chart
//   전체 (all)       everyone — every project from before, and the master sheet's
import { below } from './org.js'
import type { GroupProject, Profile } from './types.js'

export type ProjectScope = 'me' | 'below' | 'all'

export const SCOPE_LABEL: Record<ProjectScope, string> = { me: '나만', below: '하위 조직', all: '전체' }

/** Asking the person above to open a project to their organisation (0020 project_share_requests). */
export interface ShareRequest {
  id: string
  group_project_id: string
  requested_by: string
  /** the requester's manager when asked; null: the admins */
  approver_id: string | null
  status: 'pending' | 'approved' | 'denied'
  result_scope: 'below' | 'all' | null
  decided_by: string | null
  created_at: string
  decided_at: string | null
}

/** One deletion (= hiding) of a project, and its restore if any (0020 project_deletions). */
export interface ProjectDeletion {
  id: string
  group_project_id: string | null
  name: string
  id_code: string | null
  scope: ProjectScope
  scope_owner: string | null
  created_by: string | null
  deleted_by: string | null
  deleted_at: string
  restored_by: string | null
  restored_at: string | null
}

type Person = Pick<Profile, 'id' | 'role' | 'manager_id'>
type Scoped = Pick<GroupProject, 'scope' | 'scope_owner' | 'created_by'>

export const scopeOf = (p: Scoped): ProjectScope => p.scope ?? 'all'

/** whose project it is: its owner, or its creator while it has none */
const anchorOf = (p: Scoped) => p.scope_owner ?? p.created_by ?? null

/** Is `person` the `anchor` or somewhere below them in the Org Chart? */
export function isAtOrBelow(profiles: Pick<Profile, 'id' | 'manager_id'>[], person: string | null | undefined, anchor: string | null | undefined): boolean {
  if (!person || !anchor) return false
  const managerOf = new Map(profiles.map((p) => [p.id, p.manager_id]))
  let at: string | null | undefined = person
  for (let depth = 0; at && depth <= 50; depth++) {
    if (at === anchor) return true
    at = managerOf.get(at)
  }
  return false
}

/** In this person's lists (Daily Log, quick add, Kanban …): everyone's, their own, or their organisation's. */
export function inScope(p: Scoped, personId: string, profiles: Pick<Profile, 'id' | 'manager_id'>[]): boolean {
  const s = scopeOf(p)
  if (s === 'all') return true
  if (s === 'me') return anchorOf(p) === personId
  return isAtOrBelow(profiles, personId, anchorOf(p))
}

/** Change who it is for (and ask to open it further): admins; for a project that is not everyone's, its owner and the people above them. */
export function canManageProject(p: Scoped, me: Person, profiles: Person[]): boolean {
  if (me.role === 'admin') return true
  if (scopeOf(p) === 'all') return false
  return p.scope_owner ? isAtOrBelow(profiles, p.scope_owner, me.id) : p.created_by === me.id
}

/** Rename it / change its ID code: as above, and its creator. */
export function canEditProject(p: Scoped, me: Person, profiles: Person[]): boolean {
  // L3s edit every project like admins (0024)
  return me.role === 'l3' || canManageProject(p, me, profiles) || (scopeOf(p) !== 'all' && p.created_by === me.id)
}

/** Delete (hide) and restore it: admins any (built-in rows too, 0026); L3s the projects of their own organisation that are not everyone's. */
export function canDeleteProject(p: Scoped & Pick<GroupProject, 'system_key'>, me: Person, profiles: Person[]): boolean {
  if (me.role === 'admin') return true
  if (p.system_key) return false
  if (me.role !== 'l3' || scopeOf(p) === 'all') return false
  return isAtOrBelow(profiles, p.scope_owner, me.id) || isAtOrBelow(profiles, p.created_by, me.id)
}

/** 전체 (everyone) is set by admins and L3s only; the others ask the person above them. */
export const canOpenToAll = (me: Person) => me.role === 'admin' || me.role === 'l3'

/** The deletion history: admins (all of it) and L3s (their organisation's). */
export const canSeeDeletions = (me: Person) => me.role === 'admin' || me.role === 'l3'

/** The 적용범위 choices for someone adding a project (or changing one they manage). */
export function scopeChoices(me: Person, profiles: Pick<Profile, 'id' | 'name' | 'role' | 'manager_id'>[]): { scope: ProjectScope; label: string; hint: string }[] {
  const n = below(profiles, me.id).length
  const out: { scope: ProjectScope; label: string; hint: string }[] = [
    { scope: 'me', label: SCOPE_LABEL.me, hint: '나만 씁니다' },
    { scope: 'below', label: SCOPE_LABEL.below, hint: n ? `나와 Org Chart에서 내 아래 ${n}명이 씁니다` : 'Org Chart에서 내 아래 사람이 아직 없습니다 (나만 씀)' },
  ]
  if (canOpenToAll(me)) out.push({ scope: 'all', label: SCOPE_LABEL.all, hint: '회사 모두가 씁니다' })
  return out
}

/** Ask the person above to open it: its owner (or someone above them) who cannot open it further themselves. */
export function canAskToShare(p: Scoped & Pick<GroupProject, 'hidden'>, me: Person, profiles: Person[]): boolean {
  if (p.hidden || scopeOf(p) === 'all' || canOpenToAll(me)) return false
  return canManageProject(p, me, profiles)
}

/** "나만 · 서지아" / "하위 조직 · 박팀장" / "전체" */
export function scopeText(p: Scoped, profiles: Pick<Profile, 'id' | 'name'>[]): string {
  const s = scopeOf(p)
  if (s === 'all') return SCOPE_LABEL.all
  const owner = profiles.find((x) => x.id === anchorOf(p))
  return `${SCOPE_LABEL[s]} · ${owner?.name ?? '알 수 없음'}`
}

/** The requests waiting for this person's answer (an admin also answers the ones with nobody above). */
export const sharesToAnswer = (requests: ShareRequest[], me: Person) =>
  requests.filter((r) => r.status === 'pending' && (r.approver_id === me.id || (r.approver_id === null && me.role === 'admin')))
