import type { Editor } from '@tiptap/react'
import { BookOpen, FilePlus2, PenLine, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { confirmThen } from '../../components/confirm'
import { Button, Card, ErrorNote, Loading, TONE, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { docText, sanitizeDoc } from '../../domain/board'
import { momentLabel, momentsByStar, type GalaxyStar, type TaskMoment } from '../../domain/galaxy'
import type { GroupProject } from '../../domain/types'
import { WIKI_LIMITS, canChangeWiki, wikiPageProblem, wikiTree, type WikiPage } from '../../domain/wiki'
import { useAsync, useIsMobile } from '../../lib/hooks'
import { RichEditor, RichView, useEditableDoc } from '../board/RichEditor'
import { MomentItem } from './MomentItem'
import { ProjectChip } from './ProjectPicker'

const when = (iso: string) => new Date(iso).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' })
/** a wiki's title: the project's name only (2026-12-14: the ID code in front read as part of the title) */
const projectName = (p: Pick<GroupProject, 'name'>) => p.name

/**
 * Projects › Wiki (2026-12-13, DB 0046; its own tab since 2026-12-14): a tree of projects on the left — the chosen one
 * open, with its 글 (pages, one level of sub-pages) and 모멘트 (by Task ID, then M number) — and the chosen page or moment
 * on the right. Everyone signed in reads and comments; the writer and admins change and delete. ?page= and ?moment= open one.
 */
export function GalaxyWiki({
  project,
  choices,
  stars,
  moments,
  urls,
  nameOf,
  onPickProject,
  onEditMoment,
  onDeleteMoment,
  onRemoveAiTag,
  onMomentChanged,
}: {
  project: GroupProject
  choices: GroupProject[]
  stars: GalaxyStar[]
  moments: TaskMoment[]
  urls: Record<string, string>
  nameOf: (id: string | null) => string
  onPickProject: (id: string) => void
  onEditMoment: (m: TaskMoment) => void
  onDeleteMoment: (m: TaskMoment) => void
  onRemoveAiTag: (m: TaskMoment, tag: string) => void
  /** a moment's picture was changed in place (사진 편집) */
  onMomentChanged: () => void
}) {
  const { store } = useStore()
  const user = useUser()
  const [params, setParams] = useSearchParams()
  const [tick, setTick] = useState(0)
  const pagesQ = useAsync(() => store.listWikiPages(project.id), [store, project.id, tick])
  const pages = pagesQ.data ?? []
  const pageId = params.get('page')
  const momentId = params.get('moment')
  const page = pages.find((p) => p.id === pageId) ?? null
  const moment = moments.find((m) => m.id === momentId) ?? null
  /** writing a new page (parent: under a top page) or changing one */
  const [form, setForm] = useState<{ page?: WikiPage; parent: WikiPage | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => setForm(null), [project.id, pageId, momentId])

  const open = (at: { page?: string; moment?: string }) =>
    setParams((p) => {
      p.delete('page')
      p.delete('moment')
      if (at.page) p.set('page', at.page)
      if (at.moment) p.set('moment', at.moment)
      return p
    })
  // each project's 글 · 모멘트 in the list (2026-12-14); the open one from what is on screen
  const counts = useAsync(() => store.wikiCounts(), [store, tick, moments.length])
  const countOf = (p: GroupProject) => (p.id === project.id ? { pages: pages.length, moments: moments.length } : counts.data ? (counts.data[p.id] ?? { pages: 0, moments: 0 }) : null)
  const countText = (p: GroupProject) => {
    const c = countOf(p)
    return c ? `글 ${c.pages} · 모멘트 ${c.moments}` : '…'
  }
  const tree = wikiTree(pages)
  const groups = momentsByStar(moments, stars)
  const starOf = (m: TaskMoment) => stars.find((s) => s.cardIds.includes(m.card_id))
  const byTaskId = (id: string) => stars.find((s) => s.taskId === id)

  // the open project's place in the long list: scrolled into view inside the list (not the page)
  const navRef = useRef<HTMLElement>(null)
  const openRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const nav = navRef.current
    const el = openRef.current
    if (nav && el && (el.offsetTop < nav.scrollTop || el.offsetTop > nav.scrollTop + nav.clientHeight - 80)) nav.scrollTop = el.offsetTop - 8
  }, [project.id])

  // phones: the page or moment opens under the long list, so it is brought into view (2026-12-14)
  const isMobile = useIsMobile()
  const bodyRef = useRef<HTMLDivElement>(null)
  const shown = form ? 'form' : (moment?.id ?? page?.id ?? null)
  useEffect(() => {
    if (shown && isMobile) bodyRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [shown, isMobile])

  const item = (active: boolean) => cx('block w-full truncate rounded-control px-2 py-1 text-left text-sm', active ? 'bg-sage-light font-semibold text-primary' : 'hover:bg-black/5')

  return (
    <div className="grid gap-3 lg:grid-cols-[280px_minmax(0,1fr)]">
      <Card className="min-w-0 self-start">
        <nav ref={navRef} aria-label="위키 목차" className="relative max-h-[45vh] space-y-1 overflow-auto text-sm lg:max-h-[72vh]">
          <div className="flex items-center gap-1.5 px-1 pb-1 text-xs font-semibold text-muted">
            <BookOpen size={14} /> 위키
          </div>
          {/* each project as its colour chip (as in Work log) with its 글 · 모멘트 (2026-12-14) */}
          {choices.map((p) =>
            p.id !== project.id ? (
              <button key={p.id} type="button" className={cx(item(false), 'flex items-center gap-2')} onClick={() => onPickProject(p.id)} title={`${projectName(p)} · ${countText(p)}`}>
                <span className="min-w-0 flex-1">
                  <ProjectChip project={p} maxWidth="100%" />
                </span>
                <span aria-hidden="true" className="shrink-0 text-[11px] tabular-nums text-muted" data-testid="wiki-count">
                  {countText(p)}
                </span>
              </button>
            ) : (
              <div key={p.id} ref={openRef} className="rounded-control border border-black/10 bg-white/60 p-1" data-testid="wiki-project">
                <button type="button" className={cx(item(!page && !moment), 'flex items-center gap-2 font-semibold')} onClick={() => open({})} title={`${projectName(p)} · ${countText(p)}`}>
                  <span className="min-w-0 flex-1">
                    <ProjectChip project={p} maxWidth="100%" />
                  </span>
                  <span aria-hidden="true" className="shrink-0 text-[11px] font-normal tabular-nums text-muted" data-testid="wiki-count">
                    {countText(p)}
                  </span>
                </button>
                <div className="mt-1 flex items-center justify-between px-2 text-xs font-semibold text-muted">
                  <span>글 {pages.length}</span>
                  <button type="button" className="flex items-center gap-1 rounded-chip px-1.5 py-0.5 text-primary hover:bg-black/5" onClick={() => setForm({ parent: null })}>
                    <FilePlus2 size={12} /> 새 글
                  </button>
                </div>
                <ul aria-label="위키 글" className="pl-1">
                  {tree.map(({ page: top, children }) => (
                    <li key={top.id}>
                      <button type="button" className={item(top.id === pageId)} onClick={() => open({ page: top.id })} data-testid="wiki-page-link">
                        {top.title}
                      </button>
                      {children.length > 0 && (
                        <ul className="ml-3 border-l border-black/10 pl-1">
                          {children.map((c) => (
                            <li key={c.id}>
                              <button type="button" className={item(c.id === pageId)} onClick={() => open({ page: c.id })} data-testid="wiki-page-link">
                                {c.title}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                  {pagesQ.data && !pages.length && <li className="px-2 py-1 text-xs text-muted">아직 글이 없습니다.</li>}
                </ul>
                <div className="mt-2 px-2 text-xs font-semibold text-muted">모멘트 {moments.length}</div>
                <ul aria-label="위키 모멘트" className="pl-1">
                  {groups.map(({ star, moments: list }) => (
                    <li key={star?.key ?? 'none'}>
                      <div className="truncate px-2 pt-1 text-xs text-muted" title={star ? `${star.taskId} ${star.name}` : undefined}>
                        <span className="font-mono font-semibold text-ink">{star?.taskId || '—'}</span> {star?.name ?? '카드 없음'}
                      </div>
                      <ul className="ml-3 border-l border-black/10 pl-1">
                        {list.map((m) => (
                          <li key={m.id}>
                            <button type="button" className={item(m.id === momentId)} onClick={() => open({ moment: m.id })} data-testid="wiki-moment-link" title={`${momentLabel(m)} · ${m.title}`}>
                              <span className="mr-1 font-mono text-xs font-semibold text-[#7C4DDB]">{momentLabel(m)}</span>
                              {m.title}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                  {!moments.length && <li className="px-2 py-1 text-xs text-muted">아직 모멘트가 없습니다.</li>}
                </ul>
              </div>
            ),
          )}
        </nav>
      </Card>

      <div ref={bodyRef} className="min-w-0 scroll-mt-3">
        <ErrorNote error={error ?? pagesQ.error} />
        {form ? (
          <WikiForm
            key={form.page?.id ?? `new-${form.parent?.id ?? ''}`}
            projectId={project.id}
            page={form.page}
            parent={form.parent}
            onCancel={() => setForm(null)}
            onSaved={(id) => {
              setForm(null)
              setTick((t) => t + 1)
              open({ page: id })
            }}
          />
        ) : moment ? (
          <Card
            title={
              <span className="flex min-w-0 items-center gap-2">
                <Sparkles size={16} /> 모멘트
              </span>
            }
          >
            {/* where it sits in the wiki: project › Task ID (the list on the left shows the same place) */}
            <p className="mb-2 flex flex-wrap items-center gap-x-1.5 text-sm text-muted" data-testid="wiki-moment-place">
              <button type="button" className="hover:opacity-80" onClick={() => open({})} aria-label={projectName(project)}>
                <ProjectChip project={project} maxWidth="100%" />
              </button>
              <span aria-hidden="true">›</span>
              <span className="font-mono font-semibold text-ink">{starOf(moment)?.taskId}</span> {starOf(moment)?.name}
            </p>
            <ul data-testid="wiki-moment">
              <MomentItem
                m={moment}
                urls={urls}
                nameOf={nameOf}
                canEdit={canChangeWiki(moment, user)}
                onEdit={() => onEditMoment(moment)}
                onDelete={() => onDeleteMoment(moment)}
                onRemoveAiTag={(t) => onRemoveAiTag(moment, t)}
                onChanged={onMomentChanged}
                onPickTaskId={(id) => {
                  const s = byTaskId(id)
                  const first = s && moments.find((x) => s.cardIds.includes(x.card_id))
                  if (first) open({ moment: first.id })
                }}
              />
            </ul>
          </Card>
        ) : page ? (
          <WikiPageView
            page={page}
            parent={pages.find((p) => p.id === page.parent_id) ?? null}
            children={pages.filter((p) => p.parent_id === page.id)}
            nameOf={nameOf}
            onOpen={(id) => open({ page: id })}
            onEdit={() => setForm({ page, parent: null })}
            onWriteSub={() => setForm({ parent: page })}
            onDeleted={() => {
              setTick((t) => t + 1)
              open({})
            }}
            onError={setError}
          />
        ) : pageId && pagesQ.data ? (
          <Card>이 글을 찾을 수 없습니다. 지워졌거나 다른 프로젝트의 글입니다.</Card>
        ) : momentId ? (
          <Card>이 모멘트를 찾을 수 없습니다. 지워졌거나 볼 수 없는 카드의 모멘트입니다.</Card>
        ) : (
          <Card title={<ProjectChip project={project} maxWidth="100%" className="px-2" />}>
            <p className="text-sm text-muted">
              프로젝트에 관한 내용을 누구나 글로 남깁니다(맨 위 글 아래에 하위 글 한 단계). 모멘트는 Task ID별로 모여 있습니다. 글은 쓴 사람과 관리자가 고치고 지우며, 새 글은 새로운 소식 → 위키에 뜹니다.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-chip bg-black/5 px-2 py-0.5">글 {pages.length}</span>
              <span className="rounded-chip bg-black/5 px-2 py-0.5">모멘트 {moments.length}</span>
              <Button size="sm" onClick={() => setForm({ parent: null })}>
                <FilePlus2 size={14} /> 새 글 쓰기
              </Button>
            </div>
            {pagesQ.loading && !pagesQ.data && <Loading />}
          </Card>
        )}
      </div>
    </div>
  )
}

function WikiPageView({
  page,
  parent,
  children,
  nameOf,
  onOpen,
  onEdit,
  onWriteSub,
  onDeleted,
  onError,
}: {
  page: WikiPage
  parent: WikiPage | null
  children: WikiPage[]
  nameOf: (id: string | null) => string
  onOpen: (id: string) => void
  onEdit: () => void
  onWriteSub: () => void
  onDeleted: () => void
  onError: (e: string | null) => void
}) {
  const { store } = useStore()
  const user = useUser()
  const [ctick, setCtick] = useState(0)
  const comments = useAsync(() => store.listWikiComments(page.id), [store, page.id, ctick])
  const [comment, setComment] = useState('')
  const run = (fn: () => Promise<unknown>) => {
    onError(null)
    fn().catch((e: Error) => onError(e.message))
  }
  const mine = canChangeWiki(page, user)
  return (
    <div className="space-y-3">
      <Card>
        <article aria-label="위키 글" data-testid="wiki-page">
          {parent && (
            <button type="button" className="mb-1 text-xs text-primary hover:underline" onClick={() => onOpen(parent.id)}>
              ← {parent.title}
            </button>
          )}
          <div className="flex flex-wrap items-start gap-2">
            <h2 className="min-w-0 flex-1 font-display text-xl font-bold leading-tight">{page.title}</h2>
            <span className="flex flex-wrap gap-1.5">
              {!page.parent_id && (
                <Button size="sm" variant="outline" onClick={onWriteSub}>
                  <FilePlus2 size={14} /> 하위 글 쓰기
                </Button>
              )}
              {mine && (
                <>
                  <Button size="sm" variant="edit" onClick={onEdit}>
                    <PenLine size={14} /> 고치기
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() =>
                      confirmThen(
                        { title: '위키 글을 지울까요?', message: `${page.title} · 댓글도 함께 지워지고 되돌릴 수 없습니다.${children.length ? ' 하위 글은 맨 위 글이 됩니다.' : ''}`, confirm: '지우기' },
                        () => run(async () => (await store.deleteWikiPage(page.id), onDeleted())),
                      )
                    }
                  >
                    <Trash2 size={14} /> 지우기
                  </Button>
                </>
              )}
            </span>
          </div>
          <p className="mb-3 mt-1 text-xs text-muted">
            {nameOf(page.author_id)} · {when(page.created_at)}
            {page.updated_at !== page.created_at ? ` · 고침 ${when(page.updated_at)}` : ''}
          </p>
          <RichView doc={page.body} />
        </article>
        {children.length > 0 && (
          <section className="mt-4 border-t border-black/10 pt-3">
            <h3 className="mb-1 text-sm font-semibold text-muted">하위 글</h3>
            <ul className="space-y-1">
              {children.map((c) => (
                <li key={c.id}>
                  <button type="button" className="text-sm text-primary hover:underline" onClick={() => onOpen(c.id)}>
                    {c.title}
                  </button>
                  <span className="ml-2 text-xs text-muted">{nameOf(c.author_id)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Card>
      <Card title={`댓글 ${comments.data?.length ?? ''}`}>
        <ul className="mb-3 space-y-2" aria-label="댓글">
          {(comments.data ?? []).map((c) => (
            <li key={c.id} className="rounded-control bg-white/70 px-3 py-2 text-sm" data-testid="wiki-comment">
              <div className="mb-0.5 flex items-center gap-2 text-xs text-muted">
                <b className="text-ink">{nameOf(c.author_id)}</b> {when(c.created_at)}
                {canChangeWiki(c, user) && (
                  <button
                    type="button"
                    aria-label="댓글 삭제"
                    className={cx('ml-auto rounded-chip px-1 font-semibold', TONE.dangerText)}
                    onClick={() => confirmThen({ title: '댓글을 삭제할까요?', message: '되돌릴 수 없습니다.', confirm: '삭제' }, () => run(async () => (await store.deleteWikiComment(c.id), setCtick((t) => t + 1))))}
                  >
                    삭제
                  </button>
                )}
              </div>
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{c.body}</p>
            </li>
          ))}
          {comments.data && !comments.data.length && <li className="text-sm text-muted">첫 댓글을 남겨 보세요.</li>}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            run(async () => {
              await store.addWikiComment(page.id, comment)
              setComment('')
              setCtick((t) => t + 1)
            })
          }}
        >
          <textarea aria-label="댓글" rows={2} maxLength={WIKI_LIMITS.comment} className="field min-w-0 flex-1 text-sm" placeholder="댓글을 입력하세요" value={comment} onChange={(e) => setComment(e.target.value)} />
          <Button type="submit" disabled={!comment.trim()}>
            등록
          </Button>
        </form>
      </Card>
    </div>
  )
}

/** a new page (under `parent` when given) or changes to one: the board's editor (formatted text, pasted pictures) */
function WikiForm({ projectId, page, parent, onCancel, onSaved }: { projectId: string; page?: WikiPage; parent: WikiPage | null; onCancel: () => void; onSaved: (id: string) => void }) {
  const { store } = useStore()
  const initial = useEditableDoc(page?.body ?? { type: 'doc', content: [] })
  const [title, setTitle] = useState(page?.title ?? '')
  const [editor, setEditor] = useState<Editor | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function save() {
    if (!editor) return
    const body = sanitizeDoc(editor.getJSON())
    const body_text = docText(body)
    const problem = wikiPageProblem({ title, body_text })
    if (problem) return setError(problem)
    setBusy(true)
    try {
      onSaved(await store.saveWikiPage({ id: page?.id, group_project_id: projectId, parent_id: parent?.id ?? null, title, body, body_text }))
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Card title={page ? '위키 글 고치기' : parent ? '하위 글 쓰기' : '새 위키 글'}>
      <div className="space-y-3" data-testid="wiki-form">
        {parent && <p className="text-xs text-muted">상위 글: {parent.title}</p>}
        <input aria-label="위키 글 제목" className="field w-full text-lg font-semibold" maxLength={WIKI_LIMITS.title} placeholder="제목" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        {initial ? <RichEditor initial={initial} onReady={setEditor} /> : <Loading />}
        {error && (
          <p role="alert" className="text-sm text-[#9a3a0e]">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="neutral" onClick={onCancel}>
            취소
          </Button>
          <Button onClick={() => void save()} disabled={busy || !editor}>
            {busy ? '저장 중…' : '저장'}
          </Button>
        </div>
      </div>
    </Card>
  )
}
