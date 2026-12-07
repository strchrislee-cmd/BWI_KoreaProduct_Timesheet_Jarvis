import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button } from './ui'

/**
 * 앱 안 확인 창 (2026-12-07, design/README.md): instead of the browser's confirm(), so the buttons follow the
 * design colours — 취소 grey, a delete solid red, anything else solid blue. `askConfirm` resolves to true when
 * the person presses the confirm button; 취소, Esc or a click outside resolve to false. ConfirmHost (main.tsx)
 * shows one at a time.
 */
export interface ConfirmOptions {
  title: string
  message?: ReactNode
  /** the confirm button's label, e.g. 삭제 · 지우기 · 요청 취소 */
  confirm: string
  /** danger (default): solid red — removes something. primary: solid blue */
  tone?: 'danger' | 'primary'
  cancel?: string
}

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void }
let show: ((p: Pending) => void) | null = null

export function askConfirm(opts: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (show) show({ ...opts, resolve })
    else resolve(window.confirm([opts.title, typeof opts.message === 'string' ? opts.message : ''].filter(Boolean).join('\n\n')))
  })
}

/** askConfirm, then `action` only when the person pressed the confirm button (for onClick handlers) */
export function confirmThen(opts: ConfirmOptions, action: () => unknown): void {
  void askConfirm(opts).then((ok) => {
    if (ok) void action()
  })
}

export function ConfirmHost() {
  const [pending, setPending] = useState<Pending | null>(null)
  useEffect(() => {
    show = (p) =>
      setPending((cur) => {
        cur?.resolve(false)
        return p
      })
    return () => {
      show = null
    }
  }, [])
  useEffect(() => {
    if (!pending) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') done(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  if (!pending) return null
  function done(ok: boolean) {
    pending?.resolve(ok)
    setPending(null)
  }
  const danger = (pending.tone ?? 'danger') === 'danger'
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/25 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && done(false)}>
      <div role="dialog" aria-modal="true" aria-label={pending.title} data-testid="confirm-dialog" className="glass-strong w-full max-w-md rounded-menu p-5">
        <h2 className="text-lg font-bold">{pending.title}</h2>
        {pending.message && <div className="mt-2 whitespace-pre-line text-sm text-muted">{pending.message}</div>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="neutral" autoFocus={danger} onClick={() => done(false)}>
            {pending.cancel ?? '취소'}
          </Button>
          <Button variant={danger ? 'dangerStrong' : 'primary'} autoFocus={!danger} onClick={() => done(true)}>
            {pending.confirm}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
