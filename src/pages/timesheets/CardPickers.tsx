import { Fragment, useState } from 'react'
import { ErrorNote, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import type { KanbanCard } from '../../domain/kanban'
import { inScope } from '../../domain/projectScope'
import { isSelectable, projectNumbers, sortProjects } from '../../domain/projects'
import { WORK_TYPE_GRAY, selectableWorkTypes, withPersonalColors } from '../../domain/workTypes'
import { useAsync } from '../../lib/hooks'
import { sortItems } from '../../lib/ordering'
import { categoryColor, chipBg } from './colors'
import { KIND_LABEL, displayName, labelFor } from './projectUi'
import { useColorPrefs } from './useColorPrefs'

export interface PickOption {
  key: string
  label: string
  group?: string
  hint?: string
  /** the chip colour (as stored; shown lighter) */
  color?: string
  no?: number
}

/**
 * ↑ ↓ through a list while the box keeps the focus; Enter picks the highlighted one. With `start` -1 nothing is
 * highlighted until an arrow key is pressed (Enter then stays with the box: it returns false).
 */
export function useListKeys<T>(options: T[], onPick: (o: T) => void, onEscape: () => void, start = 0) {
  const [hi, setHi] = useState(start)
  const at = hi < 0 ? -1 : Math.min(hi, options.length - 1)
  const onKeyDown = (e: React.KeyboardEvent): boolean => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
      e.preventDefault()
      setHi(e.key === 'ArrowDown' ? (at + 1) % options.length : at <= 0 ? options.length - 1 : at - 1)
    } else if (e.key === 'Enter' && at >= 0 && options[at]) {
      e.preventDefault()
      onPick(options[at])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onEscape()
    } else return false
    return true
  }
  return { hi: at, setHi, onKeyDown }
}

/** a search list like the Daily Log dropdown: group titles, No, the name as a coloured chip, aliases in grey */
export function OptionList({ label, options, hi, setHi, onPick, empty }: { label: string; options: PickOption[]; hi: number; setHi: (i: number) => void; onPick: (o: PickOption) => void; empty: string }) {
  return (
    <div role="listbox" aria-label={label} className="glass-strong mt-1 max-h-60 overflow-y-auto rounded-menu p-1 text-[13px]">
      {options.map((o, k) => (
        <Fragment key={o.key}>
          {o.group && o.group !== options[k - 1]?.group && <div className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase text-muted">{o.group}</div>}
          <div
            role="option"
            aria-selected={k === hi}
            className={cx('flex cursor-pointer items-center gap-1.5 rounded-chip px-1.5 py-1', k === hi ? 'bg-black/[0.07]' : 'hover:bg-black/[0.04]')}
            onMouseDown={(e) => {
              e.preventDefault()
              onPick(o)
            }}
            onMouseEnter={() => setHi(k)}
          >
            {o.no !== undefined && <span className="w-[3ch] shrink-0 text-right font-mono text-[11px] text-muted">{o.no}</span>}
            <span className="truncate rounded-chip px-1.5 py-0.5 font-medium" style={o.color ? { backgroundColor: chipBg(o.color) } : undefined}>
              {o.label}
            </span>
            {o.hint && <span className="truncate text-[11px] text-muted">{o.hint}</span>}
          </div>
        </Fragment>
      ))}
      {!options.length && <p className="px-2 py-1.5 text-xs text-muted">{empty}</p>}
    </div>
  )
}

const KINDS = ['project', 'timelog', 'local_section'] as const

/**
 * 카드 상세 (2026-12-04): double-click the Project or the Type chip of your own card → type to search, as in the
 * Daily Log (Project: the projects in your lists by name or alias, with No and colour; Type: the admin's list in
 * your order and colours). Picking one gives the new Project · Type and the Project name the Daily Log shows.
 */
export function ChipPicker({ kind, card, onPick, onClose }: { kind: 'project' | 'type'; card: Pick<KanbanCard, 'group_project_id' | 'work_type_id'>; onPick: (projectId: string, label: string, typeId: string | null) => void; onClose: () => void }) {
  const { store } = useStore()
  const user = useUser()
  const { prefs } = useColorPrefs()
  const [text, setText] = useState('')
  const data = useAsync(() => Promise.all([store.listProjects(), store.listAliases(), store.listProfiles(), store.listWorkTypes()]), [store])
  const q = text.trim().toLowerCase()
  const match = (...xs: string[]) => !q || xs.some((x) => x.toLowerCase().includes(q))
  let options: PickOption[] = []
  if (data.data) {
    const [all, allAliases, everyone, workTypes] = data.data
    const aliases = allAliases.filter((a) => !a.user_id || a.user_id === user.id)
    if (kind === 'project') {
      const usable = sortProjects(all.filter((p) => isSelectable(p) && inScope(p, user.id, everyone)))
      const numbers = projectNumbers(all)
      const created = new Map(all.map((p) => [p.id, p.created_at]))
      for (const k of KINDS) {
        const items = usable
          .filter((p) => p.kind === k)
          .map((p) => ({ p, names: aliases.filter((a) => a.group_project_id === p.id).map((a) => a.alias) }))
          .filter(({ p, names }) => match(displayName(p), p.name, ...names))
          .map(({ p, names }) => ({ key: p.id, group: KIND_LABEL[k], label: displayName(p), hint: names.join(', '), color: categoryColor('work', p, prefs), no: numbers.get(p.id) }))
        options.push(...sortItems(items, prefs.sort.category, { key: (o) => o.key, name: (o) => o.label, created: (o) => created.get(o.key) ?? '', number: (o) => o.no ?? 0 }, prefs.categoryOrder))
      }
    } else {
      const types = withPersonalColors(workTypes, prefs.categoryColors)
      const created = new Map(types.map((w) => [w.id, w.created_at]))
      const items = selectableWorkTypes(types)
        .filter((w) => match(w.name))
        .map((w) => ({ key: w.id, label: w.name, color: w.color ?? WORK_TYPE_GRAY }))
      options = sortItems(items, prefs.sort.type, { key: (o) => o.key, name: (o) => o.label, created: (o) => created.get(o.key) ?? '' }, prefs.typeOrder)
      if (card.work_type_id && match('Type 없음')) options.push({ key: '', label: 'Type 없음' })
    }
  }
  function pick(o: PickOption) {
    if (!data.data) return
    const [all, allAliases] = data.data
    const aliases = allAliases.filter((a) => !a.user_id || a.user_id === user.id)
    const projectId = kind === 'project' ? o.key : card.group_project_id
    const p = all.find((x) => x.id === projectId)
    if (!p) return
    onPick(p.id, labelFor(p, aliases), kind === 'type' ? o.key || null : (card.work_type_id ?? null))
  }
  const keys = useListKeys(options, pick, onClose)
  const label = kind === 'project' ? 'Project 검색' : 'Type 검색'
  return (
    <div className="relative" data-testid="chip-picker">
      <input
        autoFocus
        aria-label={label}
        className="field !py-1 text-sm"
        placeholder={kind === 'project' ? 'Project 이름 · 별칭으로 찾기' : 'Type 찾기'}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          keys.setHi(0)
        }}
        onKeyDown={(e) => void keys.onKeyDown(e)}
        onBlur={onClose}
      />
      {data.error ? <ErrorNote error={data.error} /> : data.data ? <OptionList label={kind === 'project' ? 'Projects' : 'Types'} options={options} hi={keys.hi} setHi={keys.setHi} onPick={pick} empty="맞는 항목이 없습니다." /> : <p className="px-2 py-1.5 text-xs text-muted">불러오는 중…</p>}
    </div>
  )
}
