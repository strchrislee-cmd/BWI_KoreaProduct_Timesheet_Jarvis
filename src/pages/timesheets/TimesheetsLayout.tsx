import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { createContext, useContext, useEffect, useMemo, useRef } from 'react'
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
// (11/16/2026, 2026. 11. 16., …), so the header stays on one line. Its own calendar icon is hidden
// (.date-field): the calendar is a button of its own next to it.
/** a button of the date bar (2026-12-08: ‹ date › · calendar · ‹ W50 › · Today), white and outlined so it looks clickable */
const DATE_BTN = 'flex h-7 shrink-0 items-center justify-center rounded-chip border border-black/10 bg-white/80 shadow-sm hover:bg-white hover:text-primary active:translate-y-px'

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
      { to: '/projects', label: 'Project hub', active: (p) => p.startsWith('/projects') && !['/projects/mapping', '/projects/mine', '/projects/gantt', '/projects/galaxy', '/projects/wiki'].some((x) => p.startsWith(x)) },
      // your own cards by project (2026-12-01)
      { to: '/projects/mine', label: 'My projects' },
      // your Daily Log as bars by project (2026-12-06): History, and Planner later
      { to: '/projects/gantt', label: 'Gantt' },
      // one project as a galaxy: a star per task, lines from the records and AI suggestions (2026-12-13)
      { to: '/projects/galaxy', label: 'Galaxy' },
      // each project's wiki: pages, sub-pages, comments and its moments (2026-12-13 in Galaxy; its own tab 2026-12-14)
      { to: '/projects/wiki', label: 'Wiki' },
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
  // phones: the tabs are one row you swipe; the open tab is scrolled into it (Wiki is the 5th of Projects)
  const tabsRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const fit = () => {
      const nav = tabsRef.current
      const on = nav?.querySelector<HTMLElement>('[data-on="true"]')
      if (!nav || !on) return
      const n = nav.getBoundingClientRect()
      const r = on.getBoundingClientRect()
      if (r.right > n.right) nav.scrollLeft += r.right - n.right + 12
      else if (r.left < n.left) nav.scrollLeft -= n.left - r.left + 12
    }
    fit()
    // the web font widens the tabs once it loads, so fit again then
    void document.fonts?.ready.then(fit)
  }, [pathname])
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
  const dateField = useRef<HTMLInputElement>(null)
  /** the browser's own date picker, from the calendar button (older browsers: the field gets the focus) */
  const openCalendar = () => {
    const el = dateField.current
    try {
      el?.showPicker()
    } catch {
      el?.focus()
    }
  }

  return (
    <div>
      {/* title, date and tabs on one line (all controls 36px high) to leave room for the 30-min log */}
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-2">
        <h1 className={TITLE_CLASS}>{tr(title)}</h1>
        <div className="glass glass-sage flex h-9 items-center gap-1 rounded-control px-1 text-sm font-semibold max-md:w-full max-md:justify-between max-sm:gap-0">
          {/* phones (2026-12-08): smaller arrows and gaps so the date is whole and the bar still fits at 360px;
              the date text is 16px there (no iOS zoom, styles.css), so its box gets a fixed width and the bar
              drops its gaps and divider to make room (2026-12-14) */}
          <button aria-label="Previous day" title="하루 전" className={cx(DATE_BTN, 'w-7 max-sm:w-6')} onClick={() => value?.setDate(addDays(date, -1))}>
            <ChevronLeft size={16} />
          </button>
          <input
            ref={dateField}
            type="date"
            aria-label="Date"
            value={date}
            onChange={(e) => e.target.value && value?.setDate(e.target.value)}
            className={cx(DATE_BTN, 'date-field px-1.5 outline-none hover:text-ink max-sm:w-36')}
          />
          <span className="text-xs font-medium text-muted max-sm:hidden" data-testid="date-weekday">
            {shortLabel(date).slice(0, 3)}
          </span>
          <button aria-label="Next day" title="하루 뒤" className={cx(DATE_BTN, 'w-7 max-sm:w-6')} onClick={() => value?.setDate(addDays(date, 1))}>
            <ChevronRight size={16} />
          </button>
          {/* phones: tapping the date opens the phone's own picker, so the bar fits without this button */}
          <button aria-label="Open calendar" title="달력에서 날짜 고르기" className={cx(DATE_BTN, 'w-7 max-sm:hidden')} onClick={openCalendar}>
            <CalendarDays size={15} />
          </button>
          <span aria-hidden className="mx-0.5 h-5 w-px bg-black/10 max-sm:hidden" />
          <button aria-label="Previous week" title="한 주 전" className={cx(DATE_BTN, 'w-7 max-sm:w-6')} onClick={() => value?.setDate(addDays(date, -7))}>
            <ChevronLeft size={16} />
          </button>
          <span className="min-w-8 text-center tabular-nums" data-testid="date-week">
            W{week}
          </span>
          <button aria-label="Next week" title="한 주 뒤" className={cx(DATE_BTN, 'w-7 max-sm:w-6')} onClick={() => value?.setDate(addDays(date, 7))}>
            <ChevronRight size={16} />
          </button>
          <button
            className={cx(DATE_BTN, 'px-2 text-xs font-bold max-sm:px-1.5', date === todayLocal() ? 'cursor-default text-muted opacity-60 shadow-none hover:bg-white/80 hover:text-muted active:translate-y-0' : 'text-primary')}
            aria-label="Go to today"
            disabled={date === todayLocal()}
            onClick={() => value?.setDate(todayLocal())}
          >
            {tr('Today')}
          </button>
        </div>
        {/* phones: one row of tabs you can swipe sideways (a group with one screen needs no tabs) */}
        {tabs.length > 1 && (
        <nav ref={tabsRef} className="no-scrollbar flex gap-1 max-md:-mx-3 max-md:w-[calc(100%+1.5rem)] max-md:overflow-x-auto max-md:px-3 md:flex-wrap">
          {tabs.map((tab) => (
            <NavLink
              key={tab.to}
              to={{ pathname: tab.to, search }}
              end={tab.end}
              data-on={tab.active ? tab.active(pathname) : pathname === tab.to || (!tab.end && pathname.startsWith(`${tab.to}/`))}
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
