import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { PageTitle } from '../components/Shell'
import { Card, ErrorNote, Loading, cx } from '../components/ui'
import { useStore, useUser } from '../data/StoreContext'
import { readPrefs } from '../data/preferences'
import { KANBAN_LABEL } from '../domain/kanban'
import { visibleIds, withoutTestAccounts, type AccessRequest } from '../domain/org'
import { doingNow, projectTotals, stuckCards } from '../domain/projectHub'
import { EMPTY_TASK_LABEL } from '../domain/quickTasks'
import { SLOT_HOURS, currentSlot, slotToTime, todayLocal } from '../domain/time'
import type { GroupProject, TimeSlot } from '../domain/types'
import { useAsync, useMinuteClock } from '../lib/hooks'
import { useT } from '../lib/i18n'
import { categoryColor, chipBg } from './timesheets/colors'
import { displayName } from './timesheets/projectUi'
import { useColorPrefs } from './timesheets/useColorPrefs'

/** a teammate with no Daily Log record for this long is shown faded (as on the Kanban board) */
const STALE_MINUTES = 120

/**
 * Home (1단계): 오늘 내 업무 (what I am on and today's hours), 팀 Doing (what the people I can see are on
 * now, by their Daily Log) and 오래 머문 카드 (my cards more than 7 days without DoneCheck / Done).
 */
export function Home() {
  const tr = useT()
  const { store } = useStore()
  const user = useUser()
  const { prefs } = useColorPrefs()
  const clock = useMinuteClock()
  const today = todayLocal(clock)
  const nowSlot = currentSlot(clock).slot
  const nowMin = clock.getHours() * 60 + clock.getMinutes()

  const data = useAsync(async () => {
    const [projects, everyone, requests] = await Promise.all([
      store.listProjects(),
      store.listProfiles(),
      store.listAccessRequests().catch(() => [] as AccessRequest[]),
    ])
    const profiles = withoutTestAccounts(everyone, user, readPrefs(user.preferences).showTestData)
    const me = profiles.find((p) => p.id === user.id) ?? user
    const team = profiles.filter((p) => p.id !== user.id && visibleIds(me, profiles, requests, new Date()).has(p.id))
    const [mySlots, myCards, teamSlots] = await Promise.all([
      store.listSlots(user.id, today, today),
      store.listKanban(user.id),
      Promise.all(team.map((p) => store.listSlots(p.id, today, today))),
    ])
    return { projects, team, mySlots, myCards, teamSlots }
  }, [store, user, today])

  const projectChip = (projects: GroupProject[], id: string | null, label = '') => {
    const p = projects.find((x) => x.id === id)
    const name = p ? displayName(p) : label ? `⚠ ${label}` : ''
    return name ? (
      <span className="te-clip rounded-chip px-1.5 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: chipBg(categoryColor('work', p, prefs)) }} title={name}>
        {name}
      </span>
    ) : null
  }
  const taskOf = (s: TimeSlot) => s.description.trim() || EMPTY_TASK_LABEL

  return (
    <div>
      <p className="text-sm text-muted">{tr('Welcome back,')}</p>
      <PageTitle>{tr('Home')}</PageTitle>
      <ErrorNote error={data.error} />
      {!data.data ? (
        !data.error && <Loading />
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          <Widget title="오늘 내 업무" testId="widget-today" link={{ to: `/work?date=${today}`, label: 'Daily Log' }}>
            {(() => {
              const { projects, mySlots } = data.data
              const now = doingNow(mySlots, nowSlot)
              const work = mySlots.filter((s) => s.kind === 'work')
              const totals = [...projectTotals(work)].sort((a, b) => b[1].hours - a[1].hours)
              return (
                <>
                  {now ? (
                    <div className="rounded-control bg-white/80 px-3 py-2" data-testid="today-now">
                      <div className="text-[11px] font-semibold text-muted">지금 · {slotToTime(now.since)}부터</div>
                      <div className="font-semibold">{taskOf(now.slot)}</div>
                      <div className="mt-1">{projectChip(projects, now.slot.group_project_id, now.slot.label)}</div>
                    </div>
                  ) : (
                    <p className="text-sm text-muted">아직 오늘 기록이 없습니다.</p>
                  )}
                  <div className="mt-3 text-sm">
                    오늘 기록 <b data-testid="today-hours">{work.length * SLOT_HOURS}h</b>
                  </div>
                  <ul className="mt-1 space-y-1">
                    {totals.map(([id, t]) => (
                      <li key={id} className="flex items-center gap-2 text-xs">
                        {projectChip(projects, id)}
                        <span className="ml-auto font-mono">{t.hours}h</span>
                      </li>
                    ))}
                  </ul>
                </>
              )
            })()}
          </Widget>

          <Widget title="팀 Doing" testId="widget-team" link={{ to: `/work/kanban?date=${today}`, label: 'Daily Kanban' }}>
            {data.data.team.length === 0 ? (
              <p className="text-sm text-muted">볼 수 있는 팀원이 없습니다 (조직도의 보기 권한을 따릅니다).</p>
            ) : (
              <ul className="space-y-2">
                {data.data.team.map((p, k) => {
                  const now = doingNow(data.data!.teamSlots[k], nowSlot)
                  const ago = now ? Math.max(0, nowMin - now.lastEnd * 30) : null
                  const stale = ago === null || ago > STALE_MINUTES
                  return (
                    <li key={p.id} data-testid="team-doing" data-person={p.name} data-stale={stale || undefined} className={cx('rounded-control bg-white/80 px-3 py-2 text-sm', stale && 'opacity-60')}>
                      <div className="flex items-center gap-2">
                        <b>{p.name}</b>
                        <span className="ml-auto text-[11px] text-muted">
                          {now ? `${slotToTime(now.since)}부터 · 마지막 기록 ${ago! < 60 ? `${ago}분` : `${Math.floor(ago! / 60)}시간 ${ago! % 60}분`} 전` : '오늘 기록 없음'}
                        </span>
                      </div>
                      {now && (
                        <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                          <span className="truncate">{taskOf(now.slot)}</span>
                          {projectChip(data.data!.projects, now.slot.group_project_id, now.slot.label)}
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </Widget>

          <Widget title="오래 머문 카드" testId="widget-stuck" link={{ to: `/work/kanban?date=${today}`, label: 'Daily Kanban' }}>
            {(() => {
              const stuck = stuckCards(data.data.myCards, today, (iso) => todayLocal(new Date(iso)))
              return stuck.length === 0 ? (
                <p className="text-sm text-muted">7일 넘게 DoneCheck · Done으로 가지 않은 카드가 없습니다.</p>
              ) : (
                <ul className="space-y-1.5">
                  {stuck.slice(0, 8).map(({ card, days }) => (
                    <li key={card.id} data-testid="stuck-card" data-title={card.description || EMPTY_TASK_LABEL} className="rounded-control bg-white/80 px-3 py-1.5 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate font-semibold">{card.description || EMPTY_TASK_LABEL}</span>
                        <b className="shrink-0 text-xs text-[#c2410c]">{days}일째</b>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                        {projectChip(data.data!.projects, card.group_project_id, card.label)}
                        <span className="rounded-chip bg-black/[0.06] px-1">{KANBAN_LABEL[card.status]}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )
            })()}
          </Widget>
        </div>
      )}
    </div>
  )
}

function Widget({ title, testId, link, children }: { title: string; testId: string; link: { to: string; label: string }; children: ReactNode }) {
  return (
    <Card
      title={title}
      action={
        <Link to={link.to} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
          {link.label} <ArrowRight size={12} />
        </Link>
      }
    >
      <div data-testid={testId}>{children}</div>
    </Card>
  )
}
