import type { KanbanCard, KanbanMove, KanbanStatus, KanbanTask, MoveReason } from '../domain/kanban'
import type { AccessRequest } from '../domain/org'
import type { AiCleanupResult, AiUsage, CorrectionProposal } from '../domain/aiCleanup'
import type { NewRequest, WorkRequest } from '../domain/requests'
import type { TeamsEvent } from '../domain/teams'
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
import type { ProjectImportPlan } from '../domain/projectFile'
import type { NonworkItem } from '../domain/nonwork'
import type { ProjectDeletion, ProjectScope, ShareRequest } from '../domain/projectScope'
import type { QuickLink, QuickLinkNote } from '../domain/quickLinks'
import type { TeamNews } from '../domain/news'
import type { CardMerge } from '../domain/cardMerges'
import type { CardTask, GalaxyAiRun, GalaxySuggestion, MomentInput, SuggestionStatus, TaskMoment } from '../domain/galaxy'
import type { BoardComment, BoardPost, BoardPostEdit, BoardRead, BoardTag } from '../domain/board'
import type { PlanEvent, PlanEventInput } from '../domain/planner'
import type { WikiComment, WikiPage } from '../domain/wiki'
import type { LeaveBalance, LeaveEdit } from '../domain/leave'

/**
 * Everything the UI needs from persistence. Two implementations:
 * - SupabaseStore (production, Postgres + RLS)
 * - LocalStore (demo mode, browser localStorage) — used when Supabase env vars are empty.
 */
export interface DataStore {
  readonly mode: 'demo' | 'supabase'

  currentUser(): Promise<Profile | null>
  sendMagicLink(email: string): Promise<void>
  signInWithPassword(email: string, password: string): Promise<void>
  /** the signed-in user's new password (Settings) */
  changePassword(password: string): Promise<void>
  signOut(): Promise<void>
  onAuthChange(cb: () => void): () => void

  listProfiles(): Promise<Profile[]>
  updateProfile(id: string, patch: Partial<Profile>): Promise<void>
  getOrgSettings(): Promise<OrgSettings>
  updateOrgSettings(patch: Partial<OrgSettings>): Promise<void>

  listProjects(): Promise<GroupProject[]>
  listAliases(): Promise<ProjectAlias[]>
  /** personal: only for the signed-in user's own time (L1–L3); otherwise a team alias (admins) */
  addAlias(groupProjectId: string, alias: string, personal: boolean): Promise<void>
  deleteAlias(id: string): Promise<void>
  /** Anyone: add a project by hand for 나만 · 하위 조직 · 전체 (전체: admins and L3s; see manualProjectRow for name/code). */
  addProject(input: { name: string; code: string | null; kind: ProjectKind; scope?: ProjectScope }): Promise<void>
  /** Admins, and L3s in their own organisation: delete = hide (restorable), recorded in the deletion history (0020). */
  removeProject(id: string): Promise<'deleted' | 'hidden'>
  restoreProject(id: string): Promise<void>
  /** Admins any project; a project that is not everyone's also its owner, the people above them and its creator (a master-sheet row remembers the sheet's name, see sheetNameAfterRename). */
  renameProject(id: string, name: string): Promise<void>
  /** Who a project is for (0020): 나만 / 하위 조직 become the caller's; 전체 admins and L3s. */
  setProjectScope(id: string, scope: ProjectScope): Promise<void>
  /** Requests to open a project further that you sent, were asked, or (admins) all. */
  listShareRequests(): Promise<ShareRequest[]>
  /** Ask your manager (no manager: the admins) to open a project to their organisation. */
  requestProjectShare(projectId: string): Promise<void>
  /** Answer a request: open it to your organisation, to everyone (admins and L3s), or not. */
  decideProjectShare(requestId: string, approve: boolean, toAll: boolean): Promise<void>
  /** Deletion history: admins all of it, L3s their organisation's (others: nothing). */
  listProjectDeletions(): Promise<ProjectDeletion[]>

  /** Home 퀵링크 (0021): my own links and my Org Chart team's (admins: every team's). */
  listQuickLinks(): Promise<QuickLink[]>
  /** team: null = mine only, otherwise my own team's name */
  addQuickLink(link: { title: string; description: string; url: string; team: string | null; source_link_id?: string | null }): Promise<void>
  /** the maker (admins also a team link) */
  updateQuickLink(id: string, patch: { title: string; description: string; url: string }): Promise<void>
  deleteQuickLink(id: string): Promise<void>
  /** 내 링크 → 팀 링크 (my Org Chart team), by the person who made it; its history says so (0029) */
  shareQuickLink(id: string): Promise<void>
  listQuickLinkNotes(linkId: string): Promise<QuickLinkNote[]>
  addQuickLinkNote(linkId: string, body: string): Promise<void>
  deleteQuickLinkNote(id: string): Promise<void>

  /** Server push for the 30-minute reminder (0022): this browser's subscription, saved for the signed-in user. */
  savePushSubscription(sub: { endpoint: string; p256dh: string; auth: string; user_agent: string }): Promise<void>
  /** Send a test push to my own browsers (server); how many were sent / failed. */
  sendTestPush(): Promise<{ sent: number; failed: number; errors: string[] }>
  /** new sort orders (No) of projects; admins and L3s (0024) */
  reorderProjects(updates: { id: string; sort_order: number }[]): Promise<void>
  /** Admins: apply a loaded project list file (see planProjectImport). */
  importProjectList(plan: ProjectImportPlan): Promise<void>
  latestImport(): Promise<MasterImport | null>
  applyMasterImport(input: { fileName: string; contentHash: string; rows: MasterRow[] }): Promise<MasterImportResult>

  listSlots(userId: string, from: string, to: string): Promise<TimeSlot[]>
  saveSlots(slots: TimeSlot[]): Promise<void>
  clearSlots(userId: string, date: string, slotIndexes: number[]): Promise<void>
  replaceDay(userId: string, date: string, slots: TimeSlot[]): Promise<void>
  /** Per-day start/end; null when the profile defaults apply. */
  getWorkDay(userId: string, date: string): Promise<WorkDay | null>
  saveWorkDay(day: WorkDay): Promise<void>

  /** The signed-in user's repeated tasks. */
  /** MID (중분류) list, hidden ones included (old slots still show them) */
  listWorkTypes(): Promise<WorkType[]>
  /** Non-Work items (0018): everyone reads; admins add and remove (logs keep their text) */
  listNonworkItems(): Promise<NonworkItem[]>
  addNonworkItem(name: string): Promise<void>
  deleteNonworkItem(id: string): Promise<void>
  /** Admins: add at the end of the list */
  addWorkType(name: string): Promise<void>
  /** Admins: rename, recolor, or restore (hidden: false) */
  updateWorkType(id: string, patch: Partial<Pick<WorkType, 'name' | 'color' | 'hidden'>>): Promise<void>
  /** Admins: new order */
  reorderWorkTypes(updates: { id: string; sort_order: number }[]): Promise<void>
  /** Admins: delete if nobody used it yet, otherwise hide it */
  removeWorkType(id: string): Promise<'deleted' | 'hidden'>

  listTemplates(userId: string): Promise<TaskTemplate[]>
  /** resolves to the new quick-add item's id */
  addTemplate(template: Omit<TaskTemplate, 'id' | 'created_at'>): Promise<string>
  updateTemplate(id: string, patch: Partial<Pick<TaskTemplate, 'color' | 'description' | 'sort_order'>>): Promise<void>
  deleteTemplate(id: string): Promise<void>

  // Daily Kanban (one card per Project · Type · Task; every column change is kept in kanban_moves)
  /** a person's cards; deleted ones (0030) only with `withDeleted` (the Daily Log sync must know them) */
  listKanban(userId: string, withDeleted?: boolean): Promise<KanbanCard[]>
  /** resolves to the new card's id; records its first move (into `status`) */
  addKanbanCard(card: KanbanTask & { user_id: string; status: KanbanStatus; sort_order: number; repeat?: boolean }, reason: MoveReason): Promise<string>
  /** to another column (recorded as a move) or to another place in the same column */
  /** `note`: the reason written for a move by hand (needs migration 0015); the Repeat mark follows repeatAfter (0039) */
  moveKanbanCard(card: KanbanCard, to: KanbanStatus, sortOrder: number, reason: MoveReason, note?: string): Promise<void>
  /** removes the card rows for good (cards the Daily Log made by itself: drafts, Non-Work); a person deletes with setKanbanCardsDeleted */
  deleteKanbanCard(id: string): Promise<void>
  /** 카드 삭제 / 되돌리기 (0030): your own card rows leave your screens (or come back); the project page keeps them as 삭제됨 */
  setKanbanCardsDeleted(ids: string[], deleted: boolean): Promise<void>
  /** a draft card takes over another task of the same project (its Type, Task; keeps its Task ID) — 2026-12-01 */
  updateKanbanTask(id: string, task: KanbanTask & { repeat?: boolean }): Promise<void>
  /** whether any half hour of your Daily Log (any day) names this Project · Type · Task */
  taskHasSlots(userId: string, task: KanbanTask): Promise<boolean>
  /** column changes of a person's cards since `since` (ISO time), oldest first */
  listKanbanMoves(userId: string, since: string): Promise<KanbanMove[]>

  // Org chart (0013): an L1 asks an L2 to see their time; that L2 approves for 1 h / 1 day / 1 week
  /** requests you made or received (admins: all), newest first */
  listAccessRequests(): Promise<AccessRequest[]>
  requestAccess(ownerId: string): Promise<void>
  decideAccessRequest(id: string, approve: boolean, hours?: number): Promise<void>

  // AI 정리 and correction proposals (0014): the company's Claude key stays on the server
  /** admins: set (or, with null, remove) the key */
  setAiKey(key: string | null): Promise<void>
  /** admins: '…abcd' when a key is set, else null */
  aiKeyHint(): Promise<string | null>
  /** uses since `since` (ISO time): your own; admins everyone's */
  listAiUsage(since: string): Promise<AiUsage[]>
  /** proposed changes for one day of yourself or of someone you may send proposals to (counts one use) */
  aiCleanup(date: string, ownerId: string): Promise<AiCleanupResult>
  /** proposals sent to you or by you (admins: all), newest first */
  listProposals(): Promise<CorrectionProposal[]>
  sendProposal(p: Pick<CorrectionProposal, 'owner_id' | 'work_date' | 'items' | 'note' | 'by_ai'>): Promise<void>
  /** the person it was sent to: which items they applied (their log is changed separately) and why (0036) */
  answerProposal(id: string, applied: number[], note?: string): Promise<void>
  /** the author takes back a proposal that is not answered yet */
  withdrawProposal(id: string): Promise<void>
  /** the author asks again (0036): the lines of an answered proposal that were not applied, with a reason */
  resendProposal(from: CorrectionProposal, note: string): Promise<void>
  /** the author has opened these answers (0036) */
  markProposalsRead(ids: string[]): Promise<void>

  /** Uploaded background photo of the signed-in user (data URL), or null. */
  getBackground(userId: string): Promise<string | null>
  saveBackground(userId: string, imageData: string | null): Promise<void>

  listLeave(userId: string, from: string, to: string): Promise<LeaveRequest[]>
  /** everyone's leave is open to all (0018): type, dates and hours; the note only your own (admins: all) */
  listTeamLeave(userIds: string[], from: string, to: string): Promise<LeaveRequest[]>
  addLeave(leave: Omit<LeaveRequest, 'id'>): Promise<void>
  /** (0038) the person, whoever put it in, an admin: change a leave's kind, dates, hours and reason (the news follows) */
  updateLeave(id: string, edit: LeaveEdit): Promise<void>
  /** 잔여휴가 (0036): everyone's, open to all */
  listLeaveBalances(): Promise<LeaveBalance[]>
  /** admins and L3s: someone's remaining days on a day (days null: clear it) */
  setLeaveBalance(userId: string, baseDate: string | null, days: number | null): Promise<void>
  /** (0037) admins and L3s: someone's hire date — the leave of the current leave year is worked out from it (null: clear it) */
  setHireDate(userId: string, hire: string | null): Promise<void>
  deleteLeave(id: string): Promise<void>

  listInvitations(): Promise<Invitation[]>
  /** with a password: account made (or its password set) without e-mail, see api/_lib/inviteCore.ts */
  invite(input: { email: string; role: Role; can_export: boolean; password?: string }): Promise<{ sent: InviteSent }>
  revokeInvitation(id: string): Promise<void>
  /** Admins, Users table: set someone's password (no e-mail) */
  setUserPassword(userId: string, password: string): Promise<void>
  /** Admins, Users table: delete the account and all of that person's records (not yourself, not the last admin) */
  deleteUser(userId: string): Promise<void>
  /** remove an invitation row (revoked / accepted ones; the account itself stays) */
  deleteInvitation(id: string): Promise<void>
  // 1단계 프로젝트 허브 (0016): owner chosen by admins; links anyone adds (the adder, owner or an admin removes)
  setProjectOwner(projectId: string, ownerId: string | null): Promise<void>
  /** admins (0019): the project's Task ID code, 2–6 capital letters or digits, unique */
  setProjectIdCode(projectId: string, code: string): Promise<void>
  /**
   * (0019) rename my task row and my Daily Log half hours with the same Project · Type · Task; when
   * the new name is already a task of the same Project · Type, the two become one. Returns the row kept.
   */
  renameTask(cardId: string, description: string): Promise<string>
  /**
   * (0035) move my cards (task rows `cardIds`) and their Daily Log half hours to another Project · Type; a task
   * already there with the same Task name takes the moved one in. `label` is the Project name the half hours show.
   */
  retagTasks(cardIds: string[], projectId: string, label: string, typeId: string | null): Promise<void>
  /** (0025) card merges of the people you can see (undone ones too, as records) */
  listCardMerges(): Promise<CardMerge[]>
  /** (0025) show my card (the card of task row `fromId`) as my card of row `toId` on the same project */
  mergeKanbanCards(fromId: string, toId: string): Promise<void>
  /** (0025) undo a merge of mine (the record stays) */
  undoKanbanMerge(id: string): Promise<void>
  // 게시판 (0027 · 0028)
  listBoardPosts(): Promise<BoardPost[]>
  /** new (no id) or my own / any as admin / anyone's 온보딩안내서 (0033, `note` = 수정 내용 kept with the edit); returns the post id */
  saveBoardPost(post: { id?: string; title: string; body: unknown; body_text: string; tags: BoardTag[]; note?: string }): Promise<string>
  /** (0033) the edits of an 온보딩안내서 post, newest first */
  listBoardPostEdits(postId: string): Promise<BoardPostEdit[]>
  deleteBoardPost(id: string): Promise<void>
  /** admins and L3s */
  setBoardPin(id: string, pinned: boolean): Promise<void>
  listBoardComments(postId: string): Promise<BoardComment[]>
  addBoardComment(postId: string, body: string): Promise<void>
  deleteBoardComment(id: string): Promise<void>
  /** the posts I have opened */
  listBoardReads(): Promise<string[]>
  markBoardRead(postId: string): Promise<void>
  /** 공지 읽음 확인 (0037): who has opened a 공지사항 post, and when — its author, admins and L3s */
  listBoardPostReads(postId: string): Promise<BoardRead[]>
  /** 다시 알림 (0037): the notice pops up again for those who have not read it; returns when */
  renotifyBoardPost(postId: string): Promise<string>
  /** a pasted picture (already shrunk); returns its storage path (<my id>/<file>) */
  uploadBoardImage(image: Blob, ext: 'webp' | 'png' | 'jpg'): Promise<string>
  /** short-lived links to show pictures, by path */
  boardImageUrls(paths: string[]): Promise<Record<string, string>>
  // 새로운 소식 (0029): news for everyone and for my Org Chart team since `since` (ISO time), newest first
  listTeamNews(since: string): Promise<TeamNews[]>
  /** the news I have opened (since `since`) */
  listNewsReads(since: string): Promise<string[]>
  markNewsRead(ids: string[]): Promise<void>
  listProjectLinks(): Promise<ProjectLink[]>
  addProjectLink(link: { project_id: string; url: string; title: string }): Promise<void>
  deleteProjectLink(id: string): Promise<void>
  /** the half hours logged on projects by everyone you can see, in a period (or on one project) */
  listProjectSlots(from: string, to: string, projectId?: string): Promise<TimeSlot[]>
  /** the Kanban cards of one project, of everyone you can see (deleted ones too, 0030) */
  listProjectKanban(projectId: string): Promise<KanbanCard[]>
  /** (2026-12-14) the task of every card you can see, in every project (deleted ones too): the Galaxy star counts */
  listCardTasks(): Promise<CardTask[]>
  // 2단계 PM (0017): 긴급 업무 요청 (anyone → anyone; the person answers), Teams
  /** requests you sent or got, and those of people whose time you may read */
  listRequests(): Promise<WorkRequest[]>
  sendRequest(r: NewRequest): Promise<string>
  answerRequest(id: string, status: 'accepted' | 'scheduled' | 'deferred', answer: string, cardId: string | null): Promise<void>
  closeRequest(id: string): Promise<void>
  cancelRequest(id: string): Promise<void>
  /** posts an event to the team channel (server); demo: not sent */
  notifyTeams(event: TeamsEvent, requestId?: string): Promise<{ sent: boolean; reason?: string }>
  setTeamsWebhook(url: string | null): Promise<void>
  /** admins: the end of the Teams address when one is set */
  teamsWebhookHint(): Promise<string | null>

  // Gantt Planner (0037): the team's plan events, open to all
  listPlanEvents(): Promise<PlanEvent[]>
  /** new (no id) or one I may change (mine; any as admin or L3); returns its id */
  savePlanEvent(e: PlanEventInput): Promise<string>
  deletePlanEvent(id: string): Promise<void>

  // Galaxy (0042): 모멘트 on Task cards, AI 제안선 between them
  /** the moments of a project's cards that I can see (deleted cards too), oldest first */
  listMoments(projectId: string): Promise<TaskMoment[]>
  /** (0046) the moments on these cards (a Work log day's row cards), oldest first */
  listMomentsOfCards(cardIds: string[]): Promise<TaskMoment[]>
  /** a new moment on a card I can see (no id; `content` = the Work log row's, 0046), or my own one (any as admin); returns its id */
  saveMoment(cardId: string, m: MomentInput, id?: string): Promise<string>
  deleteMoment(id: string): Promise<void>
  /** the writer or an admin takes an AI tag off (nobody adds one) */
  removeMomentAiTag(id: string, tag: string): Promise<void>
  /** a pasted picture (already shrunk to 720p); returns its storage path (<my id>/<file>) */
  uploadMomentImage(image: Blob, ext: 'webp' | 'jpg'): Promise<string>
  momentImageUrls(paths: string[]): Promise<Record<string, string>>
  /** the AI 제안선 of a project between cards I can see */
  listGalaxySuggestions(projectId: string): Promise<GalaxySuggestion[]>
  /** 맞아요 (confirmed) · 아니에요 (dismissed) · 되돌리기 (suggested) */
  decideGalaxySuggestion(id: string, status: SuggestionStatus): Promise<void>
  /** admins: Galaxy AI's requests and nights since `since` (ISO time), newest first (written by the server, 0044) */
  listGalaxyAiRuns(since: string): Promise<GalaxyAiRun[]>

  // 위키 (0046): a project's pages, sub-pages and comments; everyone signed in reads, the writer and admins change
  listWikiPages(projectId: string): Promise<WikiPage[]>
  /** (2026-12-14) each project's number of pages and of moments (cards I can see): the wiki list */
  wikiCounts(): Promise<Record<string, { pages: number; moments: number }>>
  /** one page (a 새로운 소식 link names only the page); null when it is gone */
  getWikiPage(id: string): Promise<WikiPage | null>
  /** new (no id; `parent_id` = a top page of the same project) or my own one (any as admin); returns its id */
  saveWikiPage(page: { id?: string; group_project_id: string; parent_id?: string | null; title: string; body: unknown; body_text: string }): Promise<string>
  /** the writer or an admin; its sub-pages become top pages, its comments go with it */
  deleteWikiPage(id: string): Promise<void>
  listWikiComments(pageId: string): Promise<WikiComment[]>
  addWikiComment(pageId: string, body: string): Promise<void>
  /** my own comment (any as admin) */
  deleteWikiComment(id: string): Promise<void>

  /** Admins: every record they can read, table by table, for a JSON backup (no keys or invite tokens) */
  exportBackup(): Promise<Backup>
}

/** the tables a backup holds (invitations and background images are left out; the AI key is never readable) */
export const BACKUP_TABLES = [
  'profiles',
  'org_settings',
  'group_projects',
  'project_aliases',
  'master_imports',
  'work_types',
  'task_templates',
  'work_days',
  'time_slots',
  'kanban_cards',
  'kanban_moves',
  'leave_requests',
  'access_requests',
  'correction_proposals',
  'ai_usage',
  'project_links',
  'work_requests',
  'nonwork_items',
  'project_share_requests',
  'project_deletions',
  'quick_links',
  'quick_link_notes',
  'kanban_merges',
  'board_posts',
  'board_comments',
  'board_reads',
  'board_post_edits',
  'team_news',
  'team_news_reads',
  'leave_balances',
  'plan_events',
  'task_moments',
  'galaxy_suggestions',
  'wiki_pages',
  'wiki_comments',
] as const

export interface Backup {
  app: 'TeamEmbedded'
  mode: 'demo' | 'supabase'
  exported_at: string
  /** table → its records (demo backups also hold the browser's single saved values) */
  tables: Record<string, unknown>
}
