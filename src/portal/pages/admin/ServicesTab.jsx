import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/apiClient'
import Icon from '../../components/Icon'
import { Drawer, EmptyPanel, StatusPill, linesToList, listToLines } from '../../components/AdminUi'
import { services as builtinServices } from '@/content/services'

// Every Metlamarc service in one place: what the website shows, whether it is
// taking work, and the live health of the systems behind it.

const ICONS = ['server', 'shield', 'code', 'cloud', 'globe', 'compass', 'spark', 'layers', 'cpu', 'radar', 'lock', 'chart', 'rocket', 'users', 'zap', 'truck', 'cart', 'briefcase', 'building', 'eye', 'target', 'activity']
const AVAILABILITY = { available: 'Taking new work', limited: 'Limited capacity', paused: 'Paused' }
const RANK = { down: 3, degraded: 2, unknown: 1, up: 0 }

const NAV_DEFAULTS = {
  'managed-infrastructure': 'Servers, networks and operations, run for you',
  cybersecurity: 'Monitoring, SIEM, assessments and response',
  'software-engineering': 'Custom platforms, web and mobile products',
  'cloud-devops': 'Automation, CI/CD and resilient cloud',
  hosting: 'Web hosting, VPS, domains and business email',
  'it-consulting': 'Strategy, architecture and transformation',
  'ai-automation': 'Practical AI and workflow automation',
}

function merge(rows) {
  const bySlug = new Map(rows.map((r) => [r.slug, r]))
  const list = builtinServices.map((s, i) => {
    const r = bySlug.get(s.slug)
    return {
      slug: s.slug,
      builtin: true,
      customised: Boolean(r),
      name: r?.name || s.name,
      short: r?.short || s.short,
      nav_description: r?.nav_description || NAV_DEFAULTS[s.slug] || '',
      icon: r?.icon || s.icon,
      href: r?.href || s.href,
      headline: r?.headline || s.headline,
      intro: r?.intro || s.intro,
      problem_points: r?.problem_points?.length ? r.problem_points : s.problem.points,
      deliverables: r?.deliverables?.length ? r.deliverables : s.deliverables,
      audience: r?.audience?.length ? r.audience : s.audience,
      availability: r?.availability || 'available',
      published: r ? r.published !== false : true,
      sort_order: r && typeof r.sort_order === 'number' ? r.sort_order : (i + 1) * 10,
      updated_at: r?.updated_at || null,
    }
  })
  for (const r of rows) {
    if (builtinServices.some((s) => s.slug === r.slug)) continue
    list.push({ builtin: false, customised: true, problem_points: [], deliverables: [], audience: [], ...r, href: r.href || `/services/${r.slug}/` })
  }
  return list.sort((a, b) => a.sort_order - b.sort_order)
}

const emptyForm = { slug: '', name: '', short: '', nav_description: '', icon: 'layers', href: '', headline: '', intro: '', problem_points: '', deliverables: '', audience: '', availability: 'available', published: false, sort_order: 100 }

function ServicesTab({ monitors = [], onGoToTab }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [editing, setEditing] = useState(null) // { isNew, builtin, form }
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const { data, error: e } = await api.from('services').select('*')
    if (e) setError(e.message)
    setRows(data || [])
    setLoading(false)
  }, [])

  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  const services = useMemo(() => merge(rows), [rows])

  const healthFor = (slug) => {
    const list = monitors.filter((m) => m.service === slug && m.enabled !== false)
    if (!list.length) return null
    const worst = list.reduce((w, m) => (RANK[m.last_status || 'unknown'] > RANK[w] ? m.last_status || 'unknown' : w), 'up')
    return { worst, count: list.length, down: list.filter((m) => m.last_status === 'down').length }
  }

  const openEdit = (s) =>
    setEditing({
      isNew: false,
      builtin: s.builtin,
      customised: s.customised,
      form: {
        ...emptyForm,
        ...s,
        problem_points: listToLines(s.problem_points),
        deliverables: listToLines(s.deliverables),
        audience: listToLines(s.audience),
        href: s.builtin && s.href === builtinServices.find((b) => b.slug === s.slug)?.href ? '' : s.href || '',
      },
    })

  const openNew = () => setEditing({ isNew: true, builtin: false, form: { ...emptyForm, sort_order: (services.at(-1)?.sort_order || 0) + 10 } })

  const save = async (e) => {
    e.preventDefault()
    const f = editing.form
    const slug = editing.isNew ? f.slug.trim().toLowerCase() : f.slug
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return setError('The web address may use lowercase letters, numbers and dashes, for example managed-backup.')
    if (!f.name.trim()) return setError('Give the service a name.')
    setSaving(true)
    setError(null)
    const values = {
      slug,
      name: f.name.trim(),
      short: f.short.trim(),
      nav_description: f.nav_description.trim(),
      icon: f.icon,
      href: f.href.trim() || null,
      headline: f.headline.trim(),
      intro: f.intro.trim(),
      problem_points: linesToList(f.problem_points),
      deliverables: linesToList(f.deliverables),
      audience: linesToList(f.audience),
      availability: f.availability,
      published: Boolean(f.published),
      sort_order: Number(f.sort_order) || 100,
    }
    const { error: e2 } = editing.isNew ? await api.from('services').insert(values) : await api.from('services').upsert(values)
    setSaving(false)
    if (e2) return setError(e2.message)
    setEditing(null)
    load()
  }

  const quickUpdate = async (s, patch) => {
    const values = { slug: s.slug, name: s.name, sort_order: s.sort_order, ...patch }
    const { error: e } = await api.from('services').upsert(values)
    if (e) setError(e.message)
    load()
  }

  const move = async (index, dir) => {
    const a = services[index]
    const b = services[index + dir]
    if (!a || !b) return
    await Promise.all([
      api.from('services').upsert({ slug: a.slug, name: a.name, sort_order: b.sort_order }),
      api.from('services').upsert({ slug: b.slug, name: b.name, sort_order: a.sort_order }),
    ])
    load()
  }

  const resetOrDelete = async () => {
    const f = editing.form
    const msg = editing.builtin ? `Reset ${f.name} to the original website content?` : `Delete ${f.name}? Its page will be removed from the website.`
    if (!confirm(msg)) return
    const { error: e } = await api.from('services').delete().eq('slug', f.slug)
    if (e) return setError(e.message)
    setEditing(null)
    load()
  }

  const set = (k) => (e) => setEditing((x) => ({ ...x, form: { ...x.form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value } }))
  const live = services.filter((s) => s.published).length

  return (
    <div>
      <div className="page-actions">
        <div className="mini-stats">
          <span>
            <strong>{services.length}</strong> services
          </span>
          <span>
            <strong>{live}</strong> live on website
          </span>
          <span>
            <strong>{services.filter((s) => s.availability !== 'available').length}</strong> limited or paused
          </span>
        </div>
        <div className="btn-row">
          <a className="btn btn-ghost btn-sm" href="/services/" target="_blank" rel="noreferrer">
            View services page
          </a>
          <button className="btn btn-primary btn-sm" type="button" onClick={openNew}>
            + Add service
          </button>
        </div>
      </div>

      {error ? <p className="form-error">{error}</p> : null}

      {loading ? (
        <p className="empty-state">Loading services…</p>
      ) : services.length === 0 ? (
        <EmptyPanel title="No services" text="Add the services Metlamarc offers." />
      ) : (
        <div className="service-grid">
          {services.map((s, i) => {
            const h = healthFor(s.slug)
            return (
              <article key={s.slug} className={`service-card ${s.published ? '' : 'is-hidden'}`}>
                <header>
                  <span className="service-icon">
                    <Icon type={ICON_MAP[s.icon] || 'stack'} />
                  </span>
                  <div className="service-title">
                    <h3>{s.name}</h3>
                    <a href={s.href} target="_blank" rel="noreferrer">
                      {s.href} <Icon type="external" />
                    </a>
                  </div>
                  <div className="service-order">
                    <button type="button" className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${s.name} up`}>
                      ↑
                    </button>
                    <button type="button" className="icon-btn" onClick={() => move(i, 1)} disabled={i === services.length - 1} aria-label={`Move ${s.name} down`}>
                      ↓
                    </button>
                  </div>
                </header>
                <p className="service-short">{s.short}</p>
                <dl className="service-meta">
                  <div>
                    <dt>Website</dt>
                    <dd>
                      <span className={`pill ${s.published ? 'pill-good' : 'pill-muted'}`}>{s.published ? 'Live' : 'Hidden'}</span>
                    </dd>
                  </div>
                  <div>
                    <dt>Availability</dt>
                    <dd>
                      <span className={`pill ${s.availability === 'available' ? 'pill-good' : s.availability === 'limited' ? 'pill-warn' : 'pill-bad'}`}>{AVAILABILITY[s.availability]}</span>
                    </dd>
                  </div>
                  <div>
                    <dt>Health</dt>
                    <dd>
                      {h ? (
                        <button type="button" className="link-btn" onClick={() => onGoToTab?.('health', { q: s.slug })}>
                          <StatusPill status={h.worst} />
                          <span className="muted-sm">
                            {h.count} check{h.count === 1 ? '' : 's'}
                          </span>
                        </button>
                      ) : (
                        <button type="button" className="link-btn muted-sm" onClick={() => onGoToTab?.('health', { new: '1', service: s.slug })}>
                          + Add a health check
                        </button>
                      )}
                    </dd>
                  </div>
                </dl>
                <footer>
                  <span className="muted-sm">{s.builtin ? (s.customised ? 'Built-in · edited' : 'Built-in') : 'Added in admin'}</span>
                  <div className="btn-row">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => quickUpdate(s, { published: !s.published })}>
                      {s.published ? 'Hide' : 'Show'}
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => openEdit(s)}>
                      Edit
                    </button>
                  </div>
                </footer>
              </article>
            )
          })}
        </div>
      )}

      <Drawer
        open={Boolean(editing)}
        wide
        title={editing?.isNew ? 'Add a service' : `Edit ${editing?.form.name || 'service'}`}
        subtitle={editing?.builtin ? 'Changes replace the original website text. Empty fields keep the original.' : 'New services get their own page at /services/<address>/.'}
        onClose={() => setEditing(null)}
        footer={
          <>
            {!editing?.isNew && (editing?.customised || !editing?.builtin) ? (
              <button type="button" className="btn-link-danger" onClick={resetOrDelete}>
                {editing?.builtin ? 'Reset to original' : 'Delete service'}
              </button>
            ) : (
              <span />
            )}
            <div className="btn-row">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" form="service-form" className="btn btn-primary btn-sm" disabled={saving}>
                {saving ? 'Saving…' : 'Save and publish'}
              </button>
            </div>
          </>
        }
      >
        {editing ? (
          <form id="service-form" className="settings-fields drawer-fields" onSubmit={save}>
            <label>
              Service name *
              <input value={editing.form.name} onChange={set('name')} maxLength={120} required />
            </label>
            <label>
              Web address
              <input value={editing.form.slug} onChange={set('slug')} disabled={!editing.isNew} placeholder="managed-backup" maxLength={60} />
              <small>{editing.isNew ? 'Lowercase words joined by dashes.' : 'Cannot be changed.'}</small>
            </label>
            <label className="span-2">
              Card summary
              <textarea rows={2} value={editing.form.short} onChange={set('short')} maxLength={300} />
            </label>
            <label>
              Menu description
              <input value={editing.form.nav_description} onChange={set('nav_description')} maxLength={120} />
            </label>
            <label>
              Icon
              <select value={editing.form.icon} onChange={set('icon')}>
                {ICONS.map((i) => (
                  <option key={i} value={i}>
                    {i}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Availability
              <select value={editing.form.availability} onChange={set('availability')}>
                {Object.entries(AVAILABILITY).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
              <small>Limited or paused shows a notice on the service page.</small>
            </label>
            <label>
              Menu order
              <input type="number" value={editing.form.sort_order} onChange={set('sort_order')} />
            </label>
            <label className="span-2">
              Page headline
              <input value={editing.form.headline} onChange={set('headline')} maxLength={200} />
            </label>
            <label className="span-2">
              Introduction
              <textarea rows={3} value={editing.form.intro} onChange={set('intro')} maxLength={1200} />
            </label>
            <label className="span-2">
              Problems it solves <small>One per line</small>
              <textarea rows={4} value={editing.form.problem_points} onChange={set('problem_points')} />
            </label>
            <label>
              Deliverables <small>One per line</small>
              <textarea rows={6} value={editing.form.deliverables} onChange={set('deliverables')} />
            </label>
            <label>
              Who it is for <small>One per line</small>
              <textarea rows={6} value={editing.form.audience} onChange={set('audience')} />
            </label>
            {!editing.builtin ? (
              <label className="span-2">
                Link to an existing page instead (optional)
                <input value={editing.form.href} onChange={set('href')} placeholder="/hosting/" maxLength={200} />
              </label>
            ) : null}
            <label className="check span-2">
              <input type="checkbox" checked={Boolean(editing.form.published)} onChange={set('published')} />
              Show this service on the website
            </label>
          </form>
        ) : null}
      </Drawer>
    </div>
  )
}

// Website icon names → admin icon set.
const ICON_MAP = {
  server: 'server',
  shield: 'shield',
  code: 'code',
  cloud: 'cloud',
  globe: 'globe',
  compass: 'target',
  spark: 'spark',
  layers: 'stack',
  cpu: 'cpu',
  radar: 'activity',
  lock: 'lock',
  chart: 'gauge',
  rocket: 'spark',
  users: 'users',
  zap: 'spark',
  truck: 'box',
  cart: 'box',
  briefcase: 'briefcase',
  building: 'building',
  eye: 'search',
  target: 'target',
  activity: 'activity',
}

export default ServicesTab
