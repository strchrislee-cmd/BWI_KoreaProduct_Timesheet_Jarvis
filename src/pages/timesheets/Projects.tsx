import { Download, Eye, EyeOff, FolderOpen, History, Lock, Pencil, Plus, RotateCcw, Send, Trash2, Upload, X } from 'lucide-react'
import { Fragment, useState } from 'react'
import { ColorMenu, Swatch } from '../../components/ColorMenu'
import { askConfirm } from '../../components/confirm'
import { Button, Card, ErrorNote, Modal, Pill, TONE, cx } from '../../components/ui'
import { useStore, useUser } from '../../data/StoreContext'
import { buildProjectFile, parseProjectFile, planProjectImport, type ProjectImportPlan } from '../../domain/projectFile'
import { diffMaster, isNewProject, manualProjectRow, moveProjectTo, projectNumbers, type MasterDiff } from '../../domain/projects'
import type { GroupProject, MasterImportResult, MasterRow, ProjectKind } from '../../domain/types'
import { todayLocal } from '../../domain/time'
import { downloadBlob, loadExcel, sha256Hex } from '../../lib/files'
import { useT } from '../../lib/i18n'
import { categoryColor } from './colors'
import { nonworkColorKey, type NonworkItem } from '../../domain/nonwork'
import { GroupColorControl } from './GroupColor'
import { KIND_LABEL } from './projectUi'
import { useTimesheets } from './TimesheetsLayout'
import { useAsync } from '../../lib/hooks'
import {
  canAskToShare,
  canDeleteProject,
  canEditProject,
  canManageProject,
  canOpenToAll,
  canSeeDeletions,
  scopeChoices,
  scopeOf,
  scopeText,
  sharesToAnswer,
  SCOPE_LABEL,
  type ProjectDeletion,
  type ProjectScope,
  type ShareRequest,
} from '../../domain/projectScope'
import { WorkTypesCard } from './WorkTypesCard'
import { useColorPrefs } from './useColorPrefs'

const KINDS = ['project', 'timelog', 'local_section'] as const

interface Preview {
  fileName: string
  hash: string
  rows: MasterRow[]
  diff: MasterDiff
}

export function ProjectsPage() {
  const tr = useT()
  const { store } = useStore()
  const user = useUser()
  const { projects, usableProjects, orgProfiles: people, aliases, nonwork, latestImport, reloadMaster } = useTimesheets()
  const isAdmin = user.role === 'admin'
  /** L3s edit every project's name, ID code and No like admins (0024) */
  const editsAll = isAdmin || user.role === 'l3'
  /** the last column: delete / restore (admins and L3s) */
  const showActions = canSeeDeletions(user)
  const cols = showActions ? 8 : 7
  /** 적용범위 (0020): asking who the new project is for before it is added */
  const [scopeAsk, setScopeAsk] = useState<{ name: string; kind: ProjectKind; scope: ProjectScope } | null>(null)
  const requestsQ = useAsync(() => store.listShareRequests(), [store])
  const deletionsQ = useAsync(() => (canSeeDeletions(user) ? store.listProjectDeletions() : Promise.resolve([] as ProjectDeletion[])), [store, user.role])
  const requests = requestsQ.data ?? []
  const toAnswer = sharesToAnswer(requests, user)
  const personName = (id: string | null) => people.find((x) => x.id === id)?.name ?? (id ? '알 수 없음' : '관리자')
  const reloadAll = () => {
    reloadMaster()
    requestsQ.reload()
    deletionsQ.reload()
  }
  const [preview, setPreview] = useState<Preview | null>(null)
  const [result, setResult] = useState<MasterImportResult | null>(null)
  const [filter, setFilter] = useState<'all' | ProjectKind>('all')
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [error, setError] = useState<Error | null>(null)
  const [busy, setBusy] = useState(false)
  const [showHidden, setShowHidden] = useState(false)
  const [draft, setDraft] = useState<{ name: string; kind: ProjectKind }>({ name: '', kind: 'project' })
  const [note, setNote] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<GroupProject | null>(null)
  const [colorOf, setColorOf] = useState<{ project: GroupProject; anchor: DOMRect } | null>(null)
  /** the colour menu of one NON-WORK item (each has its own colour, per person) */
  const [nonworkColorOf, setNonworkColorOf] = useState<{ name: string; anchor: DOMRect } | null>(null)
  /** admins: the name of a new NON-WORK item */
  const [nonworkDraft, setNonworkDraft] = useState('')
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const [editingNo, setEditingNo] = useState<{ id: string; value: string } | null>(null)
  /** admins: the project whose Task ID code is being changed */
  const [editingCode, setEditingCode] = useState<{ id: string; value: string } | null>(null)
  const [listImport, setListImport] = useState<{ fileName: string; count: number; plan: ProjectImportPlan } | null>(null)
  const colors = useColorPrefs()

  const newOnes = projects.filter((p) => !p.hidden && isNewProject(p, latestImport))
  const hiddenCount = projects.filter((p) => p.hidden).length
  const shown = projects.filter((p) => (showHidden || !p.hidden) && (filter === 'all' || p.kind === filter))
  // No: the same whichever filter is on, counted over the projects in my lists (as the Daily Log dropdown);
  // hidden rows and the ones of people below me that are not in my lists get none
  const noOf = projectNumbers(usableProjects)
  const usableIds = new Set(usableProjects.map((p) => p.id))
  // the list file holds the team (admin) aliases; personal ones stay with each user
  const teamAliases = aliases.filter((a) => !a.user_id)
  const locked = () => setNote('🔒 관리자 설정이라 수정할 수 없습니다. 색과 내 별칭은 개인 설정으로 바꿀 수 있습니다.')

  async function onFile(file: File) {
    setError(null)
    setResult(null)
    try {
      const buf = await file.arrayBuffer()
      const hash = await sha256Hex(buf)
      const x = await loadExcel()
      const rows = x.parseMasterWorkbook(await x.loadWorkbook(buf))
      setPreview({ fileName: file.name, hash, rows, diff: diffMaster(projects, rows) })
    } catch (e) {
      setError(e as Error)
    }
  }

  async function apply() {
    if (!preview) return
    setBusy(true)
    try {
      setResult(await store.applyMasterImport({ fileName: preview.fileName, contentHash: preview.hash, rows: preview.rows }))
      setPreview(null)
      reloadMaster()
    } catch (e) {
      setError(e as Error)
    } finally {
      setBusy(false)
    }
  }

  async function addAlias(projectId: string) {
    const text = (drafts[projectId] ?? '').trim()
    if (!text) return
    try {
      await store.addAlias(projectId, text, !isAdmin) // L1–L3: personal alias, admins: team alias
      setDrafts({ ...drafts, [projectId]: '' })
      reloadMaster()
    } catch (e) {
      setError(e as Error)
    }
  }

  async function removeAlias(id: string, alias: string) {
    if (!(await askConfirm({ title: `별칭 ‘${alias}’을(를) 지울까요?`, message: '이 이름으로 들어온 기록은 다시 매핑해야 합니다.', confirm: '지우기' }))) return
    try {
      await store.deleteAlias(id)
      reloadMaster()
    } catch (e) {
      setError(e as Error)
    }
  }

  /** 추가 → first ask who it is for (하위 조직에도 반영할까요?) */
  function askScope() {
    if (!draft.name.trim()) return
    const below = scopeChoices(user, people).some((c) => c.scope === 'below' && !c.hint.includes('아직 없습니다'))
    setScopeAsk({ name: draft.name, kind: draft.kind, scope: isAdmin ? 'all' : below ? 'below' : 'me' })
  }

  async function addProject(ask: { name: string; kind: ProjectKind; scope: ProjectScope }) {
    const row = manualProjectRow(ask.name, ask.kind)
    if (!row.name) return
    setScopeAsk(null)
    setError(null)
    try {
      await store.addProject({ ...row, kind: ask.kind, scope: ask.scope })
      setDraft({ ...draft, name: '' })
      setNote(`‘${row.name}’ 추가됨 (${SCOPE_LABEL[ask.scope]}) · Daily Log 드롭다운에서 바로 쓸 수 있습니다.`)
      reloadAll()
    } catch (e) {
      setError(e as Error)
    }
  }

  async function changeScope(p: GroupProject, scope: ProjectScope) {
    setError(null)
    try {
      await store.setProjectScope(p.id, scope)
      setNote(`‘${p.name}’ 적용범위 → ${SCOPE_LABEL[scope]}${scope === 'all' ? '' : ` · ${user.name}`}`)
      reloadAll()
    } catch (e) {
      setError(e as Error)
    }
  }

  async function askShare(p: GroupProject) {
    setError(null)
    try {
      await store.requestProjectShare(p.id)
      setNote(`‘${p.name}’ 공개 요청을 보냈습니다 → ${personName(user.manager_id)}`)
      reloadAll()
    } catch (e) {
      setError(e as Error)
    }
  }

  async function decideShare(r: ShareRequest, approve: boolean, toAll: boolean) {
    const name = projects.find((x) => x.id === r.group_project_id)?.name ?? '프로젝트'
    setError(null)
    try {
      await store.decideProjectShare(r.id, approve, toAll)
      setNote(approve ? `‘${name}’ → ${toAll ? '전체에 공개' : '내 조직(하위 조직)에 공개'}했습니다` : `‘${name}’ 공개 요청을 거절했습니다`)
      reloadAll()
    } catch (e) {
      setError(e as Error)
    }
  }

  async function changeCode(p: GroupProject) {
    const value = editingCode?.value.trim().toUpperCase() ?? ''
    setEditingCode(null)
    if (!value || value === p.id_code) return
    setError(null)
    try {
      await store.setProjectIdCode(p.id, value)
      setNote(`‘${p.name}’ ID 코드 → ${value} · Task ID가 ${value}-0001처럼 바뀝니다.`)
      reloadMaster()
    } catch (e) {
      setError(e as Error)
    }
  }

  async function addNonwork() {
    setError(null)
    try {
      const name = nonworkDraft.replace(/\s+/g, ' ').trim()
      await store.addNonworkItem(name)
      setNonworkDraft('')
      setNote(`Non-Work ‘${name}’ 추가됨 · Daily Log 드롭다운에서 바로 쓸 수 있습니다.`)
      reloadMaster()
    } catch (e) {
      setError(e as Error)
    }
  }

  async function removeNonwork(item: NonworkItem) {
    if (!(await askConfirm({ title: `Non-Work ‘${item.name}’을(를) 목록에서 지울까요?`, message: '이미 적은 기록은 그대로 남습니다.', confirm: '지우기' }))) return
    setError(null)
    try {
      await store.deleteNonworkItem(item.id)
      setNote(`Non-Work ‘${item.name}’ 지움 · 이미 적은 기록은 그대로입니다.`)
      reloadMaster()
    } catch (e) {
      setError(e as Error)
    }
  }

  async function removeProject(p: GroupProject) {
    setConfirmDelete(null)
    setError(null)
    try {
      await store.removeProject(p.id)
      setNote(`‘${p.name}’ 삭제됨 · 기존 기록은 그대로이고, 삭제 이력에 남습니다. 숨긴 항목 보기에서 되돌릴 수 있습니다.`)
      reloadAll()
    } catch (e) {
      setError(e as Error)
    }
  }

  async function renameProject(p: GroupProject) {
    if (!renaming || renaming.name.trim() === p.name) return setRenaming(null)
    setError(null)
    try {
      await store.renameProject(p.id, renaming.name)
      setNote(`이름 변경: ‘${p.name}’ → ‘${renaming.name.replace(/\s+/g, ' ').trim()}’`)
      setRenaming(null)
      reloadMaster()
    } catch (e) {
      setError(e as Error)
    }
  }

  /** Give a project another No: it moves there inside its 대분류 (see moveProjectTo). */
  async function changeNo(p: GroupProject) {
    const target = Number(editingNo?.value)
    setEditingNo(null)
    const move = editingNo?.value.trim() ? moveProjectTo(projects, p.id, target) : null
    if (!move || (!move.updates.length && !move.clamped)) return
    setError(null)
    try {
      if (move.updates.length) await store.reorderProjects(move.updates)
      setNote(`‘${p.name}’ → No ${move.no}${move.clamped ? ` (${KIND_LABEL[p.kind]} 안에서만 옮길 수 있습니다)` : ''}`)
      reloadMaster()
    } catch (e) {
      setError(e as Error)
    }
  }

  /** 목록 저장: the whole list as a TeamEmbedded file (.json) */
  function saveList() {
    // the list everyone shares (전체); 나만 · 하위 조직 projects stay out of the file
    const file = buildProjectFile(projects.filter((p) => scopeOf(p) === 'all'), teamAliases)
    downloadBlob(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }), `teamembedded-projects-${todayLocal()}.json`)
    setNote(`프로젝트 목록 ${file.projects.length}개를 저장했습니다 · 목록 불러오기로 다시 읽을 수 있습니다.`)
  }

  async function onListFile(file: File) {
    setError(null)
    try {
      const parsed = parseProjectFile(await file.text())
      setListImport({ fileName: file.name, count: parsed.projects.length, plan: planProjectImport(projects, teamAliases, parsed) })
    } catch (e) {
      setError(e as Error)
    }
  }

  async function applyList() {
    if (!listImport) return
    const { plan } = listImport
    setBusy(true)
    setError(null)
    try {
      await store.importProjectList(plan)
      setListImport(null)
      setNote(`목록을 불러왔습니다 · 이름 변경 ${plan.renamed.length} · 추가 ${plan.inserts.length} · 순서 변경 ${plan.moved}`)
      reloadMaster()
    } catch (e) {
      setError(e as Error)
    } finally {
      setBusy(false)
    }
  }

  async function restoreProject(p: GroupProject) {
    setError(null)
    try {
      await store.restoreProject(p.id)
      setNote(`‘${p.name}’ 되돌림`)
      reloadAll()
    } catch (e) {
      setError(e as Error)
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={tr('Group master sheet')}>
          {isAdmin ? (
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-control border-2 border-dashed border-line px-4 py-6 text-center hover:bg-sage-light">
              <Upload className="text-primary" />
              <span className="font-semibold">Drop group master sheet (.xlsx exported from SharePoint)</span>
              <input
                type="file"
                accept=".xlsx"
                className="hidden"
                aria-label="Master sheet file"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = '' // allow picking the same file again
                  if (file) void onFile(file)
                }}
              />
            </label>
          ) : (
            <p className="flex items-start gap-1.5 text-sm text-muted">
              <Lock size={14} className="mt-0.5 shrink-0" /> 관리자 설정 · 마스터 시트는 관리자가 올립니다. 아래 표에서 내 별칭을 추가할 수 있습니다.
            </p>
          )}
          <p className="mt-2 text-xs text-muted">
            {latestImport ? `Last import: ${latestImport.created_at.slice(0, 10)} · ${latestImport.file_name} (${latestImport.source})` : 'No import yet.'}
          </p>
        </Card>

        <Card tone={newOnes.length ? 'accent' : 'white'}>
          <div className="font-display text-6xl font-extrabold" data-testid="new-count">
            {newOnes.length}
          </div>
          <p className="font-semibold">{tr('New since last import')}</p>
          <ul className="mt-2 space-y-1 text-sm">
            {newOnes.map((p) => (
              <li key={p.id} className="truncate">
                • {p.name}
              </li>
            ))}
          </ul>
        </Card>

        <Card tone="sage" title={tr('Automatic sync (Power Automate)')}>
          {isAdmin ? (
            <div className="space-y-1 text-sm">
              <p>POST the master .xlsx to:</p>
              <code className="block break-all rounded-chip bg-white px-2 py-1 text-xs">{window.location.origin}/api/ingest</code>
              <p>
                Header <code className="text-xs">x-teamembedded-token</code> = <code className="text-xs">INGEST_TOKEN</code>. See README → Power Automate.
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted">Configured by admins.</p>
          )}
        </Card>
      </div>

      <ErrorNote error={error} />
      {result && (
        <p className="rounded-control bg-sage px-4 py-2 text-sm font-semibold text-primary" role="status">
          {result.status === 'duplicate'
            ? 'This exact file was already imported — nothing changed.'
            : `Imported ${result.total} rows: ${result.added} new, ${result.missing} no longer listed${result.is_baseline ? ' (first import = baseline, nothing flagged NEW)' : ''}.`}
        </p>
      )}

      <Card
        title={tr('Project mapping')}
        action={
          <div className="flex flex-wrap items-center justify-end gap-1">
            {(['all', 'project', 'timelog', 'local_section'] as const).map((k) => (
              <button
                key={k}
                onClick={() => setFilter(k)}
                className={cx('rounded-control px-3 py-1 text-sm font-semibold', filter === k ? 'bg-primary text-white' : 'bg-sage-light')}
              >
                {k === 'all' ? tr('All') : KIND_LABEL[k]}
              </button>
            ))}
            {showActions && hiddenCount > 0 && (
              <button
                aria-pressed={showHidden}
                onClick={() => setShowHidden((v) => !v)}
                className={cx('ml-1 flex items-center gap-1 rounded-control px-3 py-1 text-sm font-semibold', showHidden ? 'bg-ink text-white' : 'bg-black/5 hover:bg-black/10')}
              >
                {showHidden ? <Eye size={14} /> : <EyeOff size={14} />} 숨긴 항목 보기 ({hiddenCount})
              </button>
            )}
          </div>
        }
      >
        {/* 0020: anyone adds a project (나만 · 하위 조직; 전체: admins and L3s) */}
        {(
          <form
            className="mb-3 flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              askScope()
            }}
          >
            <input
              aria-label="New project name"
              className="field !w-auto min-w-[260px] flex-1 !py-1.5 text-sm"
              placeholder="새 프로젝트 이름 (예: 2045--Compact Work Lamp)"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
            <select
              aria-label="New project kind"
              className="field !w-auto !py-1.5 text-sm"
              value={draft.kind}
              onChange={(e) => setDraft({ ...draft, kind: e.target.value as ProjectKind })}
            >
              {(['project', 'timelog', 'local_section'] as const).map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
            <Button type="submit" disabled={!draft.name.trim()}>
              <Plus size={16} /> 추가
            </Button>
            <span className="w-full text-xs text-muted">
              추가하면 <b>적용범위</b>를 묻습니다: 나만 · 하위 조직(나와 Org Chart에서 내 아래 사람들) · 전체(admin·L3). 직접 추가한 항목은 나중에 마스터 시트에 같은 이름으로 들어오면 자동으로 합쳐지고 전체가 됩니다(NEW 표시 없음). Timelog는 이름 앞에 <code>00.Timelog--</code>가 붙습니다.
            </span>
            {editsAll && (
              <span className="w-full text-xs text-muted">
                <b>No</b>와 <b>이름</b>은 더블클릭해서 고칠 수 있습니다. No를 바꾸면 같은 대분류 안에서 그 자리로 옮겨집니다. 마스터 시트에서 온 이름을 바꿔도 원래 시트 이름을 기억해, 예전 시트를 다시 올려도 같은 항목으로 맞춰집니다.
              </span>
            )}
          </form>
        )}
        {!isAdmin && (
          <p className="mb-3 flex items-start gap-2 rounded-control bg-black/[0.04] px-3 py-2 text-sm text-muted" data-testid="admin-lock-note">
            <Lock size={15} className="mt-0.5 shrink-0" />
            <span>
              {editsAll ? (
                <>
                  L3는 모든 프로젝트(전체 포함)의 <b className="text-ink">이름 · ID 코드 · No</b>를 더블클릭해서 고칠 수 있습니다. 삭제는 내 조직 프로젝트만 하고, 전체 프로젝트 삭제, 마스터 시트, 🔒 팀
                  별칭은 관리자 설정입니다.
                </>
              ) : (
                <>
                  내가 만들었거나 내 조직의 프로젝트(나만 · 하위 조직)는 이름과 ID 코드를 더블클릭해서 고치고, 적용범위를 바꿀 수 있습니다. 위로 넓히려면 <b className="text-ink">공개 요청</b>을
                  보내세요(직속 상위자가 승인). 삭제는 <b className="text-ink">admin과 L3</b>만 합니다. 전체 프로젝트, No 순서, 마스터 시트, 🔒 팀 별칭은 관리자 설정입니다.
                </>
              )}{' '}
              색과 <b className="text-ink">내 별칭</b>은 나에게만 적용되는 개인 설정입니다.
            </span>
          </p>
        )}
        {note && (
          <p className="mb-3 rounded-control bg-sage px-3 py-1.5 text-sm font-semibold text-primary" role="status">
            {note}
          </p>
        )}
        {toAnswer.length > 0 && (
          <div className="mb-3 space-y-1.5 rounded-control border border-accent/40 bg-white/80 px-3 py-2" data-testid="share-requests" role="region" aria-label="공개 요청">
            <p className="text-xs font-bold tracking-wide text-accent">공개 요청 {toAnswer.length}건</p>
            {toAnswer.map((r) => {
              const pr = projects.find((x) => x.id === r.group_project_id)
              return (
                <div key={r.id} className="flex flex-wrap items-center gap-2 text-sm" data-testid="share-request">
                  <span className="min-w-0 flex-1">
                    <b>{personName(r.requested_by)}</b>: ‘{pr?.name ?? '프로젝트'}’을(를) 내 조직에 공개해 달라고 합니다
                    {pr && <span className="ml-1 text-xs text-muted">(지금 {scopeText(pr, people)})</span>}
                  </span>
                  {(!isAdmin || people.some((x) => x.manager_id === user.id)) && (
                    <Button className="!px-2.5 !py-1 text-xs" onClick={() => void decideShare(r, true, false)}>
                      내 조직에 공개
                    </Button>
                  )}
                  {canOpenToAll(user) && (
                    <Button variant={isAdmin ? 'primary' : 'outline'} className="!px-2.5 !py-1 text-xs" onClick={() => void decideShare(r, true, true)}>
                      전체에 공개
                    </Button>
                  )}
                  <Button variant="danger" size="sm" onClick={() => void decideShare(r, false, false)}>
                    거절
                  </Button>
                </div>
              )
            })}
          </div>
        )}
        <div className="mb-2 flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" className="!px-3 !py-1.5" onClick={saveList}>
            <Download size={15} /> 목록 저장 (.json)
          </Button>
          {isAdmin && (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-control border border-primary bg-white/70 px-3 py-1.5 text-sm font-semibold text-primary hover:bg-white">
              <FolderOpen size={15} /> 목록 불러오기
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                aria-label="Project list file"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void onListFile(file)
                }}
              />
            </label>
          )}
        </div>
        <div className="overflow-auto">
          <table className="sheet">
            <thead>
              <tr>
                <th className="w-10">{tr('Color')}</th>
                <th className="num w-12">No</th>
                <th>
                  <span className="inline-flex items-center gap-1">
                    {tr('Group Project')}
                    {!editsAll && <Lock size={12} className="text-muted" aria-label="관리자 설정" />}
                  </span>
                </th>
                <th>{tr('Local aliases')}</th>
                <th>{tr('Status')}</th>
                <th title="누가 쓰는지: 나만 · 하위 조직(그 사람과 Org Chart에서 그 아래) · 전체">적용범위</th>
                <th className="w-20" title="Task ID 앞부분 (예: ANDO-0003). 더블클릭해서 바꿈 (전체 프로젝트는 admin·L3)">ID 코드</th>
                {showActions && <th className="w-28" />}
              </tr>
            </thead>
            <tbody>
              {KINDS.map((kind) => {
                const rows = shown.filter((p) => p.kind === kind)
                if (!rows.length) return null
                const visible = rows.filter((p) => !p.hidden)
                return (
                  <Fragment key={kind}>
                    {/* 대분류 header: common colour / random colours for every 소분류 below */}
                    <tr data-testid={`group-${kind}`} className="bg-black/[0.03]">
                      <td colSpan={cols} className="!py-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <GroupColorControl
                            label={KIND_LABEL[kind]}
                            items={visible.map((p) => ({ key: p.id, color: categoryColor('work', p, colors.prefs) }))}
                            colors={colors}
                          >
                            <span className="text-xs font-bold tracking-wide">{KIND_LABEL[kind]}</span>
                            <span className="text-xs text-muted">{visible.length}개</span>
                          </GroupColorControl>
                        </div>
                      </td>
                    </tr>
                    {rows.map((p) => {
                      const canEdit = canEditProject(p, user, people)
                      const canManage = canManageProject(p, user, people)
                      const pending = requests.find((r) => r.group_project_id === p.id && r.status === 'pending')
                      const myLast = requests.filter((r) => r.group_project_id === p.id && r.requested_by === user.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
                      const scope = scopeOf(p)
                      const mineAnchor = scope !== 'all' && (p.scope_owner ?? p.created_by) === user.id
                      return (
                      <tr key={p.id} className={cx(p.hidden && 'opacity-60')} data-testid="project-row" data-name={p.name}>
                        <td>
                          <span className="inline-flex" onClick={(e) => setColorOf({ project: p, anchor: e.currentTarget.getBoundingClientRect() })}>
                            <Swatch color={categoryColor('work', p, colors.prefs)} label={`Color of ${p.name}`} />
                          </span>
                        </td>
                        <td
                          className={cx('num font-mono text-xs text-muted', editsAll && !p.hidden && 'cursor-text')}
                          title={!usableIds.has(p.id) ? '내 목록에 없는 프로젝트 (내 아래 사람의 것)' : editsAll ? (p.hidden ? undefined : '더블클릭해서 번호 바꾸기') : '관리자 설정 · 수정 불가'}
                          onDoubleClick={() => (editsAll ? !p.hidden && usableIds.has(p.id) && setEditingNo({ id: p.id, value: String(noOf.get(p.id)) }) : locked())}
                        >
                          {editingNo?.id === p.id ? (
                            <input
                              aria-label={`No of ${p.name}`}
                              type="number"
                              min={1}
                              autoFocus
                              className="field !w-14 !px-1.5 !py-0.5 text-right font-mono text-xs"
                              value={editingNo.value}
                              onChange={(e) => setEditingNo({ id: p.id, value: e.target.value })}
                              onFocus={(e) => e.target.select()}
                              onBlur={() => void changeNo(p)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') e.currentTarget.blur()
                                if (e.key === 'Escape') setEditingNo(null)
                              }}
                            />
                          ) : (
                            (noOf.get(p.id) ?? '–')
                          )}
                        </td>
                        <td className="font-semibold">
                          {renaming?.id === p.id ? (
                            <form
                              className="flex items-center gap-1"
                              onSubmit={(e) => {
                                e.preventDefault()
                                void renameProject(p)
                              }}
                            >
                              <input
                                aria-label="Project name"
                                autoFocus
                                className="field !py-1 text-sm"
                                value={renaming.name}
                                onChange={(e) => setRenaming({ id: p.id, name: e.target.value })}
                                onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)}
                              />
                              <Button type="submit" className="whitespace-nowrap !px-2.5 !py-1 text-xs">
                                저장
                              </Button>
                            </form>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1.5"
                              title={canEdit ? undefined : '관리자 설정 · 수정 불가'}
                              onDoubleClick={() => (canEdit ? !p.hidden && setRenaming({ id: p.id, name: p.name }) : locked())}
                            >
                              <span>
                                {p.name}
                                {p.sheet_name && (
                                  <span className="block text-[11px] font-normal text-muted" title="마스터 시트에 적힌 이름 (다시 올려도 이 항목으로 맞춰짐)">
                                    시트 이름: {p.sheet_name}
                                  </span>
                                )}
                              </span>
                              {canEdit && !p.hidden && (
                                <button
                                  aria-label={`Rename ${p.name}`}
                                  title="이름 바꾸기"
                                  className="rounded-chip p-1 text-muted hover:bg-black/5"
                                  onClick={() => setRenaming({ id: p.id, name: p.name })}
                                >
                                  <Pencil size={13} />
                                </button>
                              )}
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="flex flex-wrap items-center gap-1">
                            {aliases
                              .filter((a) => a.group_project_id === p.id)
                              .map((a) =>
                                a.user_id ? (
                                  // personal alias: applies only to that person's own time
                                  <Pill key={a.id} tone="green" className="border border-dashed border-primary/40">
                                    <span title="내 별칭 · 나에게만 적용 (개인 설정)">
                                      <span className="mr-1 text-[10px] font-bold opacity-70">{a.user_id === user.id ? '내' : '개인'}</span>
                                      {a.alias}
                                    </span>
                                    <button aria-label={`Remove alias ${a.alias}`} className="ml-1 rounded-full hover:bg-danger-soft hover:text-danger" onClick={() => void removeAlias(a.id, a.alias)}>
                                      <X size={12} />
                                    </button>
                                  </Pill>
                                ) : (
                                  <Pill key={a.id} tone="blue">
                                    <span title={isAdmin ? '팀 별칭 · 모두에게 적용' : '관리자 설정 · 수정 불가'} className="inline-flex items-center">
                                      {!isAdmin && <Lock size={10} className="mr-1" aria-label="관리자 설정" />}
                                      {a.alias}
                                    </span>
                                    {isAdmin && (
                                      <button aria-label={`Remove alias ${a.alias}`} className="ml-1 rounded-full hover:bg-danger-soft hover:text-danger" onClick={() => void removeAlias(a.id, a.alias)}>
                                        <X size={12} />
                                      </button>
                                    )}
                                  </Pill>
                                ),
                              )}
                            {!p.hidden && (
                              <span className="flex items-center">
                                <input
                                  aria-label={`Add alias for ${p.name}`}
                                  className="cell-input !w-28 text-xs"
                                  placeholder={isAdmin ? '+ alias' : '+ 내 별칭'}
                                  value={drafts[p.id] ?? ''}
                                  onChange={(e) => setDrafts({ ...drafts, [p.id]: e.target.value })}
                                  onKeyDown={(e) => e.key === 'Enter' && void addAlias(p.id)}
                                />
                                {(drafts[p.id] ?? '').trim() && (
                                  <button aria-label="Save alias" className="rounded-control p-1 hover:bg-sage-light" onClick={() => void addAlias(p.id)}>
                                    <Plus size={14} />
                                  </button>
                                )}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className="flex flex-wrap gap-1">
                            {p.hidden ? (
                              <Pill>숨김</Pill>
                            ) : isNewProject(p, latestImport) ? (
                              <Pill tone="orange">NEW</Pill>
                            ) : p.status === 'missing' ? (
                              <Pill>{tr('Not in sheet')}</Pill>
                            ) : (
                              <Pill tone="green">{tr('Active')}</Pill>
                            )}
                            {p.manual && <Pill tone="blue">직접 추가</Pill>}
                          </span>
                        </td>
                        <td data-testid="scope-cell">
                          <div className="flex flex-wrap items-center gap-1">
                            {canManage && !p.hidden ? (
                              <select
                                aria-label={`Scope of ${p.name}`}
                                className="field !w-auto !py-0.5 text-xs"
                                value={scope === 'all' || mineAnchor ? scope : 'current'}
                                onChange={(e) => e.target.value !== 'current' && void changeScope(p, e.target.value as ProjectScope)}
                              >
                                {scope !== 'all' && !mineAnchor && <option value="current">{scopeText(p, people)}</option>}
                                <option value="me">{SCOPE_LABEL.me}{scope !== 'all' && !mineAnchor ? ' (나로)' : ''}</option>
                                <option value="below">{SCOPE_LABEL.below}{scope !== 'all' && !mineAnchor ? ' (내 조직으로)' : ''}</option>
                                {(canOpenToAll(user) || scope === 'all') && <option value="all">{SCOPE_LABEL.all}</option>}
                              </select>
                            ) : (
                              <Pill tone={scope === 'all' ? undefined : 'blue'}>{scopeText(p, people)}</Pill>
                            )}
                            {pending ? (
                              <Pill tone="orange">
                                <span title={`${personName(pending.requested_by)} → ${personName(pending.approver_id)}`}>공개 요청 중 · {personName(pending.approver_id)}</span>
                              </Pill>
                            ) : (
                              <>
                                {myLast?.status === 'denied' && <Pill>공개 거절됨</Pill>}
                                {canAskToShare(p, user, people) && (
                                  <button
                                    aria-label={`Ask to share ${p.name}`}
                                    title={`${personName(user.manager_id)}에게 그 사람의 조직(하위 조직)에 공개해 달라고 요청합니다`}
                                    className="inline-flex items-center gap-1 rounded-chip px-1.5 py-0.5 text-xs font-semibold text-primary hover:bg-sage-light"
                                    onClick={() => void askShare(p)}
                                  >
                                    <Send size={12} /> 공개 요청
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                        <td
                          className={cx('font-mono text-xs', canEdit && 'cursor-text')}
                          title={canEdit ? '더블클릭해서 ID 코드 바꾸기 (Task ID 앞부분)' : 'Task ID 앞부분 · 관리자 설정'}
                          onDoubleClick={() => canEdit && setEditingCode({ id: p.id, value: p.id_code ?? '' })}
                        >
                          {editingCode?.id === p.id ? (
                            <input
                              aria-label={`ID code of ${p.name}`}
                              autoFocus
                              maxLength={6}
                              className="field !w-20 !px-1.5 !py-0.5 font-mono text-xs uppercase"
                              value={editingCode.value}
                              onChange={(e) => setEditingCode({ id: p.id, value: e.target.value.toUpperCase() })}
                              onFocus={(e) => e.target.select()}
                              onBlur={() => void changeCode(p)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') e.currentTarget.blur()
                                if (e.key === 'Escape') setEditingCode(null)
                              }}
                            />
                          ) : (
                            <span data-testid="id-code">{p.id_code ?? '—'}</span>
                          )}
                        </td>
                        {showActions && (
                          <td className="text-right">
                            {p.system_key && !canDeleteProject(p, user, people) ? (
                              <span className="whitespace-nowrap text-xs text-muted" title="기본 항목은 admin만 삭제합니다">기본 항목</span>
                            ) : !canDeleteProject(p, user, people) ? (
                              <span className="text-xs text-muted" title={scope === 'all' ? '전체 프로젝트는 admin만 삭제합니다' : '다른 조직의 프로젝트'}>
                                <Lock size={13} aria-label="삭제 불가" />
                              </span>
                            ) : p.hidden ? (
                              <Button variant="edit" size="sm" className="whitespace-nowrap" aria-label={`Restore ${p.name}`} onClick={() => void restoreProject(p)}>
                                <RotateCcw size={14} /> 되돌리기
                              </Button>
                            ) : (
                              <button
                                aria-label={`Remove ${p.name}`}
                                title="삭제 (숨김 · 되돌리기 가능 · 삭제 이력에 남음)"
                                className={cx('rounded-control p-1.5', TONE.dangerText)}
                                onClick={() => setConfirmDelete(p)}
                              >
                                <Trash2 size={15} />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                      )
                    })}
                  </Fragment>
                )
              })}
              {filter === 'all' && (
                <>
                  {/* NON-WORK: the Daily Log's 점심 · 휴식 · 퇴근 …, a list admins add to (0018); each item its own colour */}
                  <tr data-testid="group-nonwork" className="bg-black/[0.03]">
                    <td colSpan={cols} className="!py-1.5">
                      <span className="text-xs font-bold tracking-wide">NON-WORK</span>
                      <span className="ml-2 text-xs text-muted">{nonwork.length}개 · 색은 항목마다 내 색</span>
                    </td>
                  </tr>
                  {nonwork.map((item) => (
                    <tr key={item.id} data-testid="nonwork-row" data-name={item.name}>
                      <td>
                        <span className="inline-flex" onClick={(e) => setNonworkColorOf({ name: item.name, anchor: e.currentTarget.getBoundingClientRect() })}>
                          <Swatch color={categoryColor('nonwork', undefined, colors.prefs, item.name)} label={`Color of ${item.name}`} />
                        </span>
                      </td>
                      <td className="num font-mono text-xs text-muted">–</td>
                      <td className="font-semibold">{item.name}</td>
                      <td className="text-xs text-muted">—</td>
                      <td className="text-xs text-muted">Non-Work</td>
                      <td className="text-xs text-muted">전체</td>
                      <td className="text-xs text-muted">—</td>
                      {showActions && (
                        <td className="text-right">
                          {isAdmin && (
                            <button
                              aria-label={`Remove ${item.name}`}
                              title="Non-Work 지우기 (이미 적은 기록은 그대로)"
                              className={cx('rounded-control p-1.5', TONE.dangerText)}
                              onClick={() => void removeNonwork(item)}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                  {isAdmin && (
                    <tr data-testid="nonwork-add">
                      <td colSpan={cols}>
                        <form
                          className="flex items-center gap-2"
                          onSubmit={(e) => {
                            e.preventDefault()
                            void addNonwork()
                          }}
                        >
                          <input aria-label="New Non-Work" className="field !w-56 !py-1 text-sm" placeholder="Non-Work 추가 (예: 교육, 이동)" maxLength={40} value={nonworkDraft} onChange={(e) => setNonworkDraft(e.target.value)} />
                          <Button type="submit" variant="outline" className="!px-2 !py-1 text-xs" disabled={!nonworkDraft.trim()}>
                            <Plus size={14} /> Non-Work 추가
                          </Button>
                        </form>
                      </td>
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {showActions && (
        <Card
          title={
            <span className="inline-flex items-center gap-2">
              <History size={18} /> 삭제 이력
            </span>
          }
        >
          <div data-testid="deletion-history">
            <p className="mb-2 text-xs text-muted">{isAdmin ? '모든 프로젝트의 삭제(숨김)와 되돌림 기록입니다.' : '내 조직 프로젝트의 삭제(숨김)와 되돌림 기록입니다. 전체 프로젝트는 admin이 삭제합니다.'}</p>
            {(deletionsQ.data ?? []).length === 0 ? (
              <p className="text-sm text-muted">아직 삭제한 프로젝트가 없습니다.</p>
            ) : (
              <div className="overflow-auto">
                <table className="sheet">
                  <thead>
                    <tr>
                      <th>언제</th>
                      <th>누가</th>
                      <th>프로젝트</th>
                      <th>ID 코드</th>
                      <th>적용범위</th>
                      <th>되돌림</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...(deletionsQ.data ?? [])]
                      .sort((a, b) => b.deleted_at.localeCompare(a.deleted_at))
                      .map((d) => (
                        <tr key={d.id} data-testid="deletion-row">
                          <td className="whitespace-nowrap font-mono text-xs">{when(d.deleted_at)}</td>
                          <td>{personName(d.deleted_by)}</td>
                          <td className="font-semibold">{d.name}</td>
                          <td className="font-mono text-xs">{d.id_code ?? '—'}</td>
                          <td className="text-xs">{scopeText(d, people)}</td>
                          <td className="text-xs text-muted">{d.restored_at ? `${when(d.restored_at)} · ${personName(d.restored_by)}` : '—'}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>
      )}

      <div className="mt-4">
        <WorkTypesCard />
      </div>

      {scopeAsk && (
        <Modal title="하위 조직에도 반영할까요?" onClose={() => setScopeAsk(null)}>
          <p className="mb-3 text-sm">
            <strong>{manualProjectRow(scopeAsk.name, scopeAsk.kind).name}</strong> · 누가 이 프로젝트를 쓰게 할까요? 나중에 적용범위 칸에서 바꿀 수 있습니다.
          </p>
          <div className="space-y-2" role="radiogroup" aria-label="적용범위">
            {scopeChoices(user, people).map((c) => (
              <label key={c.scope} className={cx('flex cursor-pointer items-start gap-2 rounded-control border px-3 py-2', scopeAsk.scope === c.scope ? 'border-primary bg-sage-light' : 'border-line')}>
                <input type="radio" name="scope" className="mt-1" checked={scopeAsk.scope === c.scope} onChange={() => setScopeAsk({ ...scopeAsk, scope: c.scope })} />
                <span>
                  <span className="font-semibold">{c.label}</span>
                  <span className="block text-xs text-muted">{c.hint}</span>
                </span>
              </label>
            ))}
          </div>
          {!canOpenToAll(user) && <p className="mt-2 text-xs text-muted">전체 공개는 admin·L3가 합니다. 추가한 뒤 적용범위 칸의 ‘공개 요청’으로 직속 상위자에게 요청할 수 있습니다.</p>}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="neutral" onClick={() => setScopeAsk(null)}>
              취소
            </Button>
            <Button onClick={() => void addProject(scopeAsk)}>추가</Button>
          </div>
        </Modal>
      )}

      {colorOf && (
        <ColorMenu
          key={colorOf.project.id}
          anchor={colorOf.anchor}
          title={colorOf.project.name}
          note="내 색상입니다. Daily Log의 같은 카테고리 색과 함께 바뀝니다."
          value={categoryColor('work', colorOf.project, colors.prefs)}
          isCustom={colors.isCustom(colorOf.project.id)}
          saved={colors.prefs.palette}
          onPick={(hex) => void colors.setCategoryColor(colorOf.project.id, hex)}
          onSave={(hex) => void colors.savePreset(hex)}
          onRemoveSaved={(hex) => void colors.removePreset(hex)}
          onClose={() => setColorOf(null)}
        />
      )}

      {nonworkColorOf && (
        <ColorMenu
          key={`nonwork:${nonworkColorOf.name}`}
          anchor={nonworkColorOf.anchor}
          title={`Non-Work · ${nonworkColorOf.name}`}
          note="내 색상입니다. Daily Log의 같은 Non-Work 색과 함께 바뀝니다."
          value={categoryColor('nonwork', undefined, colors.prefs, nonworkColorOf.name)}
          isCustom={colors.isCustom(nonworkColorKey(nonworkColorOf.name))}
          saved={colors.prefs.palette}
          onPick={(hex) => void colors.setCategoryColor(nonworkColorKey(nonworkColorOf.name), hex)}
          onSave={(hex) => void colors.savePreset(hex)}
          onRemoveSaved={(hex) => void colors.removePreset(hex)}
          onClose={() => setNonworkColorOf(null)}
        />
      )}

      {confirmDelete && (
        <Modal title="프로젝트 삭제" onClose={() => setConfirmDelete(null)}>
          <p className="text-sm">
            <strong>{confirmDelete.name}</strong>을(를) 삭제할까요?
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
            <li>목록과 드롭다운에서 사라집니다 ({scopeText(confirmDelete, people)}). 이미 적은 기록의 프로젝트는 그대로입니다.</li>
            <li>
              <strong className="text-ink">삭제 이력</strong>에 누가 언제 지웠는지 남고, 숨긴 항목 보기에서 되돌릴 수 있습니다.
            </li>
            {confirmDelete.system_key && (
              <li data-testid="builtin-delete-note">
                <strong className="text-ink">기본 항목</strong>입니다. 모두의 Daily Log 드롭다운에서 빠지고, 그 이름을 적으면 매핑되지 않은 글로 남습니다.
              </li>
            )}
          </ul>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="neutral" onClick={() => setConfirmDelete(null)}>
              취소
            </Button>
            <Button variant="dangerStrong" onClick={() => void removeProject(confirmDelete)}>
              삭제
            </Button>
          </div>
        </Modal>
      )}

      {listImport && <ListImportReview {...listImport} busy={busy} onCancel={() => setListImport(null)} onApply={() => void applyList()} />}

      {preview && (
        <Modal title="Review master import" onClose={() => setPreview(null)} wide>
          <p className="mb-3 text-sm text-muted">
            {preview.fileName} · {preview.rows.length} numbered rows
            {!latestImport && ' · first import: it becomes the baseline, so nothing is flagged NEW'}
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <h3 className="mb-1 font-bold text-accent">New ({preview.diff.added.length})</h3>
              <ul className="space-y-1 text-sm">{preview.diff.added.map((a) => <li key={a.row.name}>+ {a.row.name}</li>)}</ul>
            </div>
            <div>
              <h3 className="mb-1 font-bold">Matched ({preview.diff.matched.length})</h3>
              <ul className="space-y-1 text-sm text-muted">
                {preview.diff.matched.map((m) => (
                  <li key={m.project.id}>{m.row.name !== m.project.name ? `${m.project.name} → ${m.row.name}` : m.row.name}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="mb-1 font-bold">No longer listed ({preview.diff.missing.length})</h3>
              <ul className="space-y-1 text-sm text-muted">{preview.diff.missing.map((p) => <li key={p.id}>– {p.name}</li>)}</ul>
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="neutral" onClick={() => setPreview(null)}>
              Cancel
            </Button>
            <Button onClick={() => void apply()} disabled={busy}>
              {busy ? 'Importing…' : 'Apply import'}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}

/** 2026-11-30 14:05 (local time) */
const when = (iso: string) => {
  const d = new Date(iso)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}

/** Preview of loading a TeamEmbedded project list file (what changes before anything is saved). */
function ListImportReview({
  fileName,
  count,
  plan,
  busy,
  onCancel,
  onApply,
}: {
  fileName: string
  count: number
  plan: ProjectImportPlan
  busy: boolean
  onCancel: () => void
  onApply: () => void
}) {
  const sections: { title: string; items: string[] }[] = [
    { title: '이름 변경', items: plan.renamed.map((r) => `${r.from} → ${r.to}`) },
    { title: '추가', items: plan.inserts.map((i) => `+ ${i.name}`) },
    { title: '다시 표시', items: plan.shown },
    { title: '숨김', items: plan.hiddenNow },
    { title: '별칭 추가', items: [...plan.inserts.flatMap((i) => i.aliases), ...plan.aliasInserts.map((a) => a.alias)] },
    { title: '건너뜀', items: plan.skipped.map((s) => `${s.name} (${s.reason})`) },
    { title: '파일에 없어 그대로 둠', items: plan.untouched },
  ].filter((s) => s.items.length)
  const changes = plan.updates.length + plan.inserts.length + plan.aliasInserts.length
  return (
    <Modal title="Review project list" onClose={onCancel} wide>
      <p className="mb-3 text-sm text-muted">
        {fileName} · {count}개 항목{plan.moved > 0 && ` · 순서(No)가 바뀌는 항목 ${plan.moved}개`}
      </p>
      {changes === 0 && <p className="mb-3 rounded-control bg-sage px-3 py-2 text-sm font-semibold text-primary">지금 목록과 같아서 바뀌는 내용이 없습니다.</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {sections.map((s) => (
          <div key={s.title} className="min-w-0">
            <h3 className="mb-1 font-bold">
              {s.title} ({s.items.length})
            </h3>
            <ul className="space-y-0.5 text-sm text-muted">
              {s.items.map((it, i) => (
                <li key={i} className="break-words">
                  {it}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="neutral" onClick={onCancel}>
          취소
        </Button>
        <Button onClick={onApply} disabled={busy || changes === 0}>
          {busy ? '불러오는 중…' : '불러오기 적용'}
        </Button>
      </div>
    </Modal>
  )
}
