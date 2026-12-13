// Shared domain types. Mirrors supabase/migrations/0001_init.sql.
// NOTE: files in src/domain, src/excel are also imported by Vercel functions (Node ESM),
// so relative imports there must keep the ".js" extension.

/** admin, or the user levels L1 / L2 / L3 (see roles.ts) */
export type Role = 'admin' | 'l1' | 'l2' | 'l3'
export type ProjectKind = 'project' | 'timelog' | 'local_section'
export type ProjectStatus = 'active' | 'missing'
export type SlotKind = 'work' | 'nonwork'
/** parental · gemba_walk since 0031 (2026-12-02) */
export type LeaveType = 'annual' | 'half_am' | 'half_pm' | 'company' | 'biz_trip' | 'sick' | 'parental' | 'gemba_walk'
export type TemplateStyle = 'compact' | 'detailed' | 'project_first'

/** Group rows with a fixed meaning (seeded in 0002_seed.sql). */
export type SystemKey =
  | 'leave'
  | 'general'
  | 'meeting'
  | 'support'
  | 'mold_support'
  | 'company_leave'
  | 'pnc'
  | 'biz_trip'

export interface Profile {
  id: string
  email: string
  name: string
  engineer_code: string
  role: Role
  can_export: boolean
  timezone: string
  work_start: string // HH:MM
  work_end: string
  lunch_start: string
  lunch_end: string
  daily_target_hours: number
  template_style: TemplateStyle
  preferences: Record<string, unknown>
  /** reporting line (Org Chart): who this person reports to; set by admins only */
  manager_id: string | null
  /** team name shown on the Org Chart; set by admins only */
  team: string
  /** 직책 (job title, free text) on the Org Chart (0019); set by admins only */
  job_title?: string
}

export interface OrgSettings {
  ai_enabled: boolean
  ai_model: string
  /** AI 정리 uses per person per day (0014) */
  ai_daily_limit: number
  /** how many characters the chips on Home cards and Quick add show before … (0034; 5–12, default 8) */
  chip_chars: number
  /** Galaxy AI: night tags and the project wikis (0044; off until an admin turns it on) */
  galaxy_ai_enabled: boolean
  /** Galaxy AI's cost limit per month in US$ (0044; 0–100, default 10) */
  galaxy_ai_monthly_usd: number
}

export interface GroupProject {
  id: string
  code: string | null
  name: string
  kind: ProjectKind
  system_key: SystemKey | null
  counts_toward_total: boolean
  sort_order: number
  status: ProjectStatus
  /** removed by an admin: not offered anywhere, kept for existing logs, restorable */
  hidden: boolean
  /** added by hand in the app (not from the master sheet) */
  manual: boolean
  /** the master sheet's name for a row an admin renamed in the app (null: same as name) */
  sheet_name: string | null
  first_seen_import_id: string | null
  last_seen_import_id: string | null
  created_at: string
  /** 담당자 (PM), chosen by admins (0016; null: none) */
  owner_id?: string | null
  /** the Task ID code (0019), e.g. NOVA; admins change it in Mapping */
  id_code?: string | null
  /** who it is for (0020): 나만 · 하위 조직 · 전체 (missing: 전체), see src/domain/projectScope.ts */
  scope?: 'me' | 'below' | 'all'
  /** 나만 / 하위 조직: whose (0020; null for 전체) */
  scope_owner?: string | null
  /** who added it in the app (0020; null for older and master-sheet rows) */
  created_by?: string | null
}

/** a web link (SharePoint document or folder …) on a project page (0016) */
export interface ProjectLink {
  id: string
  project_id: string
  url: string
  title: string
  created_by: string
  created_at: string
}

export interface ProjectAlias {
  id: string
  group_project_id: string
  alias: string
  created_by: string | null
  /** null: team alias (admins manage it, everyone uses it); set: that user's personal alias */
  user_id: string | null
}

export interface MasterImport {
  id: string
  file_name: string
  source: 'manual' | 'ingest'
  content_hash: string
  is_baseline: boolean
  total_count: number
  added_count: number
  missing_count: number
  created_at: string
}

/** A row read from the group master sheet (only numbered project / timelog rows). */
export interface MasterRow {
  name: string
  code: string | null
  kind: 'project' | 'timelog'
}

export interface MasterImportResult {
  status: 'imported' | 'duplicate'
  import_id: string
  is_baseline?: boolean
  total?: number
  added?: number
  added_names?: string[]
  missing?: number
}

export interface TimeSlot {
  user_id: string
  work_date: string // YYYY-MM-DD
  slot_index: number // 0..47 (30-min slots)
  kind: SlotKind
  group_project_id: string | null
  label: string
  description: string
  /** 업무내용: free-text details of what was done (Daily Log's last column) */
  details: string
  /** 몰입도 0..3 from the old personal sheet; kept and imported, no longer shown in the grid */
  focus: number | null
  /** MID (중분류): the kind of work, from the admin's list (WorkType); null = not chosen */
  work_type_id: string | null
}

/** MID (중분류) list entry, kept by admins (Projects → MID). */
export interface WorkType {
  id: string
  name: string
  sort_order: number
  color: string | null // #RRGGBB
  /** removed while still used: old slots keep showing it, dropdowns no longer offer it */
  hidden: boolean
  created_at: string
}

/** A personal "repeated task" (Notion-style select option): category + task text. */
export interface TaskTemplate {
  id: string
  user_id: string
  kind: SlotKind
  group_project_id: string | null
  label: string
  description: string
  /** MID filled in when the repeated task is applied (null = leave the row's MID) */
  work_type_id: string | null
  sort_order: number
  color: string | null // #RRGGBB; null = category color
  created_at: string
}

/** Working hours of one day ("HH:MM", end may be "24:00"). */
export interface WorkDay {
  user_id: string
  work_date: string
  start_time: string
  end_time: string
}

export interface LeaveRequest {
  id: string
  user_id: string
  leave_type: LeaveType
  start_date: string
  end_date: string
  hours_per_day: number
  note: string
  /** who put it in (0032): someone of the same team may put leave in for another; empty before 0032 */
  created_by?: string | null
}

/** what POST /api/admin/invite did — invite / login_link: e-mail sent; password_new / password_reset: account made / password set, no e-mail */
export type InviteSent = 'invite' | 'login_link' | 'password_new' | 'password_reset'

export interface Invitation {
  id: string
  email: string
  role: Role
  can_export: boolean
  status: 'pending' | 'accepted' | 'revoked'
  created_at: string
}
