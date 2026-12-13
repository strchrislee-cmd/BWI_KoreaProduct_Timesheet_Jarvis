import type { TeamNews } from '../domain/news'
import { LEAVE_EDIT_PROBLEM, LEAVE_FOR_OTHERS_PROBLEM, type LeaveBalance, type LeaveEdit } from '../domain/leave'
import { unappliedItems } from '../domain/proposals'
import { repeatAfter, type KanbanCard, type KanbanMove, type KanbanStatus, type KanbanTask, type MoveReason } from '../domain/kanban'
import type { NewRequest, WorkRequest } from '../domain/requests'
import type { TeamsEvent } from '../domain/teams'
import type { AccessRequest } from '../domain/org'
import { readItems, type AiCleanupResult, type AiUsage, type CorrectionProposal } from '../domain/aiCleanup'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type {
  GroupProject,
  Invitation,
  InviteSent,
  LeaveRequest,
  MasterImport,
  MasterImportResult,
  MasterRow,
  OrgSettings,
  Profile,
  ProjectAlias,
  ProjectKind,
  ProjectLink,
  Role,
  TaskTemplate,
  TimeSlot,
  WorkDay,
  WorkType,
} from '../domain/types'
import { aliasConflict, projectNameKey } from '../domain/projects'
import { WORK_TYPE_GRAY, workTypeNameProblem } from '../domain/workTypes'
import { BACKUP_TABLES, type Backup, type DataStore } from './store'
import type { ProjectImportPlan } from '../domain/projectFile'
import { defaultNonworkItems, nonworkNameProblem, sortNonwork, type NonworkItem } from '../domain/nonwork'
import { idCodeProblem } from '../domain/taskIds'
import type { ProjectDeletion, ProjectScope, ShareRequest } from '../domain/projectScope'
import { QUICK_NOTE_MAX, quickLinkProblem, type QuickLink, type QuickLinkNote } from '../domain/quickLinks'
import type { CardMerge } from '../domain/cardMerges'
import { postProblem, type BoardComment, type BoardPost, type BoardPostEdit, type BoardRead, type BoardTag } from '../domain/board'
import { cleanPlan, planProblem, type PlanEvent, type PlanEventInput } from '../domain/planner'
import { currentPushEndpoint } from '../lib/push'
import { CHIP_CHARS } from '../domain/chips'
import { momentContent, momentProblem, type CardTask, type GalaxyAiRun, type GalaxySuggestion, type MomentInput, type SuggestionStatus, type TaskMoment } from '../domain/galaxy'
import { WIKI_LIMITS, wikiPageProblem, type WikiComment, type WikiPage } from '../domain/wiki'

type Result<T> = { data: T | null; error: { message: string } | null }

/** manager / team arrive with migration 0013; until then a profile has neither */
const withOrg = (p: Profile): Profile => ({ ...p, manager_id: p.manager_id ?? null, team: p.team ?? '', job_title: p.job_title ?? '' })

/** a database function a later DB change adds (not run yet) */
const missingFn = (res: Result<unknown>, name: string) =>
  !!res.error && /could not find the function|does not exist/i.test(res.error.message) && res.error.message.includes(name)
/** a table a later DB change adds (not run yet) */
const missingTable = (res: Result<unknown>, name: string) =>
  !!res.error && /does not exist|could not find the table|schema cache/i.test(res.error.message) && res.error.message.includes(name)
const NEEDS_0020 = '이 기능은 DB 변경 0020(적용범위)을 실행한 뒤에 쓸 수 있습니다.'
const NEEDS_0021 = '퀵링크는 DB 변경 0021을 실행한 뒤에 쓸 수 있습니다.'
const NEEDS_0022 = '서버 알림은 DB 변경 0022를 실행한 뒤에 쓸 수 있습니다.'
const NEEDS_0025 = '카드 합치기는 DB 변경 0025를 실행한 뒤에 쓸 수 있습니다.'
const NEEDS_0027 = '게시판은 DB 변경 0027을 실행한 뒤에 쓸 수 있습니다.'
const NEEDS_0033 = '글 수정은 DB 변경 0033(온보딩안내서)을 실행한 뒤에 할 수 있습니다.'
const NEEDS_0036 = '이 기능(수정 제안 사유 · 다시 요청 · 잔여휴가)은 DB 변경 0036을 실행한 뒤에 쓸 수 있습니다.'
const NEEDS_0037 = '이 기능(공지 읽음 확인 · 입사일 · Gantt Planner)은 DB 변경 0037을 실행한 뒤에 쓸 수 있습니다.'
const NEEDS_0028 = '게시판 사진은 DB 변경 0028(사진 저장소)을 실행한 뒤에 쓸 수 있습니다.'
const NEEDS_0029 = '팀 링크로 전환 · 새로운 소식은 DB 변경 0029를 실행한 뒤에 쓸 수 있습니다.'
const NEEDS_0030 = '카드 삭제는 DB 변경 0030을 실행한 뒤에 쓸 수 있습니다.'
const NEEDS_0031 = 'Parental leave · Gemba walk는 DB 변경 0031을 실행한 뒤에 쓸 수 있습니다.'
const NEEDS_0042 = 'Galaxy 모멘트 · 제안선은 DB 변경 0042를 실행한 뒤에 쓸 수 있습니다.'
const NEEDS_0043 = '모멘트 사진은 DB 변경 0043(사진 저장소)을 실행한 뒤에 쓸 수 있습니다.'
const NEEDS_0044 = 'Galaxy AI는 DB 변경 0044 · 0045를 실행한 뒤에 쓸 수 있습니다.'
const NEEDS_0046 = '위키 · 모멘트 번호(M1)는 DB 변경 0046을 실행한 뒤에 쓸 수 있습니다.'
/** a moment as read: M numbers and the Content arrive with 0046 (until then: 0 and none) */
const asMoment = ({ kanban_cards: _card, ...m }: TaskMoment & { kanban_cards?: unknown }): TaskMoment => ({ ...m, seq: m.seq ?? 0, content: m.content ?? null })

function must<T>(res: Result<T>): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

const PROJECT_COLUMNS =
  'id, code, name, kind, system_key, counts_toward_total, sort_order, status, hidden, manual, sheet_name, first_seen_import_id, last_seen_import_id, created_at'
const SLOT_COLUMNS = 'user_id, work_date, slot_index, kind, group_project_id, label, description, details, focus, work_type_id'

export class SupabaseStore implements DataStore {
  readonly mode = 'supabase' as const
  private sb: SupabaseClient

  constructor(url: string, anonKey: string) {
    this.sb = createClient(url, anonKey)
  }

  private async userId(): Promise<string> {
    const { data } = await this.sb.auth.getSession()
    if (!data.session) throw new Error('Not signed in')
    return data.session.user.id
  }

  async currentUser() {
    const { data } = await this.sb.auth.getSession()
    if (!data.session) return null
    const p = must<Profile | null>(await this.sb.from('profiles').select('*').eq('id', data.session.user.id).maybeSingle())
    return p && withOrg(p)
  }
  async sendMagicLink(email: string) {
    const { error } = await this.sb.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
    })
    if (error) throw new Error(error.message)
  }
  async signInWithPassword(email: string, password: string) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password })
    if (error) throw new Error(error.message)
  }
  async changePassword(password: string) {
    const { error } = await this.sb.auth.updateUser({ password })
    if (error) throw new Error(error.message)
  }
  async signOut() {
    // this browser stops getting my server reminders (best effort: a shared PC is not reminded for me)
    try {
      const endpoint = await currentPushEndpoint()
      if (endpoint) await this.sb.rpc('delete_push_subscription', { p_endpoint: endpoint })
    } catch {
      // signing out never fails on this
    }
    await this.sb.auth.signOut()
  }
  onAuthChange(cb: () => void) {
    const { data } = this.sb.auth.onAuthStateChange(() => cb())
    return () => data.subscription.unsubscribe()
  }

  async exportBackup(): Promise<Backup> {
    const tables: Record<string, unknown> = {}
    for (const table of BACKUP_TABLES) {
      const rows: unknown[] = []
      // 1000 rows per request (the API's limit)
      for (let at = 0; ; at += 1000) {
        const { data, error } = await this.sb.from(table).select('*').range(at, at + 999)
        // a table a later DB change adds (not run yet) is left out
        if (error && /does not exist|could not find the table/i.test(error.message)) break
        if (error) throw new Error(`${table}: ${error.message}`)
        rows.push(...(data ?? []))
        if (!data || data.length < 1000) break
      }
      tables[table] = rows
    }
    return { app: 'TeamEmbedded', mode: this.mode, exported_at: new Date().toISOString(), tables }
  }

  async listProfiles() {
    return must<Profile[]>(await this.sb.from('profiles').select('*').order('name')).map(withOrg)
  }
  async updateProfile(id: string, patch: Partial<Profile>) {
    must(await this.sb.from('profiles').update(patch).eq('id', id))
  }
  async getOrgSettings() {
    // ai_daily_limit arrives with migration 0014, chip_chars with 0034, galaxy_ai_* with 0044
    const s = must<Partial<OrgSettings>>(await this.sb.from('org_settings').select('*').eq('id', 1).single())
    return {
      ai_enabled: !!s.ai_enabled,
      ai_model: s.ai_model ?? '',
      ai_daily_limit: s.ai_daily_limit ?? 10,
      chip_chars: s.chip_chars ?? CHIP_CHARS,
      // 0044
      galaxy_ai_enabled: !!s.galaxy_ai_enabled,
      galaxy_ai_monthly_usd: Number(s.galaxy_ai_monthly_usd ?? 10),
    }
  }
  async updateOrgSettings(patch: Partial<OrgSettings>) {
    must(await this.sb.from('org_settings').update(patch).eq('id', 1))
  }

  async listProjects() {
    // owner_id comes with 0016, id_code with 0019 and scope with 0020; before they are run, read without them
    const read = async (extra: string) => (await this.sb.from('group_projects').select(`${PROJECT_COLUMNS}${extra}`)) as unknown as Result<GroupProject[]>
    let res = await read(', owner_id, id_code, scope, scope_owner, created_by')
    if (res.error && /scope|created_by/.test(res.error.message)) res = await read(', owner_id, id_code')
    if (res.error && /id_code/.test(res.error.message)) res = await read(', owner_id')
    if (res.error && /owner_id/.test(res.error.message)) res = await read('')
    return must<GroupProject[]>(res)
  }
  async setProjectIdCode(projectId: string, code: string) {
    const c = code.trim().toUpperCase()
    const problem = idCodeProblem(c, await this.listProjects(), projectId)
    if (problem) throw new Error(problem)
    // 0020: the owner of a project that is not everyone's changes it too (through the database function)
    const res = await this.sb.rpc('set_project_id_code', { p_id: projectId, p_code: c })
    if (missingFn(res, 'set_project_id_code')) must(await this.sb.from('group_projects').update({ id_code: c }).eq('id', projectId))
    else must(res)
  }
  async listAliases() {
    return must<ProjectAlias[]>(await this.sb.from('project_aliases').select('id, group_project_id, alias, created_by, user_id'))
  }
  async addAlias(groupProjectId: string, alias: string, personal: boolean) {
    const created_by = await this.userId()
    const user_id = personal ? created_by : null
    // the unique indexes cover team aliases and each user's own; a personal alias must not shadow a team one either
    aliasConflict(await this.listAliases(), alias.trim(), user_id)
    must(await this.sb.from('project_aliases').insert({ group_project_id: groupProjectId, alias: alias.trim(), created_by, user_id }))
  }
  async deleteAlias(id: string) {
    must(await this.sb.from('project_aliases').delete().eq('id', id))
  }
  async addProject(input: { name: string; code: string | null; kind: ProjectKind; scope?: ProjectScope }) {
    const scope = input.scope ?? 'all'
    const res = await this.sb.rpc('add_group_project', { p_name: input.name, p_code: input.code, p_kind: input.kind, p_scope: scope })
    // before 0020: the old version (admins, for everyone)
    if (missingFn(res, 'add_group_project')) {
      if (scope !== 'all') throw new Error(NEEDS_0020)
      must(await this.sb.rpc('add_group_project', { p_name: input.name, p_code: input.code, p_kind: input.kind }))
      return
    }
    must(res)
  }
  async removeProject(id: string) {
    return must<'deleted' | 'hidden'>(await this.sb.rpc('remove_group_project', { p_id: id }))
  }
  async renameProject(id: string, name: string) {
    const clean = name.replace(/\s+/g, ' ').trim()
    if (!clean) throw new Error('project name is required')
    // 0020: through the database function (the owner of a project that is not everyone's renames it too)
    const res = await this.sb.rpc('rename_group_project', { p_id: id, p_name: clean })
    if (!missingFn(res, 'rename_group_project')) return void must(res)
    const same = must<{ id: string }[]>(await this.sb.from('group_projects').select('id').eq('name_key', projectNameKey(clean)).neq('id', id))
    if (same.length) throw new Error(`이미 있는 프로젝트입니다: ${clean}`)
    must(await this.sb.from('group_projects').update({ name: clean }).eq('id', id))
  }
  async reorderProjects(updates: { id: string; sort_order: number }[]) {
    const res = await this.sb.rpc('reorder_group_projects', { p_updates: updates })
    if (!missingFn(res, 'reorder_group_projects')) return void must(res)
    // before 0024: admins only, row by row
    for (const u of updates) must(await this.sb.from('group_projects').update({ sort_order: u.sort_order }).eq('id', u.id))
  }
  async importProjectList(plan: ProjectImportPlan) {
    const created_by = await this.userId()
    for (const { id, ...patch } of plan.updates) must(await this.sb.from('group_projects').update(patch).eq('id', id))
    for (const { aliases, ...row } of plan.inserts) {
      const { id } = must<{ id: string }>(await this.sb.from('group_projects').insert(row).select('id').single())
      for (const alias of aliases) must(await this.sb.from('project_aliases').insert({ group_project_id: id, alias, created_by }))
    }
    for (const a of plan.aliasInserts) must(await this.sb.from('project_aliases').insert({ group_project_id: a.projectId, alias: a.alias, created_by }))
  }
  async restoreProject(id: string) {
    const res = await this.sb.rpc('restore_group_project', { p_id: id })
    if (missingFn(res, 'restore_group_project')) must(await this.sb.from('group_projects').update({ hidden: false }).eq('id', id))
    else must(res)
  }
  async setProjectScope(id: string, scope: ProjectScope) {
    const res = await this.sb.rpc('set_project_scope', { p_id: id, p_scope: scope })
    if (missingFn(res, 'set_project_scope')) throw new Error(NEEDS_0020)
    must(res)
  }
  async listShareRequests() {
    const res = await this.sb.from('project_share_requests').select('*').order('created_at', { ascending: false })
    if (missingTable(res, 'project_share_requests')) return []
    return must<ShareRequest[]>(res)
  }
  async requestProjectShare(projectId: string) {
    const res = await this.sb.rpc('request_project_share', { p_id: projectId })
    if (missingFn(res, 'request_project_share')) throw new Error(NEEDS_0020)
    must(res)
  }
  async decideProjectShare(requestId: string, approve: boolean, toAll: boolean) {
    must(await this.sb.rpc('decide_project_share', { p_id: requestId, p_approve: approve, p_all: toAll }))
  }
  async listProjectDeletions() {
    const res = await this.sb.from('project_deletions').select('*').order('deleted_at', { ascending: false })
    if (missingTable(res, 'project_deletions')) return []
    return must<ProjectDeletion[]>(res)
  }

  async listQuickLinks() {
    const res = await this.sb.from('quick_links').select('*')
    if (missingTable(res, 'quick_links')) return []
    return must<QuickLink[]>(res)
  }
  async addQuickLink(link: { title: string; description: string; url: string; team: string | null; source_link_id?: string | null }) {
    const problem = quickLinkProblem(link)
    if (problem) throw new Error(problem)
    const list = await this.listQuickLinks()
    const sort_order = Math.max(0, ...list.filter((l) => l.team === link.team).map((l) => l.sort_order)) + 1
    const res = await this.sb.from('quick_links').insert({ ...link, title: link.title.trim(), url: link.url.trim(), source_link_id: link.source_link_id ?? null, sort_order })
    if (missingTable(res, 'quick_links')) throw new Error(NEEDS_0021)
    must(res)
  }
  async updateQuickLink(id: string, patch: { title: string; description: string; url: string }) {
    const problem = quickLinkProblem(patch)
    if (problem) throw new Error(problem)
    const rows = must<{ id: string }[]>(await this.sb.from('quick_links').update({ title: patch.title.trim(), description: patch.description, url: patch.url.trim() }).eq('id', id).select('id'))
    if (!rows.length) throw new Error('만든 사람(팀 링크는 관리자도)만 고칠 수 있습니다')
  }
  async deleteQuickLink(id: string) {
    const rows = must<{ id: string }[]>(await this.sb.from('quick_links').delete().eq('id', id).select('id'))
    if (!rows.length) throw new Error('만든 사람(팀 링크는 관리자도)만 지울 수 있습니다')
  }
  async listQuickLinkNotes(linkId: string) {
    return must<QuickLinkNote[]>(await this.sb.from('quick_link_notes').select('*').eq('link_id', linkId).order('created_at'))
  }
  async shareQuickLink(id: string) {
    const res = await this.sb.rpc('share_quick_link', { p_id: id })
    if (missingFn(res, 'share_quick_link')) throw new Error(NEEDS_0029)
    must(res)
  }
  async addQuickLinkNote(linkId: string, body: string) {
    const text = body.trim()
    if (!text) throw new Error('메모를 적어 주세요')
    if (text.length > QUICK_NOTE_MAX) throw new Error(`메모는 ${QUICK_NOTE_MAX}자까지입니다`)
    must(await this.sb.from('quick_link_notes').insert({ link_id: linkId, body: text }))
  }
  async deleteQuickLinkNote(id: string) {
    must(await this.sb.from('quick_link_notes').delete().eq('id', id))
  }

  async savePushSubscription(sub: { endpoint: string; p256dh: string; auth: string; user_agent: string }) {
    const res = await this.sb.rpc('save_push_subscription', { p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth, p_user_agent: sub.user_agent })
    if (missingFn(res, 'save_push_subscription')) throw new Error(NEEDS_0022)
    must(res)
  }
  async sendTestPush() {
    return this.callApi<{ sent: number; failed: number; errors: string[] }>('/api/push?action=test', {}, '서버 알림을 보내지 못했습니다')
  }
  async latestImport() {
    return must<MasterImport | null>(
      await this.sb.from('master_imports').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    )
  }
  async applyMasterImport(input: { fileName: string; contentHash: string; rows: MasterRow[] }) {
    return must<MasterImportResult>(
      await this.sb.rpc('apply_master_import', {
        p_file_name: input.fileName,
        p_source: 'manual',
        p_content_hash: input.contentHash,
        p_rows: input.rows,
      }),
    )
  }

  async listSlots(userId: string, from: string, to: string) {
    // a long period has more rows than the API returns at once (1000): read it page by page
    const PAGE = 1000
    const out: TimeSlot[] = []
    for (let at = 0; ; at += PAGE) {
      const page = must<TimeSlot[]>(
        await this.sb
          .from('time_slots')
          .select(SLOT_COLUMNS)
          .eq('user_id', userId)
          .gte('work_date', from)
          .lte('work_date', to)
          .order('work_date')
          .order('slot_index')
          .range(at, at + PAGE - 1),
      )
      out.push(...page)
      if (page.length < PAGE) return out
    }
  }
  async saveSlots(slots: TimeSlot[]) {
    if (!slots.length) return
    must(await this.sb.from('time_slots').upsert(slots, { onConflict: 'user_id,work_date,slot_index' }))
  }
  async clearSlots(userId: string, date: string, slotIndexes: number[]) {
    if (!slotIndexes.length) return
    must(await this.sb.from('time_slots').delete().match({ user_id: userId, work_date: date }).in('slot_index', slotIndexes))
  }
  async replaceDay(userId: string, date: string, slots: TimeSlot[]) {
    must(await this.sb.from('time_slots').delete().match({ user_id: userId, work_date: date }))
    if (slots.length) must(await this.sb.from('time_slots').insert(slots))
  }

  async getWorkDay(userId: string, date: string) {
    return must<WorkDay | null>(
      await this.sb.from('work_days').select('user_id, work_date, start_time, end_time').match({ user_id: userId, work_date: date }).maybeSingle(),
    )
  }
  async saveWorkDay(day: WorkDay) {
    must(await this.sb.from('work_days').upsert(day, { onConflict: 'user_id,work_date' }))
  }

  async listNonworkItems() {
    const res = await this.sb.from('nonwork_items').select('id, name, sort_order')
    // before 0018 is run: the built-in 점심 · 휴식 · 퇴근
    if (res.error && /nonwork_items/.test(res.error.message)) return defaultNonworkItems()
    return sortNonwork(must<NonworkItem[]>(res))
  }
  async addNonworkItem(name: string) {
    const list = await this.listNonworkItems()
    const problem = nonworkNameProblem(name, list)
    if (problem) throw new Error(problem)
    const next = Math.max(0, ...list.map((x) => x.sort_order)) + 1
    must(await this.sb.from('nonwork_items').insert({ name: name.replace(/\s+/g, ' ').trim(), sort_order: next }))
  }
  async deleteNonworkItem(id: string) {
    must(await this.sb.from('nonwork_items').delete().eq('id', id))
  }

  async listWorkTypes() {
    return must<WorkType[]>(await this.sb.from('work_types').select('id, name, sort_order, color, hidden, created_at'))
  }
  async addWorkType(name: string) {
    const list = await this.listWorkTypes()
    const problem = workTypeNameProblem(name, list)
    if (problem) throw new Error(problem)
    const sort_order = Math.max(0, ...list.map((w) => w.sort_order)) + 1
    must(await this.sb.from('work_types').insert({ name: name.replace(/\s+/g, ' ').trim(), sort_order, color: WORK_TYPE_GRAY }))
  }
  async updateWorkType(id: string, patch: Partial<Pick<WorkType, 'name' | 'color' | 'hidden'>>) {
    const clean = { ...patch }
    if (patch.name !== undefined) {
      const problem = workTypeNameProblem(patch.name, await this.listWorkTypes(), id)
      if (problem) throw new Error(problem)
      clean.name = patch.name.replace(/\s+/g, ' ').trim()
    }
    must(await this.sb.from('work_types').update(clean).eq('id', id))
  }
  async reorderWorkTypes(updates: { id: string; sort_order: number }[]) {
    for (const u of updates) must(await this.sb.from('work_types').update({ sort_order: u.sort_order }).eq('id', u.id))
  }
  async removeWorkType(id: string) {
    return must<'deleted' | 'hidden'>(await this.sb.rpc('remove_work_type', { p_id: id }))
  }

  async listTemplates(userId: string) {
    return must<TaskTemplate[]>(
      await this.sb
        .from('task_templates')
        .select('id, user_id, kind, group_project_id, label, description, work_type_id, sort_order, color, created_at')
        .eq('user_id', userId)
        .order('sort_order')
        .order('created_at'),
    )
  }
  async addTemplate(template: Omit<TaskTemplate, 'id'>) {
    return must<{ id: string }>(await this.sb.from('task_templates').insert(template).select('id').single()).id
  }
  async updateTemplate(id: string, patch: Partial<Pick<TaskTemplate, 'color' | 'description' | 'sort_order'>>) {
    must(await this.sb.from('task_templates').update(patch).eq('id', id))
  }
  async deleteTemplate(id: string) {
    must(await this.sb.from('task_templates').delete().eq('id', id))
  }

  async setProjectOwner(projectId: string, ownerId: string | null) {
    must(await this.sb.from('group_projects').update({ owner_id: ownerId }).eq('id', projectId))
  }
  async listProjectLinks() {
    const res = await this.sb.from('project_links').select('id, project_id, url, title, created_by, created_at').order('created_at')
    // before 0016 is run there are no links yet
    if (res.error && /project_links/.test(res.error.message)) return []
    return must<ProjectLink[]>(res)
  }
  async addProjectLink(link: { project_id: string; url: string; title: string }) {
    must(await this.sb.from('project_links').insert({ project_id: link.project_id, url: link.url.trim(), title: link.title.trim() }))
  }
  async deleteProjectLink(id: string) {
    must(await this.sb.from('project_links').delete().eq('id', id))
  }
  async listProjectSlots(from: string, to: string, projectId?: string) {
    const out: TimeSlot[] = []
    for (let at = 0; ; at += 1000) {
      let q = this.sb.from('time_slots').select(SLOT_COLUMNS).eq('kind', 'work').gte('work_date', from).lte('work_date', to)
      if (projectId) q = q.eq('group_project_id', projectId)
      const page = must<TimeSlot[]>(await q.order('work_date').order('user_id').order('slot_index').range(at, at + 999))
      out.push(...page)
      if (page.length < 1000) return out
    }
  }
  /** Kanban rows by one column; with the Task ID (0017), or without it before 0017 is run */
  private async kanbanBy(column: 'user_id' | 'group_project_id', value: string, withDeleted: boolean) {
    const cols = 'id, user_id, group_project_id, label, work_type_id, description, status, sort_order, created_at, updated_at, done_at'
    const read = async (select: string) => (await this.sb.from('kanban_cards').select(select).eq(column, value).order('sort_order')) as unknown as Result<KanbanCard[]>
    // before 0039 there is no repeat, before 0030 no deleted_at (nothing is deleted then), before 0019 no project_no, before 0017 no task_no
    let res = await read(`${cols}, task_no, project_no, deleted_at, repeat`)
    if (res.error && /repeat/.test(res.error.message)) res = await read(`${cols}, task_no, project_no, deleted_at`)
    if (res.error && /deleted_at/.test(res.error.message)) res = await read(`${cols}, task_no, project_no`)
    if (res.error && /project_no/.test(res.error.message)) res = await read(`${cols}, task_no`)
    if (res.error && /task_no/.test(res.error.message)) res = await read(cols)
    const rows = must(res)
    return withDeleted ? rows : rows.filter((r) => !r.deleted_at)
  }
  async listProjectKanban(projectId: string) {
    return this.kanbanBy('group_project_id', projectId, true)
  }
  async listCardTasks() {
    const out: CardTask[] = []
    // before 0030 there is no deleted_at (nothing is deleted then)
    let cols = 'id, group_project_id, label, work_type_id, description, deleted_at'
    for (let at = 0; ; at += 1000) {
      let res = (await this.sb.from('kanban_cards').select(cols).order('id').range(at, at + 999)) as unknown as Result<CardTask[]>
      if (res.error && /deleted_at/.test(res.error.message)) {
        cols = 'id, group_project_id, label, work_type_id, description'
        res = (await this.sb.from('kanban_cards').select(cols).order('id').range(at, at + 999)) as unknown as Result<CardTask[]>
      }
      const page = must(res)
      out.push(...page)
      if (page.length < 1000) return out
    }
  }

  async listKanban(userId: string, withDeleted = false) {
    return this.kanbanBy('user_id', userId, withDeleted)
  }
  async setKanbanCardsDeleted(ids: string[], deleted: boolean) {
    if (!ids.length) return
    const res = await this.sb.from('kanban_cards').update({ deleted_at: deleted ? new Date().toISOString() : null }).in('id', ids).select('id')
    if (res.error && /deleted_at/.test(res.error.message)) throw new Error(NEEDS_0030)
    const rows = must<{ id: string }[]>(res)
    if (rows.length < ids.length) throw new Error('내 카드만 지우거나 되돌릴 수 있습니다')
  }
  async renameTask(cardId: string, description: string) {
    const res = await this.sb.rpc('rename_task', { p_card: cardId, p_description: description })
    if (res.error && /rename_task/.test(res.error.message)) throw new Error('Task 이름 바꾸기는 DB 변경 0019를 실행한 뒤에 쓸 수 있습니다.')
    return must<string>(res)
  }
  async retagTasks(cardIds: string[], projectId: string, label: string, typeId: string | null) {
    const res = await this.sb.rpc('retag_tasks', { p_cards: cardIds, p_project: projectId, p_label: label, p_type: typeId })
    if (missingFn(res, 'retag_tasks')) throw new Error('Project · Type 바꾸기는 DB 변경 0035를 실행한 뒤에 쓸 수 있습니다.')
    must(res)
  }
  async listCardMerges() {
    const res = await this.sb.from('kanban_merges').select('*').order('merged_at')
    if (missingTable(res, 'kanban_merges')) return []
    return must<CardMerge[]>(res)
  }
  async mergeKanbanCards(fromId: string, toId: string) {
    const res = await this.sb.rpc('merge_kanban_cards', { p_from: fromId, p_to: toId })
    if (missingFn(res, 'merge_kanban_cards')) throw new Error(NEEDS_0025)
    must(res)
  }
  async undoKanbanMerge(id: string) {
    const res = await this.sb.rpc('undo_kanban_merge', { p_id: id })
    if (missingFn(res, 'undo_kanban_merge')) throw new Error(NEEDS_0025)
    must(res)
  }
  async listTeamNews(since: string) {
    const res = await this.sb.from('team_news').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(300)
    if (missingTable(res, 'team_news')) return []
    return must<TeamNews[]>(res)
  }
  async listNewsReads(since: string) {
    // a read comes after the news it is about: reads since `since` cover every news item shown
    const res = await this.sb.from('team_news_reads').select('news_id').gte('read_at', since).limit(2000)
    if (missingTable(res, 'team_news_reads')) return []
    return must<{ news_id: string }[]>(res).map((r) => r.news_id)
  }
  async markNewsRead(ids: string[]) {
    if (!ids.length) return
    const user_id = await this.userId()
    const res = await this.sb.from('team_news_reads').upsert(ids.map((news_id) => ({ user_id, news_id })), { onConflict: 'user_id,news_id', ignoreDuplicates: true })
    if (missingTable(res, 'team_news_reads')) throw new Error(NEEDS_0029)
    must(res)
  }
  async listBoardPosts() {
    const res = (await this.sb.from('board_posts').select('*, board_comments(count)').order('created_at', { ascending: false })) as Result<(BoardPost & { board_comments: { count: number }[] })[]>
    if (missingTable(res, 'board_posts')) return []
    return must(res).map(({ board_comments, ...p }) => ({ ...p, comment_count: board_comments?.[0]?.count ?? 0 }))
  }
  async saveBoardPost(post: { id?: string; title: string; body: unknown; body_text: string; tags: BoardTag[]; note?: string }) {
    const problem = postProblem({ title: post.title, tags: post.tags, text: post.body_text })
    if (problem) throw new Error(problem)
    const row = { title: post.title.trim(), body: post.body, body_text: post.body_text, tags: post.tags }
    if (post.id) {
      // an edit, with its 수정 내용 for the history of 온보딩안내서 posts (0033)
      const res = await this.sb.rpc('update_board_post', { p_id: post.id, p_title: row.title, p_body: row.body, p_body_text: row.body_text, p_tags: row.tags, p_note: post.note ?? '' })
      if (missingFn(res, 'update_board_post')) throw new Error(NEEDS_0033)
      must(res)
      return post.id
    }
    const res = await this.sb.from('board_posts').insert(row).select('id').single()
    if (missingTable(res, 'board_posts')) throw new Error(NEEDS_0027)
    return must<{ id: string }>(res).id
  }
  async listBoardPostEdits(postId: string) {
    const res = await this.sb.from('board_post_edits').select('*').eq('post_id', postId).order('edited_at', { ascending: false })
    if (missingTable(res, 'board_post_edits')) return []
    return must<BoardPostEdit[]>(res)
  }
  async deleteBoardPost(id: string) {
    must(await this.sb.from('board_posts').delete().eq('id', id))
  }
  async setBoardPin(id: string, pinned: boolean) {
    const res = await this.sb.rpc('set_board_pin', { p_id: id, p_pinned: pinned })
    if (missingFn(res, 'set_board_pin')) throw new Error(NEEDS_0027)
    must(res)
  }
  async listBoardComments(postId: string) {
    const res = await this.sb.from('board_comments').select('*').eq('post_id', postId).order('created_at')
    if (missingTable(res, 'board_comments')) return []
    return must<BoardComment[]>(res)
  }
  async addBoardComment(postId: string, body: string) {
    const text = body.trim()
    if (!text) throw new Error('댓글을 입력하세요.')
    must(await this.sb.from('board_comments').insert({ post_id: postId, body: text.slice(0, 2000) }))
  }
  async deleteBoardComment(id: string) {
    must(await this.sb.from('board_comments').delete().eq('id', id))
  }
  async listBoardReads() {
    const res = await this.sb.from('board_reads').select('post_id')
    if (missingTable(res, 'board_reads')) return []
    return must<{ post_id: string }[]>(res).map((r) => r.post_id)
  }
  async markBoardRead(postId: string) {
    const user_id = await this.userId()
    const res = await this.sb.from('board_reads').upsert({ user_id, post_id: postId }, { onConflict: 'user_id,post_id', ignoreDuplicates: true })
    if (!missingTable(res, 'board_reads')) must(res)
  }
  async listBoardPostReads(postId: string) {
    const res = await this.sb.rpc('board_post_reads', { p_post: postId })
    if (missingFn(res, 'board_post_reads')) throw new Error(NEEDS_0037)
    return must<BoardRead[]>(res)
  }
  async renotifyBoardPost(postId: string) {
    const res = await this.sb.rpc('renotify_board_post', { p_post: postId })
    if (missingFn(res, 'renotify_board_post')) throw new Error(NEEDS_0037)
    return must<string>(res)
  }
  async uploadBoardImage(image: Blob, ext: 'webp' | 'png' | 'jpg') {
    const path = `${await this.userId()}/${crypto.randomUUID()}.${ext}`
    const { error } = await this.sb.storage.from('board').upload(path, image, { contentType: image.type || `image/${ext}`, upsert: false })
    if (error) throw new Error(/bucket not found/i.test(error.message) ? NEEDS_0028 : error.message)
    return path
  }
  async boardImageUrls(paths: string[]) {
    if (!paths.length) return {}
    const { data, error } = await this.sb.storage.from('board').createSignedUrls(paths, 3600)
    if (error) return {}
    const out: Record<string, string> = {}
    for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl
    return out
  }
  async addKanbanCard(card: KanbanTask & { user_id: string; status: KanbanStatus; sort_order: number; repeat?: boolean }, reason: MoveReason) {
    const done_at = card.status === 'done' ? new Date().toISOString() : null
    // the repeat column (0039) only when it is set: a plain card still saves before 0039
    const { repeat, ...rest } = card
    const row = { ...rest, done_at, ...(repeat || card.status === 'repeat' ? { repeat: true } : {}) }
    const { id } = must<{ id: string }>(await this.sb.from('kanban_cards').insert(row).select('id').single())
    must(await this.sb.from('kanban_moves').insert({ card_id: id, user_id: card.user_id, from_status: null, to_status: card.status, reason }))
    return id
  }
  async moveKanbanCard(card: KanbanCard, to: KanbanStatus, sortOrder: number, reason: MoveReason, note?: string) {
    const now = new Date().toISOString()
    const changed = card.status !== to
    // the Repeat mark (0039) only when it changes: other moves still save before 0039
    const repeat = repeatAfter(card, to)
    const flag = repeat !== !!card.repeat ? { repeat } : {}
    const patch = changed ? { status: to, sort_order: sortOrder, updated_at: now, done_at: to === 'done' ? now : null, ...flag } : { sort_order: sortOrder }
    must(await this.sb.from('kanban_cards').update(patch).eq('id', card.id))
    if (changed) must(await this.sb.from('kanban_moves').insert({ card_id: card.id, user_id: card.user_id, from_status: card.status, to_status: to, reason, ...(note?.trim() ? { note: note.trim() } : {}) }))
  }
  async deleteKanbanCard(id: string) {
    must(await this.sb.from('kanban_cards').delete().eq('id', id))
  }
  async updateKanbanTask(id: string, task: KanbanTask & { repeat?: boolean }) {
    // the same project only: the Task ID number belongs to the project
    const flag = task.repeat !== undefined ? { repeat: task.repeat } : {}
    must(await this.sb.from('kanban_cards').update({ label: task.label, work_type_id: task.work_type_id, description: task.description, updated_at: new Date().toISOString(), ...flag }).eq('id', id))
  }
  async taskHasSlots(userId: string, task: KanbanTask) {
    // cells are saved trimmed (gridModel applyText), as the card's task is. time_slots has no id column (its key
    // is user · date · half hour): asking for id failed every time, so drafts were never taken over (fixed 2026-12-04)
    let q = this.sb.from('time_slots').select('slot_index').eq('user_id', userId).eq('kind', 'work').eq('description', task.description)
    q = task.group_project_id ? q.eq('group_project_id', task.group_project_id) : q.is('group_project_id', null).eq('label', task.label)
    q = task.work_type_id ? q.eq('work_type_id', task.work_type_id) : q.is('work_type_id', null)
    return must<{ slot_index: number }[]>(await q.limit(1)).length > 0
  }
  async listKanbanMoves(userId: string, since: string) {
    const read = async (columns: string) =>
      (await this.sb.from('kanban_moves').select(columns).eq('user_id', userId).gte('moved_at', since).order('moved_at')) as unknown as Result<KanbanMove[]>
    const res = await read('id, card_id, user_id, from_status, to_status, reason, moved_at, note')
    // before migration 0015 there is no note: read the moves without it
    if (res.error && /note/.test(res.error.message)) return must(await read('id, card_id, user_id, from_status, to_status, reason, moved_at'))
    return must(res)
  }

  async listAccessRequests() {
    return must<AccessRequest[]>(
      await this.sb.from('access_requests').select('id, requester_id, owner_id, status, created_at, decided_at, expires_at').order('created_at', { ascending: false }),
    )
  }
  async requestAccess(ownerId: string) {
    const { data } = await this.sb.auth.getSession()
    must(await this.sb.from('access_requests').insert({ requester_id: data.session?.user.id, owner_id: ownerId }))
  }
  async decideAccessRequest(id: string, approve: boolean, hours?: number) {
    must(await this.sb.rpc('decide_access_request', { p_id: id, p_approve: approve, p_hours: hours ?? null }))
  }

  async setAiKey(key: string | null) {
    must(await this.sb.rpc('set_ai_key', { p_key: key ?? '' }))
  }
  async aiKeyHint() {
    return must<string | null>(await this.sb.rpc('ai_key_hint')) ?? null
  }
  async listAiUsage(since: string) {
    const rows = must<AiUsage[]>(await this.sb.from('ai_usage').select('*').gte('created_at', since).order('created_at', { ascending: false }))
    return rows.map((r) => ({ ...r, cost_usd: Number(r.cost_usd) }))
  }
  /** a POST to one of the app's server functions, as the signed-in user */
  private async callApi<T>(path: string, body: unknown, failed: string): Promise<T> {
    const { data } = await this.sb.auth.getSession()
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
      body: JSON.stringify(body),
    })
    const out = (await res.json().catch(() => ({}))) as T & { error?: string }
    if (!res.ok) throw new Error(out.error ?? `${failed} (${res.status})`)
    return out
  }
  async listRequests() {
    const res = await this.sb.from('work_requests').select('*').order('created_at', { ascending: false })
    // before 0017 is run there are no requests yet
    if (res.error && /work_requests/.test(res.error.message)) return []
    return must<WorkRequest[]>(res).map((r) => ({ ...r, budget_hours: r.budget_hours === null ? null : Number(r.budget_hours) }))
  }
  async sendRequest(r: NewRequest) {
    const row = must<{ id: string }>(
      await this.sb
        .from('work_requests')
        .insert({ ...r, task: r.task.trim(), reason: r.reason.trim(), label: r.label.trim() })
        .select('id')
        .single(),
    )
    return row.id
  }
  async answerRequest(id: string, status: 'accepted' | 'scheduled' | 'deferred', answer: string, cardId: string | null) {
    must(await this.sb.rpc('answer_request', { p_id: id, p_status: status, p_answer: answer, p_card: cardId }))
  }
  async closeRequest(id: string) {
    must(await this.sb.rpc('close_request', { p_id: id }))
  }
  async cancelRequest(id: string) {
    must(await this.sb.rpc('cancel_request', { p_id: id }))
  }
  async notifyTeams(event: TeamsEvent, requestId?: string) {
    return this.callApi<{ sent: boolean; reason?: string }>('/api/teams/notify', { event, request_id: requestId }, 'Teams 알림을 보내지 못했습니다')
  }
  async setTeamsWebhook(url: string | null) {
    must(await this.sb.rpc('set_teams_webhook', { p_url: url ?? '' }))
  }
  async teamsWebhookHint() {
    const res = await this.sb.rpc('teams_webhook_hint')
    if (res.error && /teams_webhook_hint/.test(res.error.message)) return null
    return must<string | null>(res) ?? null
  }

  async aiCleanup(date: string, ownerId: string) {
    const { data } = await this.sb.auth.getSession()
    const res = await fetch('/api/ai/cleanup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
      body: JSON.stringify({ date, owner_id: ownerId }),
    })
    const body = (await res.json().catch(() => ({}))) as Partial<AiCleanupResult> & { error?: string }
    if (!res.ok) throw new Error(body.error ?? `AI 정리에 실패했습니다 (${res.status})`)
    return { items: readItems(body.items), remaining: body.remaining ?? 0, usage: body.usage ?? { input_tokens: 0, output_tokens: 0, cost_usd: 0 } }
  }
  async listProposals() {
    const rows = must<CorrectionProposal[]>(await this.sb.from('correction_proposals').select('*').order('created_at', { ascending: false }))
    return rows.map((r) => ({ ...r, items: readItems(r.items) }))
  }
  async sendProposal(p: Pick<CorrectionProposal, 'owner_id' | 'work_date' | 'items' | 'note' | 'by_ai'>) {
    const { data } = await this.sb.auth.getSession()
    must(await this.sb.from('correction_proposals').insert({ ...p, author_id: data.session?.user.id }))
  }
  async answerProposal(id: string, applied: number[], note = '') {
    // a reason needs 0036; without one the answer works as before
    const res = await this.sb.rpc('answer_proposal', note.trim() ? { p_id: id, p_applied: applied, p_note: note } : { p_id: id, p_applied: applied })
    if (missingFn(res, 'answer_proposal')) throw new Error(NEEDS_0036)
    must(res)
  }
  async withdrawProposal(id: string) {
    must(await this.sb.from('correction_proposals').delete().eq('id', id))
  }
  async resendProposal(from: CorrectionProposal, note: string) {
    const items = unappliedItems(from)
    if (!items.length) throw new Error('다시 보낼 줄이 없습니다')
    const { data } = await this.sb.auth.getSession()
    const res = await this.sb.from('correction_proposals').insert({ owner_id: from.owner_id, work_date: from.work_date, items, note: note.trim(), by_ai: from.by_ai, resent_from: from.id, author_id: data.session?.user.id })
    if (missingTable(res, 'resent_from')) throw new Error(NEEDS_0036)
    must(res)
  }
  async markProposalsRead(ids: string[]) {
    if (!ids.length) return
    const res = await this.sb.rpc('mark_proposals_read', { p_ids: ids })
    // before 0036 there is nothing to mark
    if (missingFn(res, 'mark_proposals_read')) return
    must(res)
  }

  async getBackground(userId: string) {
    const row = must<{ image_data: string } | null>(
      await this.sb.from('user_backgrounds').select('image_data').eq('user_id', userId).maybeSingle(),
    )
    return row?.image_data ?? null
  }
  async saveBackground(userId: string, imageData: string | null) {
    if (imageData) must(await this.sb.from('user_backgrounds').upsert({ user_id: userId, image_data: imageData }))
    else must(await this.sb.from('user_backgrounds').delete().eq('user_id', userId))
  }

  async listLeave(userId: string, from: string, to: string) {
    return must<LeaveRequest[]>(
      await this.sb
        .from('leave_requests')
        .select('id, user_id, leave_type, start_date, end_date, hours_per_day, note')
        .eq('user_id', userId)
        .lte('start_date', to)
        .gte('end_date', from),
    )
  }
  async listTeamLeave(userIds: string[], from: string, to: string) {
    if (!userIds.length) return []
    const res = await this.sb.rpc('list_team_leave', { p_from: from, p_to: to, p_users: userIds })
    // before 0018 is run: only your own leave can be read
    if (res.error && /list_team_leave/.test(res.error.message)) {
      const me = await this.userId()
      return userIds.includes(me) ? this.listLeave(me, from, to) : []
    }
    return must<LeaveRequest[]>(res).map((l) => ({ ...l, hours_per_day: Number(l.hours_per_day) }))
  }
  async addLeave(leave: Omit<LeaveRequest, 'id'>) {
    const res = await this.sb.from('leave_requests').insert(leave)
    // Parental leave · Gemba walk need 0031
    if (res.error && /enum leave_type/.test(res.error.message)) throw new Error(NEEDS_0031)
    // someone else's leave: same Org Chart team only, and only once 0032 is run
    if (res.error && /row-level security/.test(res.error.message) && leave.user_id !== (await this.userId()))
      throw new Error(`${LEAVE_FOR_OTHERS_PROBLEM} 같은 팀인데도 안 되면 DB 변경 0032를 실행해야 합니다.`)
    must(res)
  }
  async updateLeave(id: string, edit: LeaveEdit) {
    const { leave_type, start_date, end_date, hours_per_day, note } = edit
    const res = await this.sb.from('leave_requests').update({ leave_type, start_date, end_date, hours_per_day, note }).eq('id', id).select('id')
    // not mine to change (before 0038 whoever put it in could not either: only the person and admins)
    if (!must<{ id: string }[]>(res).length) throw new Error(LEAVE_EDIT_PROBLEM)
  }
  async deleteLeave(id: string) {
    must(await this.sb.from('leave_requests').delete().eq('id', id))
  }
  async listLeaveBalances() {
    const res = await this.sb.from('leave_balances').select('*')
    // before 0036: nobody has one yet
    if (missingTable(res, 'leave_balances')) return []
    return must<LeaveBalance[]>(res).map((b) => ({ ...b, base_days: b.base_days === null ? null : Number(b.base_days) }))
  }
  async setLeaveBalance(userId: string, baseDate: string | null, days: number | null) {
    const res = await this.sb.rpc('set_leave_balance', { p_user: userId, p_date: baseDate, p_days: days })
    if (missingFn(res, 'set_leave_balance')) throw new Error(NEEDS_0036)
    must(res)
  }
  async setHireDate(userId: string, hire: string | null) {
    const res = await this.sb.rpc('set_hire_date', { p_user: userId, p_hire: hire })
    if (missingFn(res, 'set_hire_date')) throw new Error(NEEDS_0037)
    must(res)
  }

  async listPlanEvents() {
    const res = await this.sb.from('plan_events').select('*').order('start_date')
    // before 0037: no events yet
    if (missingTable(res, 'plan_events')) return []
    return must<PlanEvent[]>(res)
  }
  async savePlanEvent(input: PlanEventInput) {
    const problem = planProblem(input)
    if (problem) throw new Error(problem)
    const { id, ...row } = cleanPlan(input)
    if (id) {
      const res = await this.sb.from('plan_events').update(row).eq('id', id).select('id')
      if (missingTable(res, 'plan_events')) throw new Error(NEEDS_0037)
      if (!must<{ id: string }[]>(res).length) throw new Error('일정은 넣은 사람 · 관리자 · L3만 고칠 수 있습니다.')
      return id
    }
    const res = await this.sb.from('plan_events').insert(row).select('id').single()
    if (missingTable(res, 'plan_events')) throw new Error(NEEDS_0037)
    return must<{ id: string }>(res).id
  }
  async deletePlanEvent(id: string) {
    const res = await this.sb.from('plan_events').delete().eq('id', id).select('id')
    if (missingTable(res, 'plan_events')) throw new Error(NEEDS_0037)
    if (!must<{ id: string }[]>(res).length) throw new Error('일정은 넣은 사람 · 관리자 · L3만 지울 수 있습니다.')
  }

  // Galaxy (0042 · 0043): the database decides who sees a moment (whoever sees its card) and who changes it
  async listMoments(projectId: string) {
    const out: TaskMoment[] = []
    for (let from = 0; ; from += 1000) {
      const res = await this.sb
        .from('task_moments')
        .select('*, kanban_cards!inner(group_project_id)')
        .eq('kanban_cards.group_project_id', projectId)
        .order('created_at')
        .order('id')
        .range(from, from + 999)
      if (missingTable(res, 'task_moments')) return []
      const rows = must<(TaskMoment & { kanban_cards?: unknown })[]>(res)
      out.push(...rows.map(asMoment))
      if (rows.length < 1000) return out
    }
  }
  async listMomentsOfCards(cardIds: string[]) {
    const ids = [...new Set(cardIds)]
    const out: TaskMoment[] = []
    // 100 cards per request (a short address)
    for (let at = 0; at < ids.length; at += 100) {
      const res = await this.sb.from('task_moments').select('*').in('card_id', ids.slice(at, at + 100)).order('created_at').order('id')
      if (missingTable(res, 'task_moments')) return []
      out.push(...must<TaskMoment[]>(res).map(asMoment))
    }
    return out.sort((a, b) => a.created_at.localeCompare(b.created_at))
  }
  async saveMoment(cardId: string, m: MomentInput, id?: string) {
    const problem = momentProblem(m)
    if (problem) throw new Error(problem)
    const fields = { title: m.title.trim(), body: m.body, images: m.images, tags: m.tags }
    if (!id) {
      const content = momentContent(m.content)
      const res = await this.sb.from('task_moments').insert({ card_id: cardId, ...fields, ...(content ? { content } : {}) }).select('id').single()
      if (missingTable(res, 'task_moments')) throw new Error(NEEDS_0042)
      if (res.error && /'content' column|column .*content/i.test(res.error.message)) throw new Error(NEEDS_0046)
      if (res.error && /row-level security/i.test(res.error.message)) throw new Error('볼 수 있는 카드에만 모멘트를 쓸 수 있습니다.')
      return must<{ id: string }>(res).id
    }
    const old = must<{ images: string[] } | null>(await this.sb.from('task_moments').select('images').eq('id', id).maybeSingle())
    if (!must<{ id: string }[]>(await this.sb.from('task_moments').update(fields).eq('id', id).select('id')).length)
      throw new Error('모멘트는 쓴 사람과 관리자만 고칠 수 있습니다.')
    // pictures taken out of the moment leave the bucket too (best effort)
    const gone = (old?.images ?? []).filter((p) => !m.images.includes(p))
    if (gone.length) await this.sb.storage.from('moments').remove(gone)
    return id
  }
  async deleteMoment(id: string) {
    const old = must<{ images: string[] } | null>(await this.sb.from('task_moments').select('images').eq('id', id).maybeSingle())
    if (!old) return
    if (!must<{ id: string }[]>(await this.sb.from('task_moments').delete().eq('id', id).select('id')).length)
      throw new Error('모멘트는 쓴 사람과 관리자만 지울 수 있습니다.')
    if (old.images.length) await this.sb.storage.from('moments').remove(old.images)
  }
  async removeMomentAiTag(id: string, tag: string) {
    const old = must<{ ai_tags: string[] } | null>(await this.sb.from('task_moments').select('ai_tags').eq('id', id).maybeSingle())
    if (!old) throw new Error('모멘트를 찾을 수 없습니다.')
    const res = await this.sb.from('task_moments').update({ ai_tags: old.ai_tags.filter((t) => t !== tag) }).eq('id', id).select('id')
    if (!must<{ id: string }[]>(res).length) throw new Error('모멘트는 쓴 사람과 관리자만 AI 태그를 지울 수 있습니다.')
  }
  async uploadMomentImage(image: Blob, ext: 'webp' | 'jpg') {
    const path = `${await this.userId()}/${crypto.randomUUID()}.${ext}`
    const { error } = await this.sb.storage.from('moments').upload(path, image, { contentType: image.type || (ext === 'jpg' ? 'image/jpeg' : 'image/webp'), upsert: false })
    if (error) throw new Error(/bucket not found/i.test(error.message) ? NEEDS_0043 : /exceeded|too large|size/i.test(error.message) ? '사진이 1MB보다 큽니다.' : error.message)
    return path
  }
  async momentImageUrls(paths: string[]) {
    if (!paths.length) return {}
    const { data, error } = await this.sb.storage.from('moments').createSignedUrls(paths, 3600)
    if (error) return {}
    const out: Record<string, string> = {}
    for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl
    return out
  }
  async listGalaxySuggestions(projectId: string) {
    const res = await this.sb.from('galaxy_suggestions').select('*').eq('group_project_id', projectId).order('created_at')
    if (missingTable(res, 'galaxy_suggestions')) return []
    return must<GalaxySuggestion[]>(res)
  }
  async decideGalaxySuggestion(id: string, status: SuggestionStatus) {
    const res = await this.sb.rpc('decide_galaxy_suggestion', { p_id: id, p_status: status })
    if (missingFn(res, 'decide_galaxy_suggestion')) throw new Error(NEEDS_0042)
    if (res.error && /not allowed/.test(res.error.message)) throw new Error('이 제안선은 두 카드를 다 볼 수 있는 사람만 판단합니다.')
    must(res)
  }
  async listGalaxyAiRuns(since: string) {
    const res = await this.sb.from('galaxy_ai_runs').select('*').gte('created_at', since).order('created_at', { ascending: false })
    if (missingTable(res, 'galaxy_ai_runs')) throw new Error(NEEDS_0044)
    return must<GalaxyAiRun[]>(res).map((r) => ({ ...r, cost_usd: Number(r.cost_usd) }))
  }

  // 위키 (0046): the database decides who changes a page (the writer and admins) and keeps its project and writer
  async wikiCounts() {
    const out: Record<string, { pages: number; moments: number }> = {}
    const one = (id: string | null | undefined) => (id ? (out[id] ??= { pages: 0, moments: 0 }) : null)
    for (let at = 0; ; at += 1000) {
      const res = await this.sb.from('wiki_pages').select('id, group_project_id').order('id').range(at, at + 999)
      if (missingTable(res, 'wiki_pages')) break
      const page = must<{ group_project_id: string }[]>(res)
      for (const p of page) one(p.group_project_id)!.pages++
      if (page.length < 1000) break
    }
    for (let at = 0; ; at += 1000) {
      const res = await this.sb.from('task_moments').select('id, kanban_cards!inner(group_project_id)').order('id').range(at, at + 999)
      if (missingTable(res, 'task_moments')) break
      const page = must<{ kanban_cards: { group_project_id: string | null } | { group_project_id: string | null }[] }[]>(res)
      for (const m of page) {
        const card = Array.isArray(m.kanban_cards) ? m.kanban_cards[0] : m.kanban_cards
        const c = one(card?.group_project_id)
        if (c) c.moments++
      }
      if (page.length < 1000) break
    }
    return out
  }
  async listWikiPages(projectId: string) {
    const res = await this.sb.from('wiki_pages').select('*').eq('group_project_id', projectId).order('created_at').order('id')
    if (missingTable(res, 'wiki_pages')) return []
    return must<WikiPage[]>(res)
  }
  async getWikiPage(id: string) {
    const res = await this.sb.from('wiki_pages').select('*').eq('id', id).maybeSingle()
    if (missingTable(res, 'wiki_pages')) return null
    return must<WikiPage | null>(res)
  }
  async saveWikiPage(page: { id?: string; group_project_id: string; parent_id?: string | null; title: string; body: unknown; body_text: string }) {
    const problem = wikiPageProblem(page)
    if (problem) throw new Error(problem)
    const fields = { title: page.title.trim(), body: page.body, body_text: page.body_text }
    if (!page.id) {
      const res = await this.sb.from('wiki_pages').insert({ group_project_id: page.group_project_id, parent_id: page.parent_id ?? null, ...fields }).select('id').single()
      if (missingTable(res, 'wiki_pages')) throw new Error(NEEDS_0046)
      if (res.error && /sub-page/.test(res.error.message)) throw new Error('하위 글은 같은 프로젝트의 맨 위 글 아래에만 쓸 수 있습니다.')
      return must<{ id: string }>(res).id
    }
    if (!must<{ id: string }[]>(await this.sb.from('wiki_pages').update(fields).eq('id', page.id).select('id')).length)
      throw new Error('위키 글은 쓴 사람과 관리자만 고칠 수 있습니다.')
    return page.id
  }
  async deleteWikiPage(id: string) {
    if (!must<{ id: string }[]>(await this.sb.from('wiki_pages').delete().eq('id', id).select('id')).length)
      throw new Error('위키 글은 쓴 사람과 관리자만 지울 수 있습니다.')
  }
  async listWikiComments(pageId: string) {
    const res = await this.sb.from('wiki_comments').select('*').eq('page_id', pageId).order('created_at').order('id')
    if (missingTable(res, 'wiki_comments')) return []
    return must<WikiComment[]>(res)
  }
  async addWikiComment(pageId: string, body: string) {
    const text = body.trim()
    if (!text) throw new Error('댓글을 입력하세요.')
    const res = await this.sb.from('wiki_comments').insert({ page_id: pageId, body: text.slice(0, WIKI_LIMITS.comment) })
    if (missingTable(res, 'wiki_comments')) throw new Error(NEEDS_0046)
    must(res)
  }
  async deleteWikiComment(id: string) {
    if (!must<{ id: string }[]>(await this.sb.from('wiki_comments').delete().eq('id', id).select('id')).length)
      throw new Error('내 댓글(관리자는 모든 댓글)만 지울 수 있습니다.')
  }

  async listInvitations() {
    return must<Invitation[]>(
      await this.sb.from('invitations').select('id, email, role, can_export, status, created_at').order('created_at', { ascending: false }),
    )
  }
  async invite(input: { email: string; role: Role; can_export: boolean; password?: string }): Promise<{ sent: InviteSent }> {
    const { data } = await this.sb.auth.getSession()
    const res = await fetch('/api/admin/invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
      body: JSON.stringify(input),
    })
    const body = (await res.json().catch(() => ({}))) as { error?: string; sent?: InviteSent }
    if (!res.ok) throw new Error(body.error ?? `Invite failed (${res.status})`)
    return { sent: body.sent ?? 'invite' }
  }
  /** POST /api/admin/user (see api/_lib/userAdminCore.ts) */
  private async userAdmin(body: Record<string, unknown>) {
    const { data } = await this.sb.auth.getSession()
    const res = await fetch('/api/admin/user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
      body: JSON.stringify(body),
    })
    const out = (await res.json().catch(() => ({}))) as { error?: string }
    if (!res.ok) throw new Error(out.error ?? `Request failed (${res.status})`)
  }
  async setUserPassword(userId: string, password: string) {
    await this.userAdmin({ action: 'set_password', user_id: userId, password })
  }
  async deleteUser(userId: string) {
    await this.userAdmin({ action: 'delete', user_id: userId })
  }
  async revokeInvitation(id: string) {
    must(await this.sb.from('invitations').update({ status: 'revoked' }).eq('id', id))
  }
  async deleteInvitation(id: string) {
    must(await this.sb.from('invitations').delete().eq('id', id))
  }
}
