import { PenLine, Trash2, X } from 'lucide-react'
import { momentLabel, momentParts, type TaskMoment } from '../../domain/galaxy'
import { todayLocal } from '../../domain/time'

/** the day of a time, on this computer's calendar */
const dayOf = (iso: string) => todayLocal(new Date(iso))

/** one moment (2026-12-13; the star panel and the wiki): M number · title · who and when · Content · text with [[links]] · pictures · tags */
export function MomentItem({
  m,
  urls,
  nameOf,
  canEdit,
  onEdit,
  onDelete,
  onRemoveAiTag,
  onPickTaskId,
}: {
  m: TaskMoment
  urls: Record<string, string>
  nameOf: (id: string | null) => string
  canEdit: boolean
  onEdit: () => void
  onDelete: () => void
  onRemoveAiTag: (tag: string) => void
  onPickTaskId: (id: string) => void
}) {
  return (
    <li className="rounded-control border border-black/10 bg-white/70 p-2.5" data-testid="moment" data-moment={m.id}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold">
            {m.seq > 0 && (
              <span className="mr-1.5 rounded-chip px-1.5 py-0.5 text-xs font-semibold" style={{ backgroundColor: 'color-mix(in srgb, #C9A7FF 42%, white)' }}>
                {momentLabel(m)}
              </span>
            )}
            {m.title}
          </div>
          <div className="text-[11px] text-muted">
            {nameOf(m.author_id)} · {dayOf(m.created_at)}
            {m.edited_at ? ' · 고침' : ''}
          </div>
        </div>
        {canEdit && (
          <span className="flex shrink-0 gap-0.5">
            <button type="button" aria-label="모멘트 고치기" className="rounded-control p-1 text-muted hover:bg-black/5" onClick={onEdit}>
              <PenLine size={14} />
            </button>
            <button type="button" aria-label="모멘트 지우기" className="rounded-control p-1 text-danger hover:bg-danger-soft" onClick={onDelete}>
              <Trash2 size={14} />
            </button>
          </span>
        )}
      </div>
      {m.content && (
        <p className="mt-1 text-xs">
          <span className="text-muted">업무내용</span> {m.content}
        </p>
      )}
      {m.body && (
        <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">
          {momentParts(m.body).map((part, i) =>
            part.link ? (
              <button key={i} type="button" className="font-semibold text-[#1F5BE6] hover:underline" onClick={() => onPickTaskId(part.link!)}>
                {part.text}
              </button>
            ) : (
              <span key={i}>{part.text}</span>
            ),
          )}
        </p>
      )}
      {m.images.length > 0 && (
        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
          {m.images.map((path) =>
            urls[path] ? (
              <a key={path} href={urls[path]} target="_blank" rel="noreferrer">
                <img src={urls[path]} alt="모멘트 사진" className="aspect-video w-full rounded-control border border-black/10 object-cover" loading="lazy" />
              </a>
            ) : (
              <div key={path} className="aspect-video rounded-control bg-black/5" />
            ),
          )}
        </div>
      )}
      {(m.tags.length > 0 || m.ai_tags.length > 0) && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {m.tags.map((t) => (
            <span key={t} className="rounded-chip bg-[#E8F0FF] px-2 py-0.5 text-xs font-semibold text-[#1F5BE6]">
              #{t}
            </span>
          ))}
          {m.ai_tags.map((t) => (
            <span key={t} className="flex items-center gap-1 rounded-chip border border-dashed border-[#7C4DDB] px-2 py-0.5 text-xs font-semibold text-[#7C4DDB]" title="밤에 AI가 붙인 태그">
              <span className="text-[9px]">AI</span>#{t}
              {canEdit && (
                <button type="button" aria-label={`AI 태그 ${t} 지우기`} className="-mr-1 rounded-full p-0.5 hover:bg-[#7C4DDB]/10" onClick={() => onRemoveAiTag(t)}>
                  <X size={10} />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
    </li>
  )
}
