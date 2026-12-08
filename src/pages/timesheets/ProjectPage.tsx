import { ArrowLeft, ExternalLink, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { confirmThen } from '../../components/confirm'
import { Button, Card, ErrorNote, ItemCard, Loading, TONE, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { KANBAN_LABEL, cardKey, collapseCards, dayCount, isRepeat, nextSortOrder, showsRepeatMark, type KanbanCard, type KanbanGroup, type KanbanStatus } from '../../domain/kanban'
import { STUCK_DAYS, hoursByPerson, hoursByWeek } from '../../domain/projectHub'
import { EMPTY_TASK_LABEL } from '../../domain/quickTasks'
import { addDays, mondayOf, todayLocal } from '../../domain/time'
import { useAsync } from '../../lib/hooks'
import { categoryColor, chipBg } from './colors'
import { HUB_DAYS } from './ProjectHub'
import { KIND_LABEL, displayName } from './projectUi'
import { useTimesheets } from './TimesheetsLayout'
import { CardDetail, MoveNoteDialog } from './CardDetail'
import { mergedInto, mergesInto, type CardMerge } from '../../domain/cardMerges'
import { taskIdText } from '../../domain/taskIds'
import { WORK_TYPE_GRAY, withPersonalColors } from '../../domain/workTypes'
import { useColorPrefs } from './useColorPrefs'

/** weeks in the hours chart */
const WEEKS = 12

/**
 * One project's page (1단계 프로젝트 허브): its owner (admins choose) and the people who logged on it,
 * its Kanban cards (카드 이력: … opens the card detail; on your own cards move — e.g. to Done —,
 * delete or rename, as on the Daily Kanban), hours per week and links (SharePoint documents and folders).
 */
export function ProjectPage() {
  const { projectId = '' } = useParams()
  const { store } = useStore()
  const user = useUser()
  const { date, projects, profiles, workTypes, reloadMaster } = useTimesheets()
  const { prefs } = useColorPrefs()
  const { search } = useLocation()
  const project = projects.find((p) => p.id === projectId)
  const data = useAsync(
    () =>
      Promise.all([store.listProjectSlots('2000-01-01', date, projectId), store.listProjectKanban(projectId), store.listProjectLinks(), store.listCardMerges().catch(() => [] as CardMerge[])]),
    [store, date, projectId],
  )
  const [link, setLink] = useState({ url: '', title: '' })
  /** the card whose detail is open (person + Project · Type, so it is found again after a change) */
  const [openKey, setOpenKey] = useState<string | null>(null)
  /** a move waiting for "이동 기록을 남기시겠습니까?" */
  const [pending, setPending] = useState<{ card: KanbanGroup; to: KanbanStatus } | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const nameOf = (id: string | null | undefined) => profiles.find((p) => p.id === id)?.name ?? '(알 수 없음)'
  const isAdmin = user.role === 'admin'

  if (!project) return <Card>프로젝트를 찾을 수 없습니다. <Link to={{ pathname: '/projects', search }}>프로젝트 허브로</Link></Card>

  async function run(fn: () => Promise<void>) {
    setError(null)
    try {
      await fn()
      data.reload()
    } catch (e) {
      setError(e as Error)
    }
  }

  const back = (
    <Link to={{ pathname: '/projects', search }} className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
      <ArrowLeft size={14} /> 프로젝트 허브
    </Link>
  )
  if (!data.data) return <Card>{back}{data.error ? <ErrorNote error={data.error} /> : <Loading />}</Card>

  const [slots, cardRows, allLinks, merges] = data.data
  const recentFrom = addDays(date, -(HUB_DAYS - 1))
  const recent = new Map(hoursByPerson(slots.filter((s) => s.work_date >= recentFrom)).map((r) => [r.userId, r.hours]))
  const people = hoursByPerson(slots)
  const firstWeek = mondayOf(addDays(date, -7 * (WEEKS - 1)))
  const byWeek = new Map(hoursByWeek(slots.filter((s) => s.work_date >= firstWeek)).map((w) => [w.week, w.hours]))
  const weeks = Array.from({ length: WEEKS }, (_, k) => addDays(firstWeek, 7 * k))
  const maxWeek = Math.max(1, ...weeks.map((w) => byWeek.get(w) ?? 0))
  const byId = new Map(cardRows.map((c) => [c.id, c]))
  // deleted cards (0030) stay in the project's history, as their own cards marked 삭제됨, after the others
  const cards = [...collapseCards(cardRows.filter((c) => !c.deleted_at)), ...collapseCards(cardRows.filter((c) => !!c.deleted_at))]
    .map((g) => {
      const start = g.memberIds.map((id) => byId.get(id)?.created_at ?? g.created_at).sort()[0]
      // a Repeat card (0039) counts no days
      return { g, days: isRepeat(g) ? 0 : dayCount(todayLocal(new Date(start)), date) }
    })
    .sort((a, b) => Number(!!a.g.deleted_at) - Number(!!b.g.deleted_at) || Number(a.g.status === 'done') - Number(b.g.status === 'done') || b.days - a.days)
  const keyOf = (g: KanbanCard) => `${g.user_id}#${cardKey(g)}${g.deleted_at ? '#deleted' : ''}`
  const open = openKey ? cards.find(({ g }) => keyOf(g) === openKey) : undefined
  const projectsById = new Map(projects.map((p) => [p.id, p]))
  const types = withPersonalColors(workTypes, prefs.categoryColors)
  const titleOf = (c: KanbanCard) => c.description.trim() || EMPTY_TASK_LABEL
  const firstDay = (g: KanbanGroup) => todayLocal(new Date(g.memberIds.map((id) => byId.get(id)?.created_at ?? g.created_at).sort()[0]))
  const typeName = (id: string | null) => (id ? (types.find((x) => x.id === id)?.name ?? '') : '') || 'Type 없음'
  const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: '2-digit', day: '2-digit' })
  /** 다른 카드와 합치기 (0025): the project's history keeps the card of each Type and says what was merged */
  const mergeNote = (g: KanbanCard) => {
    const into = mergedInto(merges, g)
    if (into) return `→ ${typeName(into.to_type)} 카드에 합침 · ${day(into.merged_at)}`
    const from = mergesInto(merges, g).filter((m) => !m.undone_at && m.to_type === (g.work_type_id ?? null))
    return from.length ? `← ${from.map((m) => `${typeName(m.from_type)} 카드를 합침 · ${day(m.merged_at)}`).join(', ')}` : null
  }
  const typeChip = (c: KanbanCard) => {
    const w = c.work_type_id ? types.find((x) => x.id === c.work_type_id) : undefined
    return w ? (
      <span data-chip="type" className="te-clip rounded-chip px-1.5 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: chipBg(w.color ?? WORK_TYPE_GRAY) }} title={w.name}>
        {w.name}
      </span>
    ) : null
  }
  /** move my card: every task row of it goes, each move recorded (as on the Daily Kanban) */
  const moveCard = (g: KanbanGroup, to: KanbanStatus, note: string) =>
    run(async () => {
      const mine = await store.listKanban(user.id)
      for (const id of g.memberIds) {
        const row = byId.get(id)
        if (row && row.status !== to) await store.moveKanbanCard(row, to, nextSortOrder(mine, to), 'manual', note)
      }
    })
  const links = allLinks.filter((l) => l.project_id === project.id)
  const canRemove = (createdBy: string) => createdBy === user.id || project.owner_id === user.id || isAdmin
  const color = categoryColor('work', project, prefs)

  return (
    <div className="space-y-4" data-testid="project-page">
      <Card>
        {back}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h2 className="rounded-chip px-2 py-0.5 font-display text-xl font-bold" style={{ backgroundColor: chipBg(color) }} data-testid="project-title">
            {displayName(project)}
          </h2>
          <span className="text-xs text-muted">{KIND_LABEL[project.kind]}</span>
        </div>
        <ErrorNote error={error} />
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="담당자 · 참여자">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">담당자</span>
            {isAdmin ? (
              <select
                aria-label="Project owner"
                className="field !w-auto !py-1"
                value={project.owner_id ?? ''}
                onChange={(e) => void run(async () => (await store.setProjectOwner(project.id, e.target.value || null), reloadMaster()))}
              >
                <option value="">없음</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            ) : (
              <span data-testid="project-owner">{project.owner_id ? nameOf(project.owner_id) : '없음'}</span>
            )}
          </div>
          <p className="mb-1 text-xs text-muted">이 프로젝트에 기록한 사람 (볼 수 있는 사람 기준)</p>
          {people.length ? (
            <table className="sheet w-full text-sm" aria-label="People on the project">
              <thead>
                <tr>
                  <th>이름</th>
                  <th className="num">4주</th>
                  <th className="num">전체</th>
                </tr>
              </thead>
              <tbody>
                {people.map((r) => (
                  <tr key={r.userId} data-testid="project-person" data-person={nameOf(r.userId)}>
                    <td>
                      {nameOf(r.userId)}
                      {r.userId === project.owner_id && <span className="ml-1 rounded-chip bg-primary/10 px-1 text-[10px] font-bold text-primary">담당</span>}
                    </td>
                    <td className="num font-mono">{recent.get(r.userId) ? `${recent.get(r.userId)}h` : '—'}</td>
                    <td className="num font-mono">{r.hours}h</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-muted">아직 기록이 없습니다.</p>
          )}
        </Card>

        <Card title={`투입 시간 (주별, 최근 ${WEEKS}주)`}>
          <ul className="space-y-1" aria-label="Hours per week">
            {weeks.map((w) => {
              const h = byWeek.get(w) ?? 0
              return (
                <li key={w} className="flex items-center gap-2 text-xs" data-testid="week-hours" data-week={w} data-hours={h}>
                  <span className="w-20 shrink-0 font-mono text-muted">{w.slice(5)} 주</span>
                  <span className="h-3 rounded-chip" style={{ width: `${(h / maxWeek) * 70}%`, minWidth: h ? 4 : 0, backgroundColor: color }} />
                  <span className="font-mono">{h ? `${h}h` : ''}</span>
                </li>
              )
            })}
          </ul>
        </Card>
      </div>

      {open && (
        <CardDetail
          card={open.g}
          from={firstDay(open.g)}
          to={date}
          title={titleOf(open.g)}
          chips={
            <>
              <span data-chip="project" className="te-clip rounded-chip px-1.5 py-0.5 text-[11px] font-semibold" style={{ backgroundColor: chipBg(color) }} title={displayName(project)}>
                {displayName(project)}
              </span>
              {typeChip(open.g)}
            </>
          }
          taskIds={open.g.memberIds
            .map((id) => byId.get(id))
            .filter((r): r is KanbanCard => !!r?.task_no)
            .map((r) => ({ id: r.id, label: taskIdText(r, projectsById), title: titleOf(r) }))}
          owner={open.g.user_id === user.id ? '나' : nameOf(open.g.user_id)}
          age={{ n: open.days, stale: open.days > STUCK_DAYS && open.g.status !== 'done' && open.g.status !== 'donecheck' }}
          canMove={open.g.user_id === user.id}
          onMove={(to) => {
            setOpenKey(null)
            if (open.g.status !== to) setPending({ card: open.g, to })
          }}
          onDelete={() => {
            setOpenKey(null)
            void run(() => store.setKanbanCardsDeleted(open.g.memberIds, true))
          }}
          onRestore={
            open.g.deleted_at && open.g.user_id === user.id
              ? () => {
                  setOpenKey(null)
                  void run(() => store.setKanbanCardsDeleted(open.g.memberIds, false))
                }
              : undefined
          }
          onClose={() => setOpenKey(null)}
          typeName={typeName}
          mergedNote={mergeNote(open.g) ?? undefined}
          onRename={
            open.g.user_id === user.id
              ? async (rowId, name) => {
                  await store.renameTask(rowId, name)
                  // the Task is part of the card (2026-12-08): the detail follows the renamed card
                  setOpenKey(`${user.id}#${cardKey({ ...open.g, description: name })}`)
                  data.reload()
                }
              : undefined
          }
          onRetag={
            open.g.user_id === user.id
              ? async (projectId, label, typeId) => {
                  await store.retagTasks(open.g.memberIds, projectId, label, typeId)
                  // another project: the card leaves this page (the detail closes)
                  setOpenKey(`${user.id}#${cardKey({ group_project_id: projectId, label: '', work_type_id: typeId, description: open.g.description })}`)
                  data.reload()
                }
              : undefined
          }
        />
      )}
      {pending && (
        <MoveNoteDialog
          title={titleOf(pending.card)}
          project={displayName(project)}
          from={pending.card.status}
          to={pending.to}
          onCancel={() => setPending(null)}
          onConfirm={(note) => {
            const { card, to } = pending
            setPending(null)
            void moveCard(card, to, note)
          }}
        />
      )}
      <Card title="카드 이력">
        {cards.length ? (
          <ul className="flex flex-wrap gap-2" aria-label="Project cards">
            {cards.map(({ g, days }) => {
              const gone = !!g.deleted_at
              const stuck = !gone && days > STUCK_DAYS && g.status !== 'done' && g.status !== 'donecheck'
              const title = g.description || EMPTY_TASK_LABEL
              // item card: title · status (or 삭제됨) · "…" (card detail); owner and Type as chips · n일째 (a Repeat card: none, Repeat while Doing); the merge note below
              return (
                <ItemCard
                  key={keyOf(g)}
                  data-testid="project-card"
                  data-title={title}
                  data-status={g.status}
                  data-deleted={gone ? 'true' : undefined}
                  className={cx('w-[14rem]', stuck && 'ring-2 ring-[#fb923c]', g.status === 'done' && 'opacity-60', gone && 'opacity-50')}
                  title={title}
                  titleHint={title}
                  aside={
                    gone ? (
                      <span data-testid="project-card-deleted" title="보드 · Home 업무 기록 · 내 프로젝트에서 삭제한 카드">
                        삭제됨
                      </span>
                    ) : (
                      KANBAN_LABEL[g.status]
                    )
                  }
                  asideClass={gone ? 'text-[#9a3a0e]' : undefined}
                  menu={{ label: `Options for ${title}`, hint: g.user_id === user.id ? '카드 상세 (옮기기 · 이름 고치기)' : '카드 상세', onClick: () => setOpenKey(keyOf(g)) }}
                  chips={
                    <>
                      <span className="te-clip rounded-chip bg-black/[0.06] px-1.5 py-0.5 font-semibold text-ink" title={nameOf(g.user_id)}>
                        {nameOf(g.user_id)}
                      </span>
                      {typeChip(g)}
                    </>
                  }
                  value={showsRepeatMark(g) ? <span data-testid="project-card-repeat">Repeat</span> : isRepeat(g) ? null : <span className={cx(stuck && 'font-semibold text-[#c2410c]')}>{days}일째</span>}
                >
                  {mergeNote(g) && (
                    <div className="truncate text-[11px] font-semibold text-primary" data-testid="project-card-merge" title={mergeNote(g) ?? undefined}>
                      {mergeNote(g)}
                    </div>
                  )}
                </ItemCard>
              )
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">이 프로젝트의 카드가 없습니다 (볼 수 있는 사람 기준).</p>
        )}
      </Card>

      <Card title="링크 (SharePoint 문서 · 폴더)">
        {links.length > 0 && (
          <ul className="mb-3 space-y-1.5" aria-label="Project links">
            {/* item card: the link (new tab) as the title, the trash button on the right when allowed; who added it · date.
                The link stays the title (not the whole card) so its text is just the title and the trash button is not inside it. */}
            {links.map((l) => (
              <ItemCard
                key={l.id}
                data-testid="project-link"
                title={
                  <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 text-primary hover:underline">
                    <ExternalLink size={13} className="shrink-0" />
                    <span className="truncate">{l.title || l.url}</span>
                  </a>
                }
                titleHint={l.url}
                aside={
                  canRemove(l.created_by) && (
                    <button type="button" aria-label={`Remove link ${l.title || l.url}`} className={cx('rounded-chip p-1', TONE.dangerText)}
                      onClick={() => confirmThen({ title: `‘${l.title || l.url}’ 링크를 지울까요?`, confirm: '지우기' }, () => run(() => store.deleteProjectLink(l.id)))}
                    >
                      <Trash2 size={14} />
                    </button>
                  )
                }
                chips={
                  <span className="te-clip rounded-chip bg-black/[0.06] px-1.5 py-0.5 font-semibold text-ink" title={nameOf(l.created_by)}>
                    {nameOf(l.created_by)}
                  </span>
                }
                value={l.created_at.slice(0, 10)}
              />
            ))}
          </ul>
        )}
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              if (!/^https?:\/\//i.test(link.url.trim())) throw new Error('https:// 로 시작하는 주소를 넣어 주세요')
              await store.addProjectLink({ project_id: project.id, ...link })
              setLink({ url: '', title: '' })
            })
          }}
        >
          <input aria-label="Link URL" className="field min-w-[16rem] flex-1 !py-1.5" placeholder="https://… (SharePoint 문서·폴더 주소)" value={link.url} onChange={(e) => setLink({ ...link, url: e.target.value })} />
          <input aria-label="Link title" className="field !w-48 !py-1.5" placeholder="제목 (선택)" maxLength={200} value={link.title} onChange={(e) => setLink({ ...link, title: e.target.value })} />
          <Button type="submit" disabled={!link.url.trim()}>
            링크 추가
          </Button>
        </form>
        <p className="mt-1 text-xs text-muted">누구나 추가할 수 있고, 지우기는 추가한 사람 · 담당자 · 관리자만 됩니다.</p>
      </Card>
    </div>
  )
}
