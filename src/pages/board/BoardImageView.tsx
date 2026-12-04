import type { Node as PMNode } from '@tiptap/pm/model'
import { NodeViewWrapper, useEditorState, type ReactNodeViewProps } from '@tiptap/react'
import { useEffect, useRef, useState } from 'react'
import { cx } from '../../components/ui'
import { CAPTION_MAX, IMAGE_WIDTH_MAX, IMAGE_WIDTH_MIN, safeCaption } from '../../domain/board'

/** the FIG number of a captioned picture at `pos`: 1 + the captioned pictures before it */
function figNumber(doc: PMNode, pos: number): number {
  let n = 1
  doc.nodesBetween(0, pos, (node) => {
    if (node.type.name === 'image' && safeCaption(node.attrs.caption)) n++
  })
  return n
}

/**
 * A picture in a post (2026-12-04): aligned 왼쪽 · 가운데 · 오른쪽, its width a % of the post width (drag a bottom
 * corner while it is selected; the ratio stays), and a caption in small grey text under it, numbered FIG. 1, 2 …
 * in order (worked out from the document each time it changes, so moving or deleting a picture renumbers them).
 */
export function BoardImageView({ node, updateAttributes, selected, editor, getPos }: ReactNodeViewProps) {
  const { src, width, align, caption } = node.attrs as { src?: string | null; width?: number | null; align?: string | null; caption?: string | null }
  const wrap = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLElement>(null)
  const drag = useRef<{ x: number; w: number; full: number; side: 1 | -1 } | null>(null)
  const [live, setLive] = useState<number | null>(null)
  // the caption box keeps its own text while it is typed in (an attribute update re-renders later than a
  // keystroke); otherwise it follows the document (Ctrl+Z)
  const [text, setText] = useState(caption ?? '')
  const [typing, setTyping] = useState(false)
  useEffect(() => {
    if (!typing) setText(caption ?? '')
  }, [caption, typing])
  const editable = editor.isEditable
  const shown = live ?? width ?? null
  const no = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const pos = getPos()
      return e && typeof pos === 'number' ? figNumber(e.state.doc, pos) : 1
    },
  })
  const fig = <span className="te-fig-no">FIG. {no}</span>

  function down(e: React.PointerEvent, side: 1 | -1) {
    if (!box.current || !wrap.current) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, w: box.current.getBoundingClientRect().width, full: wrap.current.clientWidth, side }
  }
  function move(e: React.PointerEvent) {
    const d = drag.current
    if (!d) return
    // a centred picture grows on both sides
    const grow = (e.clientX - d.x) * d.side * (align === 'center' ? 2 : 1)
    setLive(Math.min(IMAGE_WIDTH_MAX, Math.max(IMAGE_WIDTH_MIN, Math.round(((d.w + grow) / d.full) * 100))))
  }
  function up() {
    if (drag.current && live !== null) updateAttributes({ width: live })
    drag.current = null
    setLive(null)
  }

  const handle = (side: 1 | -1) => (
    <button
      type="button"
      aria-label={`사진 크기 조절 (${side === 1 ? '오른쪽' : '왼쪽'} 모서리)`}
      title="끌어서 크기 조절"
      className="te-fig-handle"
      data-side={side === 1 ? 'right' : 'left'}
      onPointerDown={(e) => down(e, side)}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    />
  )
  return (
    <NodeViewWrapper ref={wrap} className="te-fig-wrap" data-align={align ?? undefined}>
      <figure ref={box} className={cx('te-fig', editable && selected && 'te-fig-selected')} style={shown ? { width: `${shown}%` } : undefined} data-width={shown ?? undefined}>
        {src && <img src={src} alt={caption ?? ''} />}
        {editable && selected && (
          <>
            {handle(-1)}
            {handle(1)}
            {live !== null && <span className="te-fig-size">{live}%</span>}
          </>
        )}
        {editable ? (
          (selected || typing || !!text) && (
            <div className="te-fig-cap">
              {text.trim() && fig}
              <input
                aria-label="사진 캡션"
                maxLength={CAPTION_MAX}
                placeholder="캡션 (FIG. 번호는 자동)"
                value={text}
                onFocus={() => setTyping(true)}
                onBlur={() => setTyping(false)}
                onChange={(e) => {
                  setText(e.target.value)
                  updateAttributes({ caption: e.target.value || null })
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'Escape') {
                    e.preventDefault()
                    editor.commands.focus()
                  }
                }}
              />
            </div>
          )
        ) : (
          caption && (
            <figcaption className="te-fig-cap">
              {fig} {caption}
            </figcaption>
          )
        )}
      </figure>
    </NodeViewWrapper>
  )
}
