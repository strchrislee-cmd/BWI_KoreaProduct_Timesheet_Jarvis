import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { MoreHorizontal, X } from 'lucide-react'
import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react'
import { NAME_CHARS } from '../domain/chips'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

type CardTone = 'white' | 'sage' | 'accent' | 'dark'
const TONES: Record<CardTone, string> = {
  white: 'glass',
  sage: 'glass glass-sage',
  accent: 'glass-accent text-white',
  dark: 'glass-dark text-white',
}

export function Card({
  title,
  action,
  tone = 'white',
  className,
  children,
}: {
  title?: ReactNode
  action?: ReactNode
  tone?: CardTone
  className?: string
  children?: ReactNode
}) {
  return (
    // min-w-0: a wide table inside must scroll in its card, not widen the whole page grid (phones)
    <section className={cx('min-w-0 rounded-card p-4 md:p-5', TONES[tone], className)}>
      {(title || action) && (
        <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="font-display text-lg font-bold">{title}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

/**
 * The basic list item (2026-12-02, the shape of Home 업무 기록): line 1 the title, a bold note on the right and "…"
 * only when there is something to change; line 2 coloured chips and a small value on the right. `lead` sits on the
 * left (an icon, a checkbox); `to` / `href` / `onOpen` make the whole card a link or a button (then no "…");
 * `children` go below (e.g. what "…" opens, answer buttons). `grid` (2026-12-04, Home): line 2 as invisible columns
 * (`cols`, see `col`) that meet from card to card; `cells` fill them from the left, `value` takes the last one.
 */
export function ItemCard({
  title,
  titleHint,
  titleClass,
  aside,
  asideClass,
  menu,
  chips,
  grid,
  value,
  lead,
  to,
  href,
  onOpen,
  className,
  children,
  ...rest
}: {
  title: ReactNode
  titleHint?: string
  titleClass?: string
  aside?: ReactNode
  asideClass?: string
  menu?: { label: string; hint?: string; onClick: () => void }
  chips?: ReactNode
  grid?: { cols: string[]; cells: ReactNode[] }
  value?: ReactNode
  lead?: ReactNode
  to?: string
  href?: string
  onOpen?: () => void
  className?: string
  children?: ReactNode
} & Omit<HTMLAttributes<HTMLLIElement>, 'title'>) {
  // a card whose body opens something keeps its … outside that link / button (no control inside another)
  const clickable = !!(to || href || onOpen)
  const menuButton = menu && (
    // phones: a finger-sized target (2026-12-14)
    <button type="button" aria-label={menu.label} title={menu.hint} className="shrink-0 rounded-control px-1 text-muted hover:bg-black/5 max-md:-my-1.5 max-md:flex max-md:h-8 max-md:w-8 max-md:items-center max-md:justify-center" onClick={menu.onClick}>
      <MoreHorizontal size={14} />
    </button>
  )
  const lines = (
    <>
      <div className="flex items-center gap-2">
        <span className={cx('min-w-0 flex-1 truncate', titleClass ?? 'font-semibold')} title={titleHint}>
          {title}
        </span>
        {aside != null && aside !== false && <b className={cx('shrink-0 text-xs', asideClass)}>{aside}</b>}
        {menu && (clickable ? <span className="w-[22px] shrink-0" aria-hidden /> : menuButton)}
      </div>
      {grid ? (
        <div className="mt-0.5 grid items-center gap-x-1.5 text-[11px] text-muted" style={{ gridTemplateColumns: grid.cols.join(' ') }}>
          {grid.cells.map((c, i) => (
            <span key={i} className="te-cell">
              {c}
            </span>
          ))}
          {value != null && (
            <span className="te-cell justify-end font-mono" style={{ gridColumnStart: grid.cols.length }}>
              <span className="truncate">{value}</span>
            </span>
          )}
        </div>
      ) : (
        (chips || value != null) && (
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
            {chips}
            {value != null && <span className="ml-auto font-mono">{value}</span>}
          </div>
        )
      )}
    </>
  )
  const content = lead ? (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 shrink-0">{lead}</span>
      <div className="min-w-0 flex-1">{lines}</div>
    </div>
  ) : (
    lines
  )
  const box = 'block w-full px-3 py-1.5 text-left'
  const open = cx(box, 'rounded-control hover:bg-white')
  return (
    <li className={cx('te-item rounded-control bg-white/80 text-sm', clickable && menu && 'relative', className)} {...rest}>
      {to ? (
        <Link to={to} className={open} onClick={onOpen}>
          {content}
        </Link>
      ) : href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className={open} onClick={onOpen}>
          {content}
        </a>
      ) : onOpen ? (
        <button type="button" className={open} onClick={onOpen}>
          {content}
        </button>
      ) : (
        <div className={box}>{content}</div>
      )}
      {clickable && menuButton && <span className="absolute right-3 top-1.5">{menuButton}</span>}
      {children && <div className="px-3 pb-1.5">{children}</div>}
    </li>
  )
}

/** an ItemCard grid column (2026-12-04): `width` wide in a wide widget, at most `share`% of the card in a narrow one */
export const col = (width: string, share: number) => `minmax(0,min(${width},${share}%))`
/** a chip column: 칩 글자 수 (관리, default 8) 한글 characters + the chip's px-1.5; the chips in it fill it */
export const CHIP_W = 'calc(var(--te-chip-chars,8)*1em + 0.75rem)'
/** a name chip column: always NAME_CHARS (5) characters, a narrow widget too (a column by itself, not col()) */
export const NAME_W = `calc(${NAME_CHARS}em + 0.75rem)`
/** the last column: what is left */
export const COL_REST = 'minmax(0,1fr)'

/**
 * Action colours (기본 디자인 색, design/README.md): what a button does shows in its colour.
 * neutral = 닫기 · 취소 · 나중에 (grey text), edit = 수정 · 일정 잡기 (light blue; blue text on a light blue uses the
 * darker 600 so it reads, 4.5:1), danger = 삭제 · 거절 · 지우기
 * (light red), dangerText = a delete row in a menu or an icon (red text), primary = 저장 · 적용 · 승인 (solid blue).
 * For elements that are not a Button (menu rows, icon buttons, chips).
 */
export const TONE = {
  neutral: 'text-muted hover:bg-black/5',
  edit: 'bg-sage-light text-primary-soft hover:bg-sage',
  danger: 'bg-danger-soft text-danger hover:bg-danger-soft-hover',
  dangerText: 'text-danger hover:bg-danger-soft',
} as const

type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'light' | 'neutral' | 'edit' | 'danger' | 'dangerStrong'
const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-white hover:bg-primary-soft',
  outline: 'border border-primary text-primary bg-white/70 hover:bg-white',
  ghost: 'text-ink hover:bg-sage-light',
  light: 'bg-white/80 text-ink hover:bg-white',
  neutral: TONE.neutral,
  edit: TONE.edit,
  danger: TONE.danger,
  /** the final button of a delete confirm */
  dangerStrong: 'bg-danger-strong text-white hover:bg-danger',
}
const SIZES = { md: 'px-4 py-2 text-sm', sm: 'px-2.5 py-1 text-xs' } as const

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: keyof typeof SIZES }) {
  return (
    <button
      {...props}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        SIZES[size],
        VARIANTS[variant],
        className,
      )}
    />
  )
}

type PillTone = 'green' | 'orange' | 'grey' | 'yellow' | 'blue'
const PILLS: Record<PillTone, string> = {
  green: 'bg-sage text-primary-soft',
  orange: 'bg-accent text-white',
  grey: 'bg-[#ececec] text-muted',
  yellow: 'bg-cat-meeting text-ink',
  blue: 'bg-cat-general text-ink',
}

export function Pill({ tone = 'grey', children, className }: { tone?: PillTone; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center whitespace-nowrap rounded-chip px-2.5 py-0.5 text-xs font-semibold', PILLS[tone], className)}>
      {children}
    </span>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-semibold text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs font-light text-muted">{hint}</span>}
    </label>
  )
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  // on <body>: inside a glass card (backdrop-filter) `fixed` would be relative to the card, not the screen
  return createPortal(
    // phones (2026-12-14): dvh, so the bottom of the window is not hidden under the browser's toolbar; less padding
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-3 backdrop-blur-sm sm:p-4" role="dialog" aria-label={title}>
      <div className={cx('glass-strong max-h-[90dvh] w-full overflow-auto rounded-menu p-4 sm:p-6', wide ? 'max-w-4xl' : 'max-w-lg')}>
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold sm:text-2xl">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-control p-1 hover:bg-sage-light">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function ErrorNote({ error }: { error?: Error | string | null }) {
  if (!error) return null
  return (
    <p role="alert" className="rounded-control bg-accent-soft px-3 py-2 text-sm text-[#9a3a0e]">
      {typeof error === 'string' ? error : error.message}
    </p>
  )
}

export function Loading() {
  return <p className="p-6 text-sm text-muted">Loading…</p>
}

export { cx }
