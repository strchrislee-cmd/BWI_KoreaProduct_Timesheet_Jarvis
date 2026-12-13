import { useMemo } from 'react'
import { useStore } from '../../data/StoreContext'
import { galaxyStars } from '../../domain/galaxy'
import type { KanbanCard } from '../../domain/kanban'
import { taskIdText } from '../../domain/taskIds'
import { useAsync } from '../../lib/hooks'
import { MomentEditor } from './MomentEditor'
import { useTimesheets } from './TimesheetsLayout'

/**
 * M on a Work log row (2026-12-13, 0046): the moment popup for the row's card. It keeps the row's Content; [[ offers
 * the Task IDs of the card's project and the tags offered are the project's.
 */
export function RowMomentEditor({ card, content, onClose, onSaved }: { card: KanbanCard; content: string; onClose: () => void; onSaved: () => void }) {
  const { store } = useStore()
  const { projects } = useTimesheets()
  const projectId = card.group_project_id ?? ''
  const q = useAsync(() => Promise.all([store.listProjectKanban(projectId), store.listMoments(projectId)]), [store, projectId])
  const projectsById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects])
  const stars = useMemo(() => (q.data ? galaxyStars([], q.data[0], projectsById) : []), [q.data, projectsById])
  const knownTags = useMemo(() => {
    const count = new Map<string, number>()
    for (const m of q.data?.[1] ?? []) for (const t of [...m.tags, ...m.ai_tags]) count.set(t, (count.get(t) ?? 0) + 1)
    return [...count].sort((a, b) => b[1] - a[1]).map(([t]) => t)
  }, [q.data])
  if (!q.data && !q.error) return null
  return (
    <MomentEditor
      star={{ taskId: taskIdText(card, projectsById), name: card.description.trim() || '(내용 없음)' }}
      cardId={card.id}
      content={content}
      imageUrls={{}}
      stars={stars}
      knownTags={knownTags}
      onClose={onClose}
      onSaved={onSaved}
    />
  )
}
