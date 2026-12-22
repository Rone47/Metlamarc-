import type { ReactNode } from 'react'

// A small, safe Markdown reader for Learning Hub content written by admins.
// It builds React elements (never raw HTML), so nothing in the text can run.
//
// Supported: # / ## / ### headings, paragraphs, - and 1. lists, > notes,
// ``` code blocks, | tables |, --- rules, and inline `code`, **bold**,
// *italic* and [links](https://...).

export type MdBlock =
  | { type: 'h'; level: 2 | 3; text: string; id: string }
  | { type: 'p'; text: string }
  | { type: 'ul' | 'ol'; items: string[] }
  | { type: 'quote'; text: string }
  | { type: 'code'; lang: string; text: string }
  | { type: 'table'; head: string[]; rows: string[][] }
  | { type: 'hr' }

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[`*_[\]()]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim())

export function parseMarkdown(src: string): MdBlock[] {
  const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n')
  const out: MdBlock[] = []
  const ids = new Set<string>()
  let i = 0
  const uniqueId = (text: string) => {
    const base = slugify(text) || 'section'
    let id = base
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`
    ids.add(id)
    return id
  }
  while (i < lines.length) {
    const line = lines[i]
    const t = line.trim()
    if (!t) {
      i++
      continue
    }
    const fence = t.match(/^```\s*([\w+-]*)/)
    if (fence) {
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) body.push(lines[i++])
      i++
      out.push({ type: 'code', lang: fence[1] || '', text: body.join('\n') })
      continue
    }
    const h = t.match(/^(#{1,3})\s+(.+)$/)
    if (h) {
      const text = h[2].trim()
      out.push({ type: 'h', level: h[1].length === 3 ? 3 : 2, text, id: uniqueId(text) })
      i++
      continue
    }
    if (/^(-{3,}|\*{3,})$/.test(t)) {
      out.push({ type: 'hr' })
      i++
      continue
    }
    if (t.startsWith('>')) {
      const body: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) body.push(lines[i++].trim().replace(/^>\s?/, ''))
      out.push({ type: 'quote', text: body.join(' ') })
      continue
    }
    if (t.startsWith('|') && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1].trim())) {
      const head = cells(t)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cells(lines[i++]))
      out.push({ type: 'table', head, rows })
      continue
    }
    const listRe = /^(\s*)([-*]|\d+[.)])\s+(.*)$/
    const li = line.match(listRe)
    if (li) {
      const ordered = /\d/.test(li[2])
      const items: string[] = []
      while (i < lines.length) {
        const m = lines[i].match(listRe)
        if (m && /\d/.test(m[2]) === ordered) {
          items.push(m[3])
          i++
        } else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) {
          items[items.length - 1] += ` ${lines[i].trim()}`
          i++
        } else break
      }
      out.push({ type: ordered ? 'ol' : 'ul', items })
      continue
    }
    const para: string[] = []
    while (i < lines.length && lines[i].trim() && !/^(```|#{1,3}\s|>|\|)/.test(lines[i].trim()) && !listRe.test(lines[i]) && !/^(-{3,}|\*{3,})$/.test(lines[i].trim())) para.push(lines[i++].trim())
    out.push({ type: 'p', text: para.join(' ') })
  }
  return out
}

const SAFE_URL = /^(https?:\/\/|\/|#|mailto:)/i

/** Inline formatting: `code`, **bold**, *italic*, [text](url). */
export function inline(text: string, keyBase = 'i'): ReactNode[] {
  const out: ReactNode[] = []
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(\[[^\]]+\]\([^)\s]+\))/g
  let last = 0
  let m: RegExpExecArray | null
  let n = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const tok = m[0]
    const key = `${keyBase}-${n++}`
    if (m[1]) out.push(<code key={key}>{tok.slice(1, -1)}</code>)
    else if (m[2]) out.push(<strong key={key}>{tok.slice(2, -2)}</strong>)
    else if (m[3]) out.push(<em key={key}>{tok.slice(1, -1)}</em>)
    else {
      const lm = tok.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)
      const href = lm?.[2] || ''
      if (lm && SAFE_URL.test(href)) {
        const external = /^https?:/i.test(href)
        out.push(
          <a key={key} href={href} {...(external ? { target: '_blank', rel: 'noreferrer noopener' } : {})}>
            {lm[1]}
          </a>,
        )
      } else out.push(lm?.[1] || tok)
    }
    last = m.index + tok.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export function Markdown({ source, blocks: given, className = '' }: { source?: string; blocks?: MdBlock[]; className?: string }) {
  const blocks = given || parseMarkdown(source || '')
  return (
    <div className={`md ${className}`}>
      {blocks.map((b, i) => {
        const k = `b${i}`
        switch (b.type) {
          case 'h':
            return b.level === 2 ? (
              <h2 key={k} id={b.id}>
                {inline(b.text, k)}
              </h2>
            ) : (
              <h3 key={k} id={b.id}>
                {inline(b.text, k)}
              </h3>
            )
          case 'p':
            return <p key={k}>{inline(b.text, k)}</p>
          case 'ul':
          case 'ol': {
            const Tag = b.type
            return (
              <Tag key={k}>
                {b.items.map((it, j) => {
                  const task = it.match(/^\[( |x|X)\]\s+(.*)$/)
                  return task ? (
                    <li key={j} className="md-task">
                      <span className={`md-box${task[1] === ' ' ? '' : ' is-done'}`} aria-hidden="true" />
                      <span>{inline(task[2], `${k}-${j}`)}</span>
                    </li>
                  ) : (
                    <li key={j}>{inline(it, `${k}-${j}`)}</li>
                  )
                })}
              </Tag>
            )
          }
          case 'quote':
            return (
              <blockquote key={k} className="md-note">
                {inline(b.text, k)}
              </blockquote>
            )
          case 'code':
            return (
              <pre key={k} className="md-code" data-lang={b.lang || undefined}>
                <code>{b.text}</code>
              </pre>
            )
          case 'table':
            return (
              <div key={k} className="md-table">
                <table>
                  <thead>
                    <tr>
                      {b.head.map((h, j) => (
                        <th key={j}>{inline(h, `${k}-h${j}`)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, j) => (
                      <tr key={j}>
                        {r.map((c, x) => (
                          <td key={x}>{inline(c, `${k}-${j}-${x}`)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          case 'hr':
            return <hr key={k} />
        }
      })}
    </div>
  )
}

/** Rough reading time at 200 words a minute. */
export const readingMinutes = (src: string) => Math.max(1, Math.round(String(src || '').split(/\s+/).filter(Boolean).length / 200))
