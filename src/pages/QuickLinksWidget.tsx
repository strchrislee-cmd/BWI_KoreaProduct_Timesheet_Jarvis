import { Check, Copy, ExternalLink, FolderInput, Link2, Lock, MoreHorizontal, Plus, Trash2, Users, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { confirmThen } from '../components/confirm'
import { Button, ErrorNote, ItemCard, Modal, TONE, cx } from '../components/ui'
import { useStore, useUser } from '../data/StoreContext'
import {
  QUICK_DESC_MAX,
  QUICK_NOTE_MAX,
  QUICK_TITLE_MAX,
  canDeleteQuickNote,
  canEditQuickLink,
  canShareQuickLink,
  linkHost,
  parseQuickLine,
  quickLinkProblem,
  splitQuickLinks,
  type QuickLink,
} from '../domain/quickLinks'
import type { GroupProject, Profile } from '../domain/types'
import { useAsync } from '../lib/hooks'
import { newsChanged } from './NewsWidget'

/** 2026-11-30 14:05 (local time) */
const when = (iso: string) => {
  const d = new Date(iso)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}

/**
 * Home 퀵링크 (2026-11-30): my links and my team's links (same Org Chart team) as cards. One line adds a
 * link ("이름 주소 설명", or just the address); 허브에서 copies a project hub link; … on a card opens its
 * details — change it (maker; admins a team link too), its history (made on …, then dated memos), delete.
 */
export function QuickLinksWidget({ projects, profiles }: { projects: GroupProject[]; profiles: Profile[] }) {
  const { store } = useStore()
  const user = useUser()
  const [tab, setTab] = useState<'mine' | 'team'>('mine')
  const [line, setLine] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [hub, setHub] = useState(false)
  const q = useAsync(() => store.listQuickLinks(), [store])
  const myTeam = (user.team ?? '').trim()
  const { mine, team } = splitQuickLinks(q.data ?? [], user)
  const list = tab === 'mine' ? mine : team
  const open = (q.data ?? []).find((l) => l.id === openId) ?? null
  const canAdd = tab === 'mine' || !!myTeam

  async function add() {
    const parsed = parseQuickLine(line)
    if ('error' in parsed) return setError(parsed.error)
    setError(null)
    try {
      await store.addQuickLink({ ...parsed, team: tab === 'team' ? myTeam : null })
      setLine('')
      q.reload()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const tabBtn = (id: 'mine' | 'team', label: string, n: number) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      className={cx('rounded-chip px-2.5 py-0.5 text-xs font-semibold', tab === id ? 'bg-primary text-white' : 'bg-black/5 text-muted hover:bg-black/10')}
      onClick={() => {
        setTab(id)
        setError(null)
      }}
    >
      {label} <span className="opacity-70">{n}</span>
    </button>
  )

  return (
    <div className="flex flex-col gap-2" data-testid="quicklinks">
      <div role="tablist" aria-label="퀵링크" className="flex flex-wrap items-center gap-1">
        {tabBtn('mine', '내 링크', mine.length)}
        {tabBtn('team', myTeam ? `팀 링크 · ${myTeam}` : '팀 링크', team.length)}
      </div>
      {canAdd ? (
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <input
            aria-label="New quick link"
            className="field min-w-0 flex-1 !py-1 text-sm"
            placeholder="주소 붙여넣기 · 또는 ‘이름 주소 설명’"
            value={line}
            onChange={(e) => setLine(e.target.value)}
          />
          <Button type="submit" aria-label="Add quick link" title={tab === 'team' ? `${myTeam} 팀 링크로 추가` : '내 링크로 추가'} className="!px-2 !py-1" disabled={!line.trim()}>
            <Plus size={15} />
          </Button>
          <Button type="button" variant="outline" className="whitespace-nowrap !px-2 !py-1 text-xs" title="프로젝트 허브에 추가한 링크를 가져옵니다" onClick={() => setHub(true)}>
            <FolderInput size={14} /> 허브에서
          </Button>
        </form>
      ) : (
        <p className="rounded-control bg-black/[0.04] px-3 py-2 text-xs text-muted">Org Chart에서 내 팀이 정해지면 같은 팀과 링크를 함께 씁니다 (팀은 관리자가 Org Chart에서 정합니다).</p>
      )}
      {error && (
        <p role="alert" className="text-xs text-[#9a3a0e]">
          {error}
        </p>
      )}
      <ErrorNote error={q.error} />
      <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(190px,1fr))]">
        {list.map((l) => (
          <div
            key={l.id}
            data-testid="quick-card"
            data-title={l.title}
            className="te-item relative min-w-0 rounded-[14px] border border-white/80 bg-[linear-gradient(135deg,#fff3ea_0%,#fdeef4_100%)] shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition hover:shadow-md"
          >
            <a href={l.url} target="_blank" rel="noopener noreferrer" className="block px-3 py-2.5 pr-8" title={l.url}>
              <span className="flex min-w-0 items-center gap-1.5 text-[15px] font-bold leading-snug text-ink">
                <Link2 size={14} className="shrink-0 text-primary" />
                <span className="truncate">{l.title}</span>
              </span>
              <span className="mt-0.5 block truncate text-xs text-muted">{l.description || linkHost(l.url)}</span>
            </a>
            <button type="button" aria-label={`More ${l.title}`} title="링크 상세 · 수정 · 히스토리" className="absolute right-1.5 top-1.5 rounded-control p-1 text-muted hover:bg-black/5" onClick={() => setOpenId(l.id)}>
              <MoreHorizontal size={16} />
            </button>
          </div>
        ))}
        {!list.length && canAdd && <p className="text-sm text-muted">아직 링크가 없습니다 · 위 칸에 주소를 붙여 넣으세요</p>}
      </div>
      {open && <QuickLinkDetail link={open} profiles={profiles} onClose={() => setOpenId(null)} onChanged={q.reload} />}
      {hub && (
        <HubImport
          projects={projects}
          imported={new Set(list.flatMap((l) => (l.source_link_id ? [l.source_link_id] : [])))}
          target={tab === 'team' ? `${myTeam} 팀 링크` : '내 링크'}
          onImport={async (link, projectName) => {
            await store.addQuickLink({
              title: (link.title.trim() || linkHost(link.url)).slice(0, QUICK_TITLE_MAX),
              description: projectName.slice(0, QUICK_DESC_MAX),
              url: link.url,
              team: tab === 'team' ? myTeam : null,
              source_link_id: link.id,
            })
            q.reload()
          }}
          onClose={() => setHub(false)}
        />
      )}
    </div>
  )
}

/** … on a card: change the link, its history (made on …, then dated memos), delete. */
function QuickLinkDetail({ link, profiles, onClose, onChanged }: { link: QuickLink; profiles: Profile[]; onClose: () => void; onChanged: () => void }) {
  const { store } = useStore()
  const user = useUser()
  const canEdit = canEditQuickLink(link, user)
  const [form, setForm] = useState({ title: link.title, description: link.description, url: link.url })
  const [memo, setMemo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const notes = useAsync(() => store.listQuickLinkNotes(link.id), [store, link.id])
  const nameOf = (id: string | null) => profiles.find((p) => p.id === id)?.name ?? (id === user.id ? user.name : '알 수 없음')
  const changed = form.title !== link.title || form.description !== link.description || form.url !== link.url
  // 주소 복사 (2026-12-07): the saved address to the clipboard; the button says 복사됨 for a moment
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const t = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(t)
  }, [copied])
  async function copyUrl() {
    setError(null)
    try {
      await navigator.clipboard.writeText(link.url)
      setCopied(true)
    } catch {
      setError(`주소를 복사하지 못했습니다. 직접 복사해 주세요: ${link.url}`)
    }
  }

  const run = async (fn: () => Promise<void>) => {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Modal title="링크 상세" onClose={onClose}>
      <div className="space-y-3" data-testid="quick-detail">
        {canEdit ? (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              const problem = quickLinkProblem(form)
              if (problem) return setError(problem)
              void run(async () => {
                await store.updateQuickLink(link.id, form)
                setSaved(true)
                onChanged()
              })
            }}
          >
            <label className="block text-xs font-semibold text-muted">
              이름
              <input aria-label="Link name" className="field mt-0.5 !py-1.5 text-sm" maxLength={QUICK_TITLE_MAX} value={form.title} onChange={(e) => (setForm({ ...form, title: e.target.value }), setSaved(false))} />
            </label>
            <label className="block text-xs font-semibold text-muted">
              설명 (카드에 작은 글씨로)
              <input aria-label="Link description" className="field mt-0.5 !py-1.5 text-sm" maxLength={QUICK_DESC_MAX} value={form.description} onChange={(e) => (setForm({ ...form, description: e.target.value }), setSaved(false))} />
            </label>
            <label className="block text-xs font-semibold text-muted">
              주소
              <input aria-label="Link address" className="field mt-0.5 !py-1.5 font-mono text-xs" value={form.url} onChange={(e) => (setForm({ ...form, url: e.target.value }), setSaved(false))} />
            </label>
            <div className="flex items-center justify-end gap-2">
              {saved && !changed && <span className="text-xs font-semibold text-primary">저장됨</span>}
              <Button type="submit" className="!px-3 !py-1.5 text-sm" disabled={!changed}>
                저장
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-1">
            <p className="text-lg font-bold">{link.title}</p>
            {link.description && <p className="text-sm text-muted">{link.description}</p>}
            <p className="break-all font-mono text-xs text-muted">{link.url}</p>
            <p className="flex items-center gap-1 text-xs text-muted">
              <Lock size={12} /> {nameOf(link.user_id)}님이 만든 팀 링크 · 만든 사람과 관리자가 고칩니다. 메모는 누구나 남길 수 있습니다.
            </p>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <a href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
              <ExternalLink size={14} /> 링크 열기
            </a>
            <Button type="button" variant="outline" className="!px-2.5 !py-1 text-xs" title={link.url} onClick={() => void copyUrl()}>
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? '복사됨' : '주소 복사'}
            </Button>
            <span role="status" className="sr-only">
              {copied ? '주소를 클립보드에 복사했습니다' : ''}
            </span>
          </div>
          {canShareQuickLink(link, user) ? (
            <Button
              type="button"
              variant="outline"
              className="!px-2.5 !py-1 text-xs"
              title="같은 팀 모두에게 보이게 하고, 새로운 소식 · 팀공지에 올립니다"
              onClick={() =>
                confirmThen(
                  {
                    title: `${(user.team ?? '').trim()} 팀 링크로 바꿀까요?`,
                    message: `‘${link.title}’ 링크가 같은 팀 모두에게 보이고, 새로운 소식 · 팀공지에 올라갑니다.`,
                    confirm: '팀 링크로 전환',
                    tone: 'primary',
                  },
                  () =>
                    run(async () => {
                      await store.shareQuickLink(link.id)
                      onChanged()
                      notes.reload()
                      newsChanged()
                    }),
                )
              }
            >
              <Users size={13} /> 팀 링크로 전환
            </Button>
          ) : (
            link.team === null &&
            link.user_id === user.id && <span className="text-[11px] text-muted">팀 링크로 전환하려면 조직도에 팀이 있어야 합니다</span>
          )}
        </div>

        <section className="rounded-control bg-white/60 p-3" data-testid="quick-history">
          <h3 className="mb-2 text-sm font-bold">히스토리</h3>
          <ol className="space-y-1.5 text-sm">
            <li className="flex gap-2" data-testid="quick-history-item">
              <span className="shrink-0 font-mono text-xs text-muted">{when(link.created_at)}</span>
              <span>
                만듦 · {nameOf(link.user_id)}
                {link.team && <span className="text-muted"> · {link.team} 팀 링크</span>}
                {link.source_link_id && <span className="text-muted"> · 프로젝트 허브에서 가져옴</span>}
              </span>
            </li>
            {(notes.data ?? []).map((n) => (
              <li key={n.id} className="flex gap-2" data-testid="quick-history-item">
                <span className="shrink-0 font-mono text-xs text-muted">{when(n.created_at)}</span>
                <span className="min-w-0 flex-1 break-words">
                  <span className="text-muted">{nameOf(n.user_id)}:</span> {n.body}
                </span>
                {canDeleteQuickNote(n, link, user) && (
                  <button
                    type="button"
                    aria-label="Remove memo"
                    title="메모 지우기"
                    className={cx('shrink-0 rounded-chip p-0.5', TONE.dangerText)}
                    onClick={() => confirmThen({ title: '메모를 지울까요?', message: n.body, confirm: '지우기' }, () => run(async () => (await store.deleteQuickLinkNote(n.id), notes.reload())))}
                  >
                    <X size={13} />
                  </button>
                )}
              </li>
            ))}
          </ol>
          <form
            className="mt-2 flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault()
              if (!memo.trim()) return
              void run(async () => {
                await store.addQuickLinkNote(link.id, memo)
                setMemo('')
                notes.reload()
              })
            }}
          >
            <input aria-label="New memo" className="field min-w-0 flex-1 !py-1 text-sm" placeholder="메모 추가 (예: 폴더 구조가 바뀜)" maxLength={QUICK_NOTE_MAX} value={memo} onChange={(e) => setMemo(e.target.value)} />
            <Button type="submit" variant="outline" className="!px-2.5 !py-1 text-xs" disabled={!memo.trim()}>
              추가
            </Button>
          </form>
        </section>

        {error && (
          <p role="alert" className="text-xs text-[#9a3a0e]">
            {error}
          </p>
        )}
        <div className="flex justify-between gap-2">
          {canEdit ? (
            <Button
              variant="danger"
              className="!px-2.5 !py-1.5"
              onClick={() =>
                confirmThen({ title: `‘${link.title}’ 링크를 지울까요?`, message: '히스토리 메모도 함께 지워집니다.', confirm: '삭제' }, () =>
                  run(async () => {
                    await store.deleteQuickLink(link.id)
                    onChanged()
                    onClose()
                  }),
                )
              }
            >
              <Trash2 size={14} /> 삭제
            </Button>
          ) : (
            <span />
          )}
          <Button variant="neutral" className="!px-3 !py-1.5" onClick={onClose}>
            닫기
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/** 허브에서: the links added on project pages (the projects you can read); copied as a quick link. */
function HubImport({
  projects,
  imported,
  target,
  onImport,
  onClose,
}: {
  projects: GroupProject[]
  imported: Set<string>
  target: string
  onImport: (link: { id: string; title: string; url: string }, projectName: string) => Promise<void>
  onClose: () => void
}) {
  const { store } = useStore()
  const links = useAsync(() => store.listProjectLinks(), [store])
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<Set<string>>(new Set())
  const nameOf = new Map(projects.map((p) => [p.id, p.name]))
  const rows = (links.data ?? []).filter((l) => nameOf.has(l.project_id)).sort((a, b) => nameOf.get(a.project_id)!.localeCompare(nameOf.get(b.project_id)!) || a.created_at.localeCompare(b.created_at))
  return (
    <Modal title="프로젝트 허브에서 가져오기" onClose={onClose}>
      <p className="mb-2 text-xs text-muted">프로젝트 페이지에 추가한 링크를 {target}로 복사합니다. 가져온 뒤 고쳐도 허브의 링크는 그대로입니다.</p>
      <ErrorNote error={links.error ?? error} />
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{links.data ? '프로젝트 허브에 추가한 링크가 없습니다.' : '불러오는 중…'}</p>
      ) : (
        <ul className="max-h-[50vh] space-y-1 overflow-auto" data-testid="hub-links">
          {rows.map((l) => {
            const has = imported.has(l.id) || done.has(l.id)
            return (
              // one hub link as an item card (2026-12-03): title · 가져오기; the project as a chip
              <ItemCard
                key={l.id}
                data-testid="hub-link"
                title={l.title.trim() || linkHost(l.url)}
                titleHint={l.url}
                aside={
                  <Button
                    variant={has ? 'ghost' : 'outline'}
                    className="whitespace-nowrap !px-2.5 !py-1 text-xs"
                    disabled={has}
                    onClick={() => {
                      setError(null)
                      onImport(l, nameOf.get(l.project_id) ?? '').then(
                        () => setDone((d) => new Set(d).add(l.id)),
                        (e: Error) => setError(e.message),
                      )
                    }}
                  >
                    {has ? '가져옴' : '가져오기'}
                  </Button>
                }
                chips={<span className="te-clip rounded-chip bg-black/5 px-1.5 py-0.5 font-semibold text-ink">{nameOf.get(l.project_id)}</span>}
              />
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
