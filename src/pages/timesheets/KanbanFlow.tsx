import { MoreHorizontal } from 'lucide-react'
import type { CSSProperties } from 'react'
import { cx } from '../../components/ui'
import { taskKey, type DayReplay, type KanbanCard } from '../../domain/kanban'
import { EMPTY_TASK_LABEL } from '../../domain/quickTasks'
import { slotToTime } from '../../domain/time'
import { chipBg } from './colors'

interface Run {
  card: KanbanCard
  /** index into `slots` where it starts, and how many half hours it lasts */
  start: number
  len: number
}

/**
 * Kanban Flow: only what was Doing. One row per person; along the day, each task they were Doing is a
 * block in its Project's colour: the Task, and under it the Project · Type (2026-12-08; what does not fit is cut, the
 * whole is on hover), with … on the right (the card's menu). Pressing a half hour replays the board at that time.
 * Today, nothing is Doing after the half hour now.
 */
export function KanbanFlow({
  people,
  replays,
  slots,
  pos,
  until,
  colorOf,
  subOf,
  onPick,
  onMore,
}: {
  people: { id: string; name: string }[]
  replays: Map<string, DayReplay>
  /** the half hours shown (the slider's range) */
  slots: number[]
  /** the half hour being replayed, or null for the board as it is */
  pos: number | null
  /** today: the half hour now (later ones have not happened yet); null for a past day */
  until: number | null
  /** a block's colour: its Project's */
  colorOf: (card: KanbanCard) => string
  /** a block's second line: its Project · Type */
  subOf: (card: KanbanCard) => string
  onPick: (slot: number) => void
  /** … on a block: the card's menu (or its details), next to the button */
  onMore: (card: KanbanCard, anchor: DOMRect) => void
}) {
  const rows = people.map((p) => {
    const r = replays.get(p.id)
    const runs: Run[] = []
    slots.forEach((slot, k) => {
      const card = r?.at[slot]?.find((x) => x.status === 'doing')?.card
      const last = runs[runs.length - 1]
      if (!card || (until !== null && slot > until)) return
      if (last && last.start + last.len === k && taskKey(last.card) === taskKey(card)) last.len++
      else runs.push({ card, start: k, len: 1 })
    })
    return { p, runs }
  })
  const grid: CSSProperties = { gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }
  /** the half hour under the pointer, along the whole block */
  const at = (block: HTMLElement, x: number, run: Run) => {
    const box = block.getBoundingClientRect()
    return slots[run.start + Math.min(run.len - 1, Math.max(0, Math.floor(((x - box.left) / box.width) * run.len)))]
  }
  const empty = rows.every((r) => !r.runs.length)

  return (
    <section className="mb-4 border-b border-black/10 pb-4" aria-label="Kanban Flow" data-testid="kanban-flow">
      <header className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="font-display text-base font-bold">Kanban Flow</h3>
        <span className="text-xs text-muted">사람마다 Doing이던 업무 · 색은 Project 색 · 누르면 그 시간으로 되감기 · …으로 카드 옮기기</span>
      </header>
      {empty ? (
        <p className="text-sm text-muted">이날 Doing이던 업무가 없습니다.</p>
      ) : (
        <div className="overflow-x-auto">
          <div className="grid min-w-[36rem] grid-cols-[minmax(5rem,9rem)_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5">
            <span />
            <div className="grid text-[10px] text-muted" style={grid} aria-hidden>
              {slots.map((i) => (
                <span key={i} className={cx('text-left', pos === i && 'font-bold text-primary')}>
                  {slotToTime(i).endsWith(':00') ? slotToTime(i).slice(0, 2) : ''}
                </span>
              ))}
            </div>
            {rows.map(({ p, runs }) => (
              <div key={p.id} className="contents" data-testid="flow-person" data-person={p.name}>
                <span className="te-clip text-sm font-semibold" title={p.name}>
                  {p.name}
                </span>
                <div className="relative grid h-11 rounded-control bg-black/[0.03]" style={grid}>
                  {/* every half hour can be pressed, also where nothing was Doing */}
                  {slots.map((slot, k) => (
                    <button
                      key={slot}
                      type="button"
                      aria-label={`${p.name} ${slotToTime(slot)}`}
                      className={cx('row-start-1 h-11 hover:bg-black/5', pos === slot && 'bg-primary/15')}
                      style={{ gridColumn: `${k + 1} / span 1` }}
                      onClick={() => onPick(slot)}
                    />
                  ))}
                  {runs.map((run) => {
                    const name = run.card.description.trim() || EMPTY_TASK_LABEL
                    const sub = subOf(run.card)
                    const color = colorOf(run.card)
                    const from = slots[run.start]
                    return (
                      <div
                        key={`${run.start}-${run.card.id}`}
                        data-testid="flow-block"
                        data-task={name}
                        data-sub={sub}
                        data-color={color}
                        data-start={from}
                        data-len={run.len}
                        className="row-start-1 z-10 mx-px flex h-11 min-w-0 items-center rounded-[6px] border-l-[3px] text-ink shadow-sm"
                        style={{ gridColumn: `${run.start + 1} / span ${run.len}`, backgroundColor: chipBg(color), borderLeftColor: color }}
                      >
                        <button
                          type="button"
                          title={[name, sub, `${slotToTime(from)}–${slotToTime(from + run.len)}`].filter(Boolean).join(' · ')}
                          className="flex h-full min-w-0 flex-1 flex-col justify-center rounded-[4px] pl-1.5 text-left hover:bg-black/5"
                          onClick={(e) => onPick(at(e.currentTarget.parentElement!, e.clientX, run))}
                        >
                          <span className="w-full truncate text-[11px] font-semibold leading-4">{name}</span>
                          {sub && (
                            <span className="w-full truncate text-[10px] leading-4 text-ink/70" data-testid="flow-sub">
                              {sub}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          data-card-menu
                          aria-label={`Flow menu for ${name} ${slotToTime(from)}`}
                          className="mr-0.5 shrink-0 rounded-chip p-0.5 text-muted hover:bg-black/10 hover:text-ink"
                          onClick={(e) => onMore(run.card, e.currentTarget.getBoundingClientRect())}
                        >
                          <MoreHorizontal size={14} />
                        </button>
                      </div>
                    )
                  })}
                  {pos !== null && slots.includes(pos) && (
                    <span
                      aria-hidden
                      data-testid="flow-now"
                      className="pointer-events-none row-start-1 z-20 h-11 rounded-[4px] outline outline-2 outline-primary"
                      style={{ gridColumn: `${slots.indexOf(pos) + 1} / span 1` }}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
