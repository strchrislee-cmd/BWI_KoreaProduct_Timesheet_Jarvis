import { BookOpen } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { confirmThen } from '../../components/confirm'
import { Card, ErrorNote, Loading } from '../../components/ui'
import { useStore } from '../../data/StoreContext'
import { galaxyStars, type TaskMoment } from '../../domain/galaxy'
import { useAsync } from '../../lib/hooks'
import { GalaxyWiki } from './GalaxyWiki'
import { MomentEditor } from './MomentEditor'
import { useTimesheets } from './TimesheetsLayout'

/**
 * Projects › Wiki (2026-12-14): the project wikis on their own tab (before: Galaxy's 은하 | 위키). Every project that is
 * not hidden has one — PROJECT NON-RND (e.g. 일반업무) too, since a Work log row of any project can take a moment.
 * ?project= picks the wiki, ?page= / ?moment= open one; a 새로운 소식 link names only the page and the project is found.
 */
export function WikiPage() {
  const { store } = useStore()
  const { projects, profiles } = useTimesheets()
  const [params, setParams] = useSearchParams()
  const asked = params.get('project')
  const choices = useMemo(() => projects.filter((p) => !p.hidden || p.id === asked), [projects, asked])
  const projectId = asked ?? choices.find((p) => p.kind === 'project')?.id ?? choices[0]?.id ?? ''
  const project = projects.find((p) => p.id === projectId)
  const pickProject = (id: string) => setParams((p) => (p.set('project', id), p.delete('page'), p.delete('moment'), p))

  const pageParam = params.get('page')
  const findingPage = !!pageParam && !asked
  useEffect(() => {
    if (!findingPage || !pageParam) return
    let live = true
    void store.getWikiPage(pageParam).then(
      (p) => live && setParams((x) => (x.set('project', p?.group_project_id ?? projectId), x), { replace: true }),
      () => live && setParams((x) => (x.set('project', projectId), x), { replace: true }),
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, findingPage, pageParam])

  const [tick, setTick] = useState(0)
  const reload = () => setTick((t) => t + 1)
  const q = useAsync(async () => (projectId ? Promise.all([store.listProjectKanban(projectId), store.listMoments(projectId)]) : null), [store, projectId, tick])
  const projectsById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects])
  const stars = useMemo(() => (q.data ? galaxyStars([], q.data[0], projectsById) : []), [q.data, projectsById])
  const moments = useMemo(() => q.data?.[1] ?? [], [q.data])
  const knownTags = useMemo(() => {
    const count = new Map<string, number>()
    for (const m of moments) for (const t of [...m.tags, ...m.ai_tags]) count.set(t, (count.get(t) ?? 0) + 1)
    return [...count].sort((a, b) => b[1] - a[1]).map(([t]) => t)
  }, [moments])
  // short-lived links for the pictures of the moments
  const paths = useMemo(() => moments.flatMap((m) => m.images), [moments])
  const urls = useAsync(() => store.momentImageUrls(paths), [store, paths.join('\n')])

  const [editing, setEditing] = useState<TaskMoment | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = (fn: () => Promise<unknown>) => {
    setError(null)
    fn().then(reload, (e: Error) => setError(e.message))
  }
  const nameOf = (id: string | null) => profiles.find((p) => p.id === id)?.name ?? '—'
  const editingStar = editing ? stars.find((s) => s.cardIds.includes(editing.card_id)) : undefined

  return (
    <div className="space-y-3">
      <Card
        title={
          <span className="flex items-center gap-2">
            <BookOpen size={18} /> Wiki
          </span>
        }
      >
        <p className="text-sm text-muted">프로젝트별 위키: 누구나 쓰는 글(하위 글 · 댓글)과 그 프로젝트의 모멘트(Task ID별, M1 · M2 …)가 함께 있습니다.</p>
      </Card>
      <ErrorNote error={error ?? q.error} />
      {(findingPage || (q.loading && !q.data)) && <Loading />}
      {!findingPage && project && q.data && (
        <GalaxyWiki
          project={project}
          choices={choices}
          stars={stars}
          moments={moments}
          urls={urls.data ?? {}}
          nameOf={nameOf}
          onPickProject={pickProject}
          onEditMoment={setEditing}
          onDeleteMoment={(m) => confirmThen({ title: '모멘트를 지울까요?', message: m.title, confirm: '지우기' }, () => run(() => store.deleteMoment(m.id)))}
          onRemoveAiTag={(m, t) => run(() => store.removeMomentAiTag(m.id, t))}
          onMomentChanged={reload}
        />
      )}
      {!projectId && <p className="text-sm text-muted">프로젝트가 없습니다.</p>}
      {editing && (
        <MomentEditor
          star={editingStar ?? { taskId: '', name: '' }}
          cardId={editing.card_id}
          moment={editing}
          imageUrls={urls.data ?? {}}
          stars={stars}
          knownTags={knownTags}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            reload()
          }}
        />
      )}
    </div>
  )
}
