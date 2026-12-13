// Home widgets (2026-11-29): a bento grid like the first Home design. Each person chooses which
// widgets show, in which order and how big (columns × rows); saved in profiles.preferences.home.

export type WidgetType = 'today' | 'team' | 'worklog' | 'leave' | 'plans' | 'quicklinks' | 'notices' | 'news'

export interface WidgetPlace {
  type: WidgetType
  /** width in grid columns (1…HOME_COLS) */
  w: number
  /** height in grid rows (1…HOME_ROWS_MAX) */
  h: number
}

/** 8 columns since 2026-12-14 (4 before): one column is the old half column, so widgets can be narrower */
export const HOME_COLS = 8
export const HOME_ROWS_MAX = 4
/** the columns a layout saved before 2026-12-14 was made for (preferences.homeCols missing) */
const OLD_COLS = 4

export const WIDGETS: Record<WidgetType, { title: string; desc: string; w: number; h: number }> = {
  today: { title: '오늘 내 업무', desc: '지금 하는 일과 오늘 기록한 시간', w: 2, h: 2 },
  team: { title: '팀 진행 업무', desc: '볼 수 있는 팀원이 지금 하는 일', w: 2, h: 2 },
  worklog: { title: '업무 기록', desc: '기간 안에 오래 걸린 일부터 (n일째) · 끝난 일은 완료 탭', w: 4, h: 2 },
  leave: { title: '휴가 & 회사업무 캘린더', desc: '나와 Calendar에서 체크한 팀원의 앞으로 2주 휴가 · 회사 지정일', w: 4, h: 1 },
  plans: { title: '다가오는 일정', desc: 'Gantt Planner의 중요 일정 · 마일스톤 중 앞으로 2주 (나 또는 팀 전체)', w: 4, h: 1 },
  quicklinks: { title: '퀵링크', desc: '자주 여는 주소를 카드로 — 내 링크와 팀 링크(같은 팀)', w: 4, h: 2 },
  notices: { title: '최근 공지', desc: '게시판 공지사항 최근 글 (안 읽은 글 N)', w: 4, h: 1 },
  news: { title: '새로운 소식', desc: '팀공지(공지사항 · 팀 링크), 업무(팀원의 완료 · 새 업무 · 요청), TimeLog수정제안(받은 제안 승인 · 거절), 안 읽은 수', w: 4, h: 2 },
}

export const WIDGET_TYPES = Object.keys(WIDGETS) as WidgetType[]

export const DEFAULT_HOME: WidgetPlace[] = (['today', 'team', 'worklog', 'leave', 'plans', 'quicklinks', 'notices', 'news'] as const).map((type) => ({ type, w: WIDGETS[type].w, h: WIDGETS[type].h }))

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)))
const isType = (v: unknown): v is WidgetType => typeof v === 'string' && v in WIDGETS

/** the widgets of the first Home (2026-11-29): what a layout saved without `known` had seen */
const FIRST_WIDGETS: readonly WidgetType[] = ['today', 'team', 'worklog', 'leave']

/**
 * the saved layout; nothing saved yet → the default eight (an empty list stays empty).
 * `known` (preferences.homeKnown) = the widgets there were when the layout was saved: a widget added
 * to Home after that goes at the end (2026-12-01), one the person removed stays removed.
 * `cols` (preferences.homeCols) = the columns the layout was saved for: a layout from the 4-column
 * Home (2026-12-14) keeps its look, each width doubled.
 */
export function readHome(raw: unknown, known?: unknown, cols?: unknown): WidgetPlace[] {
  if (!Array.isArray(raw)) return DEFAULT_HOME.map((x) => ({ ...x }))
  const scale = cols === HOME_COLS ? 1 : HOME_COLS / OLD_COLS
  let out: WidgetPlace[] = []
  for (const item of raw) {
    const x = (item ?? {}) as Record<string, unknown>
    if (!isType(x.type) || out.some((o) => o.type === x.type)) continue
    const w = typeof x.w === 'number' ? x.w * scale : WIDGETS[x.type].w
    const h = typeof x.h === 'number' ? x.h : WIDGETS[x.type].h
    out.push({ type: x.type, w: clamp(w, 1, HOME_COLS), h: clamp(h, 1, HOME_ROWS_MAX) })
  }
  const seen: readonly WidgetType[] = Array.isArray(known) ? known.filter(isType) : FIRST_WIDGETS
  for (const t of WIDGET_TYPES) if (!seen.includes(t)) out = addWidget(out, t)
  return out
}

/** widgets not on the page yet (what the + slot offers) */
export const missingWidgets = (list: WidgetPlace[]): WidgetType[] => WIDGET_TYPES.filter((t) => !list.some((x) => x.type === t))

export const addWidget = (list: WidgetPlace[], type: WidgetType): WidgetPlace[] =>
  list.some((x) => x.type === type) ? list : [...list, { type, w: WIDGETS[type].w, h: WIDGETS[type].h }]

export const removeWidget = (list: WidgetPlace[], type: WidgetType): WidgetPlace[] => list.filter((x) => x.type !== type)

export const resizeWidget = (list: WidgetPlace[], type: WidgetType, w: number, h: number): WidgetPlace[] =>
  list.map((x) => (x.type === type ? { ...x, w: clamp(w, 1, HOME_COLS), h: clamp(h, 1, HOME_ROWS_MAX) } : x))

/** put a widget at another place in the order (the grid fills row by row) */
export function moveWidget(list: WidgetPlace[], type: WidgetType, to: number): WidgetPlace[] {
  const from = list.findIndex((x) => x.type === type)
  if (from < 0) return list
  const next = list.filter((x) => x.type !== type)
  next.splice(clamp(to, 0, next.length), 0, list[from])
  return next
}
