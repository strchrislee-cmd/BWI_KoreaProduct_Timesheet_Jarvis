// Phone version of the 30-min log: one tappable row per half hour and a bottom sheet to edit it.
// Uses the same pure grid model as the desktop spreadsheet, so saving rules are identical.
// Moments (2026-12-14): a row shows its M1 · M2 (they open the wiki) and M+ writes one on the row's card, like the
// desktop M button; the sheet has the same 모멘트 쓰기 (it saves the half hour first when it was changed).
import { ChevronRight, Minus, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { TONE, cx } from '../../../components/ui'
import { isSelectable, projectNumbers } from '../../../domain/projects'
import { SLOTS_PER_DAY, slotToTime } from '../../../domain/time'
import { selectableWorkTypes } from '../../../domain/workTypes'
import type { TaskTemplate } from '../../../domain/types'
import { quickTaskName } from '../../../domain/quickTasks'
import { chipBg } from '../colors'
import { MOMENT_COLOR, templateCategory } from '../grid/DailyGrid'
import { buildChanges, cellText, effectiveSlot, isLunchDefault, type CellChange, type CellOp, type GridContext } from '../grid/gridModel'
import { KIND_LABEL, displayName } from '../projectUi'
import { useT } from '../../../lib/i18n'

interface Draft {
  category: string
  /** MID name ('' = none) */
  mid: string
  task: string
  details: string
}

const MAX_SPAN = 8 // apply to up to 4 hours at once

export type RowMoment = { id: string; label: string; title: string; href: string }

export function MobileDayLog({
  rows,
  ctx,
  templates,
  templateColor,
  now,
  readOnly,
  onChange,
  rowMoments,
  canWriteMoment,
  onRowMoment,
}: {
  rows: number[]
  ctx: GridContext
  templates: TaskTemplate[]
  templateColor: (t: TaskTemplate) => string
  now: { slot: number; frac: number; time: string } | null
  readOnly: boolean
  onChange: (changes: CellChange[]) => void
  /** the moments of the row's card written with its Content (M1 …), linking to the wiki */
  rowMoments?: (index: number) => RowMoment[]
  canWriteMoment?: (index: number) => boolean
  /** M+: write a moment on the row's card (my own log only) */
  onRowMoment?: (index: number) => void
}) {
  const [open, setOpen] = useState<number | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  // today: bring the current half hour into view once
  useEffect(() => {
    if (now) listRef.current?.querySelector(`[data-slot="${now.slot}"]`)?.scrollIntoView({ block: 'center' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div>
      <div ref={listRef} className="space-y-1.5" role="list" aria-label="30-min log">
        {rows.map((i) => {
          const s = effectiveSlot(ctx, i)
          const lunch = isLunchDefault(ctx, i)
          const category = s ? cellText(s, 'category', ctx.byId) : ''
          const unmapped = !!s && s.kind === 'work' && !s.group_project_id
          const isNow = now?.slot === i
          const moments = rowMoments?.(i) ?? []
          const canMoment = !readOnly && !!onRowMoment && !!canWriteMoment?.(i)
          return (
            <div
              key={i}
              role="listitem"
              data-slot={i}
              className={cx(
                // white rows (a little see-through, Settings → panel opacity); the colour is only on the Project chip
                'relative flex w-full items-center gap-3 rounded-control border border-black/10 px-3 py-2 text-left',
                isNow && 'ring-2 ring-now',
              )}
              style={{ backgroundColor: 'var(--cell-bg, #fff)' }}
            >
              {/* the whole row opens the sheet; the M chips and M+ sit above this button */}
              <button
                type="button"
                disabled={readOnly}
                aria-label={`${slotToTime(i)} ${category || '비어 있음'}`}
                onClick={() => setOpen(i)}
                className="absolute inset-0 rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-default"
              />
              <span className={cx('w-12 shrink-0 font-mono text-[13px] font-semibold', isNow && 'text-now')}>{slotToTime(i)}</span>
              <span className="min-w-0 flex-1">
                <span className={cx('block truncate text-sm font-semibold', !s && 'font-normal text-muted/70', lunch && 'text-muted', unmapped && 'text-[#9a3a0e]')}>
                  {s ? (
                    unmapped ? (
                      `⚠ ${category || '카테고리 없음'}`
                    ) : (
                      <span className="rounded-chip px-1.5 py-0.5" style={{ backgroundColor: chipBg(ctx.color(s.kind, s.group_project_id, s.label)) }} data-testid="project-chip">
                        {category}
                      </span>
                    )
                  ) : (
                    '—'
                  )}
                  {lunch && <span className="ml-1 text-xs font-normal">(기본)</span>}
                </span>
                {s?.work_type_id && <span className="block truncate text-xs font-semibold text-ink/70">{cellText(s, 'mid', ctx.byId, ctx.workTypeById)}</span>}
                {s?.description && (
                  <span className="block truncate text-xs text-ink/80">
                    {ctx.quickColor?.(s) ? (
                      <span className="rounded-chip px-1.5 py-0.5 font-semibold" style={{ backgroundColor: chipBg(ctx.quickColor(s)!) }} data-testid="quick-chip">
                        {s.description}
                      </span>
                    ) : (
                      s.description
                    )}
                  </span>
                )}
                {s?.details && <span className="block truncate text-xs text-muted">{s.details}</span>}
                {moments.length > 0 && (
                  <span className="relative z-[1] mt-1 flex flex-wrap gap-1">
                    {moments.map((m) => (
                      <Link
                        key={m.id}
                        to={m.href}
                        data-testid="row-moment"
                        aria-label={`${m.label} ${m.title}`}
                        className="rounded-chip px-2 py-0.5 text-xs font-semibold text-ink"
                        style={{ backgroundColor: chipBg(MOMENT_COLOR) }}
                      >
                        {m.label}
                      </Link>
                    ))}
                  </span>
                )}
              </span>
              {isNow && <span className="rounded-chip bg-now px-1.5 font-mono text-[10px] font-bold text-white">{now!.time}</span>}
              {canMoment && (
                <button
                  type="button"
                  aria-label={`Write a moment for ${slotToTime(i)}`}
                  title="이 행의 카드에 모멘트 쓰기"
                  className="relative z-[1] flex h-8 shrink-0 items-center rounded-chip border border-[#C9A7FF] bg-white/80 px-2 text-xs font-bold text-[#6B3FC4]"
                  onClick={() => onRowMoment!(i)}
                >
                  M+
                </button>
              )}
              {!readOnly && <ChevronRight size={16} className="shrink-0 text-muted" />}
            </div>
          )
        })}
      </div>
      {open !== null && (
        <SlotSheet
          key={open}
          index={open}
          rows={rows}
          ctx={ctx}
          templates={templates}
          templateColor={templateColor}
          onClose={() => setOpen(null)}
          onSave={(changes, next) => {
            if (changes.length) onChange(changes)
            setOpen(next)
          }}
          moments={rowMoments?.(open) ?? []}
          onMoment={
            onRowMoment && canWriteMoment?.(open)
              ? (changes) => {
                  if (changes.length) onChange(changes)
                  setOpen(null)
                  onRowMoment(open)
                }
              : undefined
          }
        />
      )}
    </div>
  )
}

function SlotSheet({
  index,
  rows,
  ctx,
  templates,
  templateColor,
  onClose,
  onSave,
  moments,
  onMoment,
}: {
  index: number
  rows: number[]
  ctx: GridContext
  templates: TaskTemplate[]
  templateColor: (t: TaskTemplate) => string
  onClose: () => void
  onSave: (changes: CellChange[], next: number | null) => void
  moments: RowMoment[]
  /** 모멘트 쓰기: saves this half hour (when changed) and opens the moment popup for its card */
  onMoment?: (changes: CellChange[]) => void
}) {
  const tr = useT()
  const current = effectiveSlot(ctx, index)
  const [draft, setDraft] = useState<Draft>({
    category: current ? cellText(current, 'category', ctx.byId) : '',
    mid: current ? cellText(current, 'mid', ctx.byId, ctx.workTypeById) : '',
    task: current?.description ?? '',
    details: current?.details ?? '',
  })
  const [query, setQuery] = useState('')
  const [span, setSpan] = useState(1)
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const hit = (...xs: string[]) => !q || xs.some((x) => x.toLowerCase().includes(q))
    const numbers = projectNumbers(ctx.projects)
    const projectGroups = (['project', 'timelog', 'local_section'] as const).map((kind) => ({
      label: KIND_LABEL[kind],
      items: ctx.projects
        .filter((p) => isSelectable(p) && p.kind === kind)
        .filter((p) => hit(displayName(p), p.name, ...ctx.aliases.filter((a) => a.group_project_id === p.id).map((a) => a.alias)))
        .map((p) => ({ key: p.id, text: displayName(p), color: ctx.color('work', p.id), no: numbers.get(p.id) })),
    }))
    const nonwork = { label: tr('Non-work'), items: ctx.nonwork.filter((l) => hit(l)).map((l) => ({ key: `nw:${l}`, text: l, color: ctx.color('nonwork', null, l), no: undefined })) }
    return [...projectGroups, nonwork].filter((g) => g.items.length)
  }, [query, ctx])
  const exact = groups.some((g) => g.items.some((o) => o.text.toLowerCase() === query.trim().toLowerCase()))

  // the half hours this edit covers (consecutive slots, not past 23:30)
  const targets = Array.from({ length: span }, (_, k) => index + k).filter((i) => i < SLOTS_PER_DAY)
  const last = targets[targets.length - 1]
  const nextIndex = rows.find((i) => i > last) ?? (last + 1 < SLOTS_PER_DAY ? last + 1 : null)

  function changesFor(d: Draft): CellChange[] {
    const ops: CellOp[] = targets.flatMap((i) => [
      { index: i, col: 'category' as const, text: d.category },
      { index: i, col: 'mid' as const, text: d.mid },
      { index: i, col: 'task' as const, text: d.task },
      { index: i, col: 'details' as const, text: d.details },
    ])
    return buildChanges(ops, ctx)
  }

  const applyTemplate = (t: TaskTemplate) =>
    set({ category: templateCategory(t, ctx), task: t.description, ...(t.work_type_id ? { mid: ctx.workTypeById.get(t.work_type_id)?.name ?? '' } : {}) })

  // portal: inside a glass card (backdrop-filter) `fixed` would be relative to the card, not the screen
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end bg-black/30 backdrop-blur-[2px]" onClick={onClose}>
      <div
        role="dialog"
        aria-label="30-min entry"
        className="glass-strong max-h-[90dvh] w-full overflow-y-auto rounded-t-card p-4"
        style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-black/15" />
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">
            <span className="font-mono">{slotToTime(index)}</span> – <span className="font-mono">{slotToTime(last + 1 === SLOTS_PER_DAY ? 0 : last + 1)}</span>
            {span > 1 && <span className="ml-2 text-sm font-normal text-muted">{span}칸 · {span * 30}분</span>}
          </h2>
          <button aria-label="Close" className="rounded-control p-1.5 hover:bg-black/5" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {templates.length > 0 && (
          <section className="mb-3">
            <h3 className="mb-1.5 text-xs font-semibold text-muted">{tr('Quick add')}</h3>
            <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4" data-testid="sheet-templates">
              {templates.map((t) => (
                <button
                  key={t.id}
                  onClick={() => applyTemplate(t)}
                  className="shrink-0 rounded-chip px-2.5 py-1.5 text-sm font-semibold"
                  style={{ backgroundColor: chipBg(templateColor(t)) }}
                >
                  {quickTaskName(t)}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="mb-3">
          <h3 className="mb-1.5 text-xs font-semibold text-muted">
            {tr('Project')} {draft.category && <span className="ml-1 font-semibold text-ink">· {draft.category}</span>}
          </h3>
          <input className="field mb-1.5 !py-2 text-[16px]" aria-label="Search category" placeholder="검색 (별칭도 됨)" value={query} onChange={(e) => setQuery(e.target.value)} />
          <div className="max-h-44 space-y-2 overflow-y-auto rounded-control bg-white/40 p-1.5" role="listbox" aria-label="Categories">
            {groups.map((g) => (
              <div key={g.label}>
                <div className="px-1 pb-1 text-[11px] font-semibold uppercase text-muted">{g.label}</div>
                <div className="flex flex-wrap gap-1.5">
                  {g.items.map((o) => (
                    <button
                      key={o.key}
                      role="option"
                      aria-selected={draft.category === o.text}
                      onClick={() => set({ category: o.text })}
                      className={cx('max-w-full truncate rounded-chip px-2 py-1 text-left text-[13px] font-medium', draft.category === o.text && 'ring-2 ring-primary')}
                      style={{ backgroundColor: chipBg(o.color) }}
                    >
                      {o.no !== undefined && <span className="mr-1 font-mono text-[11px] text-ink/50">{o.no}</span>}
                      {o.text}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {query.trim() && !exact && (
              <button className="w-full rounded-chip px-2 py-1.5 text-left text-[13px] hover:bg-black/5" onClick={() => set({ category: query.trim() })}>
                + “{query.trim()}” 사용 <span className="text-xs text-muted">(미매핑 — 나중에 프로젝트에 연결)</span>
              </button>
            )}
            {!groups.length && !query.trim() && <p className="px-1 text-xs text-muted">카테고리가 없습니다.</p>}
          </div>
        </section>

        <label className="mb-3 block">
          <span className="mb-1.5 block text-xs font-semibold text-muted">{tr('Type')}</span>
          <select className="field !py-2 text-[16px]" aria-label="Type" value={draft.mid} onChange={(e) => set({ mid: e.target.value })}>
            <option value="">—</option>
            {selectableWorkTypes(ctx.workTypes).map((w) => (
              <option key={w.id} value={w.name}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
        <label className="mb-3 block">
          <span className="mb-1.5 block text-xs font-semibold text-muted">{tr('Task')}</span>
          <input className="field !py-2 text-[16px]" aria-label="Task" value={draft.task} onChange={(e) => set({ task: e.target.value })} placeholder="예: INT | Daily_Scrum" />
        </label>
        <label className="mb-3 block">
          <span className="mb-1.5 block text-xs font-semibold text-muted">{tr('Content')}</span>
          <textarea className="field min-h-[72px] !py-2 text-[16px]" aria-label="업무내용" value={draft.details} onChange={(e) => set({ details: e.target.value })} placeholder="이 30분 동안 한 일" maxLength={2000} />
        </label>

        {(onMoment || moments.length > 0) && (
          <section className="mb-3" aria-label="모멘트">
            <h3 className="mb-1.5 text-xs font-semibold text-muted">모멘트 · 결정 · 측정 · 문제를 사진과 함께</h3>
            <div className="flex flex-wrap items-center gap-1.5">
              {moments.map((m) => (
                <Link key={m.id} to={m.href} className="max-w-full truncate rounded-chip px-2 py-1 text-[13px] font-semibold text-ink" style={{ backgroundColor: chipBg(MOMENT_COLOR) }}>
                  {m.label} {m.title}
                </Link>
              ))}
              {onMoment && (
                <button
                  type="button"
                  className="rounded-chip border border-[#C9A7FF] bg-white/80 px-3 py-1.5 text-[13px] font-bold text-[#6B3FC4]"
                  onClick={() => onMoment(changesFor(draft))}
                >
                  + 모멘트 쓰기
                </button>
              )}
            </div>
          </section>
        )}

        <div className="mb-4 flex items-center justify-between">
          <span className="text-xs font-semibold text-muted">같은 내용으로 이어서 채우기</span>
          <div className="flex items-center gap-1" role="group" aria-label="Slots">
            <button aria-label="Fewer slots" className="rounded-control bg-black/5 p-2 disabled:opacity-40" disabled={span <= 1} onClick={() => setSpan((n) => n - 1)}>
              <Minus size={14} />
            </button>
            <span className="w-14 text-center font-mono text-sm font-semibold" data-testid="span">
              {span}칸
            </span>
            <button aria-label="More slots" className="rounded-control bg-black/5 p-2 disabled:opacity-40" disabled={span >= MAX_SPAN || index + span >= SLOTS_PER_DAY} onClick={() => setSpan((n) => n + 1)}>
              <Plus size={14} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-[auto_1fr_1fr] gap-2">
          <button className={cx('rounded-control px-3 py-3 text-sm font-semibold', TONE.danger)} onClick={() => onSave(changesFor({ category: '', mid: '', task: '', details: '' }), null)}>
            지우기
          </button>
          <button className="rounded-control border border-primary bg-white/80 px-3 py-3 text-sm font-semibold text-primary" onClick={() => onSave(changesFor(draft), null)}>
            저장
          </button>
          <button className="rounded-control bg-primary px-3 py-3 text-sm font-semibold text-white" disabled={nextIndex === null} onClick={() => onSave(changesFor(draft), nextIndex)}>
            저장 후 다음 칸
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
