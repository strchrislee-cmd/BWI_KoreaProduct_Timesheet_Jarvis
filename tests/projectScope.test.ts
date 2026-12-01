import { describe, expect, it } from 'vitest'
import {
  canAskToShare,
  canDeleteProject,
  canEditProject,
  canManageProject,
  canOpenToAll,
  inScope,
  isAtOrBelow,
  scopeChoices,
  scopeText,
  sharesToAnswer,
  type ShareRequest,
} from '../src/domain/projectScope'
import type { Role } from '../src/domain/types'

const p = (id: string, role: Role, manager_id: string | null = null) => ({ id, name: id, role, manager_id })
// lead (L3) → mgr (L2) → a, b (L1); lead → mgr2 (L2) → c (L1); other (L3) → x (L1); admin on its own
const team = [p('admin', 'admin'), p('lead', 'l3'), p('mgr', 'l2', 'lead'), p('a', 'l1', 'mgr'), p('b', 'l1', 'mgr'), p('mgr2', 'l2', 'lead'), p('c', 'l1', 'mgr2'), p('other', 'l3'), p('x', 'l1', 'other')]
const who = (id: string) => team.find((t) => t.id === id)!
const proj = (scope: 'me' | 'below' | 'all', owner: string | null, creator: string | null = owner, extra: Record<string, unknown> = {}) => ({
  scope,
  scope_owner: owner,
  created_by: creator,
  system_key: null,
  hidden: false,
  ...extra,
})
const users = (f: (id: string) => boolean) => team.map((t) => t.id).filter(f)

describe('project scope (적용범위, 0020)', () => {
  it('the Org Chart line: someone is at or below an anchor', () => {
    expect(isAtOrBelow(team, 'a', 'lead')).toBe(true)
    expect(isAtOrBelow(team, 'a', 'a')).toBe(true)
    expect(isAtOrBelow(team, 'lead', 'a')).toBe(false)
    expect(isAtOrBelow(team, 'c', 'mgr')).toBe(false)
    expect(isAtOrBelow(team, null, 'lead')).toBe(false)
  })

  it('who has a project in their lists: 나만 its owner, 하위 조직 the owner and everyone below, 전체 everyone', () => {
    expect(users((id) => inScope(proj('me', 'a'), id, team))).toEqual(['a'])
    expect(users((id) => inScope(proj('below', 'mgr'), id, team))).toEqual(['mgr', 'a', 'b'])
    expect(users((id) => inScope(proj('below', 'lead'), id, team))).toEqual(['lead', 'mgr', 'a', 'b', 'mgr2', 'c'])
    expect(users((id) => inScope(proj('all', null), id, team))).toHaveLength(team.length)
    // a project from before 0020 has no scope: everyone's
    expect(inScope({ scope: undefined, scope_owner: undefined, created_by: undefined }, 'x', team)).toBe(true)
    // no owner any more (left the company): its creator's
    expect(users((id) => inScope(proj('me', null, 'b'), id, team))).toEqual(['b'])
  })

  it('who changes who uses it: admins; the owner and the people above them, not for 전체', () => {
    const own = proj('me', 'a')
    expect(users((id) => canManageProject(own, who(id), team))).toEqual(['admin', 'lead', 'mgr', 'a'])
    expect(users((id) => canManageProject(proj('all', null), who(id), team))).toEqual(['admin'])
    // the creator below a manager's 하위 조직 project does not change it, but still renames it
    const raised = proj('below', 'mgr', 'a')
    expect(canManageProject(raised, who('a'), team)).toBe(false)
    expect(canEditProject(raised, who('a'), team)).toBe(true)
    expect(canEditProject(raised, who('b'), team)).toBe(false)
    expect(canEditProject(proj('all', null, 'a'), who('a'), team)).toBe(false)
  })

  it('L3s edit (name, ID code) every project like admins, 전체 and other lines included (0024); deleting does not change', () => {
    expect(users((id) => canEditProject(proj('all', null), who(id), team))).toEqual(['admin', 'lead', 'other'])
    expect(users((id) => canEditProject(proj('me', 'x'), who(id), team))).toEqual(['admin', 'lead', 'other', 'x'])
    expect(canDeleteProject(proj('all', null), who('lead'), team)).toBe(false)
    expect(canDeleteProject(proj('me', 'x'), who('lead'), team)).toBe(false)
  })

  it('who deletes: admins (built-in rows too); L3s their own organisation, not 전체, not built-in rows', () => {
    const own = proj('me', 'a')
    expect(users((id) => canDeleteProject(own, who(id), team))).toEqual(['admin', 'lead'])
    expect(users((id) => canDeleteProject(proj('below', 'x'), who(id), team))).toEqual(['admin', 'other'])
    expect(users((id) => canDeleteProject(proj('all', null), who(id), team))).toEqual(['admin'])
    // built-in rows: admins only (0026), never an L3 even in their organisation
    expect(canDeleteProject(proj('all', null, null, { system_key: 'leave' }), who('admin'), team)).toBe(true)
    expect(canDeleteProject(proj('below', 'lead', null, { system_key: 'pnc' }), who('lead'), team)).toBe(false)
    // made by someone in the L3's line, now owned by someone else: the L3 still deletes it
    expect(canDeleteProject(proj('me', 'other', 'c'), who('lead'), team)).toBe(true)
  })

  it('the choices when adding: 나만 · 하위 조직 for everyone, 전체 for admins and L3s', () => {
    expect(scopeChoices(who('a'), team).map((c) => c.scope)).toEqual(['me', 'below'])
    expect(scopeChoices(who('a'), team)[1].hint).toContain('아래 사람이 아직 없습니다')
    expect(scopeChoices(who('mgr'), team)[1].hint).toContain('2명')
    expect(scopeChoices(who('lead'), team).map((c) => c.scope)).toEqual(['me', 'below', 'all'])
    expect([canOpenToAll(who('admin')), canOpenToAll(who('lead')), canOpenToAll(who('mgr'))]).toEqual([true, true, false])
  })

  it('asking the person above: the owner (or above) who cannot open it to everyone themselves', () => {
    expect(canAskToShare(proj('me', 'a'), who('a'), team)).toBe(true)
    expect(canAskToShare(proj('me', 'a'), who('mgr'), team)).toBe(true)
    expect(canAskToShare(proj('me', 'a'), who('lead'), team)).toBe(false) // an L3 opens it themselves
    expect(canAskToShare(proj('me', 'a'), who('b'), team)).toBe(false)
    expect(canAskToShare(proj('all', null), who('a'), team)).toBe(false)
    expect(canAskToShare(proj('me', 'a', 'a', { hidden: true }), who('a'), team)).toBe(false)
  })

  it('the 적용범위 text and the requests waiting for an answer', () => {
    expect(scopeText(proj('me', 'a'), team)).toBe('나만 · a')
    expect(scopeText(proj('below', 'mgr'), team)).toBe('하위 조직 · mgr')
    expect(scopeText(proj('all', null), team)).toBe('전체')
    const r = (x: Partial<ShareRequest>): ShareRequest => ({ id: 'r', group_project_id: 'g', requested_by: 'a', approver_id: 'mgr', status: 'pending', result_scope: null, decided_by: null, created_at: '', decided_at: null, ...x })
    const list = [r({ id: '1' }), r({ id: '2', status: 'approved' }), r({ id: '3', approver_id: null, requested_by: 'lead' })]
    expect(sharesToAnswer(list, who('mgr')).map((x) => x.id)).toEqual(['1'])
    expect(sharesToAnswer(list, who('admin')).map((x) => x.id)).toEqual(['3'])
    expect(sharesToAnswer(list, who('a'))).toEqual([])
  })
})
