import { Suspense, lazy, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router'
import { Shell } from './components/Shell'
import { Loading } from './components/ui'
import { useStore } from './data/StoreContext'
import { Admin } from './pages/Admin'
import { Help } from './pages/Help'
import { Home } from './pages/Home'
import { Login } from './pages/Login'
import { Settings } from './pages/Settings'
import { DailyKanban } from './pages/timesheets/DailyKanban'
import { OrgChart } from './pages/timesheets/OrgChart'
import { DailyLog } from './pages/timesheets/DailyLog'
import { GroupTimesheetPage } from './pages/timesheets/GroupTimesheet'
import { LeavePage } from './pages/timesheets/Leave'
import { ProjectsPage } from './pages/timesheets/Projects'
import { ProjectHub } from './pages/timesheets/ProjectHub'
import { ProjectPage } from './pages/timesheets/ProjectPage'
import { MyProjects } from './pages/timesheets/MyProjects'
import { GanttChart } from './pages/timesheets/GanttChart'
import { GalaxyPage } from './pages/timesheets/GalaxyPage'
import { WikiPage } from './pages/timesheets/WikiPage'
import { RequestsPage } from './pages/timesheets/Requests'
import { TimesheetsLayout } from './pages/timesheets/TimesheetsLayout'
import { WeeklyPlanPage } from './pages/timesheets/WeeklyPlan'
import { takeLinkSignIn } from './lib/authLink'
import { legacyPath } from './lib/menuPaths'
import { GROUP_TIMESHEET } from './lib/features'

// 게시판 (2026-12-01): its editor is loaded only when the board is opened
const BoardList = lazy(() => import('./pages/board/BoardPages').then((m) => ({ default: m.BoardList })))
const BoardPostPage = lazy(() => import('./pages/board/BoardPages').then((m) => ({ default: m.BoardPostPage })))
const BoardEditPage = lazy(() => import('./pages/board/BoardPages').then((m) => ({ default: m.BoardEditPage })))
const board = (page: React.ReactNode) => <Suspense fallback={<Loading />}>{page}</Suspense>

/** old /timesheets/… addresses → the same screen in its menu group (date and other settings kept) */
function LegacyTimesheets() {
  const { pathname, search, hash } = useLocation()
  return <Navigate to={{ pathname: legacyPath(pathname), search, hash }} replace />
}

/**
 * Team → Leave is Calendar since 2026-12-02: the old address (bookmarks, links) opens it, date kept. Team opens on
 * Calendar, its first tab (2026-12-04: Calendar · Requests · Org Chart).
 */
function ToCalendar() {
  const { search, hash } = useLocation()
  return <Navigate to={{ pathname: '/team/calendar', search, hash }} replace />
}

/** After signing in with an e-mail link (invite, forgotten password): go to Settings to set a password. */
function AfterLinkSignIn() {
  const navigate = useNavigate()
  useEffect(() => {
    if (takeLinkSignIn()) navigate('/settings', { replace: true })
  }, [navigate])
  return null
}

export function App() {
  const { user } = useStore()
  if (user === undefined) return <Loading />

  if (!user) {
    return (
      <Routes>
        <Route path="*" element={<Login />} />
      </Routes>
    )
  }

  return (
    <Routes>
      <Route
        element={
          <>
            <AfterLinkSignIn />
            <Shell />
          </>
        }
      >
        <Route index element={<Home />} />
        {/* menu groups: 내 업무 · 팀 · 프로젝트 */}
        <Route path="work" element={<TimesheetsLayout group="work" />}>
          <Route index element={<DailyLog />} />
          <Route path="kanban" element={<DailyKanban />} />
          <Route path="weekly" element={<WeeklyPlanPage />} />
        </Route>
        <Route path="team" element={<TimesheetsLayout group="team" />}>
          <Route index element={<ToCalendar />} />
          <Route path="calendar" element={<LeavePage />} />
          <Route path="requests" element={<RequestsPage />} />
          <Route path="org" element={<OrgChart />} />
          <Route path="group" element={GROUP_TIMESHEET ? <GroupTimesheetPage /> : <Navigate to="/team" replace />} />
          <Route path="leave" element={<ToCalendar />} />
          {/* PM view · Weekly report were removed (2026-12-04): their old addresses open Team */}
          <Route path="*" element={<ToCalendar />} />
        </Route>
        <Route path="projects" element={<TimesheetsLayout group="projects" />}>
          <Route index element={<ProjectHub />} />
          <Route path="mapping" element={<ProjectsPage />} />
          <Route path="mine" element={<MyProjects />} />
          <Route path="mine/:projectKey" element={<MyProjects />} />
          <Route path="gantt" element={<GanttChart />} />
          <Route path="galaxy" element={<GalaxyPage />} />
          <Route path="wiki" element={<WikiPage />} />
          <Route path=":projectId" element={<ProjectPage />} />
        </Route>
        <Route path="board" element={board(<BoardList />)} />
        <Route path="board/new" element={board(<BoardEditPage />)} />
        <Route path="board/:id" element={board(<BoardPostPage />)} />
        <Route path="board/:id/edit" element={board(<BoardEditPage />)} />
        <Route path="timesheets/*" element={<LegacyTimesheets />} />
        <Route path="settings" element={<Settings />} />
        <Route path="help" element={<Help />} />
        <Route path="admin" element={user.role === 'admin' ? <Admin /> : <Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
