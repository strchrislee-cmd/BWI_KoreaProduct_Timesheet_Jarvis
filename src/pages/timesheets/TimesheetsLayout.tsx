import { ChevronLeft, ChevronRight } from 'lucide-react'
import { createContext, useContext, useEffect, useMemo } from 'react'
import { NavLink, Outlet, useLocation, useSearchParams } from 'react-router'
import { TITLE_CLASS } from '../../components/Shell'
import { ErrorNote, Loading, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { readPrefs } from '../../data/preferences'
import { visibleIds, withoutTestAccounts, type AccessRequest } from '../../domain/org'
import { sortProjects } from '../../domain/projects'
import { inScope } from '../../domain/projectScope'
import { addDays, isoWeek, shortLabel, todayLocal } from '../../domain/time'
import type { GroupProject, MasterImport, Profile, ProjectAlias, WorkType } from '../../domain/types'
import { sortWorkTypes } from '../../domain/workTypes'
import { useAsync } from '../../lib/hooks'
import { useT, type TextKey } from '../../lib/i18n'
import { GROUP_TIMESHEET } from '../../lib/features'
import type { NonworkItem } from '../../domain/nonwork'

interface TimesheetsValue {
  date: string
  setDate: (d: string) => void
  /** The engineer being viewed (yourself unless an admin picked someone). */
  engineer: Profile
  profiles: Profile[]
  /** whose time you may read (Org Chart rules; admins: everyone) */
  visible: Set<string>
  /** access requests you made or received (admins: all) */
  requests: AccessRequest[]
  /** false until migration 0013 (org chart, access requests) has been run on the database */
  orgReady: boolean
  /** AI 정리 is on (an admin turned it on and set the key in Admin → AI) */
  aiEnabled: boolean
  /** every project you can read (names of logs, Mapping), in order */
  projects: GroupProject[]
  /** the ones in the viewed person's lists (적용범위 0020: 전체, theirs, their organisation's) — for pickers */
  usableProjects: GroupProject[]
  /** everyone, test accounts included (the Org Chart line for 적용범위) */
  orgProfiles: Profile[]
  aliases: ProjectAlias[]
  /** MID (중분류) list in the admin's order, hidden ones included */
  workTypes: WorkType[]
  /** Non-Work items (Projects → Mapping), in order */
  nonwork: NonworkItem[]
  latestImport: MasterImport | null
  reloadMaster: () => void
}

const Ctx = createContext<TimesheetsValue | null>(null)

export function useTimesheets(): TimesheetsValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('useTimesheets outside TimesheetsLayout')
  return v
}

// The native date field is wider than its text; size it to the browser's date format
// (11/16/2026, 2026. 11. 16., …) plus the calendar icon, so the header stays on one line.
const DATE_FIELD_WIDTH = `calc(${new Intl.DateTimeFormat(undefined).format(new Date(2026, 10, 16)).length}ch + 2rem)`

export type MenuGroup = 'work' | 'team' | 'projects'

/** the menu groups (2026-11-28): Work log(예전 내 업무) · 팀 · 프로젝트, each with its tabs */
/** `active`: when the tab is the current one (default: its address, or below it unless `end`) */
const GROUPS: Record<MenuGroup, { title: TextKey; tabs: { to: string; label: TextKey; end?: boolean; active?: (pathname: string) => boolean }[] }> = {
  work: {
    title: 'Work log',
    tabs: [
      { to: '/work', label: 'Daily Log', end: true },
      { to: '/work/kanban', label: 'Daily Kanban' },
      { to: '/work/weekly', label: 'Weekly Result' },
    ],
  },
  team: {
    title: 'Team (menu)',
    tabs: [
      // 2026-12-04: Calendar · Requests · Org Chart (PM view and Weekly report were removed)
      { to: '/team/calendar', label: 'Calendar' },
      { to: '/team/requests', label: 'Requests' },
      { to: '/team/org', label: 'Org Chart' },
      ...(GROUP_TIMESHEET ? [{ to: '/team/group', label: 'Group Timesheet' as const }] : []),
    ],
  },
  projects: {
    title: 'Projects',
    tabs: [
      // the hub and each project's page (/projects/<id>)
      { to: '/projects', label: 'Project hub', active: (p) => p.startsWith('/projects') && !['/projects/mapping', '/projects/mine', '/projects/gantt'].some((x) => p.startsWith(x)) },
      // your own cards by project (2026-12-01)
      { to: '/projects/mine', label: 'My projects' },
      // your Daily Log as bars by project (2026-12-06): History, and Planner later
      { to: '/projects/gantt', label: 'Gantt Chart' },
      { to: '/projects/mapping', label: 'Mapping' },
    ],
  },
}

export function TimesheetsLayout({ group }: { group: MenuGroup }) {
  const { title, tabs } = GROUPS[group]
  const tr = useT()
  const { store } = useStore()
  const user = useUser()
  const [params, setParams] = useSearchParams()
  const { search, pathname } = useLocation()
  const date = params.get('date') ?? todayLocal()
  // only admins pick someone here; L1–L3 read the people below them in the Team window / Kanban team row
  const canPickEngineer = user.role === 'admin'

  const master = useAsync(
    () =>
      Promise.all([
        store.listProjects(),
        store.listAliases(),
        store.latestImport(),
        store.listProfiles(),
        store.listWorkTypes(),
        // before migration 0013 there are no requests: everyone reads their own time only
        store.listAccessRequests().then(
          (r) => ({ ok: true, list: r }),
          () => ({ ok: false, list: [] as AccessRequest[] }),
        ),
        store.getOrgSettings().catch(() => null),
        store.listNonworkItems(),
      ]),
    [store],
  )

  const value = useMemo<TimesheetsValue | null>(() => {
    if (!master.data) return null
    const [projects, aliases, latestImport, everyone, workTypes, requests, org, nonwork] = master.data
    const profiles = withoutTestAccounts(everyone, user, readPrefs(user.preferences).showTestData)
    const me = profiles.find((p) => p.id === user.id) ?? user
    const visible = visibleIds(me, profiles, requests.list, new Date())
    const engineerId = (canPickEngineer && params.get('eng')) || user.id
    return {
      date,
      setDate: (d) => setParams((p) => (p.set('date', d), p)),
      engineer: profiles.find((p) => p.id === engineerId) ?? user,
      profiles,
      visible,
      requests: requests.list,
      orgReady: requests.ok,
      aiEnabled: !!org?.ai_enabled,
      projects: sortProjects(projects),
      usableProjects: sortProjects(projects.filter((p) => inScope(p, engineerId, everyone))),
      orgProfiles: everyone,
      // team aliases + the viewed person's personal ones (theirs decide how their own labels map)
      aliases: aliases.filter((a) => !a.user_id || a.user_id === engineerId),
      workTypes: sortWorkTypes(workTypes),
      nonwork,
      latestImport,
      reloadMaster: master.reload,
    }
  }, [master.data, master.reload, date, params, setParams, user, canPickEngineer])

  // someone else's change (a project an admin added, a Non-Work item …) shows when you come back to the app
  const reload = master.reload
  useEffect(() => {
    let last = Date.now()
    const again = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 30_000) return
      last = Date.now()
      reload()
    }
    window.addEventListener('focus', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.removeEventListener('focus', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [reload])

  const { week } = isoWeek(date)

  return (
    <div>
      {/* title, date and tabs on one line (all controls 36px high) to leave room for the 30-min log */}
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-2">
        <h1 className={TITLE_CLASS}>{tr(title)}</h1>
        <div className="glass glass-sage flex h-9 items-center gap-0.5 rounded-control px-1 text-sm font-semibold max-md:w-full max-md:justify-between">
          <button aria-label="Previous day" className="rounded-chip p-1 hover:bg-white" onClick={() => value?.setDate(addDays(date, -1))}>
            <ChevronLeft size={16} />
          </button>
          <input
            type="date"
            aria-label="Date"
            value={date}
            onChange={(e) => e.target.value && value?.setDate(e.target.value)}
            className="h-7 bg-transparent px-1 outline-none"
            style={{ width: DATE_FIELD_WIDTH }}
          />
          <span className="pr-1">· {shortLabel(date).slice(0, 3)} · W{week}</span>
          <button aria-label="Next day" className="rounded-chip p-1 hover:bg-white" onClick={() => value?.setDate(addDays(date, 1))}>
            <ChevronRight size={16} />
          </button>
          <button
            className={cx('rounded-chip px-1.5 py-0.5 text-xs font-bold', date === todayLocal() ? 'text-muted' : 'bg-white/70 text-primary hover:bg-white')}
            aria-label="Go to today"
            disabled={date === todayLocal()}
            onClick={() => value?.setDate(todayLocal())}
          >
            {tr('Today')}
          </button>
        </div>
        {/* phones: one row of tabs you can swipe sideways (a group with one screen needs no tabs) */}
        {tabs.length > 1 && (
        <nav className="no-scrollbar flex gap-1 max-md:-mx-3 max-md:w-[calc(100%+1.5rem)] max-md:overflow-x-auto max-md:px-3 md:flex-wrap">
          {tabs.map((tab) => (
            <NavLink
              key={tab.to}
              to={{ pathname: tab.to, search }}
              end={tab.end}
              className={({ isActive }) =>
                cx(
                  'flex h-9 shrink-0 items-center rounded-control px-2.5 text-sm font-semibold',
                  (tab.active ? tab.active(pathname) : isActive) ? 'bg-primary text-white shadow-md' : 'glass hover:bg-white/80',
                )
              }
            >
              {tr(tab.label)}
            </NavLink>
          ))}
        </nav>
        )}
        {canPickEngineer && value && (
          <select
            aria-label="Engineer"
            className="field !h-9 !rounded-control !py-0 text-sm max-md:!w-full md:ml-auto md:!w-auto"
            value={value.engineer.id}
            onChange={(e) => setParams((p) => (p.set('eng', e.target.value), p))}
          >
            {value.profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} {p.engineer_code && `(${p.engineer_code})`}
              </option>
            ))}
          </select>
        )}
      </div>
      <ErrorNote error={master.error} />
      {value ? (
        <Ctx.Provider value={value}>
          <Outlet />
        </Ctx.Provider>
      ) : (
        !master.error && <Loading />
      )}
    </div>
  )
}
