// A small Markdown renderer for the manual (docs/manual.md): headings with {#id} anchors, paragraphs,
// lists (one level), tables, block quotes, **bold**, `code` and [links](#anchor or /path).
// It builds React elements (no raw HTML), enough for the documents this app ships.
import { Fragment, type ReactNode } from 'react'
import { Link } from 'react-router'

/** inline: **bold**, `code`, [text](href) */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g
  let last = 0
  let m: RegExpExecArray | null
  let n = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const t = m[0]
    const k = `${key}-${n++}`
    if (t.startsWith('**')) out.push(<strong key={k}>{inline(t.slice(2, -2), k)}</strong>)
    else if (t.startsWith('`')) out.push(<code key={k} className="rounded bg-black/[0.06] px-1 text-[0.9em]">{t.slice(1, -1)}</code>)
    else {
      const [, label, href] = t.match(/\[([^\]]+)\]\(([^)]+)\)/)!
      out.push(
        href.startsWith('/') ? (
          <Link key={k} to={href} className="font-semibold text-primary hover:underline">
            {label}
          </Link>
        ) : (
          <a key={k} href={href} className="font-semibold text-primary hover:underline">
            {label}
          </a>
        ),
      )
    }
    last = m.index + t.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

const HEADING = { 1: 'font-display text-3xl font-bold', 2: 'mt-8 border-b border-black/10 pb-1 font-display text-xl font-bold', 3: 'mt-5 text-base font-bold' } as const

export function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r/g, '').split('\n')
  const blocks: ReactNode[] = []
  let i = 0
  const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
  while (i < lines.length) {
    const line = lines[i]
    const key = `b${i}`
    if (!line.trim()) {
      i++
      continue
    }
    const h = line.match(/^(#{1,3})\s+(.*?)(?:\s+\{#([\w-]+)\})?\s*$/)
    if (h) {
      const level = h[1].length as 1 | 2 | 3
      const Tag = `h${level}` as 'h1' | 'h2' | 'h3'
      blocks.push(
        <Tag key={key} id={h[3]} className={`${HEADING[level]} scroll-mt-24`}>
          {inline(h[2], key)}
        </Tag>,
      )
      i++
    } else if (line.startsWith('|')) {
      const rows: string[] = []
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++])
      const [head, , ...body] = rows
      blocks.push(
        <div key={key} className="my-3 overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                {cells(head).map((c, j) => (
                  <th key={j} className="border-b border-black/15 px-2 py-1.5 text-left font-semibold">
                    {inline(c, `${key}h${j}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri} className="align-top">
                  {cells(r).map((c, j) => (
                    <td key={j} className="border-b border-black/5 px-2 py-1.5">
                      {inline(c, `${key}r${ri}c${j}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
    } else if (/^\s*- /.test(line)) {
      const items: { text: string; sub: string[] }[] = []
      while (i < lines.length && /^\s*- /.test(lines[i])) {
        const nested = /^\s{2,}- /.test(lines[i])
        const text = lines[i].replace(/^\s*- /, '')
        if (nested && items.length) items[items.length - 1].sub.push(text)
        else items.push({ text, sub: [] })
        i++
      }
      blocks.push(
        <ul key={key} className="my-2 list-disc space-y-1 pl-5">
          {items.map((it, j) => (
            <li key={j}>
              {inline(it.text, `${key}i${j}`)}
              {it.sub.length > 0 && (
                <ul className="mt-1 list-[circle] space-y-1 pl-5">
                  {it.sub.map((s, k) => (
                    <li key={k}>{inline(s, `${key}i${j}s${k}`)}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>,
      )
    } else if (line.startsWith('>')) {
      const text: string[] = []
      while (i < lines.length && lines[i].startsWith('>')) text.push(lines[i++].replace(/^>\s?/, ''))
      blocks.push(
        <blockquote key={key} className="my-3 rounded-control border-l-4 border-primary/40 bg-primary/[0.05] px-3 py-2 text-sm">
          {inline(text.join(' '), key)}
        </blockquote>,
      )
    } else {
      const text: string[] = []
      while (i < lines.length && lines[i].trim() && !/^(#|\||\s*- |>)/.test(lines[i])) text.push(lines[i++])
      blocks.push(
        <p key={key} className="my-2">
          {inline(text.join(' '), key)}
        </p>,
      )
    }
  }
  return <Fragment>{blocks}</Fragment>
}
