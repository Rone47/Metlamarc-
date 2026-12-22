import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/apiClient'
import { ListTools, downloadCsv, matchesQuery, stashDraft, useListSearch } from '../../lib/tableTools'
import { formatDateTime } from '../../lib/billing'
import { Avatar, Chips, Drawer, EmptyPanel, KpiRow, RowMenu, Tag, attempt, mailto, notify, telHref, timeAgo, whatsappHref } from '../../components/AdminUi'

// Domain orders from the public cart: confirm, invoice, register, done.
// Nothing here talks to a registrar; registration is done by hand and recorded.

export const ORDER_STATUSES = [
  { value: 'new', label: 'New', tone: 'warn', hint: 'Check availability and prices, then contact the customer.' },
  { value: 'contacted', label: 'Contacted', tone: 'info', hint: 'Confirm the final price and send the invoice.' },
  { value: 'awaiting_payment', label: 'Awaiting payment', tone: 'violet', hint: 'Invoice sent. Wait for payment before registering.' },
  { value: 'paid', label: 'Paid', tone: 'good', hint: 'Register the domains and set up the add-ons.' },
  { value: 'registered', label: 'Registered', tone: 'good', hint: 'Done. Expiry dates are tracked for renewals.' },
  { value: 'cancelled', label: 'Cancelled', tone: 'muted', hint: 'No further action.' },
]
const FLOW = ['new', 'contacted', 'awaiting_payment', 'paid', 'registered']
const statusMeta = (v) => ORDER_STATUSES.find((s) => s.value === v) || ORDER_STATUSES[0]
const isOpen = (o) => !['registered', 'cancelled'].includes(o.status)
const PAYMENT_LABELS = { mpesa: 'M-Pesa', bank: 'Bank transfer', card: 'Card', paypal: 'PayPal', other: 'Other' }
const PERIOD = { year: 'per year', month: 'per month', once: 'one time' }
const money = (v, c) => (v === null || v === undefined ? 'To confirm' : `${c} ${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
const today = () => new Date().toISOString().slice(0, 10)
const addYears = (iso, n) => {
  const d = new Date(iso)
  d.setFullYear(d.getFullYear() + n)
  return d.toISOString().slice(0, 10)
}
const countryName = (code) => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code
  } catch {
    return code
  }
}

function summaryText(o) {
  const c = o.customer || {}
  const r = o.registrant || {}
  return [
    `Domain order ${o.order_number} (${statusMeta(o.status).label})`,
    `Placed ${formatDateTime(o.created_at)}`,
    '',
    'Domains:',
    ...(o.items || []).map((i) => `- ${i.domain}: ${i.action === 'transfer' ? 'transfer' : 'registration'}, ${i.years} yr, ${money(i.domain_total, o.currency)}${i.addons?.length ? ` + ${i.addons.map((a) => a.name).join(', ')}` : ''}`),
    ...(o.order_addons || []).map((a) => `- ${a.name}: ${money(a.total, o.currency)}`),
    `Due now: ${money(o.upfront, o.currency)}${o.monthly ? ` + ${money(o.monthly, o.currency)} per month` : ''}${o.has_unpriced ? ' (some items to confirm)' : ''}`,
    '',
    `Customer: ${c.name} <${c.email}> ${c.phone || ''} ${c.company || ''}`.trim(),
    `Registrant: ${r.name}${r.organisation ? `, ${r.organisation}` : ''}, ${r.email}, ${r.phone}`,
    `Address: ${[r.address, r.city, r.region, r.postal_code, countryName(r.country)].filter(Boolean).join(', ')}`,
    `Pays by: ${PAYMENT_LABELS[o.payment_preference] || o.payment_preference}`,
    o.customer_note ? `Note: ${o.customer_note}` : '',
  ]
    .filter((l) => l !== null)
    .join('\n')
}

function DomainOrdersTab({ clients = [], invoices = [], canEdit = true, onChanged, onGoToTab }) {
  const [orders, setOrders] = useState(null)
  const [error, setError] = useState(null)
  const [q, setQ] = useListSearch()
  const [filter, setFilter] = useState('open')
  const [viewingId, setViewingId] = useState(null)
  const [notes, setNotes] = useState('')

  const load = useCallback(async () => {
    const { data, error: e } = await api.from('domain_orders').select('*').order('created_at', { ascending: false })
    if (e) setError(e.message)
    else {
      setError(null)
      setOrders(data || [])
    }
  }, [])
  useEffect(() => {
    Promise.resolve().then(load)
  }, [load])

  const list = useMemo(() => orders || [], [orders])
  const viewing = list.find((o) => o.id === viewingId) || null
  const visible = list
    .filter((o) => (filter === 'all' ? true : filter === 'open' ? isOpen(o) : o.status === filter))
    .filter((o) => matchesQuery(q, o.order_number, o.customer?.name, o.customer?.email, o.customer?.company, o.customer?.phone, o.registrant?.name, o.registrant?.organisation, ...(o.items || []).map((i) => i.domain)))

  if (error) return <EmptyPanel icon="globe" title="Domain orders could not be loaded" text={error} />
  if (!orders) return <div className="portal-card" style={{ height: 240 }} aria-busy="true" />

  const count = (v) => list.filter((o) => o.status === v).length
  const monthStart = new Date()
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)
  const pipeline = list.filter((o) => isOpen(o))
  const pipelineByCur = pipeline.reduce((m, o) => ({ ...m, [o.currency]: (m[o.currency] || 0) + (o.upfront || 0) }), {})
  const pipelineText = Object.entries(pipelineByCur)
    .map(([c, v]) => money(v, c))
    .join(' + ')
  const registeredThisMonth = list.filter((o) => o.status === 'registered' && new Date(o.updated_at) >= monthStart).length

  const update = async (o, patch, msg) => {
    const ok = await attempt(api.from('domain_orders').update(patch).eq('id', o.id), msg)
    if (ok) await load()
    return ok
  }
  const setStatus = (o, status) => update(o, { status }, `Marked ${statusMeta(status).label.toLowerCase()}`)

  const open = (o) => {
    setViewingId(o.id)
    setNotes(o.admin_notes || '')
  }

  const linkedClient = (o) => clients.find((c) => c.id === o.client_id) || clients.find((c) => (c.contact_email || '').toLowerCase() === (o.customer?.email || '').toLowerCase()) || null

  const ensureClient = async (o) => {
    const found = linkedClient(o)
    if (found) {
      if (o.client_id !== found.id) await api.from('domain_orders').update({ client_id: found.id }).eq('id', o.id)
      return found.id
    }
    const c = o.customer || {}
    const r = o.registrant || {}
    if (!confirm(`Create a client account for ${c.company || r.organisation || c.name}?`)) return null
    const { data, error: e } = await api
      .from('clients')
      .insert({
        company_name: c.company || r.organisation || c.name,
        contact_name: c.name,
        contact_email: c.email,
        contact_phone: c.phone || null,
        notes: `From domain order ${o.order_number}. Registrant: ${r.name}, ${[r.address, r.city, countryName(r.country)].filter(Boolean).join(', ')}.`,
      })
      .select()
      .single()
    if (e) {
      notify(e.message, 'bad')
      return null
    }
    await api.from('domain_orders').update({ client_id: data.id }).eq('id', o.id)
    notify('Client created')
    onChanged?.()
    return data.id
  }

  const makeClient = async (o) => {
    if (await ensureClient(o)) await load()
  }

  const makeInvoice = async (o) => {
    const clientId = await ensureClient(o)
    if (!clientId) return
    const lines = []
    for (const i of o.items || []) {
      lines.push({
        category: 'Domain Name',
        label: `${i.domain} ${i.action === 'transfer' ? 'transfer' : 'registration'}, ${i.years} ${i.years === 1 ? 'year' : 'years'}${i.domain_total === null ? ' (set price)' : ''}`,
        quantity: 1,
        unit_price: i.domain_total ?? 0,
      })
      for (const a of i.addons || []) {
        if (a.total === 0) continue
        lines.push({ category: a.key === 'hosting' ? 'Hosting' : 'Third-Party Services', label: `${a.name} for ${i.domain}${a.period === 'month' ? ', monthly' : a.period === 'year' ? `, ${a.quantity} yr` : ''}${a.total === null ? ' (set price)' : ''}`, quantity: 1, unit_price: a.period === 'month' ? (a.unit ?? 0) : (a.total ?? 0) })
      }
    }
    for (const a of o.order_addons || []) {
      if (a.total === 0) continue
      lines.push({ category: a.key === 'hosting' ? 'Hosting' : a.key === 'website' ? 'Software Development' : 'Other', label: `${a.name}${a.period === 'month' ? ', monthly' : ''}${a.total === null ? ' (set price)' : ''}`, quantity: 1, unit_price: a.period === 'month' ? (a.unit ?? 0) : (a.total ?? 0) })
    }
    stashDraft('invoice', { client_id: clientId, form: { description: `Domain order ${o.order_number}`, currency: o.currency || 'USD', billing_type: 'one_time' }, lines })
    if (['new', 'contacted'].includes(o.status)) await api.from('domain_orders').update({ status: 'awaiting_payment', history: [{ text: 'Invoice draft opened' }] }).eq('id', o.id)
    onGoToTab?.('invoices', { new: '1' })
  }

  const markItemRegistered = async (o, domain, registered) => {
    const items = (o.items || []).map((i) => (i.domain === domain ? { ...i, registered_on: registered ? today() : null, expires_on: registered ? addYears(today(), i.years) : null } : i))
    const allDone = items.every((i) => i.registered_on)
    const patch = { items, history: [{ text: `${domain} ${registered ? 'marked registered' : 'registration cleared'}` }] }
    if (registered && allDone && o.status !== 'registered') patch.status = 'registered'
    await update(o, patch, registered ? `${domain} registered` : 'Cleared')
  }
  const setExpiry = async (o, domain, value) => {
    const items = (o.items || []).map((i) => (i.domain === domain ? { ...i, expires_on: value || null } : i))
    await update(o, { items }, 'Expiry saved')
  }

  const saveNotes = async () => {
    if (await update(viewing, { admin_notes: notes.trim() || null }, 'Notes saved')) setNotes(notes.trim())
  }

  const remove = async (o) => {
    if (!confirm(`Delete order ${o.order_number}? This cannot be undone.`)) return
    if (await attempt(api.from('domain_orders').delete().eq('id', o.id), 'Order deleted')) {
      setViewingId(null)
      await load()
    }
  }

  const copy = async (o) => {
    try {
      await navigator.clipboard.writeText(summaryText(o))
      notify('Order details copied')
    } catch {
      notify('Copy is not available in this browser', 'bad')
    }
  }

  const emailCustomer = (o) =>
    mailto(
      o.customer?.email,
      `Your domain order ${o.order_number}`,
      `Hello ${(o.customer?.name || '').split(' ')[0]},\n\nThank you for your order ${o.order_number} for ${(o.items || []).map((i) => i.domain).join(', ')}.\n\n\n\nKind regards,\nMetlamarc Group`,
    )

  const csv = [
    { label: 'Order', get: (o) => o.order_number },
    { label: 'Placed', get: (o) => o.created_at },
    { label: 'Status', get: (o) => statusMeta(o.status).label },
    { label: 'Customer', get: (o) => o.customer?.name },
    { label: 'Email', get: (o) => o.customer?.email },
    { label: 'Phone', get: (o) => o.customer?.phone },
    { label: 'Company', get: (o) => o.customer?.company },
    { label: 'Domains', get: (o) => (o.items || []).map((i) => `${i.domain} (${i.action}, ${i.years}y)`).join('; ') },
    { label: 'Currency', get: (o) => o.currency },
    { label: 'Due now', get: (o) => o.upfront },
    { label: 'Monthly', get: (o) => o.monthly },
    { label: 'Has unpriced items', get: (o) => (o.has_unpriced ? 'Yes' : 'No') },
    { label: 'Pays by', get: (o) => PAYMENT_LABELS[o.payment_preference] || o.payment_preference },
    { label: 'Registrant', get: (o) => o.registrant?.name },
    { label: 'Country', get: (o) => o.registrant?.country },
  ]

  const menu = (o) => [
    { label: 'Open', icon: 'file', onClick: () => open(o) },
    { label: 'Email customer', icon: 'mail', href: emailCustomer(o) },
    { label: 'Call', icon: 'phone', href: telHref(o.customer?.phone) || undefined, hidden: !o.customer?.phone },
    { label: 'WhatsApp', icon: 'whatsapp', href: whatsappHref(o.customer?.phone, `Hello ${(o.customer?.name || '').split(' ')[0]}, this is Metlamarc Group about your domain order ${o.order_number}.`) || undefined, external: true, hidden: !whatsappHref(o.customer?.phone) },
    { label: 'Copy details', icon: 'copy', onClick: () => copy(o) },
    'divider',
    { label: 'Create invoice', icon: 'invoice', onClick: () => makeInvoice(o), hidden: !canEdit },
    { label: 'Create or link client', icon: 'building', onClick: () => makeClient(o), hidden: !canEdit || Boolean(o.client_id) },
    'divider',
    ...(canEdit ? ORDER_STATUSES.filter((s) => s.value !== o.status).map((s) => ({ label: `Mark ${s.label.toLowerCase()}`, icon: s.value === 'cancelled' ? 'close' : 'check', onClick: () => setStatus(o, s.value) })) : []),
    ...(canEdit ? ['divider', { label: 'Delete', icon: 'trash', danger: true, onClick: () => remove(o) }] : []),
  ]

  return (
    <div className="page">
      <KpiRow
        items={[
          { label: 'New, to confirm', icon: 'alert', value: count('new'), tone: count('new') ? 'warn' : undefined, onClick: () => setFilter('new'), active: filter === 'new' },
          { label: 'Awaiting payment', icon: 'invoice', value: count('awaiting_payment'), onClick: () => setFilter('awaiting_payment'), active: filter === 'awaiting_payment' },
          { label: 'Paid, to register', icon: 'check', value: count('paid'), tone: count('paid') ? 'warn' : undefined, onClick: () => setFilter('paid'), active: filter === 'paid' },
          { label: 'Open order value', icon: 'activity', value: pipelineText || 'None', sub: `${pipeline.length} open, ${registeredThisMonth} registered this month`, tone: 'good' },
        ]}
      />

      <div className="toolbar">
        <Chips value={filter} onChange={setFilter} options={[{ value: 'open', label: 'Open', count: list.filter(isOpen).length }, ...ORDER_STATUSES.map((s) => ({ value: s.value, label: s.label, count: count(s.value) })), { value: 'all', label: 'All', count: list.length }]} />
        <div className="toolbar-actions">
          <button className="btn btn-ghost btn-sm" type="button" onClick={load}>
            Refresh
          </button>
          <a className="btn btn-ghost btn-sm" href="/domains/" target="_blank" rel="noreferrer">
            Open domain search
          </a>
        </div>
      </div>

      <ListTools q={q} setQ={setQ} shown={visible.length} total={list.length} placeholder="Search order number, customer, domain, company…" onExport={() => downloadCsv('domain-orders', csv, visible)} />

      {!visible.length ? (
        <EmptyPanel icon="globe" title="No domain orders in this view" text={list.length ? 'Try another filter.' : 'Orders placed from the website cart appear here. Turn ordering on or off in Pricing & Quotes > Domains.'} />
      ) : (
        <div className="portal-card table-card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Domains</th>
                  <th className="num">Due now</th>
                  <th>Pays by</th>
                  <th>Status</th>
                  <th className="col-actions" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {visible.map((o) => {
                  const st = statusMeta(o.status)
                  const items = o.items || []
                  return (
                    <tr key={o.id}>
                      <td>
                        <button type="button" className="cell-link mono" onClick={() => open(o)}>
                          {o.order_number}
                        </button>
                        <div className="muted-sm" title={formatDateTime(o.created_at)}>
                          {timeAgo(o.created_at)}
                        </div>
                      </td>
                      <td>
                        <div className="cell-entity">
                          <Avatar name={o.customer?.name || '?'} />
                          <div>
                            <strong>{o.customer?.name}</strong>
                            <div className="muted-sm">{[o.customer?.company, o.customer?.email].filter(Boolean).join(' · ')}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {items.slice(0, 2).map((i) => (
                          <div key={i.domain} className="order-domain">
                            <strong>{i.domain}</strong>
                            {i.action === 'transfer' ? <Tag tone="violet">Transfer</Tag> : null}
                            {i.premium ? <Tag tone="warn">Premium</Tag> : null}
                            {i.registered_on ? <Tag tone="good">Registered</Tag> : null}
                          </div>
                        ))}
                        {items.length > 2 ? <div className="muted-sm">and {items.length - 2} more</div> : null}
                      </td>
                      <td className="num">
                        <strong>{money(o.upfront, o.currency)}</strong>
                        {o.has_unpriced ? <div className="muted-sm">+ items to price</div> : o.monthly ? <div className="muted-sm">+ {money(o.monthly, o.currency)}/mo</div> : null}
                      </td>
                      <td>{PAYMENT_LABELS[o.payment_preference] || o.payment_preference}</td>
                      <td>
                        <Tag tone={st.tone}>{st.label}</Tag>
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          <button type="button" className="btn btn-ghost btn-xs" onClick={() => open(o)}>
                            Open
                          </button>
                          <RowMenu items={menu(o)} />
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

      <Drawer
        open={Boolean(viewing)}
        wide
        title={viewing ? `Order ${viewing.order_number}` : ''}
        subtitle={viewing ? `Placed ${formatDateTime(viewing.created_at)} · ${(viewing.items || []).length} ${(viewing.items || []).length === 1 ? 'domain' : 'domains'}` : ''}
        onClose={() => setViewingId(null)}
        footer={
          viewing && canEdit ? (
            <>
              <button type="button" className="btn-link-danger" onClick={() => remove(viewing)}>
                Delete
              </button>
              <div className="btn-row">
                {!viewing.client_id ? (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => makeClient(viewing)}>
                    Create or link client
                  </button>
                ) : null}
                <button type="button" className="btn btn-primary btn-sm" onClick={() => makeInvoice(viewing)}>
                  Create invoice
                </button>
              </div>
            </>
          ) : null
        }
      >
        {viewing ? <OrderDetail o={viewing} canEdit={canEdit} invoices={invoices} client={linkedClient(viewing)} notes={notes} setNotes={setNotes} onSaveNotes={saveNotes} onStatus={(s) => setStatus(viewing, s)} onUpdate={(patch, msg) => update(viewing, patch, msg)} onItemRegistered={(d, v) => markItemRegistered(viewing, d, v)} onExpiry={(d, v) => setExpiry(viewing, d, v)} onCopy={() => copy(viewing)} emailHref={emailCustomer(viewing)} onGoToTab={onGoToTab} /> : null}
      </Drawer>
    </div>
  )
}

function OrderDetail({ o, canEdit, invoices, client, notes, setNotes, onSaveNotes, onStatus, onUpdate, onItemRegistered, onExpiry, onCopy, emailHref, onGoToTab }) {
  const st = statusMeta(o.status)
  const c = o.customer || {}
  const r = o.registrant || {}
  const at = FLOW.indexOf(o.status)
  const clientInvoices = client ? invoices.filter((i) => i.client_id === client.id) : []
  const linkedInvoice = invoices.find((i) => i.id === o.invoice_id) || null
  const unconfirmed = (o.items || []).filter((i) => i.availability === 'unknown' || i.premium === 'possible' || i.domain_total === null)

  return (
    <div className="order-detail">
      <div className="detail-head">
        <Avatar name={c.name || '?'} size={44} />
        <div>
          <h3>{c.name}</h3>
          <div className="muted-sm">{c.company || 'No company given'}</div>
        </div>
        <span style={{ marginLeft: 'auto' }}>
          <select value={o.status} onChange={(e) => onStatus(e.target.value)} aria-label="Status" disabled={!canEdit}>
            {ORDER_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </span>
      </div>

      {o.status !== 'cancelled' ? (
        <ol className="order-flow" aria-label="Order progress">
          {FLOW.map((s, i) => (
            <li key={s} className={i < at ? 'is-done' : i === at ? 'is-now' : ''}>
              <span>{i < at ? '✓' : i + 1}</span>
              {statusMeta(s).label}
            </li>
          ))}
        </ol>
      ) : null}
      <p className="order-hint">
        <strong>Next step:</strong> {st.hint}
      </p>
      {unconfirmed.length ? (
        <div className="tld-warn" role="note">
          <strong>Confirm before invoicing:</strong>{' '}
          {unconfirmed
            .map((i) => `${i.domain} (${[i.availability === 'unknown' ? 'availability not checked by registry' : null, i.premium === 'possible' ? 'possible premium price' : null, i.domain_total === null ? 'no price set' : null].filter(Boolean).join(', ')})`)
            .join('; ')}
          .
        </div>
      ) : null}
      {linkedInvoice?.status === 'paid' && ['awaiting_payment', 'contacted', 'new'].includes(o.status) ? (
        <div className="tld-warn order-paid" role="note">
          <strong>Invoice {linkedInvoice.invoice_number} is paid.</strong> Mark this order paid and register the domains.
          {canEdit ? (
            <button type="button" className="btn btn-primary btn-xs" onClick={() => onStatus('paid')}>
              Mark paid
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="detail-actions">
        <a className="btn btn-ghost btn-sm" href={emailHref}>
          Email customer
        </a>
        {c.phone ? (
          <a className="btn btn-ghost btn-sm" href={telHref(c.phone)}>
            Call {c.phone}
          </a>
        ) : null}
        {whatsappHref(c.phone) ? (
          <a className="btn btn-ghost btn-sm" href={whatsappHref(c.phone, `Hello ${(c.name || '').split(' ')[0]}, this is Metlamarc Group about your domain order ${o.order_number}.`)} target="_blank" rel="noreferrer">
            WhatsApp
          </a>
        ) : null}
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCopy}>
          Copy details
        </button>
      </div>

      <p className="drawer-section">Domains</p>
      <div className="table-wrap">
        <table className="data-table order-items">
          <thead>
            <tr>
              <th>Domain</th>
              <th>Type</th>
              <th className="num">Years</th>
              <th className="num">Price</th>
              <th>Registered</th>
              <th>Expires</th>
            </tr>
          </thead>
          <tbody>
            {(o.items || []).map((i) => (
              <tr key={i.domain}>
                <td>
                  <strong>{i.domain}</strong>
                  <div className="order-tags">
                    <Tag tone={i.availability === 'available' ? 'good' : i.availability === 'transfer' ? 'violet' : 'warn'}>{i.availability === 'available' ? 'Was available' : i.availability === 'transfer' ? 'Transfer' : 'Check by hand'}</Tag>
                    {i.premium ? <Tag tone="warn">{i.premium === 'listed' ? 'Premium' : 'Premium possible'}</Tag> : null}
                    {i.auto_renew ? <Tag tone="info">Auto renew</Tag> : <Tag tone="muted">No auto renew</Tag>}
                  </div>
                  {i.addons?.length ? (
                    <ul className="order-addons">
                      {i.addons.map((a) => (
                        <li key={a.key}>
                          {a.name} <span className="muted-sm">{a.total === 0 ? 'included' : `${money(a.total, o.currency)}${a.period === 'month' && a.total !== null ? ' per month' : ''}`}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <a className="muted-sm" href={`/domains/search/?q=${encodeURIComponent(i.domain)}`} target="_blank" rel="noreferrer">
                    Check availability again
                  </a>
                </td>
                <td>{i.action === 'transfer' ? 'Transfer in' : 'Registration'}</td>
                <td className="num">{i.years}</td>
                <td className="num">
                  <strong>{money(i.domain_total, o.currency)}</strong>
                  {i.renew !== null && i.renew !== undefined ? <div className="muted-sm">renews {money(i.renew, o.currency)}</div> : null}
                </td>
                <td>
                  {i.registered_on ? (
                    <>
                      <Tag tone="good">{i.registered_on}</Tag>
                      {canEdit ? (
                        <button type="button" className="btn-link" onClick={() => onItemRegistered(i.domain, false)}>
                          Clear
                        </button>
                      ) : null}
                    </>
                  ) : canEdit ? (
                    <button type="button" className="btn btn-ghost btn-xs" onClick={() => onItemRegistered(i.domain, true)} disabled={!['paid', 'registered'].includes(o.status)} title={['paid', 'registered'].includes(o.status) ? '' : 'Mark the order paid first'}>
                      Mark registered
                    </button>
                  ) : (
                    <span className="muted-sm">Not yet</span>
                  )}
                </td>
                <td>{canEdit && i.registered_on ? <input type="date" value={i.expires_on || ''} onChange={(e) => onExpiry(i.domain, e.target.value)} aria-label={`${i.domain} expiry date`} /> : i.expires_on || <span className="muted-sm">None</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {(o.order_addons || []).length ? (
        <>
          <p className="drawer-section">Order extras</p>
          <ul className="order-addons order-addons-wide">
            {o.order_addons.map((a) => (
              <li key={a.key}>
                <strong>{a.name}</strong> <span className="muted-sm">{PERIOD[a.period]}</span>
                <span className="num">{a.total === 0 ? 'Included' : money(a.total, o.currency)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <div className="order-totals">
        <div>
          <span>Due when paid</span>
          <strong>{money(o.upfront, o.currency)}</strong>
        </div>
        {o.monthly ? (
          <div>
            <span>Monthly services</span>
            <strong>{money(o.monthly, o.currency)} / month</strong>
          </div>
        ) : null}
        {o.has_unpriced ? <p className="muted-sm">Some items have no price yet. Set them on the invoice.</p> : null}
      </div>

      <p className="drawer-section">Customer</p>
      <div className="detail-grid">
        <div>
          <span>Name</span>
          <strong>{c.name}</strong>
        </div>
        <div>
          <span>Company</span>
          <strong>{c.company || 'Not given'}</strong>
        </div>
        <div>
          <span>Email</span>
          <strong>{c.email}</strong>
        </div>
        <div>
          <span>Phone</span>
          <strong>{c.phone || 'Not given'}</strong>
        </div>
        <div>
          <span>Pays by</span>
          <strong>{PAYMENT_LABELS[o.payment_preference] || o.payment_preference}</strong>
        </div>
        <div>
          <span>Client account</span>
          <strong>
            {client ? (
              <button type="button" className="cell-link" onClick={() => onGoToTab?.('clients', { q: client.company_name })}>
                {client.company_name}
              </button>
            ) : (
              'Not linked yet'
            )}
          </strong>
        </div>
      </div>

      <p className="drawer-section">Registrant (legal owner)</p>
      <div className="detail-grid">
        <div>
          <span>Name</span>
          <strong>{r.name}</strong>
        </div>
        <div>
          <span>Organisation</span>
          <strong>{r.organisation || 'Individual'}</strong>
        </div>
        <div>
          <span>Email</span>
          <strong>{r.email}</strong>
        </div>
        <div>
          <span>Phone</span>
          <strong>{r.phone}</strong>
        </div>
        <div className="span-2">
          <span>Address</span>
          <strong>{[r.address, r.city, r.region, r.postal_code].filter(Boolean).join(', ')}</strong>
        </div>
        <div>
          <span>Country</span>
          <strong>{r.country ? `${countryName(r.country)} (${r.country})` : 'Not given'}</strong>
        </div>
      </div>

      {o.customer_note ? (
        <>
          <p className="drawer-section">Note from the customer</p>
          <p className="detail-message">{o.customer_note}</p>
        </>
      ) : null}

      <p className="drawer-section">Invoice</p>
      {linkedInvoice ? (
        <p>
          <button type="button" className="cell-link" onClick={() => onGoToTab?.('invoices', { q: linkedInvoice.invoice_number })}>
            {linkedInvoice.invoice_number}
          </button>{' '}
          <Tag tone={linkedInvoice.status === 'paid' ? 'good' : 'info'}>{linkedInvoice.status}</Tag>
        </p>
      ) : client && clientInvoices.length && canEdit ? (
        <label className="order-link">
          Link an invoice already created for {client.company_name}
          <select value="" onChange={(e) => e.target.value && onUpdate({ invoice_id: e.target.value }, 'Invoice linked')}>
            <option value="">Choose an invoice</option>
            {clientInvoices.map((i) => (
              <option key={i.id} value={i.id}>
                {i.invoice_number} · {i.currency} {Number(i.amount || 0).toFixed(2)} · {i.status}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="muted-sm">No invoice yet. Use Create invoice below; it opens a draft with every line filled in.</p>
      )}

      <p className="drawer-section">Internal notes</p>
      <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Registrar used, EPP code received, call notes…" maxLength={5000} style={{ width: '100%' }} disabled={!canEdit} />
      {canEdit ? (
        <div className="btn-row" style={{ marginTop: 8 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onSaveNotes} disabled={(o.admin_notes || '') === notes}>
            Save notes
          </button>
        </div>
      ) : null}

      <p className="drawer-section">Timeline</p>
      <ol className="order-timeline">
        {[...(o.history || [])].reverse().map((h, i) => (
          <li key={`${h.at}-${i}`}>
            <span className="order-dot" />
            <div>
              <strong>{h.text}</strong>
              <div className="muted-sm">
                {formatDateTime(h.at)} · {h.by}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

export default DomainOrdersTab
