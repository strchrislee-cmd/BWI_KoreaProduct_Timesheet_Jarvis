import { EditorContent, ReactNodeViewRenderer, getMarkRange, useEditor, useEditorState, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import TextAlign from '@tiptap/extension-text-align'
import { BackgroundColor, Color, FontSize, TextStyle } from '@tiptap/extension-text-style'
import { AlignCenter, AlignLeft, AlignRight, Bold, ImagePlus, Italic, Link2, List, ListOrdered } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { cx } from '../../components/ui'
import { useStore } from '../../data/StoreContext'
import { BACKGROUND_COLORS, FONT_SIZES, TEXT_COLORS, imagePaths, safeHref, sanitizeDoc, withImageUrls, type DocNode } from '../../domain/board'
import { useAsync } from '../../lib/hooks'
import { shrinkImage } from '../../lib/imageShrink'
import { BoardImageView } from './BoardImageView'

/** an attribute kept in the HTML as data-<name> (copy and paste inside the editor keeps it) */
const dataAttr = (name: string, parse: (v: string) => unknown = (v) => v) => ({
  default: null,
  parseHTML: (el: HTMLElement) => {
    const v = el.getAttribute(`data-${name}`)
    return v ? parse(v) : null
  },
  renderHTML: (a: Record<string, unknown>) => (a[name] ? { [`data-${name}`]: String(a[name]) } : {}),
})

/**
 * a picture keeps its storage path (data-path); its src is a short-lived link added only for showing.
 * (2026-12-04) also its width (% of the post width), alignment and caption, shown by BoardImageView.
 */
const BoardImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      path: dataAttr('path'),
      width: dataAttr('width', (v) => Number(v) || null),
      align: dataAttr('align'),
      caption: dataAttr('caption'),
    }
  },
  addNodeView() {
    return ReactNodeViewRenderer(BoardImageView)
  },
})

const ALIGNS = [
  { value: 'left', label: '왼쪽 정렬', Icon: AlignLeft },
  { value: 'center', label: '가운데 정렬', Icon: AlignCenter },
  { value: 'right', label: '오른쪽 정렬', Icon: AlignRight },
] as const
type Align = (typeof ALIGNS)[number]['value']

/** what the board's editor can make (the same list sanitizeDoc keeps) */
export const boardExtensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    code: false,
    codeBlock: false,
    link: {
      openOnClick: false,
      autolink: true,
      defaultProtocol: 'https',
      isAllowedUri: (url: string) => !!safeHref(url),
      HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer nofollow' },
    },
  }),
  TextStyle,
  Color,
  BackgroundColor,
  FontSize,
  TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right'] }),
  BoardImage.configure({ inline: false, allowBase64: false }),
]

/**
 * The post editor (2026-12-01): 글자 크기 · 굵게 · 기울임 · 글자 색 · 링크, and pictures by Ctrl+V (shrunk, then
 * stored; the document keeps their storage paths). (2026-12-04) 정렬 (글, or the selected picture), a link has a
 * name shown instead of its address (click a link to change either), pictures resize and take a caption.
 */
export function RichEditor({ initial, onReady }: { initial: DocNode; onReady: (editor: Editor) => void }) {
  const { store } = useStore()
  const ref = useRef<Editor | null>(null)
  const pickRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const [href, setHref] = useState('')
  const [linkName, setLinkName] = useState('')
  /** what the link bar changes: the link under the cursor, or the selected text (empty = insert at the cursor) */
  const linkRange = useRef({ from: 0, to: 0 })

  function openLink() {
    const e = ref.current
    if (!e) return
    const { from, to } = e.state.selection
    const range = (e.isActive('link') && getMarkRange(e.state.doc.resolve(from), e.schema.marks.link)) || { from, to }
    linkRange.current = range
    setLinkName(e.state.doc.textBetween(range.from, range.to, ' '))
    setHref((e.getAttributes('link').href as string | undefined) ?? '')
    setLinkOpen(true)
  }

  async function insertImages(files: File[]) {
    setError(null)
    setUploading((n) => n + files.length)
    for (const f of files) {
      try {
        // the demo keeps pictures in this browser: smaller there
        const demo = store.mode !== 'supabase'
        const { blob, ext } = await shrinkImage(f, demo ? 1000 : 1600, demo ? 0.7 : 0.85)
        const path = await store.uploadBoardImage(blob, ext)
        const e = ref.current
        e?.chain().focus().insertContent({ type: 'image', attrs: { src: URL.createObjectURL(blob), path } }).run()
        // a picture at the end stays selected, so the next Ctrl+V would replace it: go on in a new line under it
        if (e && e.isActive('image')) e.chain().insertContentAt(e.state.selection.to, { type: 'paragraph' }).run()
      } catch (e) {
        setError((e as Error).message)
      } finally {
        setUploading((n) => n - 1)
      }
    }
  }

  const editor = useEditor({
    extensions: boardExtensions,
    content: initial,
    editorProps: {
      attributes: { class: 'te-prose min-h-[260px] px-3 py-2 outline-none', 'aria-label': '본문', 'data-testid': 'post-editor' },
      // a click on a link opens the link bar for it (name and address)
      handleClick: (view, pos) => {
        if (view.state.doc.resolve(pos).marks().some((m) => m.type.name === 'link')) setTimeout(openLink, 0)
        else setLinkOpen(false)
        return false
      },
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
        if (!files.length) return false
        event.preventDefault()
        void insertImages(files)
        return true
      },
    },
    onCreate: ({ editor: e }) => {
      ref.current = e
      onReady(e)
    },
  })

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive('bold'),
            italic: e.isActive('italic'),
            bulletList: e.isActive('bulletList'),
            orderedList: e.isActive('orderedList'),
            link: e.isActive('link'),
            image: e.isActive('image'),
            align: (e.isActive('image') ? ((e.getAttributes('image').align as string | null) ?? 'left') : e.isActive({ textAlign: 'center' }) ? 'center' : e.isActive({ textAlign: 'right' }) ? 'right' : 'left') as Align,
            size: (e.getAttributes('textStyle').fontSize as string | undefined) ?? '',
            color: (e.getAttributes('textStyle').color as string | undefined) ?? '',
            background: (e.getAttributes('textStyle').backgroundColor as string | undefined) ?? '',
          }
        : null,
  })

  function applyLink() {
    if (!editor) return
    const size = editor.state.doc.content.size
    const range = { from: Math.min(linkRange.current.from, size), to: Math.min(linkRange.current.to, size) }
    const raw = href.trim()
    if (!raw) {
      editor.chain().focus().setTextSelection(range).unsetLink().run()
      setLinkOpen(false)
      return
    }
    const url = safeHref(/^[a-z]+:/i.test(raw) ? raw : `https://${raw}`)
    if (!url) return setError('http(s):// 또는 mailto: 주소만 링크로 걸 수 있습니다.')
    setError(null)
    // the name is what the post shows (none: the address as typed)
    const name = linkName.trim() || raw
    if (range.from < range.to && editor.state.doc.textBetween(range.from, range.to, ' ') === name) editor.chain().focus().setTextSelection(range).setLink({ href: url }).run()
    else editor.chain().focus().insertContentAt(range, { type: 'text', text: name, marks: [{ type: 'link', attrs: { href: url } }] }).unsetMark('link').run()
    setLinkOpen(false)
    setHref('')
    setLinkName('')
  }

  function setAlign(a: Align) {
    if (!editor) return
    const c = editor.chain().focus()
    if (editor.isActive('image')) c.updateAttributes('image', { align: a === 'left' ? null : a }).run()
    else if (a === 'left') c.unsetTextAlign().run()
    else c.setTextAlign(a).run()
  }

  /** toolbar buttons keep the cursor in the text, so a toggle applies to what is typed next */
  const keepFocus = (e: React.MouseEvent) => e.preventDefault()
  const btn = (active: boolean) => cx('flex h-8 min-w-8 items-center justify-center rounded-chip px-1.5 text-sm', active ? 'bg-primary text-white' : 'hover:bg-black/5')
  return (
    <div className="rounded-control border border-black/15 bg-white">
      <div role="toolbar" aria-label="서식" className="flex flex-wrap items-center gap-1 border-b border-black/10 px-2 py-1.5">
        <select
          aria-label="글자 크기"
          className="h-8 rounded-chip border border-black/10 bg-white px-1.5 text-sm"
          value={state?.size ?? ''}
          onChange={(e) => {
            const v = e.target.value
            if (v) editor?.chain().focus().setFontSize(v).run()
            else editor?.chain().focus().unsetFontSize().run()
          }}
        >
          <option value="">보통</option>
          {FONT_SIZES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <button type="button" onMouseDown={keepFocus} aria-label="굵게" aria-pressed={!!state?.bold} title="굵게 (Ctrl+B)" className={btn(!!state?.bold)} onClick={() => editor?.chain().focus().toggleBold().run()}>
          <Bold size={16} />
        </button>
        <button type="button" onMouseDown={keepFocus} aria-label="기울임" aria-pressed={!!state?.italic} title="기울임 (Ctrl+I)" className={btn(!!state?.italic)} onClick={() => editor?.chain().focus().toggleItalic().run()}>
          <Italic size={16} />
        </button>
        <span className="mx-1 h-5 w-px bg-black/10" aria-hidden />
        <button type="button" onMouseDown={keepFocus} aria-label="글머리 기호 목록" aria-pressed={!!state?.bulletList} title="글머리 기호 목록 (• 목록)" className={btn(!!state?.bulletList)} onClick={() => editor?.chain().focus().toggleBulletList().run()}>
          <List size={16} />
        </button>
        <button type="button" onMouseDown={keepFocus} aria-label="번호 목록" aria-pressed={!!state?.orderedList} title="번호 목록 (1. 2. 3.)" className={btn(!!state?.orderedList)} onClick={() => editor?.chain().focus().toggleOrderedList().run()}>
          <ListOrdered size={16} />
        </button>
        <span className="mx-1 h-5 w-px bg-black/10" aria-hidden />
        <div role="group" aria-label="글자 색" className="flex items-center gap-0.5">
          <button type="button" onMouseDown={keepFocus} aria-label="기본 색" title="기본 색" className={cx(btn(false), 'text-xs', !state?.color && 'ring-1 ring-black/30')} onClick={() => editor?.chain().focus().unsetColor().run()}>
            A
          </button>
          {TEXT_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              onMouseDown={keepFocus}
              aria-label={`글자 색 ${c.label}`}
              title={c.label}
              className={cx('h-6 w-6 rounded-full border border-black/10', state?.color?.toLowerCase() === c.value.toLowerCase() && 'ring-2 ring-offset-1 ring-black/40')}
              style={{ backgroundColor: c.value }}
              onClick={() => editor?.chain().focus().setColor(c.value).run()}
            />
          ))}
        </div>
        <span className="mx-1 h-5 w-px bg-black/10" aria-hidden />
        <div role="group" aria-label="글자 배경색" className="flex items-center gap-0.5">
          <button
            type="button"
            onMouseDown={keepFocus}
            aria-label="배경색 없음"
            title="배경색 없음"
            className={cx(btn(false), 'text-[11px]', !state?.background && 'ring-1 ring-black/30')}
            onClick={() => editor?.chain().focus().unsetBackgroundColor().run()}
          >
            배경
          </button>
          {BACKGROUND_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              onMouseDown={keepFocus}
              aria-label={`글자 배경색 ${c.label}`}
              title={`배경 ${c.label}`}
              className={cx('flex h-6 w-6 items-center justify-center rounded-[5px] border border-black/10 text-[11px] font-bold', state?.background?.toLowerCase() === c.value.toLowerCase() && 'ring-2 ring-offset-1 ring-black/40')}
              style={{ backgroundColor: c.value }}
              onClick={() => editor?.chain().focus().setBackgroundColor(c.value).run()}
            >
              A
            </button>
          ))}
        </div>
        <span className="mx-1 h-5 w-px bg-black/10" aria-hidden />
        <div role="group" aria-label="정렬" className="flex items-center gap-0.5">
          {ALIGNS.map(({ value, label, Icon }) => (
            <button key={value} type="button" onMouseDown={keepFocus} aria-label={label} aria-pressed={state?.align === value} title={`${label} (사진을 누른 상태면 그 사진)`} className={btn(state?.align === value)} onClick={() => setAlign(value)}>
              <Icon size={16} />
            </button>
          ))}
        </div>
        <span className="mx-1 h-5 w-px bg-black/10" aria-hidden />
        <button
          type="button"
          onMouseDown={keepFocus}
          aria-label="링크"
          aria-pressed={!!state?.link}
          title="링크 (표시 이름 + 주소. 본문의 링크를 누르면 고치기)"
          disabled={!!state?.image}
          className={cx(btn(!!state?.link || linkOpen), 'disabled:opacity-40')}
          onClick={() => (linkOpen ? setLinkOpen(false) : openLink())}
        >
          <Link2 size={16} />
        </button>
        {/* 2026-12-14: a picture from the device too (on a phone: the camera or the photo library) */}
        <button type="button" onMouseDown={keepFocus} aria-label="사진 넣기" title="사진 넣기 (휴대폰은 카메라나 앨범에서)" className={btn(false)} onClick={() => pickRef.current?.click()}>
          <ImagePlus size={16} />
        </button>
        <input
          ref={pickRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label="본문 사진 고르기"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])].filter((f) => f.type.startsWith('image/'))
            e.target.value = ''
            if (files.length) void insertImages(files)
          }}
        />
        <span className="ml-auto text-[11px] text-muted">{uploading ? `사진 올리는 중… (${uploading})` : '사진: 붙여넣기(Ctrl+V) 또는 사진 버튼'}</span>
      </div>
      {linkOpen && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-black/10 px-2 py-1.5" onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            applyLink()
          }
          if (e.key === 'Escape') setLinkOpen(false)
        }}>
          <input
            autoFocus={!linkName}
            aria-label="링크 이름"
            className="field !py-1 min-w-0 flex-1 text-sm"
            placeholder="표시 이름 (예: 안전 교육 자료)"
            value={linkName}
            onChange={(e) => setLinkName(e.target.value)}
          />
          <input
            autoFocus={!!linkName}
            aria-label="링크 주소"
            className="field !py-1 min-w-0 flex-[2] text-sm"
            placeholder="https://… (비우고 적용하면 링크 해제)"
            value={href}
            onChange={(e) => setHref(e.target.value)}
          />
          <button type="button" className="rounded-chip bg-primary px-2.5 py-1 text-xs font-semibold text-white" onClick={applyLink}>
            적용
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="px-3 pt-2 text-xs text-[#9a3a0e]">
          {error}
        </p>
      )}
      <EditorContent editor={editor} />
      {/* how Enter works, where it is seen while writing (2026-12-07) */}
      <p data-testid="editor-keys" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-black/10 px-3 py-1.5 text-[11px] text-muted">
        <span>
          <kbd className={kbd}>Enter</kbd> 새 문단
        </span>
        <span>
          <kbd className={kbd}>Shift</kbd> + <kbd className={kbd}>Enter</kbd> 같은 문단에서 줄 바꾸기
        </span>
        <span>목록에서 빈 줄 <kbd className={kbd}>Enter</kbd> 목록 끝내기</span>
      </p>
    </div>
  )
}

const kbd = 'rounded-[4px] border border-black/15 bg-black/[0.03] px-1 font-mono text-[10px] text-ink'

/** a post's body as written (read-only), with its pictures */
export function RichView({ doc }: { doc: unknown }) {
  const { store } = useStore()
  const clean = useMemo(() => sanitizeDoc(doc), [doc])
  const paths = useMemo(() => imagePaths(clean), [clean])
  const urls = useAsync(() => store.boardImageUrls(paths), [store, paths.join('|')])
  const content = useMemo(() => withImageUrls(clean, urls.data ?? {}), [clean, urls.data])
  const editor = useEditor({ extensions: boardExtensions, content, editable: false, editorProps: { attributes: { class: 'te-prose', 'data-testid': 'post-body' } } }, [content])
  return <EditorContent editor={editor} />
}

/** the document an existing post is edited from: pictures with links so they show while editing */
export function useEditableDoc(doc: unknown): DocNode | null {
  const { store } = useStore()
  const clean = useMemo(() => sanitizeDoc(doc), [doc])
  const paths = useMemo(() => imagePaths(clean), [clean])
  const urls = useAsync(() => store.boardImageUrls(paths), [store, paths.join('|')])
  return urls.data ? withImageUrls(clean, urls.data) : null
}
