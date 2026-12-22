import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import Icon from '../components/Icon'

// Shared list tools for admin tables: search (kept in the URL as ?q= so the
// global search can open a filtered list), CSV export, and "?new=1" deep links
// that open a tab's "add" form.

export function useListSearch() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') || ''
  const setQ = (value) => {
    const next = new URLSearchParams(params)
    if (value) next.set('q', value)
    else next.delete('q')
    setParams(next, { replace: true })
  }
  return [q, setQ]
}

/** Opens the tab's add form when the URL has ?new=1 (from the "New" menu). */
export function useOpenNew(open) {
  const [params, setParams] = useSearchParams()
  const wantsNew = params.get('new') === '1'
  useEffect(() => {
    if (!wantsNew) return
    open()
    const next = new URLSearchParams(params)
    next.delete('new')
    setParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsNew])
}

export function matchesQuery(q, ...values) {
  if (!q) return true
  const needle = q.trim().toLowerCase()
  return values.some((v) => v !== null && v !== undefined && String(v).toLowerCase().includes(needle))
}

// Cells starting with these characters can run as formulas in spreadsheet apps.
const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function downloadCsv(filename, columns, rows) {
  const lines = [columns.map((c) => csvCell(c.label)).join(','), ...rows.map((r) => columns.map((c) => csvCell(c.get(r))).join(','))]
  const blob = new Blob([`\ufeff${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

/** Search box + result count + CSV export, shown above an admin table. */
export function ListTools({ q, setQ, shown, total, placeholder = 'Search…', onExport, children }) {
  return (
    <div className="list-tools">
      <label className="list-search">
        <Icon type="search" />
        <span className="sr-only">Search this list</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      </label>
      {children}
      <span className="list-count">
        {shown === total ? `${total} ${total === 1 ? 'record' : 'records'}` : `${shown} of ${total}`}
      </span>
      {onExport ? (
        <button className="btn btn-ghost btn-sm" type="button" onClick={onExport} disabled={!shown}>
          Export CSV
        </button>
      ) : null}
    </div>
  )
}

// Hand a pre-filled draft from one admin page to another (for example a lead
// becoming a quote). Kept in sessionStorage for this browser tab only.
export function stashDraft(kind, data) {
  try {
    sessionStorage.setItem(`mm-draft-${kind}`, JSON.stringify(data))
  } catch {
    // storage unavailable: the form simply opens empty
  }
}

export function takeDraft(kind) {
  try {
    const raw = sessionStorage.getItem(`mm-draft-${kind}`)
    sessionStorage.removeItem(`mm-draft-${kind}`)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

/** Suggests the next number in a series like INV-2026-007. */
export function nextNumber(prefix, existing) {
  const year = new Date().getFullYear()
  const re = new RegExp(`^${prefix}-${year}-(\\d+)$`)
  const max = existing.reduce((m, v) => {
    const hit = re.exec(String(v || ''))
    return hit ? Math.max(m, Number(hit[1])) : m
  }, 0)
  return `${prefix}-${year}-${String(max + 1).padStart(3, '0')}`
}
