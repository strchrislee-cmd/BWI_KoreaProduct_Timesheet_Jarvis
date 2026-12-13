import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useEffect } from 'react'
import { createPortal } from 'react-dom'

/**
 * A picture shown big over the page (2026-12-14), instead of a new browser tab: × · Esc · a click outside closes it,
 * ‹ › and the arrow keys go through the others.
 */
export function ImageViewer({ urls, index, onIndex, onClose }: { urls: string[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const many = urls.length > 1
  const go = (step: number) => onIndex((index + step + urls.length) % urls.length)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (many && e.key === 'ArrowRight') go(1)
      else if (many && e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const btn = 'absolute rounded-full bg-black/55 p-2 text-white hover:bg-black/75'
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4" role="dialog" aria-label="사진 크게 보기" onClick={onClose}>
      <img src={urls[index]} alt={`사진 ${index + 1}`} className="max-h-[90dvh] max-w-[92vw] rounded-control object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
      <button type="button" aria-label="사진 닫기" className={`${btn} right-4 top-4`} onClick={onClose}>
        <X size={20} />
      </button>
      {many && (
        <>
          <button type="button" aria-label="이전 사진" className={`${btn} left-4 top-1/2 -translate-y-1/2`} onClick={(e) => (e.stopPropagation(), go(-1))}>
            <ChevronLeft size={22} />
          </button>
          <button type="button" aria-label="다음 사진" className={`${btn} right-4 top-1/2 -translate-y-1/2`} onClick={(e) => (e.stopPropagation(), go(1))}>
            <ChevronRight size={22} />
          </button>
          <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-chip bg-black/55 px-2 py-0.5 text-xs text-white">
            {index + 1} / {urls.length}
          </span>
        </>
      )}
    </div>,
    document.body,
  )
}
