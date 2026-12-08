import { BookOpen, Clock, FolderKanban, House, LogOut, Megaphone, MoreHorizontal, Settings, Shield, Users } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { useStore, useUser } from '../data/StoreContext'
import { useBoardUnread } from '../lib/boardUnread'
import { useT } from '../lib/i18n'
import { BackgroundLayer } from './BackgroundLayer'
import { Dock } from './Dock'
import { ReminderScheduler } from './ReminderScheduler'
import { NoticePopup } from './NoticePopup'
import { RequestPopup } from './RequestPopup'
import { cx } from './ui'
import { applyChipChars } from '../domain/chips'

const TAB = 'flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-control py-1.5 text-[11px] font-semibold transition-colors'

/** Phones: a tab bar at the bottom — 홈 · Work log · 프로젝트 · 팀 · 더보기 (게시판 · 설정 · 관리 · 도움말); same order as the Dock (2026-12-08). */
function MobileTabBar({ isAdmin }: { isAdmin: boolean }) {
  const tr = useT()
  const { pathname } = useLocation()
  const [more, setMore] = useState(false)
  const unread = useBoardUnread()
  useEffect(() => setMore(false), [pathname])
  const items = [
    { to: '/', end: true, icon: <House size={20} />, label: tr('Home') },
    { to: '/work', icon: <Clock size={20} />, label: tr('Work log') },
    { to: '/projects', icon: <FolderKanban size={20} />, label: tr('Projects') },
    { to: '/team', icon: <Users size={20} />, label: tr('Team (menu)') },
  ]
  const moreItems: { to: string; icon: ReactNode; label: string; badge?: number }[] = [
    { to: '/board', icon: <Megaphone size={18} />, label: '게시판', badge: unread },
    { to: '/settings', icon: <Settings size={18} />, label: tr('Settings') },
    ...(isAdmin ? [{ to: '/admin', icon: <Shield size={18} />, label: tr('Admin') }] : []),
    { to: '/help', icon: <BookOpen size={18} />, label: tr('Help') },
  ]
  const inMore = moreItems.some((i) => pathname.startsWith(i.to))
  return (
    <nav
      aria-label="Mobile navigation"
      className="glass-strong fixed inset-x-3 bottom-3 z-40 flex justify-around rounded-card p-1.5 md:hidden"
      style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
    >
      {items.map((i) => (
        <NavLink
          key={i.to}
          to={i.to}
          end={i.end}
          className={({ isActive }) => cx(TAB, isActive ? 'bg-primary text-white' : 'text-ink')}
        >
          {i.icon}
          {i.label}
        </NavLink>
      ))}
      <button type="button" aria-expanded={more} aria-haspopup="menu" onClick={() => setMore((m) => !m)} className={cx(TAB, inMore || more ? 'bg-primary text-white' : 'text-ink')}>
        <span className="relative">
          <MoreHorizontal size={20} />
          {unread > 0 && <span aria-hidden className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-[#D92D20]" />}
        </span>
        {tr('More')}
      </button>
      {more && (
        <>
          <div aria-hidden className="fixed inset-0 -z-10" onClick={() => setMore(false)} />
          <div role="menu" aria-label="More" className="glass-strong absolute bottom-full right-0 mb-2 w-44 rounded-menu p-1">
            {moreItems.map((i) => (
              <NavLink
                key={i.to}
                to={i.to}
                role="menuitem"
                className={({ isActive }) => cx('flex items-center gap-2 rounded-chip px-3 py-2 text-sm font-semibold', isActive ? 'bg-primary text-white' : 'text-ink hover:bg-black/5')}
              >
                {i.icon}
                {i.label}
                {!!i.badge && <span className="ml-auto rounded-full bg-[#D92D20] px-1.5 text-[10px] font-bold text-white">{i.badge}</span>}
              </NavLink>
            ))}
          </div>
        </>
      )}
    </nav>
  )
}

export function Shell() {
  const { store } = useStore()
  const user = useUser()
  const initials = (user.engineer_code || user.name).slice(0, 2).toUpperCase()
  // 칩 글자 수 (0034): the team's value for every chip (Home cards, Quick add); 8 until it is read or when it fails
  useEffect(() => {
    void store.getOrgSettings().then((o) => applyChipChars(o.chip_chars), () => {})
  }, [store])

  return (
    <div className="flex min-h-full p-3 pb-28 md:p-4">
      <BackgroundLayer />
      <ReminderScheduler />
      <NoticePopup />
      <RequestPopup />
      {/* PC: the navigation is a dock at the bottom (appears at the bottom edge); phones: tab bar */}
      <Dock />

      <main className="min-w-0 flex-1">
        {/* phones: small top bar (the dock is PC only) */}
        <div className="mb-3 flex items-center gap-2 md:hidden">
          <div className="font-display font-extrabold tracking-tight text-primary">TeamEmbedded</div>
          <div className="ml-auto flex h-8 w-8 items-center justify-center rounded-full bg-sage text-xs font-bold text-primary" title={user.name}>
            {initials}
          </div>
          {store.mode === 'supabase' && (
            <button onClick={() => void store.signOut()} aria-label="Sign out" className="rounded-control p-1.5 text-muted hover:bg-sage-light">
              <LogOut size={16} />
            </button>
          )}
        </div>
        {store.mode === 'demo' && (
          <div className="glass mb-3 rounded-control px-4 py-2 text-sm text-[#9a3a0e]">
            <strong>Demo mode</strong>
            <span className="hidden md:inline"> — Supabase is not configured, so data is saved in this browser only. See README → Setup.</span>
            <span className="md:hidden"> — saved in this browser only</span>
          </div>
        )}
        <Outlet />
      </main>
      <MobileTabBar isAdmin={user.role === 'admin'} />
    </div>
  )
}

export const TITLE_CLASS = 'text-on-glass font-display text-3xl font-extrabold tracking-tight md:text-4xl'

/** `center`: something in the middle of the title line (Home's clock); on a phone it goes under the title */
export function PageTitle({ children, actions, center }: { children: ReactNode; actions?: ReactNode; center?: ReactNode }) {
  return (
    <div className="relative mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 className={TITLE_CLASS}>{children}</h1>
      {center && <div className="order-last w-full md:absolute md:left-1/2 md:top-1/2 md:order-none md:w-auto md:-translate-x-1/2 md:-translate-y-1/2">{center}</div>}
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}
