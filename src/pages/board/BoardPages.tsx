import type { Editor } from '@tiptap/react'
import { BellRing, MessageSquare, Pencil, Pin, PinOff, Share2, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { confirmThen } from '../../components/confirm'
import { Button, Card, ErrorNote, ItemCard, Loading, Modal, TONE, cx } from '../../components/ui'
import { PageTitle } from '../../components/Shell'
import { useStore, useUser } from '../../data/StoreContext'
import { readPrefs } from '../../data/preferences'
import { withoutTestAccounts } from '../../domain/org'
import type { Profile } from '../../domain/types'
import {
  BOARD_TAGS,
  EDIT_NOTE_MAX,
  ONBOARDING_TAG,
  canCheckReads,
  canDeleteComment,
  canDeletePost,
  canEditPost,
  canPin,
  docText,
  isUnread,
  keepsEditHistory,
  keepsOnboardingTag,
  postProblem,
  readCheck,
  sanitizeDoc,
  sortPosts,
  type BoardPost,
  type BoardTag,
} from '../../domain/board'
import { todayLocal } from '../../domain/time'
import { boardChanged } from '../../lib/boardUnread'
import { useAsync } from '../../lib/hooks'
import { RichEditor, RichView, useEditableDoc } from './RichEditor'

const TAG_STYLE: Record<BoardTag, string> = {
  공지사항: 'bg-[#FDE2E1] text-[#9A1B14]',
  온보딩안내서: 'bg-success-soft text-success',
  '업데이트 히스토리': 'bg-[#DCEBFB] text-[#134E8A]',
  일반: 'bg-black/[0.06] text-ink',
}
export function TagChip({ tag }: { tag: BoardTag }) {
  return <span className={cx('rounded-chip px-1.5 py-0.5 text-[11px] font-semibold', TAG_STYLE[tag])}>{tag}</span>
}
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })

function useBoard() {
  const { store } = useStore()
  const q = useAsync(() => Promise.all([store.listBoardPosts(), store.listBoardReads(), store.listProfiles()]), [store])
  const [posts, reads, people] = q.data ?? [[], [], []]
  return { q, posts, people, read: new Set(reads), nameOf: (id: string) => people.find((p) => p.id === id)?.name ?? '(알 수 없음)' }
}

/** 게시판: tabs by tag (전체 · 공지사항 · 온보딩안내서 · 업데이트 히스토리 · 일반), pinned first, unread marked N */
export function BoardList() {
  const user = useUser()
  const [params, setParams] = useSearchParams()
  const tag = (BOARD_TAGS as readonly string[]).includes(params.get('tag') ?? '') ? (params.get('tag') as BoardTag) : null
  const { q, posts, read, nameOf } = useBoard()
  const shown = sortPosts(posts.filter((p) => !tag || p.tags.includes(tag)))
  const unreadIn = (t: BoardTag | null) => posts.filter((p) => (!t || p.tags.includes(t)) && isUnread(p, read, user.id)).length
  const tab = (t: BoardTag | null, label: string) => (
    <button
      key={label}
      type="button"
      role="tab"
      aria-selected={tag === t}
      className={cx('rounded-chip px-3 py-1 text-sm font-semibold', tag === t ? 'bg-primary text-white' : 'text-muted hover:bg-white/70')}
      onClick={() => setParams(t ? { tag: t } : {})}
    >
      {label}
      {unreadIn(t) > 0 && <span className="ml-1 rounded-full bg-[#D92D20] px-1.5 text-[10px] font-bold text-white">{unreadIn(t)}</span>}
    </button>
  )
  return (
    <div>
      <PageTitle
        actions={
          <Link to={`/board/new${tag ? `?tag=${encodeURIComponent(tag)}` : ''}`} className="rounded-control bg-primary px-3 py-2 text-sm font-semibold text-white">
            <Pencil size={14} className="mr-1 inline" />
            글쓰기
          </Link>
        }
      >
        게시판
      </PageTitle>
      <Card>
        <div role="tablist" aria-label="태그" className="mb-3 flex flex-wrap gap-1">
          {tab(null, '전체')}
          {BOARD_TAGS.map((t) => tab(t, t))}
        </div>
        <ErrorNote error={q.error} />
        {!q.data ? (
          <Loading />
        ) : shown.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">아직 글이 없습니다.</p>
        ) : (
          <ul className="space-y-1.5" aria-label="글 목록">
            {shown.map((p) => (
              // one post as an item card (2026-12-03): 📌 · title · N when unread; tags, author, comments · date
              <ItemCard
                key={p.id}
                data-testid="board-row"
                data-title={p.title}
                data-unread={isUnread(p, read, user.id) || undefined}
                to={`/board/${p.id}`}
                title={
                  <>
                    {p.pinned && <Pin size={14} className="mr-1 inline align-[-2px] text-[#D92D20]" aria-label="상단 고정" />}
                    {p.title}
                  </>
                }
                titleHint={p.title}
                titleClass={isUnread(p, read, user.id) ? 'font-bold' : 'font-medium'}
                aside={isUnread(p, read, user.id) && <span className="rounded-full bg-[#D92D20] px-1.5 text-[10px] font-bold text-white">N</span>}
                chips={
                  <>
                    {p.tags.map((t) => (
                      <TagChip key={t} tag={t} />
                    ))}
                    <span className="te-clip rounded-chip bg-black/5 px-1.5 py-0.5 font-semibold text-ink">{nameOf(p.author_id)}</span>
                    {p.comment_count > 0 && (
                      <span className="inline-flex items-center gap-0.5">
                        <MessageSquare size={12} />
                        {p.comment_count}
                      </span>
                    )}
                  </>
                }
                value={p.created_at.slice(0, 10)}
              />
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

/** one post: body, pin / edit / delete, 수정 이력 (온보딩안내서), comments; opening it marks it read */
export function BoardPostPage() {
  const { id = '' } = useParams()
  const { store } = useStore()
  const user = useUser()
  const navigate = useNavigate()
  const { q, posts, people, read, nameOf } = useBoard()
  const comments = useAsync(() => store.listBoardComments(id), [store, id])
  const edits = useAsync(() => store.listBoardPostEdits(id), [store, id])
  const [comment, setComment] = useState('')
  const [error, setError] = useState<Error | null>(null)
  const [confirm, setConfirm] = useState(false)
  // 공유 (2026-12-07): the post's address to the clipboard; once it is there, a message that fades away
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = window.setTimeout(() => setCopied(false), 2200)
    return () => window.clearTimeout(t)
  }, [copied])
  async function share() {
    const url = `${window.location.origin}/board/${id}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      setError(new Error(`주소를 복사하지 못했습니다. 직접 복사해 주세요: ${url}`))
    }
  }
  const post = posts.find((p) => p.id === id)
  const [marked, setMarked] = useState(false)
  if (post && !marked && isUnread(post, read, user.id)) {
    setMarked(true)
    void store.markBoardRead(post.id).then(boardChanged)
  }
  async function run(f: () => Promise<unknown>) {
    try {
      setError(null)
      await f()
    } catch (e) {
      setError(e as Error)
    }
  }
  if (!q.data) return <Loading />
  if (!post)
    return (
      <Card>
        글을 찾을 수 없습니다. <Link to="/board">게시판으로</Link>
      </Card>
    )
  return (
    <div className="space-y-4">
      <Link to="/board" className="text-sm font-semibold text-primary">
        ← 게시판
      </Link>
      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {post.pinned && <Pin size={15} className="text-[#D92D20]" aria-label="상단 고정" />}
          {post.tags.map((t) => (
            <TagChip key={t} tag={t} />
          ))}
          <h1 className="w-full text-2xl font-extrabold [overflow-wrap:anywhere]" data-testid="post-title">
            {post.title}
          </h1>
          <span className="text-sm text-muted">
            {nameOf(post.author_id)} · {when(post.created_at)}
            {post.updated_at.slice(0, 16) !== post.created_at.slice(0, 16) && ` · 수정 ${when(post.updated_at)}`}
          </span>
          <span className="ml-auto flex gap-1">
            <Button variant="outline" className="!px-2.5 !py-1 text-xs" title="이 글 주소 복사" onClick={() => void share()}>
              <Share2 size={13} /> 공유
            </Button>
            {canPin(user) && (
              <Button variant="outline" className="!px-2.5 !py-1 text-xs" onClick={() => void run(async () => (await store.setBoardPin(post.id, !post.pinned), q.reload(), boardChanged()))}>
                {post.pinned ? <PinOff size={13} /> : <Pin size={13} />} {post.pinned ? '고정 해제' : '상단 고정'}
              </Button>
            )}
            {canEditPost(post, user) && (
              <Link to={`/board/${post.id}/edit`} className={cx('rounded-control px-2.5 py-1 text-xs font-semibold', TONE.edit)}>
                수정
              </Link>
            )}
            {canDeletePost(post, user) && (
              <Button variant="danger" size="sm" onClick={() => setConfirm(true)}>
                <Trash2 size={13} /> 삭제
              </Button>
            )}
          </span>
        </div>
        <ErrorNote error={error} />
        <RichView doc={post.body} />
      </Card>
      {copied &&
        // portal: inside a glass card (backdrop-filter) `fixed` would be relative to the card, not the screen
        createPortal(
          <p role="status" data-testid="share-copied" className="te-flash pointer-events-none fixed left-1/2 top-6 z-50 -translate-x-1/2 rounded-control bg-primary px-4 py-2 text-sm font-semibold text-white shadow-lg">
            클립보드에 저장되었습니다.
          </p>,
          document.body,
        )}
      {canCheckReads(post, user) && <ReadCheckCard post={post} people={withoutTestAccounts(people, user, readPrefs(user.preferences).showTestData)} onSent={q.reload} />}
      {(post.tags.includes(ONBOARDING_TAG) || !!edits.data?.length) && (
        // 온보딩안내서 (0033): everyone edits it; each edit — when, who, what changed, 수정 내용 — newest first
        <Card title={`수정 이력 ${edits.data?.length ?? ''}`}>
          {edits.data && !edits.data.length ? (
            <p className="text-sm text-muted">아직 수정한 사람이 없습니다. 누구나 수정할 수 있고, 수정하면 날짜 · 수정자 · 수정 내용이 여기에 남습니다.</p>
          ) : (
            <ul className="space-y-1.5" aria-label="수정 이력">
              {(edits.data ?? []).map((e) => (
                <ItemCard
                  key={e.id}
                  data-testid="post-edit"
                  title={e.note || '(수정 내용 없음)'}
                  titleHint={e.note}
                  titleClass={e.note ? 'font-medium' : 'font-medium text-muted'}
                  chips={
                    <>
                      <span className="te-clip rounded-chip bg-black/5 px-1.5 py-0.5 font-semibold text-ink">{e.editor_id ? nameOf(e.editor_id) : '(알 수 없음)'}</span>
                      {e.changed.map((c) => (
                        <span key={c} className="rounded-chip bg-success-soft px-1.5 py-0.5 font-semibold text-success">
                          {c}
                        </span>
                      ))}
                    </>
                  }
                  value={when(e.edited_at)}
                />
              ))}
            </ul>
          )}
        </Card>
      )}
      <Card title={`댓글 ${comments.data?.length ?? ''}`}>
        <ul className="mb-3 space-y-2" aria-label="댓글">
          {(comments.data ?? []).map((c) => (
            <li key={c.id} className="rounded-control bg-white/70 px-3 py-2 text-sm" data-testid="comment">
              <div className="mb-0.5 flex items-center gap-2 text-xs text-muted">
                <b className="text-ink">{nameOf(c.author_id)}</b> {when(c.created_at)}
                {canDeleteComment(c, user) && (
                  <button
                    type="button"
                    aria-label="댓글 삭제"
                    className={cx('ml-auto rounded-chip px-1 font-semibold', TONE.dangerText)}
                    onClick={() =>
                      confirmThen({ title: '댓글을 삭제할까요?', message: '되돌릴 수 없습니다.', confirm: '삭제' }, () => run(async () => (await store.deleteBoardComment(c.id), comments.reload(), q.reload())))
                    }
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
            void run(async () => {
              await store.addBoardComment(post.id, comment)
              setComment('')
              comments.reload()
              q.reload()
            })
          }}
        >
          <textarea aria-label="댓글" rows={2} maxLength={2000} className="field min-w-0 flex-1 text-sm" placeholder="댓글을 입력하세요" value={comment} onChange={(e) => setComment(e.target.value)} />
          <Button type="submit" disabled={!comment.trim()}>
            등록
          </Button>
        </form>
      </Card>
      {confirm && (
        <Modal title="글 삭제" onClose={() => setConfirm(false)}>
          <p className="text-sm">
            <strong>{post.title}</strong>을(를) 삭제할까요? 댓글도 함께 지워지고 되돌릴 수 없습니다.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="neutral" onClick={() => setConfirm(false)}>
              취소
            </Button>
            <Button variant="dangerStrong" onClick={() => void run(async () => (await store.deleteBoardPost(post.id), boardChanged(), navigate('/board')))}>
              삭제
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}

/**
 * 공지 읽음 확인 (2026-12-06, 0037), for a 공지사항 post's author, admins and L3s: who has read it (and when) and who
 * has not; 다시 알림 pops it up again, for 7 days, for those who have not read it.
 */
function ReadCheckCard({ post, people, onSent }: { post: BoardPost; people: Profile[]; onSent: () => void }) {
  const { store } = useStore()
  const reads = useAsync(() => store.listBoardPostReads(post.id), [store, post.id])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [sent, setSent] = useState(false)
  const check = reads.data ? readCheck(post, people, reads.data) : null
  const chip = 'te-clip rounded-chip px-1.5 py-0.5 text-xs font-semibold'
  async function renotify() {
    setBusy(true)
    try {
      setError(null)
      await store.renotifyBoardPost(post.id)
      setSent(true)
      onSent()
    } catch (e) {
      setError(e as Error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card
      title="읽음 확인"
      action={
        check && (
          <Button variant="outline" className="!px-2.5 !py-1 text-xs" disabled={busy || !check.unread.length} onClick={() => void renotify()} title="안 읽은 사람이 다음에 앱을 열 때 이 공지가 다시 팝업으로 뜹니다 (7일 동안, 오늘은 그만보기와 상관없이)">
            <BellRing size={13} /> 안 읽은 사람에게 다시 알림
          </Button>
        )
      }
    >
      <div data-testid="read-check">
        <ErrorNote error={reads.error ?? error} />
        {!check ? (
          !reads.error && <Loading />
        ) : (
          <>
            <p className="mb-2 text-sm">
              읽음 <b data-testid="read-count">{check.read.length}</b> / {check.read.length + check.unread.length}명
              {post.renotified_at && <span className="text-muted"> · 다시 알림 {when(post.renotified_at)}</span>}
            </p>
            {sent && (
              <p className="mb-2 rounded-control bg-emerald-50 px-3 py-1.5 text-sm text-emerald-900" role="status">
                안 읽은 {check.unread.length}명에게 다음 접속 때 팝업으로 다시 뜹니다 (7일 동안).
              </p>
            )}
            <div className="mb-1.5 flex flex-wrap items-center gap-1" data-testid="read-unread">
              <span className="mr-1 text-xs font-semibold text-muted">안 읽음 {check.unread.length}</span>
              {check.unread.map((p) => (
                <span key={p.id} className={cx(chip, 'bg-[#FDE2E1] text-[#9A1B14]')} title={p.name} data-testid="unread-person">
                  {p.name}
                </span>
              ))}
              {!check.unread.length && <span className="text-xs text-muted">모두 읽었습니다</span>}
            </div>
            <div className="flex flex-wrap items-center gap-1" data-testid="read-read">
              <span className="mr-1 text-xs font-semibold text-muted">읽음 {check.read.length}</span>
              {check.read.map(({ person, at }) => (
                <span key={person.id} className={cx(chip, 'bg-success-soft text-success')} title={at ? `${person.name} · ${when(at)}` : person.name} data-testid="read-person">
                  {person.name}
                  {at && <span className="ml-1 font-normal opacity-70">{todayLocal(new Date(at)).slice(5).replace('-', '/')}</span>}
                </span>
              ))}
            </div>
          </>
        )}
      </div>
    </Card>
  )
}

/** 글쓰기 / 수정: title, tags (1–3), body */
export function BoardEditPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { q, posts } = useBoard()
  const existing = id ? posts.find((p) => p.id === id) : undefined
  if (id && !q.data) return <Loading />
  if (id && !existing)
    return (
      <Card>
        글을 찾을 수 없습니다. <Link to="/board">게시판으로</Link>
      </Card>
    )
  const tag = params.get('tag')
  return <BoardForm key={id ?? 'new'} post={existing} startTag={(BOARD_TAGS as readonly string[]).includes(tag ?? '') ? (tag as BoardTag) : '일반'} />
}

function BoardForm({ post, startTag }: { post?: BoardPost; startTag: BoardTag }) {
  const { store } = useStore()
  const user = useUser()
  const navigate = useNavigate()
  const initial = useEditableDoc(post?.body ?? { type: 'doc', content: [] })
  const [title, setTitle] = useState(post?.title ?? '')
  const [tags, setTags] = useState<BoardTag[]>(post?.tags ?? [startTag])
  const [editor, setEditor] = useState<Editor | null>(null)
  const [note, setNote] = useState('')
  const noteInput = useRef<HTMLInputElement>(null)
  // 2026-12-07: saving a logged edit with no 수정 내용 asks first (YES saves, NO goes back to the field)
  const [askNote, setAskNote] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (post && !canEditPost(post, user)) return <Card>내 글(관리자는 모든 글, 온보딩안내서는 누구나)만 고칠 수 있습니다.</Card>
  // someone else's 온보딩안내서 post stays one; editing one (or turning a post into one) keeps a 수정 이력
  const tagLocked = (t: BoardTag) => !!post && t === ONBOARDING_TAG && keepsOnboardingTag(post, user)
  const logged = !!post && keepsEditHistory(post.tags, tags)
  async function save(withoutNote = false) {
    if (!editor) return
    const body = sanitizeDoc(editor.getJSON())
    const body_text = docText(body)
    const problem = postProblem({ title, tags, text: body_text })
    if (problem) return setError(problem)
    if (logged && !note.trim() && !withoutNote) return setAskNote(true)
    setAskNote(false)
    setBusy(true)
    try {
      const saved = await store.saveBoardPost({ id: post?.id, title, body, body_text, tags, note: logged ? note : undefined })
      boardChanged()
      navigate(`/board/${saved}`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div>
      <PageTitle>{post ? '글 수정' : '글쓰기'}</PageTitle>
      <Card>
        <div className="space-y-3">
          <input aria-label="제목" className="field w-full text-lg font-semibold" maxLength={200} placeholder="제목" value={title} onChange={(e) => setTitle(e.target.value)} />
          <div role="group" aria-label="태그" className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-xs font-semibold text-muted">태그</span>
            {BOARD_TAGS.map((t) => (
              <label key={t} className="inline-flex items-center gap-1" title={tagLocked(t) ? '다른 사람의 온보딩안내서 글은 이 태그를 뺄 수 없습니다' : undefined}>
                <input type="checkbox" checked={tags.includes(t)} disabled={tagLocked(t)} onChange={(e) => setTags((x) => (e.target.checked ? [...x, t] : x.filter((y) => y !== t)))} />
                <TagChip tag={t} />
              </label>
            ))}
          </div>
          {logged && (
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-semibold text-muted">수정 내용 (선택) · 날짜 · 수정자와 함께 수정 이력에 남습니다</span>
              <input ref={noteInput} aria-label="수정 내용" className="field w-full" maxLength={EDIT_NOTE_MAX} placeholder="예: 노트북 받는 곳 추가" value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          )}
          {initial ? <RichEditor initial={initial} onReady={setEditor} /> : <Loading />}
          {error && (
            <p role="alert" className="text-sm text-[#9a3a0e]">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="neutral" onClick={() => navigate(post ? `/board/${post.id}` : '/board')}>
              취소
            </Button>
            <Button onClick={() => void save()} disabled={busy || !editor}>
              {busy ? '저장 중…' : '저장'}
            </Button>
          </div>
        </div>
      </Card>
      {askNote && (
        <Modal title="수정 내용 없음" onClose={() => setAskNote(false)}>
          <p className="text-sm">수정 내용을 기록하지 않고 수정하시겠습니까?</p>
          <p className="mt-1 text-xs text-muted">NO를 누르면 수정 내용 칸으로 돌아갑니다.</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => void save(true)}>YES</Button>
            <Button variant="neutral" onClick={() => (setAskNote(false), noteInput.current?.focus())}>
              NO
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
