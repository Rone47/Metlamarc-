import { useMemo, useState } from 'react'
import { api } from '../../lib/apiClient'
import { computeClientStatus, formatDate, formatMoney, isInvoiceOverdue } from '../../lib/billing'
import { fallbackCurrency, useBillingSettings } from '../../lib/billingSettings'
import { PROJECT_STATUS_LABELS } from '../../lib/projects'
import { ListTools, downloadCsv, matchesQuery, stashDraft, useListSearch, useOpenNew } from '../../lib/tableTools'
import { Avatar, BulkBar, Chips, Drawer, EmptyPanel, KpiRow, RowMenu, SelectBox, Tag, attempt, mailto, notify, telHref, useSelection, whatsappHref } from '../../components/AdminUi'

// Clients: companies we work for, their contacts, balances and everything linked to them.

const emptyClient = { company_name: '', contact_name: '', contact_email: '', contact_phone: '', site_url: '', notes: '' }

function sumByCurrency(list, pick = (i) => i.amount) {
  const by = {}
  for (const i of list) by[i.currency || 'USD'] = (by[i.currency || 'USD'] || 0) + (Number(pick(i)) || 0)
  const e = Object.entries(by)
  return e.length ? e.map(([c, v]) => formatMoney(v, c)).join(' · ') : formatMoney(0, fallbackCurrency())
}

function ClientsTab({ clients, invoices, projects, quotes = [], tickets = [], onChanged, onGoToTab }) {
  useBillingSettings()
  const [q, setQ] = useListSearch()
  const [filter, setFilter] = useState('all')
  const [editing, setEditing] = useState(null)
  const [profileId, setProfileId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const info = useMemo(() => {
    const m = new Map()
    for (const c of clients) {
      const own = invoices.filter((i) => i.client_id === c.id)
      const status = computeClientStatus(c, invoices)
      m.set(c.id, {
        ...status,
        invoices: own,
        unpaid: own.filter((i) => i.status === 'unpaid'),
        paid: own.filter((i) => i.status === 'paid'),
        projects: projects.filter((p) => p.client_id === c.id),
        quotes: quotes.filter((x) => x.client_id === c.id),
        tickets: tickets.filter((t) => t.client_id === c.id),
      })
    }
    return m
  }, [clients, invoices, projects, quotes, tickets])

  const count = {
    all: clients.length,
    active: clients.filter((c) => !info.get(c.id).isSuspended).length,
    suspended: clients.filter((c) => info.get(c.id).isSuspended).length,
    overdue: clients.filter((c) => info.get(c.id).hasOverdue).length,
    balance: clients.filter((c) => info.get(c.id).unpaid.length).length,
  }

  const visible = clients
    .filter((c) => {
      const i = info.get(c.id)
      if (filter === 'active') return !i.isSuspended
      if (filter === 'suspended') return i.isSuspended
      if (filter === 'overdue') return i.hasOverdue
      if (filter === 'balance') return i.unpaid.length > 0
      return true
    })
    .filter((c) => matchesQuery(q, c.company_name, c.contact_name, c.contact_email, c.contact_phone, c.site_url, c.notes))
  const sel = useSelection(visible.map((c) => c.id))

  const startAdd = () => {
    setError(null)
    setEditing({ ...emptyClient })
  }
  const startEdit = (c) => {
    setError(null)
    setEditing({ id: c.id, ...Object.fromEntries(Object.keys(emptyClient).map((k) => [k, c[k] || ''])) })
  }
  useOpenNew(startAdd)

  const save = async (e) => {
    e.preventDefault()
    const { id, ...values } = editing
    if (values.site_url && !/^https?:\/\//i.test(values.site_url)) values.site_url = `https://${values.site_url}`
    setSaving(true)
    const res = id ? await api.from('clients').update(values).eq('id', id) : await api.from('clients').insert(values)
    setSaving(false)
    if (res.error) return setError(res.error.message)
    notify(id ? 'Client updated' : 'Client added')
    setEditing(null)
    onChanged()
  }

  const setOverride = async (c, override, message) => {
    if (await attempt(api.from('clients').update({ suspension_override: override }).eq('id', c.id), message)) onChanged()
  }

  const remove = async (c) => {
    const i = info.get(c.id)
    if (!confirm(`Delete ${c.company_name}? This also removes ${i.projects.length} project(s), ${i.invoices.length} invoice(s), their tickets and document records. Use Settings > Data if you may need to restore it.`)) return
    if (await attempt(api.from('clients').delete().eq('id', c.id), 'Client deleted')) {
      setProfileId(null)
      onChanged()
    }
  }

  const newFor = (tab, c) => {
    if (tab === 'invoices') stashDraft('invoice', { client_id: c.id })
    if (tab === 'quotes') stashDraft('quote', { targetType: 'client', client_id: c.id })
    if (tab === 'projects') stashDraft('project', { client_id: c.id })
    onGoToTab?.(tab, { new: '1' })
  }

  const statement = (c) => {
    const i = info.get(c.id)
    if (!c.contact_email) return null
    const lines = i.unpaid.map((inv) => `  ${inv.invoice_number || inv.id.slice(0, 8)}  due ${formatDate(inv.due_date)}  ${formatMoney(inv.amount, inv.currency)}`)
    return mailto(
      c.contact_email,
      `Account statement: ${c.company_name}`,
      `Hello ${c.contact_name || c.company_name},\n\nHere is a summary of your open invoices with Metlamarc Group:\n\n${lines.join('\n') || '  No open invoices. Thank you!'}\n\nTotal outstanding: ${sumByCurrency(i.unpaid)}\n\nYou can view and download each invoice in your client portal:\n${window.location.origin}/portal/client\n\nKind regards,\nMetlamarc Group`,
    )
  }

  const selected = clients.filter((c) => sel.selected.has(c.id))
  const csv = [
    { label: 'Company', get: (c) => c.company_name },
    { label: 'Contact', get: (c) => c.contact_name },
    { label: 'Email', get: (c) => c.contact_email },
    { label: 'Phone', get: (c) => c.contact_phone },
    { label: 'Website', get: (c) => c.site_url },
    { label: 'Status', get: (c) => (info.get(c.id).isSuspended ? 'Suspended' : 'Active') },
    { label: 'Outstanding', get: (c) => info.get(c.id).outstandingBalance },
    { label: 'Projects', get: (c) => info.get(c.id).projects.length },
    { label: 'Client since', get: (c) => c.created_at },
  ]

  const menu = (c) => {
    const i = info.get(c.id)
    return [
      { label: 'Open profile', icon: 'building', onClick: () => setProfileId(c.id) },
      { label: 'Edit details', icon: 'edit', onClick: () => startEdit(c) },
      'divider',
      { label: 'New invoice', icon: 'invoice', onClick: () => newFor('invoices', c) },
      { label: 'New quote', icon: 'tag', onClick: () => newFor('quotes', c) },
      { label: 'New project', icon: 'folder', onClick: () => newFor('projects', c) },
      { label: 'View invoices', icon: 'invoice', onClick: () => onGoToTab?.('invoices', { q: c.company_name }) },
      'divider',
      { label: 'Email', icon: 'mail', href: c.contact_email ? mailto(c.contact_email, '', `Hello ${c.contact_name || ''},\n\n`) : undefined, hidden: !c.contact_email },
      { label: 'Send statement', icon: 'file', href: statement(c) || undefined, hidden: !statement(c) },
      { label: 'Call', icon: 'phone', href: telHref(c.contact_phone) || undefined, hidden: !c.contact_phone },
      { label: 'WhatsApp', icon: 'whatsapp', href: whatsappHref(c.contact_phone) || undefined, external: true, hidden: !whatsappHref(c.contact_phone) },
      { label: 'Open website', icon: 'globe', href: c.site_url || undefined, external: true, hidden: !c.site_url },
      'divider',
      i.isSuspended
        ? { label: 'Reactivate (keep active)', icon: 'check', onClick: () => setOverride(c, 'force_active', `${c.company_name} reactivated`) }
        : { label: 'Suspend now', icon: 'lock', onClick: () => confirm(`Suspend ${c.company_name}? Their portal shows them as suspended, and containers with automatic suspension stop.`) && setOverride(c, 'force_suspended', `${c.company_name} suspended`) },
      { label: 'Back to automatic status', icon: 'refresh', onClick: () => setOverride(c, null, 'Status set to automatic'), hidden: !c.suspension_override },
      { label: 'Containers', icon: 'box', onClick: () => onGoToTab?.('containers', { q: c.company_name }) },
      'divider',
      { label: 'Delete client', icon: 'trash', danger: true, onClick: () => remove(c) },
    ]
  }

  const profile = clients.find((c) => c.id === profileId)
  const pi = profile ? info.get(profile.id) : null

  return (
    <div className="page">
      <KpiRow
        items={[
          { label: 'Clients', icon: 'building', value: clients.length, sub: `${count.active} active`, onClick: () => setFilter('all'), active: filter === 'all' },
          { label: 'Outstanding', icon: 'invoice', value: sumByCurrency(invoices.filter((i) => i.status === 'unpaid')), sub: `${count.balance} clients with a balance`, onClick: () => setFilter('balance'), active: filter === 'balance' },
          { label: 'Overdue', icon: 'alert', value: count.overdue, sub: sumByCurrency(invoices.filter(isInvoiceOverdue)), tone: count.overdue ? 'bad' : undefined, onClick: () => setFilter('overdue'), active: filter === 'overdue' },
          { label: 'Suspended', icon: 'lock', value: count.suspended, sub: 'By override or overdue invoices', tone: count.suspended ? 'warn' : undefined, onClick: () => setFilter('suspended'), active: filter === 'suspended' },
        ]}
      />

      <div className="toolbar">
        <Chips
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All', count: count.all },
            { value: 'active', label: 'Active', count: count.active },
            { value: 'balance', label: 'With balance', count: count.balance },
            { value: 'overdue', label: 'Overdue', count: count.overdue, tone: count.overdue ? 'bad' : undefined },
            { value: 'suspended', label: 'Suspended', count: count.suspended },
          ]}
        />
        <div className="toolbar-actions">
          <button className="btn btn-primary btn-sm" type="button" onClick={startAdd}>
            + New client
          </button>
        </div>
      </div>

      <ListTools q={q} setQ={setQ} shown={visible.length} total={clients.length} placeholder="Search company, contact, email, phone…" onExport={() => downloadCsv('clients', csv, visible)} />

      {!visible.length ? (
        <EmptyPanel icon="building" title={clients.length ? 'No clients in this view' : 'No clients yet'} text={clients.length ? 'Try another filter.' : 'Add the companies you work with. Their logins, invoices and projects link to them.'} />
      ) : (
        <div className="portal-card table-card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="col-check">
                    <SelectBox checked={sel.allSelected} onChange={sel.toggleAll} label="Select all" />
                  </th>
                  <th>Company</th>
                  <th>Main contact</th>
                  <th className="num">Projects</th>
                  <th className="num">Outstanding</th>
                  <th>Status</th>
                  <th className="col-actions" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {visible.map((c) => {
                  const i = info.get(c.id)
                  return (
                    <tr key={c.id} className={sel.selected.has(c.id) ? 'is-selected' : ''}>
                      <td className="col-check">
                        <SelectBox checked={sel.selected.has(c.id)} onChange={() => sel.toggle(c.id)} label={`Select ${c.company_name}`} />
                      </td>
                      <td>
                        <div className="cell-entity">
                          <Avatar name={c.company_name} />
                          <div>
                            <button type="button" className="cell-link" onClick={() => setProfileId(c.id)}>
                              {c.company_name}
                            </button>
                            <div className="muted-sm">{c.site_url ? c.site_url.replace(/^https?:\/\//, '').replace(/\/$/, '') : `Client since ${formatDate(c.created_at)}`}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {c.contact_name || <span className="muted-sm">No contact name</span>}
                        <div className="muted-sm">{c.contact_email || c.contact_phone || ''}</div>
                      </td>
                      <td className="num">{i.projects.length}</td>
                      <td className="num">
                        {i.unpaid.length ? <strong className={i.hasOverdue ? 'text-bad' : ''}>{sumByCurrency(i.unpaid)}</strong> : <span className="muted-sm">None</span>}
                        {i.unpaid.length ? <div className="muted-sm">{i.unpaid.length} open</div> : null}
                      </td>
                      <td>
                        <Tag tone={i.isSuspended ? 'bad' : i.hasOverdue ? 'warn' : 'good'}>{i.isSuspended ? 'Suspended' : i.hasOverdue ? 'Overdue, kept active' : 'Active'}</Tag>
                        {c.suspension_override ? <div className="muted-sm">Set manually</div> : null}
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          <button className="btn btn-ghost btn-xs" type="button" onClick={() => setProfileId(c.id)}>
                            Open
                          </button>
                          <RowMenu items={menu(c)} />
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
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => downloadCsv('clients-selected', csv, selected)}>
          Export
        </button>
        <a className="btn btn-sm btn-ghost" href={mailto(selected.map((c) => c.contact_email).filter(Boolean).join(','), '', '')}>
          Email all
        </a>
      </BulkBar>

      {/* ---- profile ---- */}
      <Drawer
        open={Boolean(profile)}
        wide
        title={profile?.company_name || ''}
        subtitle={profile ? `Client since ${formatDate(profile.created_at)}` : ''}
        onClose={() => setProfileId(null)}
        footer={
          profile ? (
            <>
              <button type="button" className="btn-link-danger" onClick={() => remove(profile)}>
                Delete client
              </button>
              <div className="btn-row">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(profile)}>
                  Edit details
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => newFor('invoices', profile)}>
                  New invoice
                </button>
              </div>
            </>
          ) : null
        }
      >
        {profile ? (
          <div>
            <div className="detail-head">
              <Avatar name={profile.company_name} size={46} />
              <div>
                <h3>{profile.company_name}</h3>
                <div className="muted-sm">{[profile.contact_name, profile.contact_email, profile.contact_phone].filter(Boolean).join(' · ') || 'No contact details yet'}</div>
              </div>
              <span style={{ marginLeft: 'auto' }}>
                <Tag tone={pi.isSuspended ? 'bad' : 'good'}>{pi.isSuspended ? 'Suspended' : 'Active'}</Tag>
              </span>
            </div>
            <div className="detail-actions">
              {profile.contact_email ? (
                <a className="btn btn-ghost btn-sm" href={mailto(profile.contact_email, '', '')}>
                  Email
                </a>
              ) : null}
              {statement(profile) ? (
                <a className="btn btn-ghost btn-sm" href={statement(profile)}>
                  Send statement
                </a>
              ) : null}
              {profile.contact_phone ? (
                <a className="btn btn-ghost btn-sm" href={telHref(profile.contact_phone)}>
                  Call
                </a>
              ) : null}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => newFor('quotes', profile)}>
                New quote
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => newFor('projects', profile)}>
                New project
              </button>
              {pi.isSuspended ? (
                <button type="button" className="btn btn-success btn-sm" onClick={() => setOverride(profile, 'force_active', 'Reactivated')}>
                  Reactivate
                </button>
              ) : (
                <button type="button" className="btn btn-danger btn-sm" onClick={() => confirm(`Suspend ${profile.company_name}?`) && setOverride(profile, 'force_suspended', 'Suspended')}>
                  Suspend
                </button>
              )}
            </div>
            <div className="detail-grid">
              <div>
                <span>Outstanding</span>
                <strong className={pi.hasOverdue ? 'text-bad' : ''}>{sumByCurrency(pi.unpaid)}</strong>
              </div>
              <div>
                <span>Paid to date</span>
                <strong>{sumByCurrency(pi.paid, (i) => i.amount_paid ?? i.amount)}</strong>
              </div>
              <div>
                <span>Projects</span>
                <strong>{pi.projects.length}</strong>
              </div>
              <div>
                <span>Open tickets</span>
                <strong>{pi.tickets.filter((t) => !['resolved', 'closed'].includes(t.status)).length}</strong>
              </div>
            </div>

            <p className="drawer-section">Invoices</p>
            {pi.invoices.length ? (
              <ul className="detail-list">
                {pi.invoices.slice(0, 8).map((inv) => (
                  <li key={inv.id}>
                    <span>
                      <a href={`/portal/invoices/${inv.id}`} target="_blank" rel="noreferrer">
                        {inv.invoice_number || inv.id.slice(0, 8)}
                      </a>{' '}
                      <span className="muted-sm">due {formatDate(inv.due_date)}</span>
                    </span>
                    <span>
                      {formatMoney(inv.amount, inv.currency)} <Tag tone={inv.status === 'paid' ? 'good' : inv.status === 'void' ? 'muted' : isInvoiceOverdue(inv) ? 'bad' : 'info'}>{inv.status === 'unpaid' && isInvoiceOverdue(inv) ? 'Overdue' : inv.status}</Tag>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-sm">No invoices yet.</p>
            )}

            <p className="drawer-section">Projects</p>
            {pi.projects.length ? (
              <ul className="detail-list">
                {pi.projects.map((p) => (
                  <li key={p.id}>
                    <span>{p.title}</span>
                    <Tag tone={p.status === 'live' ? 'good' : p.status === 'on_hold' ? 'warn' : 'info'}>{PROJECT_STATUS_LABELS[p.status] || p.status}</Tag>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-sm">No projects yet.</p>
            )}

            {profile.notes ? (
              <>
                <p className="drawer-section">Notes</p>
                <p className="detail-message">{profile.notes}</p>
              </>
            ) : null}
          </div>
        ) : null}
      </Drawer>

      {/* ---- add / edit ---- */}
      <Drawer
        open={Boolean(editing)}
        title={editing?.id ? `Edit ${editing.company_name}` : 'New client'}
        subtitle="The contact email links their portal login automatically."
        onClose={() => setEditing(null)}
        footer={
          <>
            <span />
            <button type="submit" form="client-form" className="btn btn-primary btn-sm" disabled={saving}>
              {saving ? 'Saving…' : editing?.id ? 'Save changes' : 'Add client'}
            </button>
          </>
        }
      >
        {editing ? (
          <form id="client-form" className="settings-fields drawer-fields" onSubmit={save}>
            {error ? <p className="form-error span-2">{error}</p> : null}
            <label className="span-2">
              Company name *
              <input value={editing.company_name} onChange={(e) => setEditing((x) => ({ ...x, company_name: e.target.value }))} required maxLength={200} />
            </label>
            <label>
              Contact name
              <input value={editing.contact_name} onChange={(e) => setEditing((x) => ({ ...x, contact_name: e.target.value }))} maxLength={200} />
            </label>
            <label>
              Contact email
              <input type="email" value={editing.contact_email} onChange={(e) => setEditing((x) => ({ ...x, contact_email: e.target.value }))} maxLength={200} />
            </label>
            <label>
              Contact phone
              <input value={editing.contact_phone} onChange={(e) => setEditing((x) => ({ ...x, contact_phone: e.target.value }))} maxLength={60} />
            </label>
            <label>
              Website
              <input value={editing.site_url} onChange={(e) => setEditing((x) => ({ ...x, site_url: e.target.value }))} placeholder="https://" maxLength={500} />
            </label>
            <label className="span-2">
              Notes
              <textarea rows={4} value={editing.notes} onChange={(e) => setEditing((x) => ({ ...x, notes: e.target.value }))} maxLength={5000} />
            </label>
          </form>
        ) : null}
      </Drawer>
    </div>
  )
}

export default ClientsTab
