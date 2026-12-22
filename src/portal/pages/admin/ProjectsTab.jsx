import { useState } from 'react'
import { api } from '../../lib/apiClient'
import { ListTools, downloadCsv, matchesQuery, stashDraft, takeDraft, useListSearch, useOpenNew } from '../../lib/tableTools'
import { formatDate, formatMoney } from '../../lib/billing'
import { PROJECT_STATUS_LABELS } from '../../lib/projects'
import { Avatar, BulkBar, Chips, Drawer, EmptyPanel, KpiRow, RowMenu, SelectBox, Tag, attempt, notify, useSelection } from '../../components/AdminUi'

// Projects: delivery work per client, as a board or a table.

const STATUS_ORDER = ['planning', 'in_development', 'integrations', 'live', 'on_hold']
const TONE = { planning: 'muted', in_development: 'info', integrations: 'violet', live: 'good', on_hold: 'warn' }
const emptyProject = { client_id: '', title: '', service_type: '', description: '', status: 'planning', start_date: '', delivered_date: '', subdomain_url: '', live_url: '', show_on_website: false, show_client_name: false, public_summary: '' }
const SERVICE_TYPES = ['Web development', 'Mobile app', 'Hosting', 'Managed infrastructure', 'SOC monitoring', 'Security assessment', 'Cloud migration', 'Hardware supply', 'Support retainer', 'Consulting']

function ProjectsTab({ clients, projects, invoices = [], onChanged, onGoToTab }) {
  const [q, setQ] = useListSearch()
  const [view, setView] = useState('board')
  const [filter, setFilter] = useState('active')
  const [clientFilter, setClientFilter] = useState('all')
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const clientName = (id) => clients.find((c) => c.id === id)?.company_name || 'Unknown client'
  const count = (s) => projects.filter((p) => p.status === s).length

  const visible = projects
    .filter((p) => clientFilter === 'all' || p.client_id === clientFilter)
    .filter((p) => (filter === 'all' ? true : filter === 'active' ? !['live', 'on_hold'].includes(p.status) : p.status === filter))
    .filter((p) => matchesQuery(q, p.title, p.service_type, p.description, p.live_url, clientName(p.client_id), PROJECT_STATUS_LABELS[p.status]))
  const sel = useSelection(visible.map((p) => p.id))

  const startAdd = () => {
    const draft = takeDraft('project')
    setError(null)
    setEditing({ ...emptyProject, client_id: draft?.client_id || (clientFilter !== 'all' ? clientFilter : clients[0]?.id || ''), start_date: new Date().toISOString().slice(0, 10) })
  }
  const startEdit = (p, duplicate = false) => {
    setError(null)
    setEditing({ ...(duplicate ? {} : { id: p.id }), ...Object.fromEntries(Object.keys(emptyProject).map((k) => [k, typeof emptyProject[k] === 'boolean' ? Boolean(p[k]) : p[k] || ''])), ...(duplicate ? { title: `${p.title} (copy)`, status: 'planning', delivered_date: '', live_url: '', show_on_website: false } : {}) })
  }
  useOpenNew(() => clients.length && startAdd())

  const save = async (e) => {
    e.preventDefault()
    const { id, ...v } = editing
    for (const k of ['start_date', 'delivered_date', 'subdomain_url', 'live_url', 'public_summary']) v[k] = v[k] || null
    if (v.status === 'live' && !v.delivered_date) v.delivered_date = new Date().toISOString().slice(0, 10)
    setSaving(true)
    const res = id ? await api.from('projects').update(v).eq('id', id) : await api.from('projects').insert(v)
    setSaving(false)
    if (res.error) return setError(res.error.message)
    notify(id ? 'Project updated' : 'Project created')
    setEditing(null)
    onChanged()
  }

  const move = async (p, status) => {
    const values = { status }
    if (status === 'live' && !p.delivered_date) values.delivered_date = new Date().toISOString().slice(0, 10)
    if (await attempt(api.from('projects').update(values).eq('id', p.id), `${p.title}: ${PROJECT_STATUS_LABELS[status]}`)) onChanged()
  }

  const setWebsite = async (list, on) => {
    let n = 0
    for (const p of list) if (!(await api.from('projects').update({ show_on_website: on }).eq('id', p.id)).error) n++
    notify(on ? `${n} shown on the website` : `${n} hidden from the website`)
    onChanged()
  }

  const remove = async (p) => {
    if (!confirm(`Delete project "${p.title}"? Invoices linked to it are kept.`)) return
    if (await attempt(api.from('projects').delete().eq('id', p.id), 'Project deleted')) onChanged()
  }

  const invoiceFor = (p) => {
    stashDraft('invoice', { client_id: p.client_id, form: { project_id: p.id, description: p.title } })
    onGoToTab?.('invoices', { new: '1' })
  }

  const billed = (p) => invoices.filter((i) => i.project_id === p.id && i.status !== 'void')

  const menu = (p) => [
    { label: 'Edit', icon: 'edit', onClick: () => startEdit(p) },
    { label: 'Duplicate', icon: 'plus', onClick: () => startEdit(p, true) },
    { label: 'Open live site', icon: 'globe', href: p.live_url || undefined, external: true, hidden: !p.live_url },
    { label: 'Open preview', icon: 'external', href: p.subdomain_url || undefined, external: true, hidden: !p.subdomain_url },
    'divider',
    p.show_on_website
      ? { label: 'Hide from website', icon: 'eye-off', onClick: () => setWebsite([p], false) }
      : { label: 'Show on website', icon: 'globe', onClick: () => setWebsite([p], true) },
    { label: 'View on website', icon: 'external', href: '/projects/', external: true, hidden: !p.show_on_website },
    'divider',
    ...STATUS_ORDER.filter((s) => s !== p.status).map((s) => ({ label: `Move to ${PROJECT_STATUS_LABELS[s]}`, icon: s === 'live' ? 'check' : 'arrow-right', onClick: () => move(p, s) })),
    'divider',
    { label: 'Create invoice', icon: 'invoice', onClick: () => invoiceFor(p) },
    { label: 'Open client', icon: 'building', onClick: () => onGoToTab?.('clients', { q: clientName(p.client_id) }) },
    'divider',
    { label: 'Delete', icon: 'trash', danger: true, onClick: () => remove(p) },
  ]

  const selected = projects.filter((p) => sel.selected.has(p.id))
  const bulkMove = async (status) => {
    let n = 0
    for (const p of selected) if (!(await api.from('projects').update({ status }).eq('id', p.id)).error) n++
    notify(`${n} moved to ${PROJECT_STATUS_LABELS[status]}`)
    sel.clear()
    onChanged()
  }
  const csv = [
    { label: 'Project', get: (p) => p.title },
    { label: 'Client', get: (p) => clientName(p.client_id) },
    { label: 'Service', get: (p) => p.service_type },
    { label: 'Status', get: (p) => PROJECT_STATUS_LABELS[p.status] },
    { label: 'Started', get: (p) => p.start_date },
    { label: 'Delivered', get: (p) => p.delivered_date },
    { label: 'Live URL', get: (p) => p.live_url },
  ]

  const boardStatuses = filter === 'all' || filter === 'active' ? (filter === 'active' ? ['planning', 'in_development', 'integrations'] : STATUS_ORDER) : [filter]

  return (
    <div className="page">
      <KpiRow
        items={[
          { label: 'In progress', icon: 'folder', value: count('planning') + count('in_development') + count('integrations'), sub: `${count('planning')} planning, ${count('in_development')} building, ${count('integrations')} integrating`, onClick: () => setFilter('active'), active: filter === 'active' },
          { label: 'Live', icon: 'check', value: count('live'), tone: 'good', onClick: () => setFilter('live'), active: filter === 'live' },
          { label: 'On hold', icon: 'alert', value: count('on_hold'), tone: count('on_hold') ? 'warn' : undefined, onClick: () => setFilter('on_hold'), active: filter === 'on_hold' },
          { label: 'Clients with projects', icon: 'building', value: new Set(projects.map((p) => p.client_id)).size, sub: `${projects.length} projects in total`, onClick: () => setFilter('all'), active: filter === 'all' },
        ]}
      />

      <div className="toolbar">
        <Chips
          value={filter}
          onChange={setFilter}
          options={[{ value: 'active', label: 'In progress', count: count('planning') + count('in_development') + count('integrations') }, ...STATUS_ORDER.map((s) => ({ value: s, label: PROJECT_STATUS_LABELS[s], count: count(s) })), { value: 'all', label: 'All', count: projects.length }]}
        />
        <div className="toolbar-actions">
          <div className="segmented" role="tablist" aria-label="View">
            <button type="button" role="tab" aria-selected={view === 'board'} className={view === 'board' ? 'is-active' : ''} onClick={() => setView('board')}>
              Board
            </button>
            <button type="button" role="tab" aria-selected={view === 'table'} className={view === 'table' ? 'is-active' : ''} onClick={() => setView('table')}>
              Table
            </button>
          </div>
          <button className="btn btn-primary btn-sm" type="button" onClick={startAdd} disabled={!clients.length} title={clients.length ? undefined : 'Add a client first'}>
            + New project
          </button>
        </div>
      </div>

      <ListTools q={q} setQ={setQ} shown={visible.length} total={projects.length} placeholder="Search project, client, service…" onExport={() => downloadCsv('projects', csv, visible)}>
        <select value={clientFilter} onChange={(e) => setClientFilter(e.target.value)} aria-label="Client">
          <option value="all">All clients</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.company_name}
            </option>
          ))}
        </select>
      </ListTools>

      {!clients.length ? (
        <EmptyPanel icon="building" title="Add a client first" text="Projects belong to a client." action={<button className="btn btn-primary btn-sm" type="button" onClick={() => onGoToTab?.('clients', { new: '1' })}>+ Add client</button>} />
      ) : view === 'board' ? (
        <div className="board" style={{ gridTemplateColumns: `repeat(${boardStatuses.length}, minmax(230px, 1fr))` }}>
          {boardStatuses.map((s) => {
            const cards = visible.filter((p) => p.status === s)
            return (
              <section key={s} className="board-col" aria-label={PROJECT_STATUS_LABELS[s]}>
                <div className="board-col-head">
                  <Tag tone={TONE[s]}>{PROJECT_STATUS_LABELS[s]}</Tag>
                  <span className="muted-sm">{cards.length}</span>
                </div>
                {cards.length ? (
                  cards.map((p) => (
                    <article key={p.id} className="board-card">
                      <div className="board-card-foot">
                        <span className="muted-sm">{p.service_type || 'Project'}</span>
                        {p.show_on_website ? <Tag tone="info">On website</Tag> : null}
                        <RowMenu items={menu(p)} />
                      </div>
                      <h4>
                        <button type="button" className="cell-link" onClick={() => startEdit(p)}>
                          {p.title}
                        </button>
                      </h4>
                      <div className="cell-entity">
                        <Avatar name={clientName(p.client_id)} size={22} />
                        <span className="muted-sm">{clientName(p.client_id)}</span>
                      </div>
                      <div className="board-card-foot">
                        <span className="muted-sm">{p.status === 'live' ? `Live ${formatDate(p.delivered_date)}` : p.start_date ? `Started ${formatDate(p.start_date)}` : 'Not started'}</span>
                        <select value={p.status} onChange={(e) => move(p, e.target.value)} aria-label={`Move ${p.title}`}>
                          {STATUS_ORDER.map((x) => (
                            <option key={x} value={x}>
                              {PROJECT_STATUS_LABELS[x]}
                            </option>
                          ))}
                        </select>
                      </div>
                    </article>
                  ))
                ) : (
                  <p className="board-empty">Nothing here</p>
                )}
              </section>
            )
          })}
        </div>
      ) : !visible.length ? (
        <EmptyPanel icon="folder" title="No projects in this view" text="Try another filter." />
      ) : (
        <div className="portal-card table-card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="col-check">
                    <SelectBox checked={sel.allSelected} onChange={sel.toggleAll} label="Select all" />
                  </th>
                  <th>Project</th>
                  <th>Client</th>
                  <th>Status</th>
                  <th>Started</th>
                  <th>Delivered</th>
                  <th className="num">Billed</th>
                  <th className="col-actions" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => {
                  const b = billed(p)
                  return (
                    <tr key={p.id} className={sel.selected.has(p.id) ? 'is-selected' : ''}>
                      <td className="col-check">
                        <SelectBox checked={sel.selected.has(p.id)} onChange={() => sel.toggle(p.id)} label={`Select ${p.title}`} />
                      </td>
                      <td>
                        <button type="button" className="cell-link" onClick={() => startEdit(p)}>
                          {p.title}
                        </button>
                        <div className="muted-sm">
                          {p.service_type || ''}
                          {p.show_on_website ? <Tag tone="info">On website</Tag> : null}
                        </div>
                      </td>
                      <td>{clientName(p.client_id)}</td>
                      <td>
                        <Tag tone={TONE[p.status]}>{PROJECT_STATUS_LABELS[p.status] || p.status}</Tag>
                      </td>
                      <td>{p.start_date ? formatDate(p.start_date) : <span className="muted-sm">Not set</span>}</td>
                      <td>{p.delivered_date ? formatDate(p.delivered_date) : <span className="muted-sm">Not yet</span>}</td>
                      <td className="num">{b.length ? formatMoney(b.reduce((s, i) => s + Number(i.amount || 0), 0), b[0].currency) : <span className="muted-sm">None</span>}</td>
                      <td className="col-actions">
                        <div className="row-actions">
                          {p.live_url ? (
                            <a className="btn btn-ghost btn-xs" href={p.live_url} target="_blank" rel="noreferrer">
                              Live site
                            </a>
                          ) : null}
                          <RowMenu items={menu(p)} />
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <BulkBar count={sel.count} onClear={sel.clear}>
        {STATUS_ORDER.map((s) => (
          <button key={s} type="button" className="btn btn-sm btn-ghost" onClick={() => bulkMove(s)}>
            {PROJECT_STATUS_LABELS[s]}
          </button>
        ))}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setWebsite(selected, true).then(sel.clear)}>
          Show on website
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setWebsite(selected, false).then(sel.clear)}>
          Hide from website
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => downloadCsv('projects-selected', csv, selected)}>
          Export
        </button>
      </BulkBar>

      <Drawer
        open={Boolean(editing)}
        wide
        title={editing?.id ? `Edit ${editing.title}` : 'New project'}
        subtitle="Clients see their projects, status and links in their portal."
        onClose={() => setEditing(null)}
        footer={
          <>
            {editing?.id ? (
              <button type="button" className="btn-link-danger" onClick={() => remove(editing)}>
                Delete
              </button>
            ) : (
              <span />
            )}
            <button type="submit" form="project-form" className="btn btn-primary btn-sm" disabled={saving}>
              {saving ? 'Saving…' : editing?.id ? 'Save changes' : 'Create project'}
            </button>
          </>
        }
      >
        {editing ? (
          <form id="project-form" className="settings-fields drawer-fields" onSubmit={save}>
            {error ? <p className="form-error span-2">{error}</p> : null}
            <datalist id="service-types">
              {SERVICE_TYPES.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            <label className="span-2">
              Project title *
              <input value={editing.title} onChange={(e) => setEditing((x) => ({ ...x, title: e.target.value }))} required maxLength={200} />
            </label>
            <label>
              Client *
              <select value={editing.client_id} onChange={(e) => setEditing((x) => ({ ...x, client_id: e.target.value }))} required>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Service
              <input list="service-types" value={editing.service_type} onChange={(e) => setEditing((x) => ({ ...x, service_type: e.target.value }))} maxLength={120} />
            </label>
            <label>
              Status
              <select value={editing.status} onChange={(e) => setEditing((x) => ({ ...x, status: e.target.value }))}>
                {STATUS_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {PROJECT_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Start date
              <input type="date" value={editing.start_date} onChange={(e) => setEditing((x) => ({ ...x, start_date: e.target.value }))} />
            </label>
            <label>
              Delivered date
              <input type="date" value={editing.delivered_date} onChange={(e) => setEditing((x) => ({ ...x, delivered_date: e.target.value }))} />
            </label>
            <label>
              Preview link
              <input value={editing.subdomain_url} onChange={(e) => setEditing((x) => ({ ...x, subdomain_url: e.target.value }))} placeholder="https://preview.example.com" maxLength={500} />
            </label>
            <label className="span-2">
              Live link
              <input value={editing.live_url} onChange={(e) => setEditing((x) => ({ ...x, live_url: e.target.value }))} placeholder="https://" maxLength={500} />
            </label>
            <label className="span-2">
              Description
              <textarea rows={4} value={editing.description} onChange={(e) => setEditing((x) => ({ ...x, description: e.target.value }))} maxLength={5000} />
              <small>Internal. Not shown on the website.</small>
            </label>
            <div className="span-2 website-box">
              <label className="check">
                <input type="checkbox" checked={editing.show_on_website} onChange={(e) => setEditing((x) => ({ ...x, show_on_website: e.target.checked }))} />
                <span>
                  <strong>Show on the website</strong>
                  <small>Appears on the public Projects page under Recent work. Only the title, service, summary and, once live, the live link are shown.</small>
                </span>
              </label>
              {editing.show_on_website ? (
                <>
                  <label className="check">
                    <input type="checkbox" checked={editing.show_client_name} onChange={(e) => setEditing((x) => ({ ...x, show_client_name: e.target.checked }))} />
                    <span>
                      <strong>Show the client's name</strong>
                      <small>Only with the client's permission.</small>
                    </span>
                  </label>
                  <label>
                    Public summary
                    <textarea rows={3} value={editing.public_summary} onChange={(e) => setEditing((x) => ({ ...x, public_summary: e.target.value }))} maxLength={600} placeholder="One or two sentences for visitors: what was built and the result." />
                  </label>
                </>
              ) : null}
            </div>
          </form>
        ) : null}
      </Drawer>
    </div>
  )
}

export default ProjectsTab
