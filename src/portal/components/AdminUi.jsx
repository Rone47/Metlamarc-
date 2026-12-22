import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'

// Small building blocks shared by the newer admin pages.

/** Slide-over panel for create/edit forms. */
export function Drawer({ open, title, subtitle, onClose, children, footer, wide }) {
  const panelRef = useRef(null)
  // Keep the latest onClose in a ref. Callers pass a new arrow function on
  // every render, and depending on it here re-ran this effect on every
  // keystroke, which moved focus back to the first field of the form.
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => e.key === 'Escape' && closeRef.current?.()
    document.addEventListener('keydown', onKey)
    // Focus the first field once, when the drawer opens.
    const first = panelRef.current?.querySelector('.drawer-body input:not([type=hidden]):not([type=file]), .drawer-body select, .drawer-body textarea')
    first?.focus({ preventScroll: true })
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
  if (!open) return null
  return (
    <div className="drawer-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className={`drawer ${wide ? 'drawer-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={panelRef}>
        <header className="drawer-head">
          <div>
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <Icon type="close" />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
        {footer ? <footer className="drawer-foot">{footer}</footer> : null}
      </aside>
    </div>
  )
}

export function SettingsRow({ title, text, children, full }) {
  return (
    <section className={`settings-row ${full ? 'settings-row-full' : ''}`}>
      <div className="settings-row-head">
        <h2>{title}</h2>
        {text ? <p>{text}</p> : null}
      </div>
      <div className="settings-row-body">{children}</div>
    </section>
  )
}

const STATUS = {
  up: { label: 'Operational', cls: 'good' },
  degraded: { label: 'Degraded', cls: 'warn' },
  down: { label: 'Down', cls: 'bad' },
  unknown: { label: 'Not checked', cls: 'muted' },
}

export function StatusPill({ status }) {
  const s = STATUS[status] || STATUS.unknown
  return (
    <span className={`status-pill status-${s.cls}`}>
      <span className="status-dot" aria-hidden="true" />
      {s.label}
    </span>
  )
}

export const statusLabel = (status) => (STATUS[status] || STATUS.unknown).label

export function EmptyPanel({ icon = 'box', title, text, action }) {
  return (
    <div className="empty-panel">
      <span className="empty-panel-icon">
        <Icon type={icon} />
      </span>
      <h3>{title}</h3>
      {text ? <p>{text}</p> : null}
      {action}
    </div>
  )
}

/** Textarea helpers for "one item per line" list fields. */
export const linesToList = (text) =>
  String(text || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
export const listToLines = (list) => (Array.isArray(list) ? list.join('\n') : '')

export function timeAgo(iso) {
  if (!iso) return 'never'
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return `${Math.floor(s / 86400)} d ago`
}

// ---------------------------------------------------------------------------
// List building blocks: KPI cards, filter chips, row menus, bulk actions, toasts.
// ---------------------------------------------------------------------------

/** Row of headline numbers. Items: { label, value, sub, tone, icon, onClick, active } */
export function KpiRow({ items }) {
  return (
    <div className="kpi-row">
      {items.map((k) => {
        const El = k.onClick ? 'button' : 'div'
        return (
          <El key={k.label} type={k.onClick ? 'button' : undefined} className={`kpi ${k.tone ? `kpi-${k.tone}` : ''} ${k.active ? 'is-active' : ''}`} onClick={k.onClick}>
            <span className="kpi-label">
              {k.icon ? <Icon type={k.icon} /> : null}
              {k.label}
            </span>
            <strong className="kpi-value">{k.value}</strong>
            {k.sub ? <span className="kpi-sub">{k.sub}</span> : null}
          </El>
        )
      })}
    </div>
  )
}

/** Filter chips with counts. options: [{ value, label, count, tone }] */
export function Chips({ options, value, onChange, label = 'Filter' }) {
  return (
    <div className="chips" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} className={`chip ${value === o.value ? 'is-active' : ''} ${o.tone ? `chip-${o.tone}` : ''}`} onClick={() => onChange(o.value)}>
          {o.label}
          {o.count !== undefined ? <span className="chip-count">{o.count}</span> : null}
        </button>
      ))}
    </div>
  )
}

/** "More actions" menu for a row. items: [{ label, icon, onClick, href, external, danger, disabled, hidden }] or 'divider'. */
export function RowMenu({ items, label = 'More actions' }) {
  const [pos, setPos] = useState(null)
  const btnRef = useRef(null)
  const menuRef = useRef(null)
  const shown = items.filter((i) => i && (i === 'divider' || !i.hidden))
  useEffect(() => {
    if (!pos) return undefined
    const close = (e) => {
      if (e.type === 'keydown' && e.key !== 'Escape') return
      if (e.type === 'pointerdown' && (menuRef.current?.contains(e.target) || btnRef.current?.contains(e.target))) return
      setPos(null)
    }
    const onScroll = () => setPos(null)
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    window.addEventListener('resize', onScroll)
    document.addEventListener('scroll', onScroll, true)
    menuRef.current?.querySelector('button, a')?.focus()
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
      window.removeEventListener('resize', onScroll)
      document.removeEventListener('scroll', onScroll, true)
    }
  }, [pos])
  const open = () => {
    if (pos) return setPos(null)
    const r = btnRef.current.getBoundingClientRect()
    const height = Math.min(shown.length * 36 + 12, 420)
    const top = r.bottom + 6 + height > window.innerHeight ? Math.max(8, r.top - height - 6) : r.bottom + 6
    setPos({ top, right: Math.max(8, window.innerWidth - r.right) })
  }
  const run = (item) => {
    setPos(null)
    item.onClick?.()
  }
  return (
    <>
      <button ref={btnRef} type="button" className="icon-btn row-menu-btn" aria-label={label} aria-haspopup="menu" aria-expanded={Boolean(pos)} onClick={open}>
        <svg viewBox="0 0 24 24" className="icon" aria-hidden="true">
          <circle cx="5" cy="12" r="1.7" fill="currentColor" />
          <circle cx="12" cy="12" r="1.7" fill="currentColor" />
          <circle cx="19" cy="12" r="1.7" fill="currentColor" />
        </svg>
      </button>
      {pos
        ? createPortal(
            <div ref={menuRef} className="row-menu" role="menu" style={{ top: pos.top, right: pos.right }}>
              {shown.map((item, i) =>
                item === 'divider' ? (
                  <hr key={`d${i}`} />
                ) : item.href ? (
                  <a key={item.label} role="menuitem" href={item.href} target={item.external ? '_blank' : undefined} rel={item.external ? 'noreferrer' : undefined} className={item.danger ? 'is-danger' : ''} onClick={() => setPos(null)}>
                    {item.icon ? <Icon type={item.icon} /> : <span className="icon" />}
                    {item.label}
                  </a>
                ) : (
                  <button key={item.label} type="button" role="menuitem" disabled={item.disabled} className={item.danger ? 'is-danger' : ''} onClick={() => run(item)}>
                    {item.icon ? <Icon type={item.icon} /> : <span className="icon" />}
                    {item.label}
                  </button>
                ),
              )}
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

/** Selection state for a list of ids. */
export function useSelection(visibleIds) {
  const [picked, setPicked] = useState(() => new Set())
  // Only rows still visible count as selected (a filter change or delete drops the rest).
  const ids = visibleIds.filter((id) => picked.has(id))
  const selected = new Set(ids)
  const toggle = (id) =>
    setPicked((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const allSelected = visibleIds.length > 0 && ids.length === visibleIds.length
  const toggleAll = () => setPicked(allSelected ? new Set() : new Set(visibleIds))
  const clear = () => setPicked(new Set())
  return { selected, toggle, toggleAll, allSelected, clear, count: ids.length, ids }
}

export function SelectBox({ checked, onChange, label }) {
  return <input type="checkbox" className="select-box" checked={checked} onChange={onChange} aria-label={label} />
}

/** Floating bar shown while rows are selected. */
export function BulkBar({ count, onClear, children }) {
  if (!count) return null
  return (
    <div className="bulk-bar" role="region" aria-label="Bulk actions">
      <span className="bulk-count">{count} selected</span>
      <div className="bulk-actions">{children}</div>
      <button type="button" className="bulk-clear" onClick={onClear}>
        Clear
      </button>
    </div>
  )
}

export function Avatar({ name, size = 32 }) {
  const initials =
    String(name || '?')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase() || '?'
  let h = 0
  for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) % 360
  return (
    <span className="avatar" style={{ width: size, height: size, background: `hsl(${h} 55% 92%)`, color: `hsl(${h} 45% 32%)` }} aria-hidden="true">
      {initials}
    </span>
  )
}

/** Small status label. tone: good | warn | bad | info | muted */
export function Tag({ tone = 'muted', children }) {
  return <span className={`tag tag-${tone}`}>{children}</span>
}

// Toasts: call notify('Saved') from anywhere; <Toaster /> is mounted once in the admin shell.
export function notify(message, tone = 'good') {
  window.dispatchEvent(new CustomEvent('mm-toast', { detail: { message, tone, id: Math.random().toString(36).slice(2) } }))
}

export function Toaster() {
  const [items, setItems] = useState([])
  useEffect(() => {
    const on = (e) => {
      const t = e.detail
      setItems((cur) => [...cur.slice(-3), t])
      setTimeout(() => setItems((cur) => cur.filter((x) => x.id !== t.id)), t.tone === 'bad' ? 7000 : 3500)
    }
    window.addEventListener('mm-toast', on)
    return () => window.removeEventListener('mm-toast', on)
  }, [])
  return (
    <div className="toaster" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}`}>
          <Icon type={t.tone === 'bad' ? 'alert' : 'check'} />
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  )
}

/** Runs an async action and reports the outcome as a toast. Returns true on success. */
export async function attempt(promise, success) {
  try {
    const res = await promise
    if (res?.error) throw new Error(res.error.message || 'Something went wrong')
    if (success) notify(success)
    return true
  } catch (err) {
    notify(err.message || 'Something went wrong', 'bad')
    return false
  }
}

/** Opens the user's email app with a prepared message. */
export function mailto(to, subject, body) {
  return `mailto:${encodeURIComponent(to || '').replace(/%40/g, '@')}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(body || '')}`
}

export const telHref = (phone) => (phone ? `tel:${String(phone).replace(/[^+\d]/g, '')}` : null)
export const whatsappHref = (phone, text = '') => {
  const digits = String(phone || '').replace(/\D/g, '')
  return digits.length >= 9 ? `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}` : null
}
