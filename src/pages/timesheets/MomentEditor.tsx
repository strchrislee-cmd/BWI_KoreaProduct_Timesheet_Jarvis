import { ImagePlus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, ErrorNote, Field, Modal, cx } from '../../components/ui'
import { useStore } from '../../data/StoreContext'
import { MOMENT_IMAGE, MOMENT_LIMITS, linkQueryAt, momentProblem, parseTags, type GalaxyStar, type TaskMoment } from '../../domain/galaxy'
import { shrinkImage } from '../../lib/imageShrink'
import { PhotoMarkup } from './PhotoMarkup'

/** a picture of the moment: saved (path) or pasted now (blob, uploaded when the moment is saved) */
type Pic = { path?: string; blob?: Blob; ext?: 'webp' | 'jpg'; url: string; note?: string }

/**
 * 모멘트 쓰기 (2026-12-13): a title, the text ([[ opens the Task IDs of this project), pictures by Ctrl+V (shrunk to
 * 720p WebP before they are kept) and the writer's tags. Pasted pictures are uploaded only when the moment is saved.
 * Each pasted picture opens 사진 편집 first (2026-12-14: arrows, shapes, text, time stamp), one after another.
 * 사진 추가 picks pictures from the device too (on a phone: the camera or the photo library), then the same 사진 편집.
 * From a Work log row (M, 0046) it keeps the row's Content: the rows with the same Content show it as M1 · M2.
 */
export function MomentEditor({
  star,
  cardId,
  content,
  moment,
  imageUrls,
  stars,
  knownTags,
  onClose,
  onSaved,
}: {
  star: Pick<GalaxyStar, 'taskId' | 'name'>
  cardId: string
  /** a new moment from a Work log row: the row's Content (업무내용) */
  content?: string
  moment?: TaskMoment
  imageUrls: Record<string, string>
  stars: Pick<GalaxyStar, 'key' | 'taskId' | 'name'>[]
  knownTags: string[]
  onClose: () => void
  onSaved: () => void
}) {
  const { store } = useStore()
  const [title, setTitle] = useState(moment?.title ?? '')
  const [body, setBody] = useState(moment?.body ?? '')
  const [tagText, setTagText] = useState(moment?.tags.map((t) => `#${t}`).join(' ') ?? '')
  const [pics, setPics] = useState<Pic[]>(() => (moment?.images ?? []).map((path) => ({ path, url: imageUrls[path] ?? '' })))
  const [caret, setCaret] = useState(0)
  const [pick, setPick] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** pasted pictures (already shrunk) waiting for 사진 편집, first one open */
  const [toEdit, setToEdit] = useState<{ url: string }[]>([])
  const area = useRef<HTMLTextAreaElement>(null)
  const filePick = useRef<HTMLInputElement>(null)
  const nextCaret = useRef<number | null>(null)
  const tags = parseTags(tagText)

  // the object URLs of pasted pictures are let go when the editor closes
  const made = useRef<string[]>([])
  useEffect(() => () => made.current.forEach((u) => URL.revokeObjectURL(u)), [])
  useEffect(() => {
    if (nextCaret.current === null || !area.current) return
    area.current.setSelectionRange(nextCaret.current, nextCaret.current)
    area.current.focus()
    nextCaret.current = null
  }, [body])

  const query = linkQueryAt(body, caret)
  const q = query?.query.trim().toLowerCase() ?? ''
  const matches = query ? stars.filter((s) => s.taskId && `${s.taskId} ${s.name}`.toLowerCase().includes(q)).slice(0, 6) : []

  function insertLink(s: Pick<GalaxyStar, 'taskId' | 'name'>) {
    if (!query) return
    const text = `[[${s.taskId} ${s.name}]]`
    nextCaret.current = query.start + text.length
    setCaret(query.start + text.length)
    setBody(body.slice(0, query.start) + text + body.slice(caret))
    setPick(0)
  }

  // the demo keeps pictures in this browser: smaller there
  const demo = store.mode !== 'supabase'
  const quality = demo ? 0.6 : MOMENT_IMAGE.quality
  const objectUrl = (blob: Blob) => {
    const url = URL.createObjectURL(blob)
    made.current.push(url)
    return url
  }

  async function addPictures(files: File[]) {
    setError(null)
    const room = MOMENT_LIMITS.images - pics.length - toEdit.length
    if (files.length > room) setError(`사진은 ${MOMENT_LIMITS.images}장까지입니다.`)
    for (const f of files.slice(0, Math.max(0, room))) {
      try {
        const { blob } = await shrinkImage(f, demo ? 960 : MOMENT_IMAGE.long, quality, demo ? 540 : MOMENT_IMAGE.short)
        setToEdit((q) => [...q, { url: objectUrl(blob) }])
      } catch (e) {
        setError((e as Error).message)
      }
    }
  }

  /** 사진 편집 → 사진 넣기: the picture with its marks joins the moment */
  async function keepEdited(blob: Blob, ext: 'webp' | 'jpg') {
    setToEdit((q) => q.slice(1))
    try {
      const bmp = await createImageBitmap(blob)
      const note = `${bmp.width}×${bmp.height} · ${ext === 'webp' ? 'WebP' : 'JPEG'} · ${Math.round(blob.size / 1024)}KB`
      bmp.close()
      setPics((p) => [...p, { blob, ext, url: objectUrl(blob), note }])
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function save() {
    const problem = momentProblem({ title, body, images: pics.map((p) => p.path ?? p.url), tags })
    if (problem) return setError(problem)
    setBusy(true)
    setError(null)
    try {
      const images: string[] = []
      for (const p of pics) images.push(p.path ?? (await store.uploadMomentImage(p.blob!, p.ext!)))
      await store.saveMoment(cardId, { title, body, images, tags, content }, moment?.id)
      onSaved()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal title={moment ? '모멘트 고치기' : '모멘트 쓰기'} onClose={onClose} wide>
      <p className="mb-3 text-sm text-muted">
        <span className="font-mono font-semibold text-ink">{star.taskId}</span> {star.name} · 결정 · 측정 · 문제처럼 그 순간을 남깁니다. 원문 그대로 프로젝트 위키의 모멘트에 들어갑니다.
      </p>
      {(content ?? moment?.content) && (
        <p className="mb-3 rounded-control bg-black/[0.04] px-3 py-1.5 text-sm" data-testid="moment-content">
          <span className="text-muted">업무내용</span> {content ?? moment?.content}
        </p>
      )}
      <div className="space-y-3">
        <Field label="제목">
          <input
            className="w-full rounded-control border border-black/10 bg-white px-3 py-2"
            value={title}
            maxLength={MOMENT_LIMITS.title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="예: RC 필터 값 변경"
            autoFocus
          />
        </Field>
        <div className="relative">
          <Field label="내용" hint={<>[[ 를 쓰면 이 프로젝트의 Task ID를 고릅니다 · 사진은 Ctrl+V로 붙여 넣거나 사진 추가로 고르면 720p로 줄여 저장합니다 · {body.length}/{MOMENT_LIMITS.body}</>}>
            <textarea
              ref={area}
              aria-label="모멘트 내용"
              className="min-h-[140px] w-full rounded-control border border-black/10 bg-white px-3 py-2"
              value={body}
              maxLength={MOMENT_LIMITS.body}
              onChange={(e) => {
                setBody(e.target.value)
                setCaret(e.target.selectionStart)
                setPick(0)
              }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
              onKeyDown={(e) => {
                if (!matches.length) return
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault()
                  setPick((i) => (i + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length)
                } else if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault()
                  insertLink(matches[Math.min(pick, matches.length - 1)])
                }
              }}
              onPaste={(e) => {
                const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'))
                if (!files.length) return
                e.preventDefault()
                void addPictures(files)
              }}
            />
          </Field>
          {matches.length > 0 && (
            <ul role="listbox" aria-label="Task ID 고르기" className="absolute left-3 right-3 top-[calc(100%-1.75rem)] z-10 max-h-60 overflow-auto rounded-menu border border-black/10 bg-white p-1 shadow-lg">
              {matches.map((s, i) => (
                <li key={s.key} role="option" aria-selected={i === pick}>
                  <button
                    type="button"
                    className={cx('flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm', i === pick ? 'bg-sage-light' : 'hover:bg-black/5')}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertLink(s)}
                  >
                    <span className="font-mono font-semibold text-primary">{s.taskId}</span>
                    <span className="truncate">{s.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {pics.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="사진">
            {pics.map((p, i) => (
              <li key={p.path ?? p.url} className="relative">
                {p.url ? <img src={p.url} alt={`사진 ${i + 1}`} className="h-24 w-auto rounded-control border border-black/10 object-cover" /> : <div className="flex h-24 w-32 items-center justify-center rounded-control bg-black/5 text-xs text-muted">사진</div>}
                <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 text-[10px] text-white">{p.note ?? '저장됨'}</span>
                <button
                  type="button"
                  aria-label={`사진 ${i + 1} 빼기`}
                  className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white hover:bg-black/80"
                  onClick={() => setPics((all) => all.filter((x) => x !== p))}
                >
                  <X size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-2 rounded-control border border-dashed border-black/15 px-3 py-2 text-xs text-muted">
          <Button size="sm" variant="neutral" onClick={() => filePick.current?.click()} disabled={pics.length + toEdit.length >= MOMENT_LIMITS.images}>
            <ImagePlus size={14} /> 사진 추가
          </Button>
          <input
            ref={filePick}
            type="file"
            accept="image/*"
            multiple
            hidden
            aria-label="모멘트 사진 고르기"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])].filter((f) => f.type.startsWith('image/'))
              e.target.value = ''
              if (files.length) void addPictures(files)
            }}
          />
          <span className="min-w-0 flex-1">4장까지, 한 장 약 100KB · 휴대폰은 카메라나 앨범에서, PC는 내용 칸에 Ctrl+V도 됩니다. 넣으면 사진 편집(화살표 · 도형 · 글자 · 타임스탬프)이 먼저 열립니다.</span>
        </div>
        <Field label="내 태그" hint="띄어쓰기나 쉼표로 나눕니다. AI 태그는 다음 단계의 밤 작업이 글만 읽고 붙이며, 쓴 사람과 관리자가 지울 수 있습니다.">
          <input
            aria-label="내 태그"
            className="w-full rounded-control border border-black/10 bg-white px-3 py-2"
            value={tagText}
            onChange={(e) => setTagText(e.target.value)}
            placeholder="#결정 #측정"
          />
        </Field>
        <div className="flex flex-wrap items-center gap-1.5">
          {tags.map((t) => (
            <span key={t} className="rounded-chip bg-[#E8F0FF] px-2 py-0.5 text-xs font-semibold text-[#1F5BE6]">
              #{t}
            </span>
          ))}
          {knownTags
            .filter((t) => !tags.includes(t))
            .slice(0, 8)
            .map((t) => (
              <button key={t} type="button" className="rounded-chip border border-dashed border-black/15 px-2 py-0.5 text-xs text-muted hover:bg-black/5" onClick={() => setTagText(`${tagText.trim()} #${t}`.trim())}>
                + #{t}
              </button>
            ))}
        </div>
        <ErrorNote error={error} />
        <div className="flex justify-end gap-2">
          <Button variant="neutral" onClick={onClose}>
            취소
          </Button>
          <Button onClick={() => void save()} disabled={busy}>
            {busy ? '저장 중…' : '저장'}
          </Button>
        </div>
      </div>
      {toEdit[0] && <PhotoMarkup key={toEdit[0].url} src={toEdit[0].url} quality={quality} onDone={({ blob, ext }) => void keepEdited(blob, ext)} onCancel={() => setToEdit((q) => q.slice(1))} />}
    </Modal>
  )
}
