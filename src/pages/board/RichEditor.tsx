import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import { Color, FontSize, TextStyle } from '@tiptap/extension-text-style'
import { Bold, Italic, Link2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { cx } from '../../components/ui'
import { useStore } from '../../data/StoreContext'
import { FONT_SIZES, TEXT_COLORS, imagePaths, safeHref, sanitizeDoc, withImageUrls, type DocNode } from '../../domain/board'
import { useAsync } from '../../lib/hooks'
import { shrinkImage } from '../../lib/imageShrink'

/** a picture keeps its storage path (data-path); its src is a short-lived link added only for showing */
const BoardImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      path: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute('data-path'), renderHTML: (a: { path?: string | null }) => (a.path ? { 'data-path': a.path } : {}) },
    }
  },
})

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
  FontSize,
  BoardImage.configure({ inline: false, allowBase64: false }),
]

/**
 * The post editor (2026-12-01): 글자 크기 · 굵게 · 기울임 · 글자 색 · 링크, and pictures by Ctrl+V (shrunk, then
 * stored; the document keeps their storage paths).
 */
export function RichEditor({ initial, onReady }: { initial: DocNode; onReady: (editor: Editor) => void }) {
  const { store } = useStore()
  const ref = useRef<Editor | null>(null)
  const [uploading, setUploading] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const [href, setHref] = useState('')

  async function insertImages(files: File[]) {
    setError(null)
    setUploading((n) => n + files.length)
    for (const f of files) {
      try {
        // the demo keeps pictures in this browser: smaller there
        const demo = store.mode !== 'supabase'
        const { blob, ext } = await shrinkImage(f, demo ? 1000 : 1600, demo ? 0.7 : 0.85)
        const path = await store.uploadBoardImage(blob, ext)
        ref.current?.chain().focus().insertContent({ type: 'image', attrs: { src: URL.createObjectURL(blob), path } }).run()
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
            link: e.isActive('link'),
            size: (e.getAttributes('textStyle').fontSize as string | undefined) ?? '',
            color: (e.getAttributes('textStyle').color as string | undefined) ?? '',
          }
        : null,
  })

  function applyLink() {
    if (!editor) return
    const raw = href.trim()
    if (!raw) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
      setLinkOpen(false)
      return
    }
    const url = safeHref(/^[a-z]+:/i.test(raw) ? raw : `https://${raw}`)
    if (!url) return setError('http(s):// 또는 mailto: 주소만 링크로 걸 수 있습니다.')
    setError(null)
    if (editor.state.selection.empty && !editor.isActive('link')) editor.chain().focus().insertContent({ type: 'text', text: raw, marks: [{ type: 'link', attrs: { href: url } }] }).run()
    else editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
    setLinkOpen(false)
    setHref('')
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
        <button
          type="button"
          onMouseDown={keepFocus}
          aria-label="링크"
          aria-pressed={!!state?.link}
          title="링크 (글자를 고르고 누르면 그 글자에, 아니면 주소를 그대로 넣음)"
          className={btn(!!state?.link || linkOpen)}
          onClick={() => {
            setHref((editor?.getAttributes('link').href as string | undefined) ?? '')
            setLinkOpen((o) => !o)
          }}
        >
          <Link2 size={16} />
        </button>
        <span className="ml-auto text-[11px] text-muted">{uploading ? `사진 올리는 중… (${uploading})` : '사진: 복사(Ctrl+C) 후 본문에 붙여넣기(Ctrl+V)'}</span>
      </div>
      {linkOpen && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-black/10 px-2 py-1.5">
          <input
            autoFocus
            aria-label="링크 주소"
            className="field !py-1 min-w-0 flex-1 text-sm"
            placeholder="https://… (비우고 적용하면 링크 해제)"
            value={href}
            onChange={(e) => setHref(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                applyLink()
              }
              if (e.key === 'Escape') setLinkOpen(false)
            }}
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
    </div>
  )
}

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
