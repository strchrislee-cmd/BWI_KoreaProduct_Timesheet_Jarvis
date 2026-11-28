import { Link2, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Card, ErrorNote, Loading, cx } from '../../components/ui'
import { useStore } from '../../data/StoreContext'
import { projectTotals } from '../../domain/projectHub'
import { addDays } from '../../domain/time'
import { useAsync } from '../../lib/hooks'
import { categoryColor, chipBg } from './colors'
import { KIND_LABEL, displayName } from './projectUi'
import { useTimesheets } from './TimesheetsLayout'
import { useColorPrefs } from './useColorPrefs'

/** the hub's period: the 4 weeks up to the date at the top */
export const HUB_DAYS = 28

/**
 * 프로젝트 허브: every project with its owner, hours in the last 4 weeks (of the people you can see),
 * how many people logged on it and its links. A row opens the project's page.
 */
export function ProjectHub() {
  const { store } = useStore()
  const { date, projects, profiles } = useTimesheets()
  const { prefs } = useColorPrefs()
  const { search } = useLocation()
  const [query, setQuery] = useState('')
  const [all, setAll] = useState(false)
  const from = addDays(date, -(HUB_DAYS - 1))
  const data = useAsync(() => Promise.all([store.listProjectSlots(from, date), store.listProjectLinks()]), [store, from, date])
  const nameOf = (id: string | null | undefined) => profiles.find((p) => p.id === id)?.name ?? ''

  const rows = useMemo(() => {
    if (!data.data) return []
    const [slots, links] = data.data
    const totals = projectTotals(slots)
    const linkCount = new Map<string, number>()
    for (const l of links) linkCount.set(l.project_id, (linkCount.get(l.project_id) ?? 0) + 1)
    const q = query.trim().toLowerCase()
    return projects
      .filter((p) => !p.hidden)
      .map((p) => ({ p, hours: totals.get(p.id)?.hours ?? 0, people: totals.get(p.id)?.people ?? 0, links: linkCount.get(p.id) ?? 0 }))
      .filter((r) => (all || r.hours > 0 || r.links > 0 || !!r.p.owner_id) && (!q || r.p.name.toLowerCase().includes(q)))
      .sort((a, b) => b.hours - a.hours || a.p.sort_order - b.p.sort_order)
  }, [data.data, projects, query, all])

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="font-display text-lg font-bold">프로젝트 허브</h2>
        <span className="text-xs text-muted">
          {from} ~ {date} (4주) · 볼 수 있는 사람의 기록 기준
        </span>
        <label className="ml-auto flex items-center gap-1.5 rounded-control bg-white/70 px-2 py-1 text-sm">
          <Search size={14} className="text-muted" />
          <input aria-label="Search projects" className="w-44 bg-transparent outline-none" placeholder="프로젝트 찾기" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> 기록 없는 프로젝트도
        </label>
      </div>
      <ErrorNote error={data.error} />
      {!data.data ? (
        !data.error && <Loading />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted">이 4주 동안 기록된 프로젝트가 없습니다. "기록 없는 프로젝트도"를 켜면 모두 보입니다.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="sheet w-full text-sm" aria-label="Project hub">
            <thead>
              <tr>
                <th>프로젝트</th>
                <th>담당자</th>
                <th className="num">4주 시간</th>
                <th className="num">참여</th>
                <th className="num">링크</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ p, hours, people, links }) => (
                <tr key={p.id} data-testid="hub-row" data-project={p.name}>
                  <td>
                    <Link to={{ pathname: `/projects/${p.id}`, search }} className="inline-flex max-w-full items-center gap-2 hover:underline">
                      <span className="te-clip rounded-chip px-1.5 py-0.5 font-semibold" style={{ backgroundColor: chipBg(categoryColor('work', p, prefs)) }} title={p.name}>
                        {displayName(p)}
                      </span>
                      <span className="shrink-0 text-[11px] text-muted">{KIND_LABEL[p.kind]}</span>
                    </Link>
                  </td>
                  <td className={cx(!p.owner_id && 'text-muted')}>{nameOf(p.owner_id) || '—'}</td>
                  <td className="num font-mono" data-testid="hub-hours">
                    {hours ? `${hours}h` : '—'}
                  </td>
                  <td className="num">{people || '—'}</td>
                  <td className="num">
                    {links ? (
                      <span className="inline-flex items-center gap-1">
                        <Link2 size={12} /> {links}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
