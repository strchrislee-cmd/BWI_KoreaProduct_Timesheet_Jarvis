import { Circle, MoveUpRight, Square, Triangle, Type, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { Button, Modal, cx } from '../../components/ui'
import { arrowHead, bigEnough, markBox, markSizes, stampText, trianglePoints, type Mark, type MarkTool } from '../../domain/photoMarkup'
import { canvasBlob } from '../../lib/imageShrink'

const RED = '#FF3B30'
const TOOLS: { tool: MarkTool; label: string; icon: ReactNode }[] = [
  { tool: 'arrow', label: '화살표', icon: <MoveUpRight size={16} /> },
  { tool: 'rect', label: '네모', icon: <Square size={16} /> },
  { tool: 'triangle', label: '세모', icon: <Triangle size={16} /> },
  { tool: 'circle', label: '동그라미', icon: <Circle size={16} /> },
  { tool: 'text', label: '글자', icon: <Type size={16} /> },
]

/**
 * 사진 편집 (2026-12-14): opens as soon as a picture is pasted into a moment. Drag to draw an arrow, box, triangle or
 * circle (점선 makes the next ones dashed), click with 글자 to write; 되돌리기 (Ctrl+Z) takes back the last mark. The
 * time stamp (the time the picture was pasted) sits bottom right and can be turned off. 사진 넣기 keeps the picture
 * with its marks; 취소 leaves it out.
 */
export function PhotoMarkup({
  src,
  quality,
  stampOn = true,
  onDone,
  onCancel,
}: {
  src: string
  quality: number
  /** the time stamp starts on (off when a saved picture is edited again: it may have one already) */
  stampOn?: boolean
  onDone: (pic: { blob: Blob; ext: 'webp' | 'jpg' }) => void
  onCancel: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [tool, setTool] = useState<MarkTool>('arrow')
  const [dashed, setDashed] = useState(false)
  const [stamp, setStamp] = useState(stampOn)
  const [stampAt] = useState(() => stampText(new Date()))
  const [marks, setMarks] = useState<Mark[]>([])
  const [draft, setDraft] = useState<Mark | null>(null)
  /** where 글자 was clicked: on the picture (px) and on the screen (css px inside the frame) */
  const [typing, setTyping] = useState<{ x: number; y: number; left: number; top: number; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const el = new Image()
    el.onload = () => setImg(el)
    el.onerror = () => setError('사진을 읽지 못했습니다.')
    el.src = src
  }, [src])

  useEffect(() => {
    const c = canvas.current
    if (!c || !img) return
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    draw(c, img, draft ? [...marks, draft] : marks, stamp ? stampAt : null)
  }, [img, marks, draft, stamp, stampAt])

  // Ctrl+Z / ⌘Z takes back the last mark (not while writing text)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) {
        e.preventDefault()
        setMarks((m) => m.slice(0, -1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [typing])

  /** a pointer's place on the picture (px of the picture, not of the screen) */
  function at(e: ReactPointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const c = e.currentTarget
    return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height, left: e.clientX - r.left, top: e.clientY - r.top }
  }

  /** the text being written, as a mark (none when it is empty) */
  const typed = (): Mark[] => (typing?.text.trim() ? [{ kind: 'text', x: typing.x, y: typing.y, text: typing.text.trim() }] : [])
  function commitText() {
    const t = typed()
    if (t.length) setMarks((m) => [...m, ...t])
    setTyping(null)
  }

  async function save() {
    const c = canvas.current
    if (!c || !img) return
    setBusy(true)
    try {
      draw(c, img, [...marks, ...typed()], stamp ? stampAt : null)
      onDone(await canvasBlob(c, quality))
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const btn = (on: boolean) => cx('flex items-center gap-1 rounded-control border px-2.5 py-1 text-sm font-semibold', on ? 'border-primary bg-primary text-white' : 'border-black/10 bg-white hover:bg-black/5')
  return (
    <Modal title="사진 편집" onClose={onCancel} wide>
      <div className="space-y-3" data-testid="photo-markup">
        <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="그리기 도구">
          {TOOLS.map((t) => (
            <button key={t.tool} type="button" aria-pressed={tool === t.tool} className={btn(tool === t.tool)} onClick={() => (commitText(), setTool(t.tool))}>
              {t.icon} {t.label}
            </button>
          ))}
          <span className="mx-1 h-6 w-px bg-black/10" aria-hidden="true" />
          <button type="button" aria-pressed={dashed} className={btn(dashed)} onClick={() => setDashed(!dashed)} title="다음에 그리는 도형을 점선으로">
            <svg width="18" height="10" aria-hidden="true">
              <line x1="1" y1="5" x2="17" y2="5" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" />
            </svg>
            점선
          </button>
          <label className="flex items-center gap-1.5 rounded-control border border-black/10 bg-white px-2.5 py-1 text-sm font-semibold">
            <input type="checkbox" checked={stamp} onChange={(e) => setStamp(e.target.checked)} />
            타임스탬프
          </label>
          <button type="button" className={btn(false)} disabled={!marks.length} onClick={() => setMarks((m) => m.slice(0, -1))} title="마지막 표시 지우기 (Ctrl+Z)">
            <Undo2 size={16} /> 되돌리기
          </button>
        </div>
        <div className="relative mx-auto w-fit max-w-full">
          <canvas
            ref={canvas}
            aria-label="편집할 사진"
            className={cx('block max-h-[60vh] max-w-full touch-none rounded-control border border-black/10', tool === 'text' ? 'cursor-text' : 'cursor-crosshair')}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              const p = at(e)
              if (tool === 'text') {
                // keep the focus for the text box that opens here (a click on the picture would take it away)
                e.preventDefault()
                commitText()
                setTyping({ x: p.x, y: p.y, left: p.left, top: p.top, text: '' })
                return
              }
              e.currentTarget.setPointerCapture(e.pointerId)
              setDraft({ kind: tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y, dashed })
            }}
            onPointerMove={(e) => {
              if (!draft || draft.kind === 'text') return
              const p = at(e)
              setDraft({ ...draft, x2: p.x, y2: p.y })
            }}
            onPointerUp={() => {
              if (draft && draft.kind !== 'text' && bigEnough(draft)) setMarks((m) => [...m, draft])
              setDraft(null)
            }}
          />
          {typing && (
            <input
              key={`${typing.left},${typing.top}`}
              autoFocus
              aria-label="사진에 넣을 글자"
              className="absolute min-w-[8rem] rounded border border-[#FF3B30] bg-white/90 px-1 py-0.5 text-sm font-bold text-[#FF3B30] outline-none"
              style={{ left: typing.left, top: typing.top, transform: 'translateY(-50%)' }}
              value={typing.text}
              placeholder="글자 입력 후 Enter"
              onChange={(e) => setTyping({ ...typing, text: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitText()
                else if (e.key === 'Escape') {
                  e.stopPropagation()
                  setTyping(null)
                }
              }}
            />
          )}
        </div>
        <p className="text-xs text-muted">
          끌어서 그리고, 글자는 사진을 누른 곳에 씁니다. 타임스탬프: {stampAt} (붙여 넣은 시각){img ? ` · ${img.naturalWidth}×${img.naturalHeight}` : ''}
        </p>
        {error && (
          <p role="alert" className="text-sm text-[#9a3a0e]">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="neutral" onClick={onCancel}>
            취소
          </Button>
          <Button onClick={() => void save()} disabled={busy || !img}>
            {busy ? '넣는 중…' : '사진 넣기'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/** the picture, then the marks in order, then the time stamp */
function draw(c: HTMLCanvasElement, img: HTMLImageElement, marks: Mark[], stamp: string | null) {
  const ctx = c.getContext('2d')
  if (!ctx) return
  const size = markSizes(c.width, c.height)
  const font = getComputedStyle(document.body).fontFamily || 'sans-serif'
  ctx.clearRect(0, 0, c.width, c.height)
  ctx.drawImage(img, 0, 0, c.width, c.height)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const m of marks) {
    ctx.save()
    ctx.strokeStyle = RED
    ctx.fillStyle = RED
    ctx.lineWidth = size.line
    if (m.kind === 'text') {
      ctx.font = `700 ${size.text}px ${font}`
      ctx.textBaseline = 'middle'
      ctx.lineWidth = Math.max(3, size.text / 6)
      ctx.strokeStyle = '#fff'
      ctx.strokeText(m.text, m.x, m.y)
      ctx.fillText(m.text, m.x, m.y)
      ctx.restore()
      continue
    }
    if (m.dashed) ctx.setLineDash([size.line * 3, size.line * 2.2])
    ctx.beginPath()
    if (m.kind === 'arrow') {
      const head = arrowHead(m, size.line * 4.5)
      // the line stops inside the head so its round end does not poke through the tip
      const back = { x: (head[1].x + head[2].x) / 2, y: (head[1].y + head[2].y) / 2 }
      ctx.moveTo(m.x1, m.y1)
      ctx.lineTo(back.x, back.y)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.beginPath()
      ctx.moveTo(head[0].x, head[0].y)
      ctx.lineTo(head[1].x, head[1].y)
      ctx.lineTo(head[2].x, head[2].y)
      ctx.closePath()
      ctx.fill()
    } else if (m.kind === 'rect') {
      const b = markBox(m)
      ctx.strokeRect(b.x, b.y, b.w, b.h)
    } else if (m.kind === 'triangle') {
      const [a, b2, c2] = trianglePoints(m)
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b2.x, b2.y)
      ctx.lineTo(c2.x, c2.y)
      ctx.closePath()
      ctx.stroke()
    } else {
      const b = markBox(m)
      ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2)
      ctx.stroke()
    }
    ctx.restore()
  }
  if (stamp) {
    ctx.save()
    ctx.font = `600 ${size.stamp}px ${font}`
    ctx.textBaseline = 'middle'
    const pad = Math.round(size.stamp * 0.45)
    const w = ctx.measureText(stamp).width + pad * 2
    const h = size.stamp + pad * 1.4
    const x = c.width - w - pad
    const y = c.height - h - pad
    ctx.fillStyle = 'rgba(0,0,0,.55)'
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, pad / 1.5)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.fillText(stamp, x + pad, y + h / 2)
    ctx.restore()
  }
}
