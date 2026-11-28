import { useEffect } from 'react'
import { useLocation } from 'react-router'
import manual from '../../docs/manual.md?raw'
import { Card } from '../components/ui'
import { Markdown } from '../lib/markdown'

/**
 * 도움말: the user manual (docs/manual.md — one source for the repository and the app). Its terms are
 * the names used on screen; when a name changes, the screen and this document change together.
 */
export function Help() {
  const { hash } = useLocation()
  // a link like /help#daily-kanban opens at that section
  useEffect(() => {
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'start' })
  }, [hash])
  return (
    <Card>
      <article className="max-w-4xl text-[15px] leading-relaxed" data-testid="manual">
        <Markdown source={manual} />
      </article>
    </Card>
  )
}
