// Menu groups (2026-11-28): 내 업무 /work, 팀 /team, 프로젝트 /projects. The old /timesheets/… addresses
// (bookmarks, links in messages) still open the same screen.

/** old /timesheets tab → its address now */
const LEGACY: Record<string, string> = {
  '': '/work',
  kanban: '/work/kanban',
  weekly: '/work/weekly',
  org: '/team/org',
  group: '/team/group',
  leave: '/team/calendar',
  projects: '/projects/mapping',
}

/** `/timesheets/kanban` → `/work/kanban` (unknown old tabs go to Daily Log) */
export function legacyPath(pathname: string): string {
  const sub = pathname.replace(/^\/timesheets\/?/, '').replace(/\/+$/, '')
  return LEGACY[sub] ?? '/work'
}
