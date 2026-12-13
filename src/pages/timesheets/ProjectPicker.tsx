import { Check, ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cx } from '../../components/ui'
import type { GroupProject } from '../../domain/types'
import { chipBg, categoryColor } from './colors'
import { displayName } from './projectUi'
import { useColorPrefs } from './useColorPrefs'

/**
 * a project as everywhere else (Work log, Project hub): its name on a chip in the colour the user chose, about 10
 * characters then … (`maxWidth`: room for more, e.g. '100%')
 */
export function ProjectChip({ project, className, maxWidth }: { project: GroupProject; className?: string; maxWidth?: string }) {
  const { prefs } = useColorPrefs()
  return (
    <span className={cx('te-clip rounded-chip px-1.5 py-0.5 font-semibold text-ink', className)} style={{ backgroundColor: chipBg(categoryColor('work', project, prefs)), maxWidth }} title={project.name}>
      {displayName(project)}
    </span>
  )
}

/**
 * Picking a project (2026-12-14, Galaxy): the button shows the project's chip (name only, no ID code); the open list
 * shows every project's chip and a count (`count`, e.g. "별 12"). `onOpen` runs when the list opens (to load counts).
 */
export function ProjectPicker({
  label,
  choices,
  value,
  onPick,
  count,
  onOpen,
}: {
  label: string
  choices: GroupProject[]
  value: string
  onPick: (id: string) => void
  /** the count shown on the right of each project; null while loading */
  count: (p: GroupProject) => string | null
  onOpen?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const current = choices.find((p) => p.id === value)

  useEffect(() => {
    if (!open) return
    onOpen?.()
    setAt(Math.max(0, choices.findIndex((p) => p.id === value)))
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  // the highlighted row stays in view while the arrow keys move it
  useEffect(() => {
    if (open) list.current?.children[at]?.scrollIntoView({ block: 'nearest' })
  }, [open, at])

  const pick = (id: string) => {
    setOpen(false)
    if (id !== value) onPick(id)
  }
  return (
    <div ref={box} className="relative min-w-0 max-w-full">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-testid="project-picker"
        className="flex min-w-0 max-w-full items-center gap-1.5 rounded-control border border-black/10 bg-white px-2 py-1 text-sm hover:bg-black/[0.03] sm:max-w-[26rem]"
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            setOpen(true)
            return
          }
          if (!open) return
          if (e.key === 'Escape') {
            e.preventDefault()
            setOpen(false)
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setAt((i) => (i + (e.key === 'ArrowDown' ? 1 : choices.length - 1)) % Math.max(1, choices.length))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (choices[at]) pick(choices[at].id)
          }
        }}
      >
        {current ? <ProjectChip project={current} maxWidth="100%" /> : <span className="text-muted">프로젝트 고르기</span>}
        <ChevronDown size={14} className="shrink-0 text-muted" />
      </button>
      {open && (
        <ul ref={list} role="listbox" aria-label={`${label} 목록`} className="absolute left-0 top-[calc(100%+4px)] z-30 max-h-80 w-[min(24rem,calc(100vw-2rem))] overflow-auto rounded-menu border border-black/10 bg-white p-1 shadow-lg">
          {choices.map((p, i) => {
            const n = count(p)
            return (
              <li key={p.id} role="option" aria-selected={p.id === value} data-testid="project-option">
                <button
                  type="button"
                  className={cx('flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-sm', i === at ? 'bg-sage-light' : 'hover:bg-black/5')}
                  onMouseEnter={() => setAt(i)}
                  onClick={() => pick(p.id)}
                >
                  <span className="flex w-3.5 shrink-0 justify-center text-primary">{p.id === value && <Check size={14} />}</span>
                  <span className="min-w-0 flex-1">
                    <ProjectChip project={p} maxWidth="100%" />
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted" data-testid="project-count">
                    {n ?? '…'}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
