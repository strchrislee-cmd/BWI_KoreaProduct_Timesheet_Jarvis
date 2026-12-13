import { isTaskSlot, planKanbanSync, repeatAfter, slotTask, taskKey, type KanbanCard, type KanbanStatus, type KanbanTask, type MoveReason } from '../domain/kanban'
import { requestProblem, type NewRequest, type WorkRequest } from '../domain/requests'
import type { TeamsEvent } from '../domain/teams'
import { canPropose, canRequest, GRANT_HOURS, visibleIds, wouldLoop, type AccessRequest } from '../domain/org'
import { CHIP_CHARS } from '../domain/chips'
import { AI_MODEL, koreaDayStart, readItems, type AiCleanupResult, type AiUsage, type CorrectionProposal } from '../domain/aiCleanup'
import { aliasConflict, diffMaster, isSelectable, projectNameKey, sheetNameAfterRename } from '../domain/projects'
import { deleteUserProblem, normalizeRole } from '../domain/roles'
import { SEED_ALIASES, SEED_PROJECTS } from '../domain/seed'
import { DEFAULT_WORK_TYPES, WORK_TYPE_GRAY, workTypeNameProblem } from '../domain/workTypes'
import type {
  GroupProject,
  Invitation,
  LeaveRequest,
  MasterImport,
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
import type { Backup, DataStore } from './store'
import type { ProjectImportPlan } from '../domain/projectFile'
import { defaultNonworkItems, nonworkNameProblem, sortNonwork, type NonworkItem } from '../domain/nonwork'
import { defaultIdCode, idCodeProblem, uniqueIdCode } from '../domain/taskIds'
import {
  canDeleteProject,
  canEditProject,
  canManageProject,
  canOpenToAll,
  isAtOrBelow,
  scopeOf,
  type ProjectDeletion,
  type ProjectScope,
  type ShareRequest,
} from '../domain/projectScope'
import { QUICK_NOTE_MAX, canDeleteQuickNote, canEditQuickLink, quickLinkProblem, type QuickLink, type QuickLinkNote } from '../domain/quickLinks'
import { mergedInto, type CardMerge } from '../domain/cardMerges'
import { EDIT_NOTE_MAX, NOTICE_TAG, ONBOARDING_TAG, canCheckReads, canDeletePost, canEditPost, canPin, canDeleteComment, editChanges, keepsEditHistory, keepsOnboardingTag, postProblem, type BoardComment, type BoardPost, type BoardPostEdit, type BoardTag } from '../domain/board'
import { canEditPlan, cleanPlan, planProblem, type PlanEvent, type PlanEventInput } from '../domain/planner'
import { newsTabOf, type NewsKind, type TeamNews } from '../domain/news'
import { LEAVE_EDIT_PROBLEM, LEAVE_FOR_OTHERS_PROBLEM, LEAVE_LABEL, canDeleteLeave, canSetLeaveFor, leaveRange, type LeaveBalance, type LeaveEdit } from '../domain/leave'
import { unappliedItems } from '../domain/proposals'
import { momentContent, momentProblem, type GalaxyAiRun, type GalaxySuggestion, type MomentInput, type SuggestionStatus, type TaskMoment } from '../domain/galaxy'
import { WIKI_LIMITS, canChangeWiki, wikiPageProblem, type WikiComment, type WikiPage } from '../domain/wiki'
import { addDays, isWeekend } from '../domain/time'

// Demo mode: same behaviour as the Supabase schema, persisted in localStorage.
const KEY = 'timecrumbs-demo-v1'
/** Key used before the app was renamed from JARVIS; its data is moved to KEY on first load. */
const LEGACY_KEY = 'jarvis-demo-v1'
const DEMO_EMAIL = 'demo@teamembedded.local'

interface DemoState {
  profiles: Profile[]
  org: OrgSettings
  projects: GroupProject[]
  aliases: ProjectAlias[]
  imports: MasterImport[]
  slots: TimeSlot[]
  leaves: LeaveRequest[]
  invitations: Invitation[]
  templates: TaskTemplate[]
  workTypes: WorkType[]
  workDays: WorkDay[]
  backgrounds: Record<string, string>
  kanbanCards: KanbanCard[]
  kanbanMoves: { id: number; card_id: string; user_id: string; from_status: KanbanStatus | null; to_status: KanbanStatus; reason: MoveReason; moved_at: string; note?: string }[]
  /** 다른 카드와 합치기 (0025) */
  kanbanMerges: CardMerge[]
  /** 게시판 (0027): posts without comment_count, comments, my reads, pictures as data URLs by path */
  boardPosts: Omit<BoardPost, 'comment_count'>[]
  boardComments: BoardComment[]
  /** read_at since 0037 (공지 읽음 확인); older reads have none */
  boardReads: { user_id: string; post_id: string; read_at?: string }[]
  boardPostEdits: BoardPostEdit[]
  boardImages: Record<string, string>
  /** 새로운 소식 (0029): what the database triggers would write, and the demo user's reads */
  teamNews: TeamNews[]
  newsReads: string[]
  accessRequests: AccessRequest[]
  /** demo: only the hint of the AI key is kept ('…abcd'), never the key */
  aiKeyHint: string | null
  aiUsage: AiUsage[]
  proposals: CorrectionProposal[]
  /** 잔여휴가 (0036) */
  leaveBalances: LeaveBalance[]
  projectLinks: ProjectLink[]
  workRequests: WorkRequest[]
  /** demo: only the end of the Teams address is kept */
  teamsHint: string | null
  /** next Task ID number */
  nextTaskNo: number
  /** Non-Work items (Projects → Mapping, admins) */
  nonworkItems: NonworkItem[]
  /** asking the person above to open a project (0020) */
  shareRequests: ShareRequest[]
  /** deletion history of projects (0020) */
  projectDeletions: ProjectDeletion[]
  /** Home 퀵링크 and their memos (0021) */
  quickLinks: QuickLink[]
  quickLinkNotes: QuickLinkNote[]
  /** Gantt Planner (0037) */
  planEvents: PlanEvent[]
  /** Galaxy (0042): moments, their pictures as data URLs by path, AI 제안선 */
  moments: TaskMoment[]
  momentImages: Record<string, string>
  galaxySuggestions: GalaxySuggestion[]
  /** 위키 (0046): pages and their comments */
  wikiPages: WikiPage[]
  wikiComments: WikiComment[]
}

const uid = () => crypto.randomUUID()
const DEMO_USER_ID = 'demo-admin'
/** ids of the made-up demo teammates (seedDemoTeam) */
const DEMO_TEAM = 'demo-team-'

function seed(): DemoState {
  const projects: GroupProject[] = SEED_PROJECTS.map((p) => ({
    ...p,
    id: uid(),
    code: null,
    status: 'active',
    hidden: false,
    manual: false,
    sheet_name: null,
    first_seen_import_id: null,
    last_seen_import_id: null,
    created_at: new Date().toISOString(),
  }))
  return {
    profiles: [
      {
        id: DEMO_USER_ID,
        email: DEMO_EMAIL,
        name: 'Demo User',
        engineer_code: 'DU',
        role: 'admin',
        can_export: true,
        timezone: 'Asia/Seoul',
        work_start: '07:30',
        work_end: '16:30',
        lunch_start: '12:00',
        lunch_end: '13:00',
        daily_target_hours: 8,
        template_style: 'detailed',
        preferences: {},
        manager_id: null,
        team: '',
      },
    ],
    org: { ai_enabled: false, ai_model: AI_MODEL, ai_daily_limit: 10, chip_chars: CHIP_CHARS, galaxy_ai_enabled: false, galaxy_ai_monthly_usd: 10 },
    projects,
    aliases: SEED_ALIASES.map((a) => ({
      id: uid(),
      alias: a.alias,
      group_project_id: projects.find((p) => p.system_key === a.system_key)!.id,
      created_by: null,
      user_id: null,
    })),
    imports: [],
    slots: [],
    leaves: [],
    invitations: [],
    templates: [],
    workTypes: seedWorkTypes(),
    workDays: [],
    backgrounds: {},
    kanbanCards: [],
    kanbanMoves: [],
    kanbanMerges: [],
    boardPosts: [],
    boardComments: [],
    boardReads: [],
    boardPostEdits: [],
    boardImages: {},
    teamNews: [],
    newsReads: [],
    accessRequests: [],
    aiKeyHint: null,
    aiUsage: [],
    proposals: [],
    leaveBalances: [],
    planEvents: [],
    projectLinks: [],
    workRequests: [],
    teamsHint: null,
    nextTaskNo: 1,
    nonworkItems: defaultNonworkItems(),
    shareRequests: [],
    projectDeletions: [],
    quickLinks: [],
    quickLinkNotes: [],
    moments: [],
    momentImages: {},
    galaxySuggestions: [],
    wikiPages: [],
    wikiComments: [],
  }
}

/** as the 0019 triggers: every project gets an ID code, every task row a number within its project */
function giveIds(s: DemoState) {
  const taken = new Set(s.projects.flatMap((p) => (p.id_code ? [p.id_code] : [])))
  for (const p of [...s.projects].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))) {
    if (p.id_code) continue
    p.id_code = uniqueIdCode(defaultIdCode(p), taken)
    taken.add(p.id_code)
  }
  const last = new Map<string, number>()
  for (const c of s.kanbanCards) if (c.project_no) last.set(c.group_project_id ?? '', Math.max(last.get(c.group_project_id ?? '') ?? 0, c.project_no))
  for (const c of [...s.kanbanCards].sort((a, b) => (a.task_no ?? 0) - (b.task_no ?? 0) || a.created_at.localeCompare(b.created_at))) {
    if (c.project_no) continue
    const k = c.group_project_id ?? ''
    c.project_no = (last.get(k) ?? 0) + 1
    last.set(k, c.project_no)
  }
  // as the 0046 trigger: every moment a number within its card's project (M1, M2, …), kept after that
  const projectOf = new Map(s.kanbanCards.map((c) => [c.id, c.group_project_id ?? '']))
  const lastMoment = new Map<string, number>()
  for (const m of s.moments) if (m.seq) lastMoment.set(projectOf.get(m.card_id) ?? '', Math.max(lastMoment.get(projectOf.get(m.card_id) ?? '') ?? 0, m.seq))
  for (const m of [...s.moments].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    if (m.seq) continue
    const k = projectOf.get(m.card_id) ?? ''
    m.seq = (lastMoment.get(k) ?? 0) + 1
    lastMoment.set(k, m.seq)
  }
}

function seedWorkTypes(): WorkType[] {
  return DEFAULT_WORK_TYPES.map((w, i) => ({ id: uid(), name: w.name, sort_order: i + 1, color: w.color, hidden: false, created_at: new Date().toISOString() }))
}

export class LocalStore implements DataStore {
  readonly mode = 'demo' as const
  private state: DemoState

  constructor() {
    const legacy = localStorage.getItem(LEGACY_KEY)
    const raw = localStorage.getItem(KEY) ?? legacy
    if (raw) {
      const saved = JSON.parse(raw) as Partial<DemoState> & Omit<DemoState, 'templates' | 'workDays' | 'backgrounds' | 'workTypes' | 'kanbanCards' | 'kanbanMoves' | 'accessRequests' | 'aiKeyHint' | 'aiUsage' | 'proposals' | 'leaveBalances' | 'planEvents' | 'projectLinks' | 'workRequests' | 'teamsHint' | 'nextTaskNo' | 'nonworkItems' | 'shareRequests' | 'projectDeletions' | 'quickLinks' | 'quickLinkNotes' | 'moments' | 'momentImages' | 'galaxySuggestions' | 'wikiPages' | 'wikiComments'>
      // demo data saved by older versions lacks these collections / fields
      const epoch = '2026-01-01T00:00:00.000Z'
      this.state = {
        ...saved,
        projects: saved.projects.map((p) => ({ ...p, created_at: p.created_at ?? epoch, hidden: p.hidden ?? false, manual: p.manual ?? false, sheet_name: p.sheet_name ?? null })),
        templates: (saved.templates ?? []).map((t) => ({ ...t, color: t.color ?? null, created_at: t.created_at ?? epoch, work_type_id: t.work_type_id ?? null })),
        slots: saved.slots.map((x) => ({ ...x, details: x.details ?? '', work_type_id: x.work_type_id ?? null })),
        workTypes: saved.workTypes ?? seedWorkTypes(),
        workDays: saved.workDays ?? [],
        backgrounds: saved.backgrounds ?? {},
        kanbanCards: saved.kanbanCards ?? [],
        kanbanMoves: saved.kanbanMoves ?? [],
        kanbanMerges: saved.kanbanMerges ?? [],
        boardPosts: saved.boardPosts ?? [],
        boardComments: saved.boardComments ?? [],
        boardReads: saved.boardReads ?? [],
        boardPostEdits: saved.boardPostEdits ?? [],
        boardImages: saved.boardImages ?? {},
        teamNews: saved.teamNews ?? [],
        newsReads: saved.newsReads ?? [],
        accessRequests: saved.accessRequests ?? [],
        org: { ...saved.org, ai_model: AI_MODEL, ai_daily_limit: saved.org.ai_daily_limit ?? 10, chip_chars: saved.org.chip_chars ?? CHIP_CHARS, galaxy_ai_enabled: saved.org.galaxy_ai_enabled ?? false, galaxy_ai_monthly_usd: saved.org.galaxy_ai_monthly_usd ?? 10 },
        aiKeyHint: saved.aiKeyHint ?? null,
        aiUsage: saved.aiUsage ?? [],
        proposals: saved.proposals ?? [],
        leaveBalances: saved.leaveBalances ?? [],
        planEvents: saved.planEvents ?? [],
        projectLinks: saved.projectLinks ?? [],
        workRequests: saved.workRequests ?? [],
        teamsHint: saved.teamsHint ?? null,
        nextTaskNo: saved.nextTaskNo ?? 1,
        nonworkItems: saved.nonworkItems ?? defaultNonworkItems(),
        shareRequests: saved.shareRequests ?? [],
        projectDeletions: saved.projectDeletions ?? [],
        quickLinks: saved.quickLinks ?? [],
        quickLinkNotes: saved.quickLinkNotes ?? [],
        // M numbers (giveIds below) and the Content arrive with 0046
        moments: (saved.moments ?? []).map((m) => ({ ...m, content: m.content ?? null })),
        momentImages: saved.momentImages ?? {},
        galaxySuggestions: saved.galaxySuggestions ?? [],
        wikiPages: saved.wikiPages ?? [],
        wikiComments: saved.wikiComments ?? [],
        profiles: saved.profiles.map((p) => ({
          ...p,
          email: ['demo@jarvis.local', 'demo@timecrumbs.local'].includes(p.email) ? DEMO_EMAIL : p.email,
          role: normalizeRole(p.role),
          manager_id: p.manager_id ?? null,
          team: p.team ?? '',
        })),
        invitations: saved.invitations.map((i) => ({ ...i, role: normalizeRole(i.role) })),
        aliases: saved.aliases.map((a) => ({ ...a, user_id: a.user_id ?? null })),
      }
    } else {
      this.state = seed()
    }
    // Task IDs (0017) for task rows saved before them, in the order they were made
    for (const c of [...this.state.kanbanCards].sort((a, b) => a.created_at.localeCompare(b.created_at))) if (!c.task_no) c.task_no = this.state.nextTaskNo++
    // project ID codes and numbers within each project (0019)
    giveIds(this.state)
    this.persist()
    if (legacy !== null) localStorage.removeItem(LEGACY_KEY) // moved to the new key above
  }

  private persist() {
    localStorage.setItem(KEY, JSON.stringify(this.state))
  }

  /** the Org Chart team of a person (null when none), as team_of() in 0029 */
  private teamOf(userId: string): string | null {
    return this.state.profiles.find((p) => p.id === userId)?.team?.trim() || null
  }
  /** what the 0029 triggers write: one news item */
  private addNews(s: DemoState, n: { kind: NewsKind; team: string | null; actor_id: string; title: string; detail?: string; ref_id?: string | null; card_id?: string | null }) {
    const tab = newsTabOf(n.kind)
    s.teamNews.push({ id: uid(), tab, detail: '', ref_id: null, card_id: null, created_at: new Date().toISOString(), ...n })
  }
  /** a card's Project · Type as one line (card_place() in 0029) */
  private cardPlace(c: Pick<KanbanCard, 'group_project_id' | 'label' | 'work_type_id'>): string {
    const project = this.state.projects.find((p) => p.id === c.group_project_id)?.name ?? (c.label.trim() || '프로젝트 없음')
    const type = this.state.workTypes.find((w) => w.id === c.work_type_id)?.name
    return type ? `${project} · ${type}` : project
  }
  private cardNews(s: DemoState, c: KanbanCard, kind: NewsKind) {
    const team = this.teamOf(c.user_id)
    if (!team) return
    // one news for the moves of a task (Project · Type · Task) within 2 minutes (as the database's trigger, 0041)
    const since = new Date(Date.now() - 2 * 60_000).toISOString()
    const same = (x: KanbanCard | undefined) => !!x && x.group_project_id === c.group_project_id && (x.work_type_id ?? null) === (c.work_type_id ?? null) && (c.group_project_id !== null || x.label.trim() === c.label.trim()) && x.description.trim() === c.description.trim()
    if (kind !== 'start' && s.teamNews.some((n) => n.kind === kind && n.actor_id === c.user_id && n.created_at > since && same(s.kanbanCards.find((x) => x.id === n.card_id)))) return
    this.addNews(s, { kind, team, actor_id: c.user_id, title: c.description.trim() || '(내용 없음)', detail: this.cardPlace(c), ref_id: c.id, card_id: c.id })
  }

  private mutate(fn: (s: DemoState) => void) {
    fn(this.state)
    giveIds(this.state)
    this.persist()
  }

  static reset() {
    localStorage.removeItem(KEY)
    localStorage.removeItem(LEGACY_KEY)
  }

  async currentUser() {
    const p = this.state.profiles.find((x) => x.id === DEMO_USER_ID)
    return p ? { ...p } : null // copies, so React sees changes
  }
  async sendMagicLink() {}
  // demo: there is no sign-in, so no passwords
  async signInWithPassword() {}
  async changePassword() {}
  async signOut() {}
  onAuthChange() {
    return () => {}
  }

  async exportBackup(): Promise<Backup> {
    // demo mode: everything saved in this browser
    const tables = JSON.parse(JSON.stringify(this.state)) as Record<string, unknown>
    return { app: 'TeamEmbedded', mode: this.mode, exported_at: new Date().toISOString(), tables }
  }

  async listProfiles() {
    return this.state.profiles.map((p) => ({ ...p })).sort((a, b) => a.name.localeCompare(b.name))
  }
  async updateProfile(id: string, patch: Partial<Profile>) {
    // browser tests can make saving take as long as it does over the network (window.__TE_DEMO_LATENCY_MS)
    const latency = (globalThis as { __TE_DEMO_LATENCY_MS?: number }).__TE_DEMO_LATENCY_MS
    if (latency) await new Promise((r) => setTimeout(r, latency))
    this.mutate((s) => {
      const p = s.profiles.find((x) => x.id === id)
      if (!p) throw new Error('Profile not found')
      if (p.role === 'admin' && patch.role && patch.role !== 'admin' && !s.profiles.some((x) => x.id !== id && x.role === 'admin'))
        throw new Error('cannot remove the last admin')
      if (patch.manager_id !== undefined && patch.manager_id !== p.manager_id && wouldLoop(s.profiles, id, patch.manager_id))
        throw new Error('the reporting line cannot loop back to this person')
      Object.assign(p, patch)
    })
  }
  /** Demo only: preview another level as the single demo user (skips the last-admin rule). */
  async setDemoRole(role: Role) {
    this.mutate((s) => {
      const p = s.profiles.find((x) => x.id === DEMO_USER_ID)
      if (p) p.role = role
    })
  }
  /**
   * Demo only: a small made-up team around the demo user so the Org Chart, the Team window and the
   * level rules can be tried in one browser (names are fictional). Logs a few tasks on `date`.
   */
  async seedDemoTeam(date: string) {
    if (this.state.profiles.some((p) => p.id.startsWith(DEMO_TEAM))) return
    const base = this.state.profiles.find((p) => p.id === DEMO_USER_ID)!
    const person = (n: number, name: string, code: string, role: Role, team: string, manager_id: string | null): Profile => ({
      ...base,
      id: `${DEMO_TEAM}${n}`,
      email: `team${n}@teamembedded.local`,
      name,
      engineer_code: code,
      role,
      team,
      manager_id,
      preferences: {},
    })
    const team = [
      person(1, '한서윤', 'HSY', 'l3', '제품개발', null),
      person(2, '오하린', 'OHR', 'l2', '시험팀', DEMO_USER_ID),
      person(3, '윤도현', 'YDH', 'l1', '설계팀', DEMO_USER_ID),
      person(4, '서지아', 'SJA', 'l1', '설계팀', DEMO_USER_ID),
      person(5, '강민호', 'KMH', 'l1', '시험팀', `${DEMO_TEAM}2`),
    ]
    const key = (k: string) => this.state.projects.find((p) => p.system_key === k)!.id
    // the Type too (the board has one card per Project · Type · Task)
    const type = (name: string) => this.state.workTypes.find((w) => w.name === name)?.id ?? null
    const log: [number, number, number, string, string, string][] = [
      // person, first slot, last slot, project, Type, Task
      [1, 18, 20, key('meeting'), '회의-INT', '리더 회의'],
      [1, 21, 27, key('general'), '일반-이메일 및 일반업무', '일정 검토'],
      [2, 18, 23, key('general'), '검증-시험·인증', '시험 계획서'],
      [2, 26, 29, key('meeting'), '회의-EXT', '고객 회의'],
      [3, 18, 21, key('general'), '개발-설계변경', '도면 검토'],
      [3, 22, 23, key('meeting'), '', '설계 회의'], // no Type: what AI 정리 / 수정 제안 fill in the demo
      [3, 26, 29, key('general'), '개발-신규', '3D 모델링'],
      [4, 18, 19, key('meeting'), '회의-INT', '주간 회의'],
      [4, 20, 25, key('support'), '검증-시험·인증', '시험 지원'],
      [4, 26, 31, key('general'), '개발-파생', '부품 리스트 정리'],
      [5, 19, 24, key('support'), '지원-생산', '시험 장비 점검'],
      [5, 26, 30, key('general'), '일반-이메일 및 일반업무', '데이터 정리'],
    ]
    const now = new Date().toISOString()
    this.mutate((s) => {
      s.profiles.push(...team)
      const me = s.profiles.find((p) => p.id === DEMO_USER_ID)!
      if (!me.manager_id) Object.assign(me, { manager_id: `${DEMO_TEAM}1`, team: me.team || '설계팀' })
      for (const [n, first, last, projectId, typeName, task] of log)
        for (let i = first; i <= last; i++)
          s.slots.push({ user_id: `${DEMO_TEAM}${n}`, work_date: date, slot_index: i, kind: 'work', group_project_id: projectId, label: '', description: task, details: '', focus: null, work_type_id: type(typeName) })
      for (const p of team) {
        const day = s.slots.filter((x) => x.user_id === p.id && x.work_date === date)
        const plan = planKanbanSync([], day, Math.max(...day.map((x) => x.slot_index)))
        plan.create.forEach((c, i) => {
          const id = uid()
          s.kanbanCards.push({ ...c.task, id, user_id: p.id, status: c.status, sort_order: i + 1, created_at: now, updated_at: now, done_at: null, task_no: s.nextTaskNo++ })
          // like a card made by the Daily Log: its first move is its creation (and its 새 업무 news)
          s.kanbanMoves.push({ id: s.kanbanMoves.length + 1, card_id: id, user_id: p.id, from_status: null, to_status: c.status, reason: 'log', moved_at: now })
          this.cardNews(s, s.kanbanCards.at(-1)!, 'start')
        })
      }
      // a teammate already asked the demo user (answer it on the Org Chart while the demo level is L2)
      s.accessRequests.push({ id: uid(), requester_id: `${DEMO_TEAM}3`, owner_id: DEMO_USER_ID, status: 'pending', created_at: now, decided_at: null, expires_at: null })
      // two teammates' own (나만) projects; one asks the demo user to open it (Projects → Mapping, 0020)
      const order = Math.max(0, ...s.projects.filter((p) => p.kind === 'project').map((p) => p.sort_order))
      const own = (n: number, name: string, i: number): GroupProject => ({
        id: uid(),
        code: null,
        name,
        kind: 'project',
        system_key: null,
        counts_toward_total: true,
        sort_order: order + i,
        status: 'active',
        hidden: false,
        manual: true,
        sheet_name: null,
        first_seen_import_id: null,
        last_seen_import_id: null,
        created_at: now,
        scope: 'me',
        scope_owner: `${DEMO_TEAM}${n}`,
        created_by: `${DEMO_TEAM}${n}`,
      })
      const checklist = own(3, '설계 체크리스트', 1)
      s.projects.push(checklist, own(5, '시험 장비 점검표', 2))
      s.shareRequests.push({ id: uid(), group_project_id: checklist.id, requested_by: `${DEMO_TEAM}3`, approver_id: DEMO_USER_ID, status: 'pending', result_scope: null, decided_by: null, created_at: now, decided_at: null })
    })
  }

  /**
   * Demo only: an example galaxy — a made-up project "NOVA 센서 모듈" with 12 weeks of logs by the demo team up to
   * `today`, its cards, a request, moments (with [[Task ID]] links and AI tags) and two AI 제안선. Returns its id.
   */
  async seedDemoGalaxy(today: string): Promise<string> {
    const had = this.state.projects.find((p) => p.id_code === 'NOVA')
    if (had) return had.id
    await this.seedDemoTeam(today)
    const who = (n: number) => (n === 0 ? DEMO_USER_ID : `${DEMO_TEAM}${n}`)
    const type = (name: string) => this.state.workTypes.find((w) => w.name === name)?.id ?? null
    // Task, Type, then per person: [person, days ago it starts, weekdays logged, first half hour]
    const tasks: [string, string, [number, number, number, number][]][] = [
      ['요구사항 정리', '개발-선행검토', [[3, 84, 5, 18]]],
      ['센서 선정', '개발-선행검토', [[3, 77, 6, 18], [4, 75, 3, 26]]],
      ['회로도 1차', '개발-신규', [[4, 68, 10, 18]]],
      ['전원부 설계', '개발-신규', [[3, 66, 8, 26]]],
      ['부트로더', '개발-파생', [[0, 60, 8, 18]]],
      ['PCB 아트웍', '개발-신규', [[4, 52, 9, 18]]],
      ['센서 보정 펌웨어', '개발-파생', [[0, 45, 12, 18], [3, 40, 6, 26]]],
      ['보정 지그', '지원-생산', [[5, 38, 5, 18]]],
      ['시제품 조립', '검증-시제품', [[5, 30, 6, 26]]],
      ['온도 시험', '검증-시험·인증', [[2, 26, 8, 18]]],
      ['EMC 사전 시험', '검증-시험·인증', [[2, 14, 6, 26]]],
      ['회로도 2차', '개발-설계변경', [[4, 12, 7, 18]]],
    ]
    const at = (date: string, hhmm = '01:00') => `${date}T${hhmm}:00.000Z`
    const id = uid()
    this.mutate((s) => {
      const order = Math.max(0, ...s.projects.filter((p) => p.kind === 'project').map((p) => p.sort_order))
      s.projects.push({ id, code: null, name: 'NOVA 센서 모듈', kind: 'project', system_key: null, counts_toward_total: true, sort_order: order + 1, status: 'active', hidden: false, manual: true, sheet_name: null, first_seen_import_id: null, last_seen_import_id: null, created_at: at(addDays(today, -90)), id_code: 'NOVA', scope: 'all', scope_owner: null, created_by: DEMO_USER_ID })
      const taken = new Set(s.slots.map((x) => `${x.user_id}|${x.work_date}|${x.slot_index}`))
      const log = (user: string, date: string, slot: number, task: string, typeId: string | null) => {
        const k = `${user}|${date}|${slot}`
        if (taken.has(k)) return
        taken.add(k)
        s.slots.push({ user_id: user, work_date: date, slot_index: slot, kind: 'work', group_project_id: id, label: '', description: task, details: '', focus: null, work_type_id: typeId })
      }
      const cardOf = new Map<string, KanbanCard>()
      let no = 0
      for (const [task, typeName, people] of tasks) {
        const typeId = type(typeName)
        for (const [n, ago, days, first] of people) {
          let date = addDays(today, -ago)
          let last = date
          for (let d = 0; d < days; date = addDays(date, 1)) {
            if (isWeekend(date)) continue
            for (let i = 0; i < 6; i++) log(who(n), date, first + i, task, typeId)
            last = date
            d++
          }
          const recent = last >= addDays(today, -7)
          const card: KanbanCard = { id: uid(), user_id: who(n), group_project_id: id, label: '', work_type_id: typeId, description: task, status: recent ? 'doing' : 'done', sort_order: ++no, created_at: at(addDays(today, -ago), '00:00'), updated_at: at(last, '08:00'), done_at: recent ? null : at(last, '08:00'), task_no: s.nextTaskNo++, project_no: no }
          s.kanbanCards.push(card)
          if (!cardOf.has(task)) cardOf.set(task, card)
          cardOf.set(`${task}|${n}`, card)
        }
      }
      // 주간 회의: a Repeat card on Mondays (draws no 이어짐)
      const meeting = type('회의-EXT')
      for (const n of [1, 3, 4]) {
        for (let d = addDays(today, -84); d <= today; d = addDays(d, 1)) if (new Date(`${d}T00:00:00Z`).getUTCDay() === 1) log(who(n), d, 16, '주간 회의', meeting)
        s.kanbanCards.push({ id: uid(), user_id: who(n), group_project_id: id, label: '', work_type_id: meeting, description: '주간 회의', status: 'repeat', repeat: true, sort_order: ++no, created_at: at(addDays(today, -84), '00:00'), updated_at: at(addDays(today, -84), '00:00'), done_at: null, task_no: s.nextTaskNo++, project_no: no })
      }
      const tid = (task: string) => `NOVA-${String(cardOf.get(task)!.project_no).padStart(4, '0')}`
      // 요청: 윤도현 asks 강민호 for a jig the day before it starts (11:00 in Korea)
      const jig = cardOf.get('보정 지그')!
      const asked = addDays(today, -39)
      s.workRequests.push({ id: uid(), from_id: who(3), to_id: who(5), group_project_id: id, label: '', work_type_id: jig.work_type_id, task: '보정 지그', reason: '센서 보정을 반복해서 재려면 지그가 필요합니다.', priority: 'high', due_date: null, budget_hours: null, status: 'accepted', answer: '', answered_at: at(asked, '03:00'), card_id: jig.id, created_at: at(asked, '02:00') })
      const moment = (task: string, n: number, ago: number, title: string, body: string, tags: string[], ai: string[] = []) =>
        s.moments.push({ id: uid(), card_id: (cardOf.get(`${task}|${n}`) ?? cardOf.get(task)!).id, author_id: who(n), title, body, images: [], tags, ai_tags: ai, ai_tagged_at: ai.length ? at(addDays(today, -ago + 1), '17:30') : null, created_at: at(addDays(today, -ago), '06:00'), edited_at: null, seq: 0, content: null })
      moment('센서 선정', 3, 74, '온도 센서 후보 2개로 좁힘', '정확도 ±0.5℃ 조건으로 후보를 2개로 줄였습니다. 보정 없이는 둘 다 부족합니다.', ['결정', '센서'], ['센서-온도특성'])
      moment('회로도 1차', 4, 60, 'RC 필터 값 변경', '센서 입력 노이즈 때문에 RC 필터를 10k · 100nF로 바꿨습니다. [[' + tid('센서 선정') + ' 센서 선정]]의 후보 B 기준입니다.', ['결정', '필터'], ['노이즈'])
      moment('센서 보정 펌웨어', 0, 33, '보정 계수 3점 → 5점', '저온 구간 오차가 커서 보정점을 5개로 늘렸습니다. [[' + tid('보정 지그') + ']]로 다시 재야 합니다.', ['보정', '결정'], ['센서-온도특성', '보정'])
      moment('온도 시험', 2, 20, '-20℃에서 오차 0.8℃', '[[' + tid('센서 보정 펌웨어') + ' 센서 보정]] 5점 보정 후에도 -20℃에서 0.8℃ 벗어납니다. 센서 자체 특성으로 보입니다.', ['측정', '문제'], ['센서-온도특성'])
      moment('EMC 사전 시험', 2, 9, '방사 노이즈 3dB 초과', '30MHz 근처에서 기준을 3dB 넘었습니다. 전원부 스위칭 주파수와 겹칩니다.', ['측정', '문제'], ['노이즈', '전원'])
      moment('회로도 2차', 4, 6, '필터 · 접지 다시 설계', '[[' + tid('회로도 1차') + ']]의 필터와 접지를 바꿉니다. EMC 결과를 반영합니다.', ['결정'])
      const suggest = (a: string, b: string, reason: string, tags: string[]) => {
        const [card_a, card_b] = [cardOf.get(a)!.id, cardOf.get(b)!.id].sort()
        s.galaxySuggestions.push({ id: uid(), group_project_id: id, card_a, card_b, reason, tags, sources: [{ source: 'wiki/links.md', as_of: addDays(today, -1) }], status: 'suggested', decided_by: null, decided_at: null, created_at: at(addDays(today, -1), '17:30') })
      }
      suggest('센서 선정', '온도 시험', '센서 선정 때 본 온도 특성이 온도 시험의 -20℃ 오차와 같은 원인으로 보입니다.', ['센서-온도특성'])
      suggest('전원부 설계', 'EMC 사전 시험', 'EMC 초과 주파수가 전원부 스위칭 주파수와 겹칩니다.', ['노이즈', '전원'])
      // 위키 (0046): a page about the project and a sub-page under it
      const page = (n: number, ago: number, title: string, text: string, parent: string | null = null) => {
        const pageId = uid()
        const when = at(addDays(today, -ago), '01:00')
        s.wikiPages.push({ id: pageId, group_project_id: id, parent_id: parent, author_id: who(n), title, body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }, body_text: text, created_at: when, updated_at: when })
        return pageId
      }
      const plan = page(3, 70, '시험 계획', '온도 → EMC → 진동 순서로 시험합니다. 장비는 2주 전에 예약합니다.')
      page(2, 21, '온도 챔버 사용법', '-40℃ ~ 85℃. 하루 전에 예약하고, 끝나면 문을 열어 말립니다.', plan)
    })
    return id
  }

  private me() {
    return this.state.profiles.find((p) => p.id === DEMO_USER_ID)!
  }

  async setAiKey(key: string | null) {
    if (this.me().role !== 'admin') throw new Error('only admins can set the AI key')
    const k = (key ?? '').trim()
    if (k && k.length < 20) throw new Error('AI 키가 너무 짧습니다')
    this.mutate((s) => void (s.aiKeyHint = k ? `…${k.slice(-4)}` : null))
  }
  async aiKeyHint() {
    return this.me().role === 'admin' ? this.state.aiKeyHint : null
  }
  async listAiUsage(since: string) {
    const admin = this.me().role === 'admin'
    return this.state.aiUsage.filter((u) => (admin || u.user_id === DEMO_USER_ID) && u.created_at >= since).map((u) => ({ ...u })).reverse()
  }
  /** Demo: the same checks as the server; the answer comes from /api/ai/cleanup (browser tests answer it). */
  async aiCleanup(date: string, ownerId: string): Promise<AiCleanupResult> {
    const { org, profiles } = this.state
    const me = this.me()
    const owner = profiles.find((p) => p.id === ownerId)
    if (!org.ai_enabled) throw new Error('AI 정리가 꺼져 있습니다. 관리자에게 알려 주세요.')
    if (!owner || (ownerId !== me.id && !canPropose(me, owner, profiles))) throw new Error('이 사람의 기록에는 제안할 수 없습니다.')
    if (!this.state.aiKeyHint) throw new Error('AI 키가 아직 없습니다. 관리자에게 알려 주세요.')
    const since = koreaDayStart(new Date()).toISOString()
    const used = () => this.state.aiUsage.filter((u) => u.user_id === me.id && u.created_at >= since).length
    if (used() >= org.ai_daily_limit) throw new Error(`오늘 AI 정리 ${org.ai_daily_limit}회를 모두 썼습니다. 내일 다시 쓸 수 있습니다.`)
    const res = await fetch('/api/ai/cleanup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date, owner_id: ownerId }) })
    if (!res.ok) throw new Error('데모 모드에서는 AI 정리를 쓸 수 없습니다 (Supabase에 연결된 사이트에서 됩니다).')
    const body = (await res.json()) as AiCleanupResult
    const usage = body.usage ?? { input_tokens: 0, output_tokens: 0, cost_usd: 0 }
    this.mutate((s) => {
      s.aiUsage.push({ id: s.aiUsage.length + 1, user_id: me.id, owner_id: ownerId, work_date: date, model: AI_MODEL, ...usage, created_at: new Date().toISOString() })
    })
    return { items: readItems(body.items), remaining: Math.max(0, org.ai_daily_limit - used()), usage }
  }
  async listProposals() {
    const admin = this.me().role === 'admin'
    return this.state.proposals
      .filter((p) => admin || p.owner_id === DEMO_USER_ID || p.author_id === DEMO_USER_ID)
      .map((p) => ({ ...p, items: readItems(p.items) }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
  }
  async sendProposal(p: Pick<CorrectionProposal, 'owner_id' | 'work_date' | 'items' | 'note' | 'by_ai'>) {
    const owner = this.state.profiles.find((x) => x.id === p.owner_id)
    if (!owner || !canPropose(this.me(), owner, this.state.profiles)) throw new Error('이 사람의 기록에는 제안할 수 없습니다.')
    if (!p.items.length || p.items.length > 48) throw new Error('바꿀 줄이 없습니다')
    this.mutate((s) => {
      s.proposals.push({ ...p, id: uid(), author_id: DEMO_USER_ID, status: 'open', applied: null, created_at: new Date().toISOString(), answered_at: null, answer_note: '', resent_from: null, author_read_at: null })
    })
  }
  async answerProposal(id: string, applied: number[], note = '') {
    const p = this.state.proposals.find((x) => x.id === id)
    if (!p || p.owner_id !== DEMO_USER_ID) throw new Error('only the person it was sent to can answer')
    if (p.status !== 'open') throw new Error('this proposal has already been answered')
    if (applied.some((i) => i < 0 || i >= p.items.length)) throw new Error('unknown item')
    if (note.trim().length > 1000) throw new Error('사유가 너무 깁니다')
    this.mutate((s) => Object.assign(s.proposals.find((x) => x.id === id)!, { status: 'answered', applied, answer_note: note.trim(), answered_at: new Date().toISOString(), author_read_at: null }))
  }
  async withdrawProposal(id: string) {
    this.mutate((s) => void (s.proposals = s.proposals.filter((x) => !(x.id === id && x.author_id === DEMO_USER_ID && x.status === 'open'))))
  }
  async resendProposal(from: CorrectionProposal, note: string) {
    const p = this.state.proposals.find((x) => x.id === from.id)
    if (!p || p.author_id !== DEMO_USER_ID || p.status !== 'answered') throw new Error('답을 받은 내 제안만 다시 보낼 수 있습니다.')
    if (this.state.proposals.some((x) => x.resent_from === p.id)) throw new Error('이미 다시 보낸 제안입니다.')
    const items = unappliedItems(p)
    if (!items.length) throw new Error('다시 보낼 줄이 없습니다')
    await this.sendProposal({ owner_id: p.owner_id, work_date: p.work_date, items, note: note.trim(), by_ai: p.by_ai })
    this.mutate((s) => void (s.proposals[s.proposals.length - 1].resent_from = p.id))
  }
  async markProposalsRead(ids: string[]) {
    const now = new Date().toISOString()
    this.mutate((s) => {
      for (const p of s.proposals) if (ids.includes(p.id) && p.author_id === DEMO_USER_ID && p.status === 'answered' && !p.author_read_at) p.author_read_at = now
    })
  }

  /** Reading someone's time follows the org chart, as in the database (0013 → visible_user_ids). */
  private canRead(userId: string) {
    const me = this.state.profiles.find((p) => p.id === DEMO_USER_ID)
    return !!me && visibleIds(me, this.state.profiles, this.state.accessRequests, new Date()).has(userId)
  }

  async listAccessRequests() {
    const me = this.state.profiles.find((p) => p.id === DEMO_USER_ID)
    return this.state.accessRequests
      .filter((r) => me?.role === 'admin' || r.requester_id === DEMO_USER_ID || r.owner_id === DEMO_USER_ID)
      .map((r) => ({ ...r }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
  }
  async requestAccess(ownerId: string) {
    const me = this.state.profiles.find((p) => p.id === DEMO_USER_ID)
    const owner = this.state.profiles.find((p) => p.id === ownerId)
    if (!me || !owner || !canRequest(me, owner)) throw new Error('An L1 can ask only an L2')
    if (this.state.accessRequests.some((r) => r.requester_id === me.id && r.owner_id === ownerId && r.status === 'pending')) throw new Error('이미 요청했습니다')
    this.mutate((s) => {
      s.accessRequests.push({ id: uid(), requester_id: me.id, owner_id: ownerId, status: 'pending', created_at: new Date().toISOString(), decided_at: null, expires_at: null })
    })
  }
  async decideAccessRequest(id: string, approve: boolean, hours?: number) {
    const r = this.state.accessRequests.find((x) => x.id === id)
    if (!r || r.owner_id !== DEMO_USER_ID) throw new Error('only the person who was asked can answer this request')
    if (r.status !== 'pending') throw new Error('this request has already been answered')
    if (approve && !GRANT_HOURS.some((g) => g.hours === hours)) throw new Error('approve for 1 hour, 1 day or 1 week')
    const now = Date.now()
    this.mutate((s) => {
      const x = s.accessRequests.find((y) => y.id === id)!
      x.status = approve ? 'approved' : 'denied'
      x.decided_at = new Date(now).toISOString()
      x.expires_at = approve ? new Date(now + hours! * 3_600_000).toISOString() : null
    })
  }

  async getOrgSettings() {
    return { ...this.state.org }
  }
  async updateOrgSettings(patch: Partial<OrgSettings>) {
    this.mutate((s) => Object.assign(s.org, patch))
  }

  async listProjects() {
    return this.state.projects.filter((p) => this.canReadProject(p)).map((p) => ({ ...p }))
  }
  /** as can_read_project() in 0020: everyone's, yours, your organisation's, the ones below you, the ones used in time you can read */
  private canReadProject(p: GroupProject) {
    const me = this.me()
    const s = scopeOf(p)
    if (s === 'all' || me.role === 'admin' || p.scope_owner === me.id || p.created_by === me.id) return true
    const people = this.state.profiles
    if (s === 'below' && isAtOrBelow(people, me.id, p.scope_owner)) return true
    if (isAtOrBelow(people, p.scope_owner, me.id) || isAtOrBelow(people, p.created_by, me.id)) return true
    return this.state.slots.some((x) => x.group_project_id === p.id && this.canRead(x.user_id)) || this.state.kanbanCards.some((c) => c.group_project_id === p.id && this.canRead(c.user_id))
  }
  private project(id: string) {
    const p = this.state.projects.find((x) => x.id === id)
    if (!p) throw new Error('project not found')
    return p
  }
  /** hiding / showing a project, recorded like the 0020 trigger */
  private setHidden(s: DemoState, p: GroupProject, hidden: boolean) {
    if (p.hidden === hidden) return
    p.hidden = hidden
    const me = DEMO_USER_ID
    const now = new Date().toISOString()
    if (hidden) {
      s.projectDeletions.push({
        id: uid(),
        group_project_id: p.id,
        name: p.name,
        id_code: p.id_code ?? null,
        scope: scopeOf(p),
        scope_owner: p.scope_owner ?? null,
        created_by: p.created_by ?? null,
        deleted_by: me,
        deleted_at: now,
        restored_by: null,
        restored_at: null,
      })
    } else {
      const open = s.projectDeletions.filter((d) => d.group_project_id === p.id && !d.restored_at).sort((a, b) => b.deleted_at.localeCompare(a.deleted_at))[0]
      if (open) Object.assign(open, { restored_by: me, restored_at: now })
    }
  }
  async listAliases() {
    return this.state.aliases.map((a) => ({ ...a }))
  }
  async addAlias(groupProjectId: string, alias: string, personal: boolean) {
    const text = alias.trim()
    if (!text) throw new Error('Alias is empty')
    aliasConflict(this.state.aliases, text, personal ? DEMO_USER_ID : null)
    this.mutate((s) => s.aliases.push({ id: uid(), group_project_id: groupProjectId, alias: text, created_by: DEMO_USER_ID, user_id: personal ? DEMO_USER_ID : null }))
  }
  async deleteAlias(id: string) {
    this.mutate((s) => (s.aliases = s.aliases.filter((a) => a.id !== id)))
  }
  async addProject(input: { name: string; code: string | null; kind: ProjectKind; scope?: ProjectScope }) {
    // the same steps as add_group_project() in 0020
    const scope = input.scope ?? 'all'
    const me = this.me()
    if (scope === 'all' && !canOpenToAll(me)) throw new Error('전체는 admin과 L3만 정할 수 있습니다. 나만 또는 하위 조직을 고르세요')
    const name = input.name.replace(/\s+/g, ' ').trim()
    if (!name) throw new Error('project name is required')
    const same = this.state.projects.find((p) => projectNameKey(p.name) === projectNameKey(name))
    if (same) {
      if (same.hidden) throw new Error(`삭제된 항목에 같은 이름이 있습니다: ${name} (admin·L3가 되돌릴 수 있습니다)`)
      if (this.canReadProject(same)) throw new Error(`이미 있는 프로젝트입니다: ${name}`)
      throw new Error(`같은 이름의 프로젝트가 다른 조직에 있습니다: ${name} (다른 이름을 쓰거나 그 조직에 공개를 부탁하세요)`)
    }
    const order = Math.max(0, ...this.state.projects.filter((p) => p.kind === input.kind).map((p) => p.sort_order)) + 1
    this.mutate((s) =>
      s.projects.push({
        id: uid(),
        code: input.code,
        name,
        kind: input.kind,
        system_key: null,
        counts_toward_total: true,
        sort_order: order,
        status: 'active',
        hidden: false,
        manual: true,
        sheet_name: null,
        first_seen_import_id: null,
        last_seen_import_id: null,
        created_at: new Date().toISOString(),
        scope,
        scope_owner: scope === 'all' ? null : me.id,
        created_by: me.id,
      }),
    )
  }
  async removeProject(id: string): Promise<'deleted' | 'hidden'> {
    // 0020: deleting always hides (restorable), admins and L3s in their own organisation, recorded
    const p = this.project(id)
    if (!canDeleteProject(p, this.me(), this.state.profiles)) throw new Error('삭제는 admin과 L3만 합니다 (L3: 자기 조직의 프로젝트, 전체 공개 프로젝트: admin)')
    this.mutate((s) => this.setHidden(s, p, true))
    return 'hidden'
  }
  async renameProject(id: string, name: string) {
    if (!canEditProject(this.project(id), this.me(), this.state.profiles)) throw new Error('이 프로젝트의 이름은 바꿀 수 없습니다')
    const clean = name.replace(/\s+/g, ' ').trim()
    if (!clean) throw new Error('project name is required')
    if (this.state.projects.some((p) => p.id !== id && projectNameKey(p.name) === projectNameKey(clean))) throw new Error(`이미 있는 프로젝트입니다: ${clean}`)
    this.mutate((s) => {
      const p = s.projects.find((x) => x.id === id)
      if (p) Object.assign(p, { sheet_name: sheetNameAfterRename(p, clean), name: clean })
    })
  }
  async reorderProjects(updates: { id: string; sort_order: number }[]) {
    const role = this.me().role
    if (role !== 'admin' && role !== 'l3') throw new Error('프로젝트 순서(No)는 admin과 L3만 바꿉니다')
    this.mutate((s) => {
      for (const u of updates) {
        const p = s.projects.find((x) => x.id === u.id)
        if (p) p.sort_order = u.sort_order
      }
    })
  }
  async importProjectList(plan: ProjectImportPlan) {
    const now = new Date().toISOString()
    this.mutate((s) => {
      for (const { hidden, ...u } of plan.updates) {
        const p = s.projects.find((x) => x.id === u.id)
        if (!p) continue
        Object.assign(p, u)
        if (hidden !== undefined) this.setHidden(s, p, hidden)
      }
      for (const ins of plan.inserts) {
        const { aliases, ...row } = ins
        const id = uid()
        s.projects.push({ ...row, id, system_key: null, counts_toward_total: true, status: 'active', first_seen_import_id: null, last_seen_import_id: null, created_at: now })
        for (const alias of aliases) s.aliases.push({ id: uid(), group_project_id: id, alias, created_by: DEMO_USER_ID, user_id: null })
      }
      for (const a of plan.aliasInserts) s.aliases.push({ id: uid(), group_project_id: a.projectId, alias: a.alias, created_by: DEMO_USER_ID, user_id: null })
    })
  }
  async restoreProject(id: string) {
    const p = this.project(id)
    if (!canDeleteProject(p, this.me(), this.state.profiles)) throw new Error('되돌리기는 admin과 L3만 합니다')
    this.mutate((s) => this.setHidden(s, p, false))
  }
  async setProjectScope(id: string, scope: ProjectScope) {
    // the same steps as set_project_scope() in 0020
    const p = this.project(id)
    const me = this.me()
    if (!canManageProject(p, me, this.state.profiles)) throw new Error('적용범위는 프로젝트 주인, 그 위 사람, admin이 바꿉니다')
    if (scope === 'all' && !canOpenToAll(me)) throw new Error('전체 공개는 admin과 L3만 합니다. 위 사람에게 공개를 요청하세요')
    const now = new Date().toISOString()
    this.mutate((s) => {
      Object.assign(p, { scope, scope_owner: scope === 'all' ? null : me.id })
      if (scope === 'all')
        for (const r of s.shareRequests)
          if (r.group_project_id === id && r.status === 'pending') Object.assign(r, { status: 'approved', result_scope: 'all', decided_by: me.id, decided_at: now })
    })
  }
  async listShareRequests() {
    const me = this.me()
    return this.state.shareRequests.filter((r) => me.role === 'admin' || r.requested_by === me.id || r.approver_id === me.id).map((r) => ({ ...r }))
  }
  async requestProjectShare(projectId: string) {
    const p = this.project(projectId)
    const me = this.me()
    if (scopeOf(p) === 'all') throw new Error('이미 전체 공개입니다')
    if (p.hidden) throw new Error('삭제된 프로젝트입니다')
    if (!canManageProject(p, me, this.state.profiles)) throw new Error('공개 요청은 프로젝트 주인과 그 위 사람이 합니다')
    if (canOpenToAll(me)) throw new Error('admin과 L3는 적용범위에서 바로 전체로 바꿉니다')
    if (this.state.shareRequests.some((r) => r.group_project_id === projectId && r.status === 'pending')) throw new Error('이미 공개를 요청했습니다 (답을 기다리는 중)')
    this.mutate((s) =>
      s.shareRequests.push({
        id: uid(),
        group_project_id: projectId,
        requested_by: me.id,
        approver_id: me.manager_id,
        status: 'pending',
        result_scope: null,
        decided_by: null,
        created_at: new Date().toISOString(),
        decided_at: null,
      }),
    )
  }
  async decideProjectShare(requestId: string, approve: boolean, toAll: boolean) {
    const r = this.state.shareRequests.find((x) => x.id === requestId)
    const me = this.me()
    if (!r || !(r.approver_id === me.id || me.role === 'admin')) throw new Error('요청받은 사람(또는 admin)만 답합니다')
    if (r.status !== 'pending') throw new Error('이미 답한 요청입니다')
    if (approve && toAll && !canOpenToAll(me)) throw new Error('전체 공개는 admin과 L3만 합니다')
    this.mutate((s) => {
      const p = s.projects.find((x) => x.id === r.group_project_id)
      if (approve && p && scopeOf(p) !== 'all') Object.assign(p, { scope: toAll ? 'all' : 'below', scope_owner: toAll ? null : me.id })
      Object.assign(r, { status: approve ? 'approved' : 'denied', result_scope: approve ? (toAll ? 'all' : 'below') : null, decided_by: me.id, decided_at: new Date().toISOString() })
    })
  }
  /** as the 0021 rules: mine, my team's, admins every team's */
  private canSeeQuickLink(l: QuickLink) {
    const me = this.me()
    return l.user_id === me.id || (l.team !== null && (l.team === me.team.trim() || me.role === 'admin'))
  }
  private quickLink(id: string) {
    const l = this.state.quickLinks.find((x) => x.id === id && this.canSeeQuickLink(x))
    if (!l) throw new Error('link not found')
    return l
  }
  async listQuickLinks() {
    return this.state.quickLinks.filter((l) => this.canSeeQuickLink(l)).map((l) => ({ ...l }))
  }
  async addQuickLink(link: { title: string; description: string; url: string; team: string | null; source_link_id?: string | null }) {
    const me = this.me()
    const problem = quickLinkProblem(link)
    if (problem) throw new Error(problem)
    if (link.team !== null && (!me.team.trim() || link.team !== me.team.trim())) throw new Error('팀 링크는 Org Chart의 내 팀에만 만듭니다')
    const sort_order = Math.max(0, ...this.state.quickLinks.filter((l) => l.team === link.team && this.canSeeQuickLink(l)).map((l) => l.sort_order)) + 1
    const now = new Date().toISOString()
    const id = uid()
    this.mutate((s) => {
      s.quickLinks.push({ id, user_id: me.id, team: link.team, title: link.title.trim(), description: link.description, url: link.url.trim(), source_link_id: link.source_link_id ?? null, sort_order, created_at: now, updated_at: now })
      if (link.team) this.addNews(s, { kind: 'link', team: link.team, actor_id: me.id, title: link.title.trim(), detail: link.description, ref_id: id })
    })
  }
  async shareQuickLink(id: string) {
    const me = this.me()
    const team = me.team.trim()
    if (!team) throw new Error('조직도에 팀이 있어야 팀 링크로 바꿀 수 있습니다')
    const l = this.state.quickLinks.find((x) => x.id === id)
    if (!l || l.user_id !== me.id || l.team !== null) throw new Error('내가 만든 내 링크만 팀 링크로 바꿀 수 있습니다')
    this.mutate((s) => {
      const x = s.quickLinks.find((q) => q.id === id)!
      Object.assign(x, { team, updated_at: new Date().toISOString() })
      s.quickLinkNotes.push({ id: uid(), link_id: id, user_id: me.id, body: '팀 링크로 전환', created_at: new Date().toISOString() })
      this.addNews(s, { kind: 'shared', team, actor_id: me.id, title: x.title, detail: x.description, ref_id: id })
    })
  }
  async updateQuickLink(id: string, patch: { title: string; description: string; url: string }) {
    const l = this.quickLink(id)
    if (!canEditQuickLink(l, this.me())) throw new Error('만든 사람(팀 링크는 관리자도)만 고칠 수 있습니다')
    const problem = quickLinkProblem(patch)
    if (problem) throw new Error(problem)
    this.mutate(() => Object.assign(l, { title: patch.title.trim(), description: patch.description, url: patch.url.trim(), updated_at: new Date().toISOString() }))
  }
  async deleteQuickLink(id: string) {
    const l = this.quickLink(id)
    if (!canEditQuickLink(l, this.me())) throw new Error('만든 사람(팀 링크는 관리자도)만 지울 수 있습니다')
    this.mutate((s) => {
      s.quickLinks = s.quickLinks.filter((x) => x.id !== id)
      s.quickLinkNotes = s.quickLinkNotes.filter((n) => n.link_id !== id)
      s.teamNews = s.teamNews.filter((n) => !(n.ref_id === id && (n.kind === 'link' || n.kind === 'shared')))
    })
  }
  async listQuickLinkNotes(linkId: string) {
    this.quickLink(linkId)
    return this.state.quickLinkNotes.filter((n) => n.link_id === linkId).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((n) => ({ ...n }))
  }
  async addQuickLinkNote(linkId: string, body: string) {
    this.quickLink(linkId)
    const text = body.trim()
    if (!text) throw new Error('메모를 적어 주세요')
    if (text.length > QUICK_NOTE_MAX) throw new Error(`메모는 ${QUICK_NOTE_MAX}자까지입니다`)
    this.mutate((s) => s.quickLinkNotes.push({ id: uid(), link_id: linkId, user_id: DEMO_USER_ID, body: text, created_at: new Date().toISOString() }))
  }
  async deleteQuickLinkNote(id: string) {
    const n = this.state.quickLinkNotes.find((x) => x.id === id)
    if (!n) return
    if (!canDeleteQuickNote(n, this.quickLink(n.link_id), this.me())) throw new Error('메모를 쓴 사람, 링크를 만든 사람, 관리자만 지웁니다')
    this.mutate((s) => (s.quickLinkNotes = s.quickLinkNotes.filter((x) => x.id !== id)))
  }

  // demo: no server, so no server push
  async savePushSubscription() {}
  async sendTestPush(): Promise<{ sent: number; failed: number; errors: string[] }> {
    throw new Error('데모 모드에는 서버 알림이 없습니다')
  }

  async listProjectDeletions() {
    const me = this.me()
    const people = this.state.profiles
    if (me.role === 'admin') return this.state.projectDeletions.map((d) => ({ ...d }))
    if (me.role !== 'l3') return []
    return this.state.projectDeletions
      .filter((d) => d.deleted_by === me.id || (d.scope !== 'all' && (isAtOrBelow(people, d.scope_owner, me.id) || isAtOrBelow(people, d.created_by, me.id))))
      .map((d) => ({ ...d }))
  }
  async latestImport() {
    const last = this.state.imports.at(-1)
    return last ? { ...last } : null
  }

  async applyMasterImport(input: { fileName: string; contentHash: string; rows: import('../domain/types').MasterRow[] }) {
    const existing = this.state.imports.find((i) => i.content_hash === input.contentHash)
    if (existing) return { status: 'duplicate' as const, import_id: existing.id }

    const diff = diffMaster(this.state.projects, input.rows)
    const imp: MasterImport = {
      id: uid(),
      file_name: input.fileName,
      source: 'manual',
      content_hash: input.contentHash,
      is_baseline: this.state.imports.length === 0,
      total_count: input.rows.length,
      added_count: diff.added.length,
      missing_count: diff.missing.length,
      created_at: new Date().toISOString(),
    }
    this.mutate((s) => {
      s.imports.push(imp)
      for (const m of diff.matched) {
        const p = s.projects.find((x) => x.id === m.project.id)!
        // renamed in the app: keep the app's name, remember the sheet's current spelling
        const renamed = !!p.sheet_name
        Object.assign(p, {
          name: renamed ? p.name : m.row.name,
          sheet_name: renamed && projectNameKey(m.row.name) !== projectNameKey(p.name) ? m.row.name : null,
          code: m.row.code ?? p.code,
          sort_order: m.order,
          status: 'active',
          manual: false,
          last_seen_import_id: imp.id,
          // a project the master sheet takes over is everyone's (0020)
          scope: 'all',
          scope_owner: null,
        })
      }
      for (const a of diff.added) {
        s.projects.push({
          id: uid(),
          code: a.row.code,
          name: a.row.name,
          kind: a.row.kind,
          system_key: null,
          counts_toward_total: true,
          sort_order: a.order,
          status: 'active',
          hidden: false,
          manual: false,
          sheet_name: null,
          first_seen_import_id: imp.id,
          last_seen_import_id: imp.id,
          created_at: imp.created_at,
        })
      }
      for (const m of diff.missing) s.projects.find((x) => x.id === m.id)!.status = 'missing'
    })
    return {
      status: 'imported' as const,
      import_id: imp.id,
      is_baseline: imp.is_baseline,
      total: imp.total_count,
      added: imp.added_count,
      added_names: diff.added.map((a) => a.row.name),
      missing: imp.missing_count,
    }
  }

  async listSlots(userId: string, from: string, to: string) {
    if (!this.canRead(userId)) return []
    return this.state.slots.filter((s) => s.user_id === userId && s.work_date >= from && s.work_date <= to).map((s) => ({ ...s }))
  }
  async saveSlots(slots: TimeSlot[]) {
    this.mutate((s) => {
      for (const slot of slots) {
        s.slots = s.slots.filter(
          (x) => !(x.user_id === slot.user_id && x.work_date === slot.work_date && x.slot_index === slot.slot_index),
        )
        s.slots.push({ ...slot })
      }
    })
  }
  async clearSlots(userId: string, date: string, slotIndexes: number[]) {
    const drop = new Set(slotIndexes)
    this.mutate(
      (s) => (s.slots = s.slots.filter((x) => !(x.user_id === userId && x.work_date === date && drop.has(x.slot_index)))),
    )
  }
  async replaceDay(userId: string, date: string, slots: TimeSlot[]) {
    this.mutate((s) => {
      s.slots = s.slots.filter((x) => !(x.user_id === userId && x.work_date === date))
      s.slots.push(...slots.map((x) => ({ ...x })))
    })
  }

  async getWorkDay(userId: string, date: string) {
    if (!this.canRead(userId)) return null
    const d = this.state.workDays.find((w) => w.user_id === userId && w.work_date === date)
    return d ? { ...d } : null
  }
  async saveWorkDay(day: WorkDay) {
    if (day.end_time <= day.start_time) throw new Error('End time must be after start time')
    this.mutate((s) => {
      s.workDays = s.workDays.filter((w) => !(w.user_id === day.user_id && w.work_date === day.work_date))
      s.workDays.push({ ...day })
    })
  }

  async listNonworkItems() {
    return sortNonwork(this.state.nonworkItems).map((x) => ({ ...x }))
  }
  async addNonworkItem(name: string) {
    if (this.me().role !== 'admin') throw new Error('관리자만 Non-Work를 추가합니다')
    const problem = nonworkNameProblem(name, this.state.nonworkItems)
    if (problem) throw new Error(problem)
    const sort_order = Math.max(0, ...this.state.nonworkItems.map((x) => x.sort_order)) + 1
    this.mutate((s) => s.nonworkItems.push({ id: uid(), name: name.replace(/\s+/g, ' ').trim(), sort_order }))
  }
  async deleteNonworkItem(id: string) {
    if (this.me().role !== 'admin') throw new Error('관리자만 Non-Work를 지웁니다')
    this.mutate((s) => (s.nonworkItems = s.nonworkItems.filter((x) => x.id !== id)))
  }

  async listWorkTypes() {
    return this.state.workTypes.map((w) => ({ ...w }))
  }
  async addWorkType(name: string) {
    const problem = workTypeNameProblem(name, this.state.workTypes)
    if (problem) throw new Error(problem)
    const sort_order = Math.max(0, ...this.state.workTypes.map((w) => w.sort_order)) + 1
    this.mutate((s) =>
      s.workTypes.push({ id: uid(), name: name.replace(/\s+/g, ' ').trim(), sort_order, color: WORK_TYPE_GRAY, hidden: false, created_at: new Date().toISOString() }),
    )
  }
  async updateWorkType(id: string, patch: Partial<Pick<WorkType, 'name' | 'color' | 'hidden'>>) {
    const clean = { ...patch }
    if (patch.name !== undefined) {
      const problem = workTypeNameProblem(patch.name, this.state.workTypes, id)
      if (problem) throw new Error(problem)
      clean.name = patch.name.replace(/\s+/g, ' ').trim()
    }
    this.mutate((s) => {
      const w = s.workTypes.find((x) => x.id === id)
      if (w) Object.assign(w, clean)
    })
  }
  async reorderWorkTypes(updates: { id: string; sort_order: number }[]) {
    this.mutate((s) => {
      for (const u of updates) {
        const w = s.workTypes.find((x) => x.id === u.id)
        if (w) w.sort_order = u.sort_order
      }
    })
  }
  async removeWorkType(id: string): Promise<'deleted' | 'hidden'> {
    // same rule as remove_work_type() in 0011: delete when unused, otherwise hide
    const used = this.state.slots.some((x) => x.work_type_id === id) || this.state.templates.some((t) => t.work_type_id === id)
    this.mutate((s) => {
      if (used) {
        const w = s.workTypes.find((x) => x.id === id)
        if (w) w.hidden = true
      } else s.workTypes = s.workTypes.filter((x) => x.id !== id)
    })
    return used ? 'hidden' : 'deleted'
  }

  async listKanbanMoves(userId: string, since: string) {
    if (!this.canRead(userId)) return []
    return this.state.kanbanMoves.filter((m) => m.user_id === userId && m.moved_at >= since).map((m) => ({ ...m, note: m.note ?? '' }))
  }
  async setProjectIdCode(projectId: string, code: string) {
    if (!canEditProject(this.project(projectId), this.me(), this.state.profiles)) throw new Error('이 프로젝트의 ID 코드는 바꿀 수 없습니다')
    const c = code.trim().toUpperCase()
    const problem = idCodeProblem(c, this.state.projects, projectId)
    if (problem) throw new Error(problem)
    this.mutate((s) => (s.projects.find((p) => p.id === projectId)!.id_code = c))
  }
  async renameTask(cardId: string, description: string) {
    // the same steps as rename_task() in 0019
    const v = description.trim()
    if (!v) throw new Error('Task 이름을 입력하세요')
    if (v.length > 500) throw new Error('Task 이름은 500자까지입니다')
    const r = this.state.kanbanCards.find((c) => c.id === cardId)
    if (!r || r.user_id !== DEMO_USER_ID) throw new Error('only your own tasks are renamed')
    if (r.description.trim() === v) return r.id
    const sameCard = (x: { group_project_id: string | null; label: string; work_type_id?: string | null }) =>
      x.group_project_id === r.group_project_id && (r.group_project_id !== null || x.label.trim() === r.label.trim()) && (x.work_type_id ?? null) === (r.work_type_id ?? null)
    const target = this.state.kanbanCards.find((c) => c.user_id === r.user_id && c.id !== r.id && sameCard(c) && c.description.trim() === v)
    this.mutate((s) => {
      for (const sl of s.slots) if (sl.user_id === r.user_id && sl.kind === 'work' && sameCard(sl) && sl.description.trim() === r.description.trim()) sl.description = v
      const now = new Date().toISOString()
      if (!target) return void Object.assign(s.kanbanCards.find((c) => c.id === r.id)!, { description: v, updated_at: now })
      for (const m of s.kanbanMoves) if (m.card_id === r.id) m.card_id = target.id
      for (const q of s.workRequests) if (q.card_id === r.id) q.card_id = target.id
      const t = s.kanbanCards.find((c) => c.id === target.id)!
      Object.assign(t, { status: r.status === 'doing' ? 'doing' : t.status, updated_at: now })
      s.kanbanCards = s.kanbanCards.filter((c) => c.id !== r.id)
    })
    return target?.id ?? r.id
  }
  async retagTasks(cardIds: string[], projectId: string, label: string, typeId: string | null) {
    // the same steps as retag_tasks() in 0035
    const p = this.state.projects.find((x) => x.id === projectId)
    if (!p || !isSelectable(p)) throw new Error('고를 수 있는 프로젝트가 아닙니다')
    const v = label.trim()
    if (v.length > 200) throw new Error('Project 이름이 너무 깁니다')
    const rows = this.state.kanbanCards.filter((c) => cardIds.includes(c.id))
    if (rows.some((c) => c.user_id !== DEMO_USER_ID)) throw new Error('only your own cards are changed')
    const type = typeId ?? null
    this.mutate((s) => {
      const now = new Date().toISOString()
      for (const id of [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)).map((c) => c.id)) {
        const r = s.kanbanCards.find((c) => c.id === id)
        if (!r) continue
        const from = r.work_type_id ?? null
        if (r.group_project_id === projectId && from === type) continue
        const mergeLabel = r.group_project_id ? '' : r.label.trim()
        for (const m of s.kanbanMerges)
          if (m.user_id === r.user_id && !m.undone_at && m.group_project_id === r.group_project_id && m.label === mergeLabel && (m.from_type === from || m.to_type === from)) m.undone_at = now
        for (const sl of s.slots)
          if (sl.user_id === r.user_id && sl.kind === 'work' && sl.group_project_id === r.group_project_id && (r.group_project_id !== null || sl.label.trim() === r.label.trim()) && (sl.work_type_id ?? null) === from && sl.description.trim() === r.description.trim())
            Object.assign(sl, { group_project_id: projectId, label: v, work_type_id: type })
        const t = s.kanbanCards.find((c) => c.user_id === r.user_id && c.id !== r.id && c.group_project_id === projectId && (c.work_type_id ?? null) === type && c.description.trim() === r.description.trim())
        if (!t) {
          const no = r.group_project_id === projectId ? r.project_no : Math.max(0, ...s.kanbanCards.filter((c) => c.group_project_id === projectId).map((c) => c.project_no ?? 0)) + 1
          Object.assign(r, { group_project_id: projectId, label: '', work_type_id: type, project_no: no, updated_at: now })
          continue
        }
        for (const m of s.kanbanMoves) if (m.card_id === r.id) m.card_id = t.id
        for (const q of s.workRequests) if (q.card_id === r.id) q.card_id = t.id
        Object.assign(t, { status: r.status === 'doing' ? 'doing' : t.status, deleted_at: r.deleted_at ? t.deleted_at : null, updated_at: now })
        s.kanbanCards = s.kanbanCards.filter((c) => c.id !== r.id)
      }
    })
  }
  async listCardMerges() {
    return this.state.kanbanMerges.map((m) => ({ ...m }))
  }
  async mergeKanbanCards(fromId: string, toId: string) {
    // the same checks as merge_kanban_cards() in 0025
    const a = this.state.kanbanCards.find((c) => c.id === fromId)
    const b = this.state.kanbanCards.find((c) => c.id === toId)
    if (!a || !b || a.user_id !== DEMO_USER_ID || b.user_id !== DEMO_USER_ID) throw new Error('only your own cards are merged')
    if (a.group_project_id !== b.group_project_id || (a.group_project_id === null && a.label.trim() !== b.label.trim())) throw new Error('같은 프로젝트의 카드끼리만 합칠 수 있습니다')
    if ((a.work_type_id ?? null) === (b.work_type_id ?? null)) throw new Error('같은 카드입니다')
    const label = a.group_project_id ? '' : a.label.trim()
    if (mergedInto(this.state.kanbanMerges, b)) throw new Error('그 카드는 이미 다른 카드에 합쳐졌습니다')
    if (mergedInto(this.state.kanbanMerges, a)) throw new Error('이 카드는 이미 다른 카드에 합쳐졌습니다')
    this.mutate((s) =>
      s.kanbanMerges.push({ id: uid(), user_id: a.user_id, group_project_id: a.group_project_id, label, from_type: a.work_type_id ?? null, to_type: b.work_type_id ?? null, merged_at: new Date().toISOString(), undone_at: null }),
    )
  }
  async undoKanbanMerge(id: string) {
    const m = this.state.kanbanMerges.find((x) => x.id === id && x.user_id === DEMO_USER_ID && !x.undone_at)
    if (!m) throw new Error('only your own merges are undone')
    this.mutate((s) => (s.kanbanMerges.find((x) => x.id === id)!.undone_at = new Date().toISOString()))
  }
  async listTeamNews(since: string) {
    const team = this.me().team.trim()
    return this.state.teamNews
      .filter((n) => n.created_at >= since && (n.team === null || (!!team && n.team === team)))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((n) => ({ ...n }))
  }
  async listNewsReads() {
    return [...this.state.newsReads]
  }
  async markNewsRead(ids: string[]) {
    const fresh = ids.filter((id) => !this.state.newsReads.includes(id) && this.state.teamNews.some((n) => n.id === id))
    if (fresh.length) this.mutate((s) => s.newsReads.push(...fresh))
  }
  async listBoardPosts() {
    return this.state.boardPosts.map((p) => ({ ...p, comment_count: this.state.boardComments.filter((c) => c.post_id === p.id).length }))
  }
  async saveBoardPost(post: { id?: string; title: string; body: unknown; body_text: string; tags: BoardTag[]; note?: string }) {
    const problem = postProblem({ title: post.title, tags: post.tags, text: post.body_text })
    if (problem) throw new Error(problem)
    const now = new Date().toISOString()
    const fields = { title: post.title.trim(), body: post.body, body_text: post.body_text, tags: post.tags }
    if (post.id) {
      const p = this.state.boardPosts.find((x) => x.id === post.id)
      if (!p || !canEditPost(p, this.me())) throw new Error('내 글(관리자는 모든 글, 온보딩안내서는 누구나)만 고칠 수 있습니다')
      if (keepsOnboardingTag(p, this.me()) && !fields.tags.includes(ONBOARDING_TAG)) throw new Error('다른 사람의 온보딩안내서 글은 온보딩안내서 태그를 뺄 수 없습니다')
      const changed = keepsEditHistory(p.tags, fields.tags) ? editChanges(p, fields) : []
      this.mutate((s) => {
        Object.assign(s.boardPosts.find((x) => x.id === post.id)!, fields, { updated_at: now })
        if (changed.length) s.boardPostEdits.push({ id: uid(), post_id: post.id!, editor_id: DEMO_USER_ID, edited_at: now, changed, note: (post.note ?? '').trim().slice(0, EDIT_NOTE_MAX) })
      })
      return post.id
    }
    const id = uid()
    this.mutate((s) => {
      s.boardPosts.push({ id, author_id: DEMO_USER_ID, ...fields, pinned: false, created_at: now, updated_at: now })
      if (fields.tags.includes(NOTICE_TAG)) this.addNews(s, { kind: 'notice', team: null, actor_id: DEMO_USER_ID, title: fields.title, ref_id: id })
    })
    return id
  }
  async deleteBoardPost(id: string) {
    const p = this.state.boardPosts.find((x) => x.id === id)
    if (!p || !canDeletePost(p, this.me())) throw new Error('내 글(관리자는 모든 글)만 지울 수 있습니다')
    this.mutate((s) => {
      s.boardPosts = s.boardPosts.filter((x) => x.id !== id)
      s.boardPostEdits = s.boardPostEdits.filter((e) => e.post_id !== id)
      s.boardComments = s.boardComments.filter((c) => c.post_id !== id)
      s.boardReads = s.boardReads.filter((r) => r.post_id !== id)
      s.teamNews = s.teamNews.filter((n) => !(n.ref_id === id && n.kind === 'notice'))
    })
  }
  async setBoardPin(id: string, pinned: boolean) {
    if (!canPin(this.me())) throw new Error('only admins and L3s pin posts')
    this.mutate((s) => (s.boardPosts.find((x) => x.id === id)!.pinned = pinned))
  }
  async listBoardPostEdits(postId: string) {
    return this.state.boardPostEdits.filter((e) => e.post_id === postId).sort((a, b) => b.edited_at.localeCompare(a.edited_at))
  }
  async listBoardComments(postId: string) {
    return this.state.boardComments.filter((c) => c.post_id === postId).sort((a, b) => a.created_at.localeCompare(b.created_at))
  }
  async addBoardComment(postId: string, body: string) {
    const text = body.trim()
    if (!text) throw new Error('댓글을 입력하세요.')
    this.mutate((s) => s.boardComments.push({ id: uid(), post_id: postId, author_id: DEMO_USER_ID, body: text.slice(0, 2000), created_at: new Date().toISOString() }))
  }
  async deleteBoardComment(id: string) {
    const c = this.state.boardComments.find((x) => x.id === id)
    if (!c || !canDeleteComment(c, this.me())) throw new Error('내 댓글(관리자는 모든 댓글)만 지울 수 있습니다')
    this.mutate((s) => (s.boardComments = s.boardComments.filter((x) => x.id !== id)))
  }
  async listBoardReads() {
    return this.state.boardReads.filter((r) => r.user_id === DEMO_USER_ID).map((r) => r.post_id)
  }
  async markBoardRead(postId: string) {
    if (this.state.boardReads.some((r) => r.user_id === DEMO_USER_ID && r.post_id === postId)) return
    this.mutate((s) => s.boardReads.push({ user_id: DEMO_USER_ID, post_id: postId, read_at: new Date().toISOString() }))
  }
  async listBoardPostReads(postId: string) {
    const p = this.state.boardPosts.find((x) => x.id === postId)
    if (!p || !canCheckReads(p, this.me())) throw new Error('공지의 읽음 확인은 작성자 · 관리자 · L3만 볼 수 있습니다.')
    return this.state.boardReads.filter((r) => r.post_id === postId).map((r) => ({ user_id: r.user_id, read_at: r.read_at ?? '' }))
  }
  async renotifyBoardPost(postId: string) {
    const p = this.state.boardPosts.find((x) => x.id === postId)
    if (!p || !canCheckReads(p, this.me())) throw new Error('다시 알림은 공지 작성자 · 관리자 · L3만 보낼 수 있습니다.')
    const at = new Date().toISOString()
    this.mutate((s) => (s.boardPosts.find((x) => x.id === postId)!.renotified_at = at))
    return at
  }
  async uploadBoardImage(image: Blob, ext: 'webp' | 'png' | 'jpg') {
    // demo: the picture lives in this browser (as a data URL)
    const url = await new Promise<string>((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.onerror = () => reject(r.error)
      r.readAsDataURL(image)
    })
    const path = `${DEMO_USER_ID}/${uid()}.${ext}`
    this.mutate((s) => (s.boardImages[path] = url))
    return path
  }
  async boardImageUrls(paths: string[]) {
    return Object.fromEntries(paths.filter((p) => this.state.boardImages[p]).map((p) => [p, this.state.boardImages[p]]))
  }
  async setProjectOwner(projectId: string, ownerId: string | null) {
    if (this.me().role !== 'admin') throw new Error('only admins choose a project owner')
    this.mutate((s) => (s.projects.find((p) => p.id === projectId)!.owner_id = ownerId))
  }
  async listProjectLinks() {
    return this.state.projectLinks.map((l) => ({ ...l }))
  }
  async addProjectLink(link: { project_id: string; url: string; title: string }) {
    const url = link.url.trim()
    if (!/^https?:\/\//i.test(url) || url.length > 2000) throw new Error('링크는 https:// 로 시작하는 웹 주소여야 합니다')
    if (link.title.trim().length > 200) throw new Error('제목은 200자까지')
    this.mutate((s) => s.projectLinks.push({ id: uid(), project_id: link.project_id, url, title: link.title.trim(), created_by: DEMO_USER_ID, created_at: new Date().toISOString() }))
  }
  async deleteProjectLink(id: string) {
    const link = this.state.projectLinks.find((l) => l.id === id)
    if (!link) return
    const owner = this.state.projects.find((p) => p.id === link.project_id)?.owner_id
    // as in the database: the person who added it, the project's owner or an admin
    if (link.created_by !== DEMO_USER_ID && owner !== DEMO_USER_ID && this.me().role !== 'admin') return
    this.mutate((s) => (s.projectLinks = s.projectLinks.filter((l) => l.id !== id)))
  }
  async listProjectSlots(from: string, to: string, projectId?: string) {
    return this.state.slots
      .filter((s) => s.kind === 'work' && s.work_date >= from && s.work_date <= to && (!projectId || s.group_project_id === projectId) && this.canRead(s.user_id))
      .map((s) => ({ ...s }))
  }
  async listProjectKanban(projectId: string) {
    return this.state.kanbanCards.filter((c) => c.group_project_id === projectId && this.canRead(c.user_id)).map((c) => ({ ...c }))
  }
  async listCardTasks() {
    return this.state.kanbanCards
      .filter((c) => this.canRead(c.user_id))
      .map(({ id, group_project_id, label, work_type_id, description, deleted_at }) => ({ id, group_project_id, label, work_type_id, description, deleted_at }))
  }

  async listRequests() {
    const me = this.me()
    return this.state.workRequests.filter((r) => r.from_id === me.id || r.to_id === me.id || this.canRead(r.to_id)).map((r) => ({ ...r }))
  }
  async sendRequest(r: NewRequest) {
    const problem = requestProblem(r, DEMO_USER_ID)
    if (problem) throw new Error(problem)
    const id = uid()
    this.mutate((s) => {
      s.workRequests.unshift({ ...r, task: r.task.trim(), reason: r.reason.trim(), label: r.label.trim(), id, from_id: DEMO_USER_ID, status: 'open', answer: '', answered_at: null, card_id: null, created_at: new Date().toISOString() })
      const team = this.teamOf(DEMO_USER_ID)
      const who = s.profiles.find((p) => p.id === r.to_id)?.name
      if (team) this.addNews(s, { kind: 'request', team, actor_id: DEMO_USER_ID, title: r.task.trim(), detail: who ? `→ ${who}` : '', ref_id: id })
    })
    return id
  }
  async answerRequest(id: string, status: 'accepted' | 'scheduled' | 'deferred', answer: string, cardId: string | null) {
    const r = this.state.workRequests.find((x) => x.id === id)
    if (!r || r.to_id !== DEMO_USER_ID) throw new Error('only the person asked answers')
    const ok = r.status === 'open' || (r.status === 'deferred' && status !== 'deferred') || (r.status === 'scheduled' && status === 'accepted')
    if (!ok) throw new Error(`this request was already answered (${r.status})`)
    const wasOpen = r.status === 'open'
    this.mutate((s) => {
      Object.assign(s.workRequests.find((x) => x.id === id)!, { status, answer: answer.trim(), answered_at: new Date().toISOString(), card_id: cardId ?? r.card_id })
      const team = this.teamOf(DEMO_USER_ID)
      const who = s.profiles.find((p) => p.id === r.from_id)?.name
      if (team && wasOpen && status !== 'deferred') this.addNews(s, { kind: 'answer', team, actor_id: DEMO_USER_ID, title: r.task, detail: `${status === 'accepted' ? '수락' : '일정 잡음'}${who ? ` · ${who}의 요청` : ''}`, ref_id: id })
    })
  }
  async closeRequest(id: string) {
    const r = this.state.workRequests.find((x) => x.id === id)
    if (!r || ![r.from_id, r.to_id].includes(DEMO_USER_ID) || !['accepted', 'scheduled'].includes(r.status)) throw new Error('only an accepted or scheduled request is closed')
    this.mutate((s) => (s.workRequests.find((x) => x.id === id)!.status = 'done'))
  }
  async cancelRequest(id: string) {
    const r = this.state.workRequests.find((x) => x.id === id)
    if (!r || r.from_id !== DEMO_USER_ID || ['done', 'cancelled'].includes(r.status)) throw new Error('only the sender cancels a request that is not done')
    this.mutate((s) => (s.workRequests.find((x) => x.id === id)!.status = 'cancelled'))
  }
  async notifyTeams(_event: TeamsEvent, _requestId?: string) {
    return { sent: false, reason: '데모 모드에서는 Teams로 보내지 않습니다' }
  }
  async setTeamsWebhook(url: string | null) {
    if (this.me().role !== 'admin') throw new Error('only admins set the Teams address')
    if (url && !/^https:\/\//i.test(url.trim())) throw new Error('Teams 주소는 https:// 로 시작해야 합니다')
    this.mutate((s) => (s.teamsHint = url?.trim() ? `…${url.trim().slice(-6)}` : null))
  }
  async teamsWebhookHint() {
    return this.me().role === 'admin' ? this.state.teamsHint : null
  }

  async listKanban(userId: string, withDeleted = false) {
    if (!this.canRead(userId)) return []
    return this.state.kanbanCards.filter((c) => c.user_id === userId && (withDeleted || !c.deleted_at)).map((c) => ({ ...c }))
  }
  async setKanbanCardsDeleted(ids: string[], deleted: boolean) {
    const rows = this.state.kanbanCards.filter((c) => ids.includes(c.id))
    if (rows.length < ids.length || rows.some((c) => c.user_id !== DEMO_USER_ID)) throw new Error('내 카드만 지우거나 되돌릴 수 있습니다')
    this.mutate((s) => {
      for (const c of s.kanbanCards) if (ids.includes(c.id)) c.deleted_at = deleted ? new Date().toISOString() : null
      // as the 0030 trigger: a deleted card's news goes with it
      if (deleted) s.teamNews = s.teamNews.filter((n) => !n.card_id || !ids.includes(n.card_id))
    })
  }
  async addKanbanCard(card: KanbanTask & { user_id: string; status: KanbanStatus; sort_order: number; repeat?: boolean }, reason: MoveReason) {
    if (!card.group_project_id && !card.label.trim() && !card.description.trim()) throw new Error('A card needs a project or a Task')
    // one card per task and person, as in the database
    if (this.state.kanbanCards.some((c) => c.user_id === card.user_id && taskKey(c) === taskKey(card))) throw new Error('This task already has a card')
    const id = uid()
    const now = new Date().toISOString()
    this.mutate((s) => {
      s.kanbanCards.push({ ...card, id, created_at: now, updated_at: now, done_at: card.status === 'done' ? now : null, task_no: s.nextTaskNo++, repeat: card.status === 'repeat' || !!card.repeat })
      s.kanbanMoves.push({ id: s.kanbanMoves.length + 1, card_id: id, user_id: card.user_id, from_status: null, to_status: card.status, reason, moved_at: now })
      this.cardNews(s, s.kanbanCards.at(-1)!, 'start')
    })
    return id
  }
  async moveKanbanCard(card: KanbanCard, to: KanbanStatus, sortOrder: number, reason: MoveReason, note?: string) {
    if ((note ?? '').trim().length > 500) throw new Error('이동 이유는 500자까지 적을 수 있습니다')
    const now = new Date().toISOString()
    this.mutate((s) => {
      const c = s.kanbanCards.find((x) => x.id === card.id)
      if (!c) throw new Error('Card not found')
      if (c.status !== to) {
        s.kanbanMoves.push({ id: s.kanbanMoves.length + 1, card_id: c.id, user_id: c.user_id, from_status: c.status, to_status: to, reason, moved_at: now, note: (note ?? '').trim() })
        Object.assign(c, { status: to, updated_at: now, done_at: to === 'done' ? now : null, repeat: repeatAfter(c, to) })
        if (to === 'done' || to === 'donecheck') this.cardNews(s, c, to)
      }
      c.sort_order = sortOrder
    })
  }
  async deleteKanbanCard(id: string) {
    this.mutate((s) => {
      s.kanbanCards = s.kanbanCards.filter((c) => c.id !== id)
      s.kanbanMoves = s.kanbanMoves.filter((m) => m.card_id !== id)
      s.teamNews = s.teamNews.filter((n) => n.card_id !== id)
    })
  }
  async updateKanbanTask(id: string, task: KanbanTask & { repeat?: boolean }) {
    this.mutate((s) => {
      const c = s.kanbanCards.find((x) => x.id === id)
      if (!c) throw new Error('Card not found')
      if (s.kanbanCards.some((x) => x.id !== id && x.user_id === c.user_id && taskKey(x) === taskKey({ ...task, group_project_id: c.group_project_id }))) throw new Error('This task already has a card')
      Object.assign(c, { label: task.label, work_type_id: task.work_type_id, description: task.description, updated_at: new Date().toISOString() })
      if (task.repeat !== undefined) c.repeat = task.repeat
      for (const n of s.teamNews) if (n.card_id === id && n.kind === 'start') Object.assign(n, { title: c.description.trim() || '(내용 없음)', detail: this.cardPlace(c) })
    })
  }
  async taskHasSlots(userId: string, task: KanbanTask) {
    return this.state.slots.some((s) => s.user_id === userId && isTaskSlot(s) && taskKey(slotTask(s)) === taskKey(task))
  }

  async listTemplates(userId: string) {
    return this.state.templates.filter((t) => t.user_id === userId).map((t) => ({ ...t }))
  }
  async addTemplate(template: Omit<TaskTemplate, 'id'>) {
    if (!template.label.trim() && !template.description.trim()) throw new Error('Template is empty')
    const id = uid()
    this.mutate((s) => s.templates.push({ ...template, id, created_at: new Date().toISOString() }))
    return id
  }
  async updateTemplate(id: string, patch: Partial<Pick<TaskTemplate, 'color' | 'description' | 'sort_order'>>) {
    if (patch.description !== undefined && !patch.description.trim()) throw new Error('Name is empty')
    this.mutate((s) => {
      const t = s.templates.find((x) => x.id === id)
      if (t) Object.assign(t, patch)
    })
  }
  async deleteTemplate(id: string) {
    this.mutate((s) => (s.templates = s.templates.filter((t) => t.id !== id)))
  }

  async getBackground(userId: string) {
    return this.state.backgrounds[userId] ?? null
  }
  async saveBackground(userId: string, imageData: string | null) {
    this.mutate((s) => {
      if (imageData) s.backgrounds[userId] = imageData
      else delete s.backgrounds[userId]
    })
  }

  async listLeave(userId: string, from: string, to: string) {
    return this.state.leaves.filter((l) => l.user_id === userId && l.start_date <= to && l.end_date >= from).map((l) => ({ ...l }))
  }
  async listTeamLeave(userIds: string[], from: string, to: string) {
    // as list_team_leave() in 0031: everyone's leave with its reason
    return this.state.leaves
      .filter((l) => userIds.includes(l.user_id) && l.start_date <= to && l.end_date >= from)
      .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.user_id.localeCompare(b.user_id))
      .map((l) => ({ ...l }))
  }
  async addLeave(leave: Omit<LeaveRequest, 'id'>) {
    if (leave.end_date < leave.start_date) throw new Error('End date is before start date')
    // as 0032: for me, anyone of my Org Chart team, or anyone (admin); who put it in is kept
    const me = this.me()
    const target = this.state.profiles.find((p) => p.id === leave.user_id)
    if (!canSetLeaveFor(me, target)) throw new Error(LEAVE_FOR_OTHERS_PROBLEM)
    const row: LeaveRequest = { ...leave, id: uid(), created_by: me.id }
    this.mutate((s) => {
      s.leaves.push(row)
      const team = this.teamOf(row.user_id)
      if (row.user_id !== me.id && team)
        this.addNews(s, { kind: 'leave', team, actor_id: me.id, title: `${target!.name} · ${LEAVE_LABEL[row.leave_type]}`, detail: [leaveRange(row), row.note.trim()].filter(Boolean).join(' · '), ref_id: row.id })
    })
  }
  async listLeaveBalances() {
    return [...this.state.leaveBalances]
  }
  async setLeaveBalance(userId: string, baseDate: string | null, days: number | null) {
    const me = this.me()
    if (me.role !== 'admin' && me.role !== 'l3') throw new Error('잔여휴가는 관리자와 L3만 넣을 수 있습니다.')
    if (days !== null && !baseDate) throw new Error('기준일을 넣어 주세요')
    this.setBalanceRow(userId, me.id, days !== null && baseDate ? { base_date: baseDate, base_days: days } : { base_date: null, base_days: null })
  }
  async setHireDate(userId: string, hire: string | null) {
    const me = this.me()
    if (me.role !== 'admin' && me.role !== 'l3') throw new Error('입사일은 관리자와 L3만 넣을 수 있습니다.')
    this.setBalanceRow(userId, me.id, { hire_date: hire })
  }
  /** a person's row (0037): the remaining leave by hand and the hire date sit side by side; with neither, it goes */
  private setBalanceRow(userId: string, by: string, patch: Partial<LeaveBalance>) {
    this.mutate((s) => {
      const old = s.leaveBalances.find((b) => b.user_id === userId)
      const row: LeaveBalance = { user_id: userId, base_date: null, base_days: null, hire_date: null, ...old, ...patch, updated_by: by, updated_at: new Date().toISOString() }
      s.leaveBalances = s.leaveBalances.filter((b) => b.user_id !== userId)
      if (row.base_date || row.hire_date) s.leaveBalances.push(row)
    })
  }

  async listPlanEvents() {
    return this.state.planEvents.map((e) => ({ ...e, assignees: [...e.assignees] }))
  }
  async savePlanEvent(input: PlanEventInput) {
    const problem = planProblem(input)
    if (problem) throw new Error(problem)
    const e = cleanPlan(input)
    const me = this.me()
    const now = new Date().toISOString()
    const fields = { title: e.title, kind: e.kind, start_date: e.start_date, end_date: e.end_date, important: e.important, assignees: e.assignees, group_project_id: e.group_project_id, note: e.note }
    if (e.id) {
      const old = this.state.planEvents.find((x) => x.id === e.id)
      if (!old) throw new Error('일정을 찾을 수 없습니다.')
      if (!canEditPlan(old, me)) throw new Error('일정은 넣은 사람 · 관리자 · L3만 고칠 수 있습니다.')
      this.mutate((s) => Object.assign(s.planEvents.find((x) => x.id === e.id)!, fields, { updated_at: now }))
      return e.id
    }
    const id = uid()
    this.mutate((s) => s.planEvents.push({ id, ...fields, created_by: me.id, created_at: now, updated_at: now }))
    return id
  }
  async deletePlanEvent(id: string) {
    const old = this.state.planEvents.find((x) => x.id === id)
    if (old && !canEditPlan(old, this.me())) throw new Error('일정은 넣은 사람 · 관리자 · L3만 지울 수 있습니다.')
    this.mutate((s) => (s.planEvents = s.planEvents.filter((x) => x.id !== id)))
  }

  // Galaxy (0042), as the database: a moment follows its card's rules; its writer and admins change it
  private visibleCard(cardId: string) {
    const c = this.state.kanbanCards.find((x) => x.id === cardId)
    return c && this.canRead(c.user_id) ? c : null
  }
  private myMoment(id: string, what: string) {
    const m = this.state.moments.find((x) => x.id === id)
    if (!m || !this.visibleCard(m.card_id)) throw new Error('모멘트를 찾을 수 없습니다.')
    if (m.author_id !== DEMO_USER_ID && this.me().role !== 'admin') throw new Error(`모멘트는 쓴 사람과 관리자만 ${what}.`)
    return m
  }
  async listMoments(projectId: string) {
    return this.state.moments
      .filter((m) => this.visibleCard(m.card_id)?.group_project_id === projectId)
      .map((m) => ({ ...m, images: [...m.images], tags: [...m.tags], ai_tags: [...m.ai_tags] }))
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
  }
  async listMomentsOfCards(cardIds: string[]) {
    const ids = new Set(cardIds)
    return this.state.moments
      .filter((m) => ids.has(m.card_id) && this.visibleCard(m.card_id))
      .map((m) => ({ ...m, images: [...m.images], tags: [...m.tags], ai_tags: [...m.ai_tags] }))
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
  }
  async saveMoment(cardId: string, m: MomentInput, id?: string) {
    const problem = momentProblem(m)
    if (problem) throw new Error(problem)
    const fields = { title: m.title.trim(), body: m.body, images: [...m.images], tags: [...m.tags] }
    const now = new Date().toISOString()
    if (id) {
      const old = this.myMoment(id, '고칠 수 있습니다')
      const gone = old.images.filter((p) => !fields.images.includes(p))
      const changed = JSON.stringify([old.title, old.body, old.images, old.tags]) !== JSON.stringify([fields.title, fields.body, fields.images, fields.tags])
      this.mutate((s) => {
        Object.assign(s.moments.find((x) => x.id === id)!, fields, changed ? { edited_at: now } : {})
        for (const p of gone) delete s.momentImages[p]
      })
      return id
    }
    if (!this.visibleCard(cardId)) throw new Error('볼 수 있는 카드에만 모멘트를 쓸 수 있습니다.')
    const newId = uid()
    // its number: giveIds, as the 0046 trigger
    this.mutate((s) => s.moments.push({ id: newId, card_id: cardId, author_id: DEMO_USER_ID, ...fields, ai_tags: [], ai_tagged_at: null, created_at: now, edited_at: null, seq: 0, content: momentContent(m.content) }))
    return newId
  }
  async deleteMoment(id: string) {
    const old = this.myMoment(id, '지울 수 있습니다')
    this.mutate((s) => {
      s.moments = s.moments.filter((x) => x.id !== id)
      for (const p of old.images) delete s.momentImages[p]
    })
  }
  async removeMomentAiTag(id: string, tag: string) {
    this.myMoment(id, 'AI 태그를 지울 수 있습니다')
    this.mutate((s) => {
      const m = s.moments.find((x) => x.id === id)!
      m.ai_tags = m.ai_tags.filter((t) => t !== tag)
    })
  }
  async uploadMomentImage(image: Blob, ext: 'webp' | 'jpg') {
    // as the bucket (0043): 1 MB at most; demo: the picture lives in this browser (as a data URL)
    if (image.size > 1048576) throw new Error('사진이 1MB보다 큽니다.')
    const url = await new Promise<string>((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.onerror = () => reject(r.error)
      r.readAsDataURL(image)
    })
    const path = `${DEMO_USER_ID}/${uid()}.${ext}`
    this.mutate((s) => (s.momentImages[path] = url))
    return path
  }
  async momentImageUrls(paths: string[]) {
    return Object.fromEntries(paths.filter((p) => this.state.momentImages[p]).map((p) => [p, this.state.momentImages[p]]))
  }
  async listGalaxySuggestions(projectId: string) {
    return this.state.galaxySuggestions
      .filter((g) => g.group_project_id === projectId && this.visibleCard(g.card_a) && this.visibleCard(g.card_b))
      .map((g) => ({ ...g, tags: [...g.tags], sources: g.sources.map((x) => ({ ...x })) }))
  }
  async decideGalaxySuggestion(id: string, status: SuggestionStatus) {
    const g = this.state.galaxySuggestions.find((x) => x.id === id)
    if (!g || !this.visibleCard(g.card_a) || !this.visibleCard(g.card_b)) throw new Error('이 제안선은 두 카드를 다 볼 수 있는 사람만 판단합니다.')
    const decided = status === 'suggested' ? { decided_by: null, decided_at: null } : { decided_by: DEMO_USER_ID, decided_at: new Date().toISOString() }
    this.mutate((s) => Object.assign(s.galaxySuggestions.find((x) => x.id === id)!, { status, ...decided }))
  }
  /** Demo: the night job runs only on the server, so there is nothing to list */
  async listGalaxyAiRuns(_since: string): Promise<GalaxyAiRun[]> {
    if (this.me().role !== 'admin') throw new Error('관리자만 봅니다.')
    return []
  }

  // 위키 (0046): everyone reads; the writer and admins change; one level of sub-pages; a new page is news (위키)
  async wikiCounts() {
    const out: Record<string, { pages: number; moments: number }> = {}
    const one = (id: string | null | undefined) => (id ? (out[id] ??= { pages: 0, moments: 0 }) : null)
    for (const p of this.state.wikiPages) one(p.group_project_id)!.pages++
    for (const m of this.state.moments) {
      const c = one(this.visibleCard(m.card_id)?.group_project_id)
      if (c) c.moments++
    }
    return out
  }
  async listWikiPages(projectId: string) {
    return this.state.wikiPages.filter((p) => p.group_project_id === projectId).map((p) => ({ ...p })).sort((a, b) => a.created_at.localeCompare(b.created_at))
  }
  async getWikiPage(id: string) {
    const p = this.state.wikiPages.find((x) => x.id === id)
    return p ? { ...p } : null
  }
  async saveWikiPage(page: { id?: string; group_project_id: string; parent_id?: string | null; title: string; body: unknown; body_text: string }) {
    const problem = wikiPageProblem(page)
    if (problem) throw new Error(problem)
    const now = new Date().toISOString()
    const fields = { title: page.title.trim(), body: page.body, body_text: page.body_text }
    if (page.id) {
      const old = this.state.wikiPages.find((x) => x.id === page.id)
      if (!old || !canChangeWiki(old, this.me())) throw new Error('위키 글은 쓴 사람과 관리자만 고칠 수 있습니다.')
      const changed = old.title !== fields.title || JSON.stringify(old.body) !== JSON.stringify(fields.body)
      this.mutate((s) => Object.assign(s.wikiPages.find((x) => x.id === page.id)!, fields, changed ? { updated_at: now } : {}))
      return page.id
    }
    const parent = page.parent_id ? this.state.wikiPages.find((x) => x.id === page.parent_id) : null
    if (page.parent_id && (!parent || parent.parent_id || parent.group_project_id !== page.group_project_id))
      throw new Error('하위 글은 같은 프로젝트의 맨 위 글 아래에만 쓸 수 있습니다.')
    const id = uid()
    const project = this.state.projects.find((p) => p.id === page.group_project_id)?.name ?? ''
    this.mutate((s) => {
      s.wikiPages.push({ id, group_project_id: page.group_project_id, parent_id: parent?.id ?? null, author_id: DEMO_USER_ID, ...fields, created_at: now, updated_at: now })
      this.addNews(s, { kind: 'wiki', team: null, actor_id: DEMO_USER_ID, title: fields.title, detail: project, ref_id: id })
    })
    return id
  }
  async deleteWikiPage(id: string) {
    const p = this.state.wikiPages.find((x) => x.id === id)
    if (!p || !canChangeWiki(p, this.me())) throw new Error('위키 글은 쓴 사람과 관리자만 지울 수 있습니다.')
    this.mutate((s) => {
      s.wikiPages = s.wikiPages.filter((x) => x.id !== id)
      for (const c of s.wikiPages) if (c.parent_id === id) c.parent_id = null
      s.wikiComments = s.wikiComments.filter((c) => c.page_id !== id)
      s.teamNews = s.teamNews.filter((n) => !(n.kind === 'wiki' && n.ref_id === id))
    })
  }
  async listWikiComments(pageId: string) {
    return this.state.wikiComments.filter((c) => c.page_id === pageId).map((c) => ({ ...c })).sort((a, b) => a.created_at.localeCompare(b.created_at))
  }
  async addWikiComment(pageId: string, body: string) {
    const text = body.trim()
    if (!text) throw new Error('댓글을 입력하세요.')
    if (!this.state.wikiPages.some((p) => p.id === pageId)) throw new Error('위키 글을 찾을 수 없습니다.')
    this.mutate((s) => s.wikiComments.push({ id: uid(), page_id: pageId, author_id: DEMO_USER_ID, body: text.slice(0, WIKI_LIMITS.comment), created_at: new Date().toISOString() }))
  }
  async deleteWikiComment(id: string) {
    const c = this.state.wikiComments.find((x) => x.id === id)
    if (!c || !canChangeWiki(c, this.me())) throw new Error('내 댓글(관리자는 모든 댓글)만 지울 수 있습니다.')
    this.mutate((s) => (s.wikiComments = s.wikiComments.filter((x) => x.id !== id)))
  }
  async updateLeave(id: string, edit: LeaveEdit) {
    // as 0038: the person, whoever put it in, an admin; whose it is and who put it in stay; the news follows
    if (edit.end_date < edit.start_date) throw new Error('End date is before start date')
    const l = this.state.leaves.find((x) => x.id === id)
    if (!l || !canDeleteLeave(this.me(), l)) throw new Error(LEAVE_EDIT_PROBLEM)
    this.mutate((s) => {
      const row = s.leaves.find((x) => x.id === id)!
      Object.assign(row, { leave_type: edit.leave_type, start_date: edit.start_date, end_date: edit.end_date, hours_per_day: edit.hours_per_day, note: edit.note })
      const name = s.profiles.find((p) => p.id === row.user_id)?.name ?? ''
      for (const n of s.teamNews) if (n.kind === 'leave' && n.ref_id === id) Object.assign(n, { title: `${name} · ${LEAVE_LABEL[row.leave_type]}`, detail: [leaveRange(row), row.note.trim()].filter(Boolean).join(' · ') })
    })
  }
  async deleteLeave(id: string) {
    const l = this.state.leaves.find((x) => x.id === id)
    if (l && !canDeleteLeave(this.me(), l)) throw new Error('이 일정은 본인, 넣은 사람, 관리자만 지울 수 있습니다.')
    this.mutate((s) => {
      s.leaves = s.leaves.filter((x) => x.id !== id)
      s.teamNews = s.teamNews.filter((n) => !(n.kind === 'leave' && n.ref_id === id))
    })
  }

  async listInvitations() {
    return this.state.invitations.map((i) => ({ ...i })).reverse()
  }
  async invite(input: { email: string; role: Profile['role']; can_export: boolean }) {
    const email = input.email.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Invalid e-mail address')
    // demo: no e-mail is sent; inviting again (also "다시 보내기") replaces the earlier invitation
    this.mutate((s) => {
      s.invitations = s.invitations.filter((i) => i.email !== email)
      s.invitations.push({ id: uid(), email, role: input.role, can_export: input.can_export, status: 'pending', created_at: new Date().toISOString() })
    })
    return { sent: 'invite' as const }
  }
  async deleteInvitation(id: string) {
    this.mutate((s) => (s.invitations = s.invitations.filter((i) => i.id !== id)))
  }
  async setUserPassword() {} // demo: no passwords
  async deleteUser(userId: string) {
    const target = this.state.profiles.find((p) => p.id === userId)
    if (!target) throw new Error('User not found')
    const problem = deleteUserProblem(DEMO_USER_ID, target, this.state.profiles)
    if (problem) throw new Error(problem)
    this.mutate((s) => {
      s.profiles = s.profiles.filter((p) => p.id !== userId)
      s.slots = s.slots.filter((x) => x.user_id !== userId)
      s.leaves = s.leaves.filter((x) => x.user_id !== userId)
      s.templates = s.templates.filter((x) => x.user_id !== userId)
      s.workDays = s.workDays.filter((x) => x.user_id !== userId)
      s.aliases = s.aliases.filter((x) => x.user_id !== userId)
      s.invitations = s.invitations.filter((i) => i.email !== target.email.toLowerCase())
      delete s.backgrounds[userId]
    })
  }
  async revokeInvitation(id: string) {
    this.mutate((s) => {
      const inv = s.invitations.find((i) => i.id === id)
      if (inv) inv.status = 'revoked'
    })
  }
}
