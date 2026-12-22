import { useState } from 'react'
import { api } from '../../lib/apiClient'
import { ListTools, downloadCsv, matchesQuery, stashDraft, useListSearch, useOpenNew } from '../../lib/tableTools'
import { formatDateTime } from '../../lib/billing'
import { Avatar, BulkBar, Chips, Drawer, EmptyPanel, KpiRow, RowMenu, SelectBox, Tag, attempt, mailto, notify, telHref, timeAgo, useSelection, whatsappHref } from '../../components/AdminUi'

// Website enquiries: qualify, reply, turn into quotes and clients.

const STATUSES = [
  { value: 'new', label: 'New', tone: 'warn' },
  { value: 'contacted', label: 'Contacted', tone: 'info' },
  { value: 'qualified', label: 'Qualified', tone: 'violet' },
  { value: 'won', label: 'Won', tone: 'good' },
  { value: 'lost', label: 'Lost', tone: 'muted' },
  { value: 'spam', label: 'Spam', tone: 'muted' },
]
const statusMeta = (v) => STATUSES.find((s) => s.value === v) || STATUSES[0]
const isOpen = (l) => !['won', 'lost', 'spam'].includes(l.status)
// Readable names for topics sent by the website.
const TOPIC_LABELS = { 'domain-request': 'Domain request', domains: 'Domains & SSL', hosting: 'Hosting', general: 'General enquiry' }
const topicLabel = (t) => TOPIC_LABELS[t] || t
const isDomain = (l) => l.topic === 'domain-request'
const CONTACT_BY = { email: 'Email', phone: 'Phone call', whatsapp: 'WhatsApp' }

/** Structured fields of a domain request. Older requests only have the message text, so read it from there. */
function domainInfo(l) {
  if (!isDomain(l)) return null
  if (l.details?.domain) return l.details
  const get = (label) => (String(l.message || '').match(new RegExp(`^${label}:\\s*(.+)$`, 'm')) || [])[1]?.trim() || null
  const note = String(l.message || '').split('Note from the visitor:\n')[1]?.trim() || null
  return { domain: get('Domain request'), action: /transfer/i.test(get('Type') || '') ? 'transfer' : 'register', years: Number(get('Years')) || 1, price_text: get('Price shown') || get('Price'), contact_by: (get('Preferred contact') || '').toLowerCase() || null, note }
}
const fmtMoney = (v, c) => `${c || 'USD'} ${Number(v).toFixed(2)}`
function domainTotal(info) {
  if (info?.price_register === null || info?.price_register === undefined) return null
  if (info.years > 1 && (info.price_renew === null || info.price_renew === undefined)) return null
  return Math.round((info.price_register + (info.years - 1) * (info.price_renew || 0)) * 100) / 100
}

const emptyLead = { name: '', company: '', email: '', phone: '', topic: '', message: '', source_page: 'Added by admin', status: 'new', notes: '' }

function LeadsTab({ leads, leadsUnavailable, clients = [], onChanged, onGoToTab }) {
  const [q, setQ] = useListSearch()
  const [filter, setFilter] = useState('open')
  const [viewing, setViewing] = useState(null)
  const [adding, setAdding] = useState(null)
  const [notes, setNotes] = useState('')

  useOpenNew(() => setAdding({ ...emptyLead }))

  const visible = leads
    .filter((l) => (filter === 'all' ? true : filter === 'open' ? isOpen(l) : filter === 'domains' ? isDomain(l) : l.status === filter))
    .filter((l) => matchesQuery(q, l.name, l.company, l.email, l.phone, l.topic, l.message, l.notes))
  const sel = useSelection(visible.map((l) => l.id))

  if (leadsUnavailable) return <EmptyPanel icon="mail" title="Leads are not available" text="The leads table could not be loaded. The contact form still sends email." />

  const monthStart = new Date()
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)
  const thisMonth = leads.filter((l) => new Date(l.created_at) >= monthStart)
  const decided = leads.filter((l) => ['won', 'lost'].includes(l.status))
  const winRate = decided.length ? Math.round((leads.filter((l) => l.status === 'won').length / decided.length) * 100) : null
  const count = (v) => leads.filter((l) => l.status === v).length

  const setStatus = async (lead, status, quiet) => {
    if (await attempt(api.from('leads').update({ status }).eq('id', lead.id), quiet ? null : `Marked ${statusMeta(status).label.toLowerCase()}`)) {
      if (viewing?.id === lead.id) setViewing({ ...viewing, status })
      onChanged()
    }
  }

  const open = (lead) => {
    setViewing(lead)
    setNotes(lead.notes || '')
  }

  const saveNotes = async () => {
    if (await attempt(api.from('leads').update({ notes: notes.trim() || null }).eq('id', viewing.id), 'Notes saved')) onChanged()
  }

  const reply = (lead) =>
    mailto(lead.email, `Re: your enquiry${lead.topic ? ` about ${lead.topic}` : ''}`, `Hello ${lead.name.split(' ')[0]},\n\nThank you for contacting Metlamarc Group.\n\n\n\nKind regards,\nMetlamarc Group`)

  const makeQuote = (lead) => {
    stashDraft('quote', { targetType: 'prospect', prospect_name: lead.name, prospect_company: lead.company || '', prospect_email: lead.email, prospect_phone: lead.phone || '', notes: lead.topic ? `Enquiry: ${lead.topic}` : '' })
    if (lead.status === 'new' || lead.status === 'contacted') setStatus(lead, 'qualified', true)
    onGoToTab?.('quotes', { new: '1' })
  }

  // Finds the client with this email, or creates one. Returns its id.
  const clientFor = async (lead) => {
    const existing = clients.find((c) => (c.contact_email || '').toLowerCase() === lead.email.toLowerCase())
    if (existing) return existing.id
    if (!confirm(`Create a client account for ${lead.company || lead.name}? Invoices need a client.`)) return null
    const { data, error } = await api
      .from('clients')
      .insert({ company_name: lead.company || lead.name, contact_name: lead.name, contact_email: lead.email, contact_phone: lead.phone || null, notes: `From website enquiry on ${formatDateTime(lead.created_at)}${lead.topic ? ` (${topicLabel(lead.topic)})` : ''}.` })
      .select()
      .single()
    if (error) {
      notify(error.message, 'bad')
      return null
    }
    notify('Client created')
    return data.id
  }

  const invoiceDomain = async (lead) => {
    const info = domainInfo(lead)
    const clientId = await clientFor(lead)
    if (!clientId) return
    const total = domainTotal(info)
    stashDraft('invoice', {
      client_id: clientId,
      form: { description: `Domain ${info?.action === 'transfer' ? 'transfer' : 'registration'}: ${info?.domain || ''}`, currency: info?.currency || undefined, billing_type: 'one_time' },
      lines: [{ category: 'Domain Name', label: `${info?.domain || 'Domain'} ${info?.action === 'transfer' ? 'transfer' : 'registration'}, ${info?.years || 1} ${(info?.years || 1) === 1 ? 'year' : 'years'}${total === null ? ' (set price)' : ''}`, quantity: 1, unit_price: total ?? 0 }],
    })
    if (['new', 'contacted'].includes(lead.status)) await setStatus(lead, 'qualified', true)
    onChanged()
    onGoToTab?.('invoices', { new: '1' })
  }

  const makeClient = async (lead) => {
    const existing = clients.find((c) => (c.contact_email || '').toLowerCase() === lead.email.toLowerCase())
    if (existing) {
      notify(`${existing.company_name} is already a client with this email.`, 'bad')
      return onGoToTab?.('clients', { q: existing.company_name })
    }
    if (!confirm(`Create a client account for ${lead.company || lead.name}?`)) return
    const ok = await attempt(
      api.from('clients').insert({ company_name: lead.company || lead.name, contact_name: lead.name, contact_email: lead.email, contact_phone: lead.phone || null, notes: `From website enquiry on ${formatDateTime(lead.created_at)}${lead.topic ? ` (${lead.topic})` : ''}.` }),
      'Client created',
    )
    if (ok) {
      await api.from('leads').update({ status: 'won' }).eq('id', lead.id)
      onChanged()
      onGoToTab?.('clients', { q: lead.company || lead.name })
    }
  }

  const remove = async (lead) => {
    if (!confirm(`Delete the enquiry from ${lead.name}?`)) return
    if (await attempt(api.from('leads').delete().eq('id', lead.id), 'Enquiry deleted')) {
      setViewing(null)
      onChanged()
    }
  }

  const add = async (e) => {
    e.preventDefault()
    const v = adding
    const ok = await attempt(api.from('leads').insert({ ...v, name: v.name.trim(), email: v.email.trim(), company: v.company || null, phone: v.phone || null, topic: v.topic || null, notes: v.notes || null }), 'Lead added')
    if (ok) {
      setAdding(null)
      onChanged()
    }
  }

  const selectedLeads = leads.filter((l) => sel.selected.has(l.id))
  const bulkStatus = async (status) => {
    let n = 0
    for (const l of selectedLeads) if (!(await api.from('leads').update({ status }).eq('id', l.id)).error) n++
    notify(`${n} marked ${statusMeta(status).label.toLowerCase()}`)
    sel.clear()
    onChanged()
  }
  const bulkDelete = async () => {
    if (!confirm(`Delete ${selectedLeads.length} enquiries?`)) return
    let n = 0
    for (const l of selectedLeads) if (!(await api.from('leads').delete().eq('id', l.id)).error) n++
    notify(`${n} deleted`)
    sel.clear()
    onChanged()
  }

  const csv = [
    { label: 'Received', get: (l) => l.created_at },
    { label: 'Name', get: (l) => l.name },
    { label: 'Company', get: (l) => l.company },
    { label: 'Email', get: (l) => l.email },
    { label: 'Phone', get: (l) => l.phone },
    { label: 'Topic', get: (l) => l.topic },
    { label: 'Status', get: (l) => statusMeta(l.status).label },
    { label: 'Message', get: (l) => l.message },
    { label: 'Notes', get: (l) => l.notes },
    { label: 'Page', get: (l) => l.source_page },
  ]

  const menu = (l) => [
    { label: 'Open', icon: 'file', onClick: () => open(l) },
    { label: 'Reply by email', icon: 'mail', href: reply(l) },
    { label: 'Call', icon: 'phone', href: telHref(l.phone) || undefined, hidden: !l.phone },
    { label: 'WhatsApp', icon: 'whatsapp', href: whatsappHref(l.phone, `Hello ${l.name.split(' ')[0]}, this is Metlamarc Group following up on your enquiry.`) || undefined, external: true, hidden: !whatsappHref(l.phone) },
    'divider',
    { label: 'Create quote', icon: 'tag', onClick: () => makeQuote(l) },
    { label: 'Create invoice for the domain', icon: 'invoice', onClick: () => invoiceDomain(l), hidden: !isDomain(l) },
    { label: 'Convert to client', icon: 'building', onClick: () => makeClient(l) },
    'divider',
    ...STATUSES.filter((s) => s.value !== l.status).map((s) => ({ label: `Mark ${s.label.toLowerCase()}`, icon: s.value === 'won' ? 'check' : s.value === 'spam' ? 'alert' : 'tag', onClick: () => setStatus(l, s.value) })),
    'divider',
    { label: 'Delete', icon: 'trash', danger: true, onClick: () => remove(l) },
  ]

  return (
    <div className="page">
      <KpiRow
        items={[
          { label: 'New, waiting for reply', icon: 'mail', value: count('new'), tone: count('new') ? 'warn' : undefined, onClick: () => setFilter('new'), active: filter === 'new' },
          { label: 'Received this month', icon: 'calendar', value: thisMonth.length, sub: `${leads.length} in total` },
          { label: 'Qualified', icon: 'target', value: count('qualified'), sub: 'Ready for a quote', onClick: () => setFilter('qualified'), active: filter === 'qualified' },
          { label: 'Win rate', icon: 'check', value: winRate === null ? 'No data' : `${winRate}%`, sub: `${count('won')} won, ${count('lost')} lost`, tone: 'good' },
        ]}
      />

      <div className="toolbar">
        <Chips
          value={filter}
          onChange={setFilter}
          options={[{ value: 'open', label: 'Open', count: leads.filter(isOpen).length }, { value: 'domains', label: 'Domain requests', count: leads.filter(isDomain).length }, ...STATUSES.map((s) => ({ value: s.value, label: s.label, count: count(s.value) })), { value: 'all', label: 'All', count: leads.length }]}
        />
        <div className="toolbar-actions">
          <button className="btn btn-primary btn-sm" type="button" onClick={() => setAdding({ ...emptyLead })}>
            + Add lead
          </button>
        </div>
      </div>

      <ListTools q={q} setQ={setQ} shown={visible.length} total={leads.length} placeholder="Search name, company, email, message, notes…" onExport={() => downloadCsv('leads', csv, visible)} />

      {!visible.length ? (
        <EmptyPanel icon="mail" title="No enquiries in this view" text={leads.length ? 'Try another filter.' : 'Messages from the website contact form appear here. You can also add leads from calls and events.'} />
      ) : (
        <div className="portal-card table-card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="col-check">
                    <SelectBox checked={sel.allSelected} onChange={sel.toggleAll} label="Select all" />
                  </th>
                  <th>Contact</th>
                  <th>Enquiry</th>
                  <th>Received</th>
                  <th>Status</th>
                  <th className="col-actions" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {visible.map((l) => {
                  const st = statusMeta(l.status)
                  return (
                    <tr key={l.id} className={sel.selected.has(l.id) ? 'is-selected' : ''}>
                      <td className="col-check">
                        <SelectBox checked={sel.selected.has(l.id)} onChange={() => sel.toggle(l.id)} label={`Select ${l.name}`} />
                      </td>
                      <td>
                        <div className="cell-entity">
                          <Avatar name={l.name} />
                          <div>
                            <button type="button" className="cell-link" onClick={() => open(l)}>
                              {l.name}
                            </button>
                            <div className="muted-sm">{[l.company, l.email].filter(Boolean).join(' · ')}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {l.topic ? (isDomain(l) ? <Tag tone="info">Domain request</Tag> : <strong className="muted-sm">{topicLabel(l.topic)}</strong>) : null}
                        {isDomain(l) && domainInfo(l)?.domain ? (
                          <div className="clamp-1">
                            <strong>{domainInfo(l).domain}</strong> · {domainInfo(l).action === 'transfer' ? 'transfer' : 'registration'}, {domainInfo(l).years} {domainInfo(l).years === 1 ? 'year' : 'years'}
                          </div>
                        ) : (
                          <div className="clamp-1">{l.message}</div>
                        )}
                      </td>
                      <td title={formatDateTime(l.created_at)}>{timeAgo(l.created_at)}</td>
                      <td>
                        <Tag tone={st.tone}>{st.label}</Tag>
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          <a className="btn btn-ghost btn-xs" href={reply(l)} onClick={() => l.status === 'new' && setStatus(l, 'contacted', true)}>
                            Reply
                          </a>
                          <RowMenu items={menu(l)} />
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
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => bulkStatus('contacted')}>
          Contacted
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => bulkStatus('qualified')}>
          Qualified
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => bulkStatus('lost')}>
          Lost
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => bulkStatus('spam')}>
          Spam
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => downloadCsv('leads-selected', csv, selectedLeads)}>
          Export
        </button>
        <button type="button" className="btn btn-sm btn-danger" onClick={bulkDelete}>
          Delete
        </button>
      </BulkBar>

      <Drawer
        open={Boolean(viewing)}
        wide
        title={viewing?.name || ''}
        subtitle={viewing ? `${viewing.topic ? topicLabel(viewing.topic) : 'General enquiry'} · received ${formatDateTime(viewing.created_at)}` : ''}
        onClose={() => setViewing(null)}
        footer={
          viewing ? (
            <>
              <button type="button" className="btn-link-danger" onClick={() => remove(viewing)}>
                Delete
              </button>
              <div className="btn-row">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => makeClient(viewing)}>
                  Convert to client
                </button>
                {isDomain(viewing) ? (
                  <>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => makeQuote(viewing)}>
                      Create quote
                    </button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => invoiceDomain(viewing)}>
                      Create invoice
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => makeQuote(viewing)}>
                    Create quote
                  </button>
                )}
              </div>
            </>
          ) : null
        }
      >
        {viewing ? (
          <div>
            <div className="detail-head">
              <Avatar name={viewing.name} size={44} />
              <div>
                <h3>{viewing.name}</h3>
                <div className="muted-sm">{viewing.company || 'No company given'}</div>
              </div>
              <span style={{ marginLeft: 'auto' }}>
                <select value={viewing.status} onChange={(e) => setStatus(viewing, e.target.value)} aria-label="Status">
                  {STATUSES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </span>
            </div>
            <div className="detail-actions">
              <a className="btn btn-ghost btn-sm" href={reply(viewing)}>
                Reply by email
              </a>
              {viewing.phone ? (
                <a className="btn btn-ghost btn-sm" href={telHref(viewing.phone)}>
                  Call {viewing.phone}
                </a>
              ) : null}
              {whatsappHref(viewing.phone) ? (
                <a className="btn btn-ghost btn-sm" href={whatsappHref(viewing.phone)} target="_blank" rel="noreferrer">
                  WhatsApp
                </a>
              ) : null}
            </div>
            {domainInfo(viewing) ? <DomainRequestCard info={domainInfo(viewing)} onInvoice={() => invoiceDomain(viewing)} /> : null}
            <p className="drawer-section">Contact</p>
            <div className="detail-grid">
              <div>
                <span>Name</span>
                <strong>{viewing.name}</strong>
              </div>
              <div>
                <span>Company</span>
                <strong>{viewing.company || 'Not given'}</strong>
              </div>
              <div>
                <span>Email</span>
                <strong>{viewing.email}</strong>
              </div>
              <div>
                <span>Phone</span>
                <strong>{viewing.phone || 'Not given'}</strong>
              </div>
              {domainInfo(viewing)?.contact_by ? (
                <div>
                  <span>Prefers</span>
                  <strong>{CONTACT_BY[domainInfo(viewing).contact_by] || domainInfo(viewing).contact_by}</strong>
                </div>
              ) : null}
              <div>
                <span>Topic</span>
                <strong>{viewing.topic ? topicLabel(viewing.topic) : 'General'}</strong>
              </div>
              <div>
                <span>Sent from</span>
                <strong>{viewing.source_page || 'Website'}</strong>
              </div>
              <div>
                <span>Received</span>
                <strong>{formatDateTime(viewing.created_at)}</strong>
              </div>
            </div>
            {isDomain(viewing) ? (
              <details className="lead-raw">
                <summary>Original message as sent</summary>
                <p className="detail-message">{viewing.message}</p>
              </details>
            ) : (
              <>
                <p className="drawer-section">Message</p>
                <p className="detail-message">{viewing.message}</p>
              </>
            )}
            <p className="drawer-section">Internal notes</p>
            <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Call notes, budget, timing, next step…" maxLength={5000} style={{ width: '100%' }} />
            <div className="btn-row" style={{ marginTop: 8 }}>
              <button type="button" className="btn btn-ghost btn-sm" onClick={saveNotes} disabled={(viewing.notes || '') === notes}>
                Save notes
              </button>
            </div>
          </div>
        ) : null}
      </Drawer>

      <Drawer
        open={Boolean(adding)}
        title="Add a lead"
        subtitle="Record an enquiry from a call, email, referral or event."
        onClose={() => setAdding(null)}
        footer={
          <>
            <span />
            <button type="submit" form="lead-form" className="btn btn-primary btn-sm">
              Add lead
            </button>
          </>
        }
      >
        {adding ? (
          <form id="lead-form" className="settings-fields drawer-fields" onSubmit={add}>
            {[
              ['name', 'Name *', true],
              ['company', 'Company'],
              ['email', 'Email *', true, 'email'],
              ['phone', 'Phone'],
              ['topic', 'Topic'],
            ].map(([k, label, required, type]) => (
              <label key={k}>
                {label}
                <input type={type || 'text'} value={adding[k]} onChange={(e) => setAdding((a) => ({ ...a, [k]: e.target.value }))} required={Boolean(required)} maxLength={200} />
              </label>
            ))}
            <label>
              Status
              <select value={adding.status} onChange={(e) => setAdding((a) => ({ ...a, status: e.target.value }))}>
                {STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="span-2">
              What they need *
              <textarea rows={4} value={adding.message} onChange={(e) => setAdding((a) => ({ ...a, message: e.target.value }))} required maxLength={5000} />
            </label>
            <label className="span-2">
              Internal notes
              <textarea rows={3} value={adding.notes} onChange={(e) => setAdding((a) => ({ ...a, notes: e.target.value }))} maxLength={5000} />
            </label>
          </form>
        ) : null}
      </Drawer>
    </div>
  )
}

/** The domain asked for, laid out field by field. */
function DomainRequestCard({ info, onInvoice }) {
  const total = domainTotal(info)
  const premium = info.premium === 'listed' ? 'Premium price' : info.premium === 'possible' ? 'Short name, premium price possible' : null
  return (
    <div className="lead-domain">
      <div className="lead-domain-head">
        <div>
          <span className="lead-domain-label">{info.action === 'transfer' ? 'Transfer in' : 'New registration'}</span>
          <strong className="lead-domain-name">{info.domain || 'Domain not given'}</strong>
        </div>
        <div className="btn-row">
          {info.domain ? (
            <a className="btn btn-ghost btn-sm" href={`/domains/search/?q=${encodeURIComponent(info.domain)}`} target="_blank" rel="noreferrer">
              Check availability
            </a>
          ) : null}
          <button type="button" className="btn btn-primary btn-sm" onClick={onInvoice}>
            Create invoice
          </button>
        </div>
      </div>
      <div className="detail-grid lead-domain-grid">
        <div>
          <span>Years</span>
          <strong>
            {info.years} {info.years === 1 ? 'year' : 'years'}
          </strong>
        </div>
        <div>
          <span>{info.action === 'transfer' ? 'Transfer price' : 'First year'}</span>
          <strong>{info.price_register !== null && info.price_register !== undefined ? fmtMoney(info.price_register, info.currency) : info.price_text || 'To confirm'}</strong>
        </div>
        <div>
          <span>Renews at</span>
          <strong>{info.price_renew !== null && info.price_renew !== undefined ? `${fmtMoney(info.price_renew, info.currency)} / yr` : 'To confirm'}</strong>
        </div>
        <div>
          <span>Estimated total</span>
          <strong>{total !== null ? fmtMoney(total, info.currency) : 'To confirm'}</strong>
        </div>
        {premium ? (
          <div>
            <span>Premium</span>
            <strong>{premium}</strong>
          </div>
        ) : null}
      </div>
      {info.note ? (
        <div className="lead-domain-note">
          <span>Note from the visitor</span>
          <p>{info.note}</p>
        </div>
      ) : null}
      <p className="muted-sm">Prices are what the website showed when the request was sent. Confirm with your registrar before invoicing.</p>
    </div>
  )
}

export default LeadsTab
