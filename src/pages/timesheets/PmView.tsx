import { Send } from 'lucide-react'
import { Link } from 'react-router'
import { Card, ErrorNote, Loading, cx } from '../../components/ui'
import { useStore } from '../../data/StoreContext'
import { doingNow, stuckCards } from '../../domain/projectHub'
import { EMPTY_TASK_LABEL } from '../../domain/quickTasks'
import { actualHours, isOpenRequest } from '../../domain/requests'
import { SLOT_HOURS, addDays, currentSlot, mondayOf, slotToTime, todayLocal } from '../../domain/time'
import { useAsync } from '../../lib/hooks'
import { categoryColor, chipBg } from './colors'
import { displayName } from './projectUi'
import { useTimesheets } from './TimesheetsLayout'
import { useColorPrefs } from './useColorPrefs'

/** hours a work day counts toward this week's target */
const DAY_HOURS = 8

/**
 * PM 보기 (2단계): for everyone whose time you may read — what they are on now, this week's hours
 * against a target (8h per work day so far), open requests (budget vs actual) and stuck cards.
 */
export function PmView() {
  const { store } = useStore()
  const { date, profiles, visible, projects } = useTimesheets()
  const { prefs } = useColorPrefs()
  const people = profiles.filter((p) => visible.has(p.id))
  const monday = mondayOf(date)
  const isToday = date === todayLocal()
  const nowSlot = isToday ? currentSlot(new Date()).slot : 47
  const workDays = Math.min(5, Math.round((Date.parse(date) - Date.parse(monday)) / 86_400_000) + 1)
  const data = useAsync(
    async () => {
      const [slots, requests, cards] = await Promise.all([store.listProjectSlots(monday, addDays(monday, 6)), store.listRequests(), Promise.all(people.map((p) => store.listKanban(p.id)))])
      return { slots, requests, cards }
    },
    [store, monday, people.map((p) => p.id).join(',')],
  )
  if (!data.data) return <Card>{data.error ? <ErrorNote error={data.error} /> : <Loading />}</Card>
  const { slots, requests, cards } = data.data
  const local = (iso: string) => todayLocal(new Date(iso))

  return (
    <Card title="PM 보기">
      <p className="-mt-1 mb-3 text-xs text-muted">
        {monday} 주 · 볼 수 있는 사람 {people.length}명 · 목표 = 근무일 {workDays}일 × {DAY_HOURS}h
      </p>
      <div className="overflow-x-auto">
        <table className="sheet w-full text-sm" aria-label="PM view">
          <thead>
            <tr>
              <th>사람</th>
              <th>지금 (Daily Log)</th>
              <th className="num">이번 주</th>
              <th>열린 요청</th>
              <th className="num">오래 머문 카드</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {people.map((p, k) => {
              const mine = slots.filter((s) => s.user_id === p.id)
              const now = doingNow(mine.filter((s) => s.work_date === date), nowSlot)
              const week = mine.filter((s) => s.work_date <= date).length * SLOT_HOURS
              const target = workDays * DAY_HOURS
              const open = requests.filter((r) => r.to_id === p.id && isOpenRequest(r))
              const budget = open.reduce((n, r) => n + (r.budget_hours ?? 0), 0)
              const spent = open.reduce((n, r) => n + actualHours(r, slots, local), 0)
              const stuck = stuckCards(cards[k], date, local).length
              const project = projects.find((x) => x.id === now?.slot.group_project_id)
              return (
                <tr key={p.id} data-testid="pm-row" data-person={p.name}>
                  <td className="font-semibold">{p.name}</td>
                  <td>
                    {now ? (
                      <span className="inline-flex min-w-0 items-center gap-1.5" data-testid="pm-now">
                        <span className="truncate">{now.slot.description.trim() || EMPTY_TASK_LABEL}</span>
                        {project && (
                          <span className="te-clip rounded-chip px-1.5 text-[11px] font-semibold" style={{ backgroundColor: chipBg(categoryColor('work', project, prefs)) }}>
                            {displayName(project)}
                          </span>
                        )}
                        <span className="shrink-0 text-[11px] text-muted">{slotToTime(now.since)}부터</span>
                      </span>
                    ) : (
                      <span className="text-muted">기록 없음</span>
                    )}
                  </td>
                  <td className={cx('num font-mono', week < target * 0.75 && 'text-[#c2410c]')} data-testid="pm-week">
                    {week}h / {target}h
                  </td>
                  <td data-testid="pm-requests">{open.length ? `${open.length}건 · 예산 ${budget}h · 실제 ${spent}h` : <span className="text-muted">—</span>}</td>
                  <td className={cx('num', stuck > 0 && 'font-bold text-[#c2410c]')} data-testid="pm-stuck">
                    {stuck || '—'}
                  </td>
                  <td>
                    <Link to={{ pathname: '/team/requests', search: `?to=${p.id}` }} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline" aria-label={`Request to ${p.name}`}>
                      <Send size={12} /> 요청
                    </Link>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
