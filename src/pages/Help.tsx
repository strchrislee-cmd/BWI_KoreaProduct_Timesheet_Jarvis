import { X } from 'lucide-react'
import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router'
import manual from '../../docs/manual.md?raw'
import { Button, Card } from '../components/ui'
import { Markdown } from '../lib/markdown'

/**
 * 도움말: the user manual (docs/manual.md — one source for the repository and the app). Its terms are
 * the names used on screen; when a name changes, the screen and this document change together.
 */
export function Help() {
  const { hash, key } = useLocation()
  const navigate = useNavigate()
  // 닫기: back to the screen it was opened from (or Timesheets when opened directly)
  const close = () => (key !== 'default' ? navigate(-1) : navigate('/timesheets'))
  // a link like /help#daily-kanban opens at that section
  useEffect(() => {
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'start' })
  }, [hash])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })
  return (
    <Card>
      {/* stays at the top while scrolling */}
      <div className="sticky top-3 z-10 -mb-9 flex justify-end">
        <Button variant="outline" className="shadow-sm" onClick={close} aria-label="Close help">
          <X size={16} /> 닫기
        </Button>
      </div>
      <article className="max-w-4xl text-[15px] leading-relaxed" data-testid="manual">
        <Markdown source={manual} />
      </article>
    </Card>
  )
}
