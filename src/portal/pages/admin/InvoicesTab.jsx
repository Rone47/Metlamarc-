import { useMemo, useState } from 'react'
import { api } from '../../lib/apiClient'
import { ListTools, downloadCsv, matchesQuery, nextNumber, takeDraft, useListSearch, useOpenNew } from '../../lib/tableTools'
import { fallbackCurrency, useBillingSettings } from '../../lib/billingSettings'
import { callAtomic } from '../../lib/atomicSave'
import { BILLING_TYPE_LABELS, daysPastDue, formatDate, formatMoney, isInvoiceOverdue } from '../../lib/billing'
import { Avatar, BulkBar, Chips, Drawer, EmptyPanel, KpiRow, RowMenu, SelectBox, Tag, attempt, mailto, notify, useSelection } from '../../components/AdminUi'
import { LineItemsEditor, TotalsBox, linesForSave, linesFromRows, linesTotal, newLine } from '../../components/LineItems'

// Invoices: issue, send, record payments (which issue a receipt), follow up and void.

export const PAYMENT_METHOD_LABELS = { bank: 'Bank transfer', mpesa: 'M-Pesa', paypal: 'PayPal', card: 'Card', cash: 'Cash', cheque: 'Cheque', other: 'Other' }
const CURRENCIES = ['USD', 'KES', 'EUR', 'GBP', 'UGX', 'TZS', 'RWF', 'ZAR']
const today = () => new Date().toISOString().slice(0, 10)
const addDays = (iso, days) => {
  const d = new Date(iso)
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}
const ref = (inv) => inv.invoice_number || inv.id.slice(0, 8).toUpperCase()

function statusOf(inv) {
  if (inv.status === 'void') return { key: 'void', label: 'Void', tone: 'muted' }
  if (inv.status === 'paid') return { key: 'paid', label: 'Paid', tone: 'good' }
  if (isInvoiceOverdue(inv)) return { key: 'overdue', label: 'Overdue', tone: 'bad' }
  if (daysPastDue(inv.due_date) > 0) return { key: 'unpaid', label: 'Past due', tone: 'warn' }
  return { key: 'unpaid', label: 'Open', tone: 'info' }
}

function sumByCurrency(list, pick = (i) => i.amount) {
  const by = {}
  for (const i of list) by[i.currency || 'USD'] = (by[i.currency || 'USD'] || 0) + (Number(pick(i)) || 0)
  const entries = Object.entries(by)
  return entries.length ? entries.map(([c, v]) => formatMoney(v, c)).join(' · ') : formatMoney(0, fallbackCurrency())
}

function InvoicesTab({ clients, projects, invoices, onChanged, onGoToTab }) {
  const billing = useBillingSettings()
  const [q, setQ] = useListSearch()
  const [filter, setFilter] = useState('open')
  const [clientFilter, setClientFilter] = useState('all')
  const [editor, setEditor] = useState(null) // { id?, form, lines }
  const [loadingItems, setLoadingItems] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [payment, setPayment] = useState(null) // invoice being paid
  const [voiding, setVoiding] = useState(null)

  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients])
  const clientName = (id) => clientById.get(id)?.company_name || 'Unknown client'

  // ---- numbers ----
  const open = invoices.filter((i) => i.status === 'unpaid')
  const overdue = invoices.filter(isInvoiceOverdue)
  const since30 = Date.now() - 30 * 86400000
  const paid30 = invoices.filter((i) => i.status === 'paid' && i.paid_at && new Date(i.paid_at).getTime() >= since30)
  const recurring = invoices.filter((i) => i.billing_type === 'recurring' && i.status !== 'void')

  const counts = {
    open: open.length,
    overdue: overdue.length,
    paid: invoices.filter((i) => i.status === 'paid').length,
    void: invoices.filter((i) => i.status === 'void').length,
    all: invoices.length,
  }

  const visible = invoices
    .filter((i) => clientFilter === 'all' || i.client_id === clientFilter)
    .filter((i) => (filter === 'all' ? true : filter === 'open' ? i.status === 'unpaid' : filter === 'overdue' ? isInvoiceOverdue(i) : i.status === filter))
    .filter((i) => matchesQuery(q, i.invoice_number, i.id, i.description, clientName(i.client_id), i.amount, i.payment_reference, i.receipt_number))
    .sort((a, b) => (filter === 'paid' ? String(b.paid_at).localeCompare(String(a.paid_at)) : String(a.due_date).localeCompare(String(b.due_date))))

  const sel = useSelection(visible.map((i) => i.id))

  // ---- editor ----
  const blankForm = (clientId) => ({
    client_id: clientId || clients[0]?.id || '',
    project_id: '',
    invoice_number: nextNumber('INV', invoices.map((i) => i.invoice_number)),
    description: '',
    billing_type: 'one_time',
    currency: billing?.default_currency || 'USD',
    issue_date: today(),
    due_date: addDays(today(), billing?.payment_terms_days ?? 14),
    signed_by_name: billing?.signatory_name || '',
    signed_by_title: billing?.signatory_title || 'Finance Department',
  })

  const startAdd = (preset = {}) => {
    const draft = takeDraft('invoice')
    setError(null)
    setEditor({ form: { ...blankForm(draft?.client_id || preset.client_id), ...(draft?.form || {}) }, lines: draft?.lines?.length ? linesFromRows(draft.lines) : [newLine()] })
  }

  const loadLines = async (invoiceId) => {
    const { data, error: e } = await api.from('invoice_items').select('*').eq('invoice_id', invoiceId).order('position')
    if (e) throw new Error(e.message)
    return data || []
  }

  const startEdit = async (inv, { duplicate = false, nextMonth = false } = {}) => {
    setError(null)
    setLoadingItems(true)
    const shift = (iso) => {
      if (!nextMonth) return iso
      const d = new Date(iso)
      d.setMonth(d.getMonth() + 1)
      return d.toISOString().slice(0, 10)
    }
    const form = {
      client_id: inv.client_id,
      project_id: inv.project_id || '',
      invoice_number: duplicate ? nextNumber('INV', invoices.map((i) => i.invoice_number)) : inv.invoice_number || '',
      description: inv.description || '',
      billing_type: nextMonth ? 'recurring' : inv.billing_type || 'one_time',
      currency: inv.currency || 'USD',
      issue_date: duplicate ? (nextMonth ? shift(inv.issue_date) : today()) : inv.issue_date,
      due_date: duplicate ? (nextMonth ? shift(inv.due_date) : addDays(today(), billing?.payment_terms_days ?? 14)) : inv.due_date,
      signed_by_name: inv.signed_by_name ?? billing?.signatory_name ?? '',
      signed_by_title: inv.signed_by_title || billing?.signatory_title || 'Finance Department',
    }
    setEditor({ id: duplicate ? null : inv.id, form, lines: [newLine()], locked: !duplicate && inv.status === 'paid' })
    try {
      const rows = await loadLines(inv.id)
      setEditor((cur) => (cur ? { ...cur, lines: linesFromRows(rows) } : cur))
    } catch (err) {
      setError(err.message)
    } finally {
      setLoadingItems(false)
    }
  }

  const setField = (k) => (e) => setEditor((cur) => ({ ...cur, form: { ...cur.form, [k]: e.target.value, ...(k === 'client_id' ? { project_id: '' } : {}) } }))
  const setLines = (fn) => setEditor((cur) => ({ ...cur, lines: typeof fn === 'function' ? fn(cur.lines) : fn }))

  const save = async (e) => {
    e.preventDefault()
    const f = editor.form
    const items = linesForSave(editor.lines)
    if (!items.length) return setError('Add at least one line with an amount.')
    if (f.due_date < f.issue_date) return setError('The due date is before the issue date.')
    setSaving(true)
    setError(null)
    const res = await callAtomic('save_invoice', {
      p_invoice_id: editor.id || null,
      p_invoice: { client_id: f.client_id, project_id: f.project_id || null, invoice_number: f.invoice_number.trim() || null, description: f.description, billing_type: f.billing_type, currency: f.currency, issue_date: f.issue_date, due_date: f.due_date, signed_by_name: f.signed_by_name.trim() || null, signed_by_title: f.signed_by_title.trim() || null },
      p_items: items,
    })
    setSaving(false)
    if (!res.ok) return setError(res.error?.message || 'Could not save the invoice.')
    notify(editor.id ? 'Invoice updated' : 'Invoice created')
    setEditor(null)
    onChanged()
  }

  // ---- actions ----
  const update = async (inv, values, message) => {
    if (await attempt(api.from('invoices').update(values).eq('id', inv.id), message)) onChanged()
  }

  const recordPayment = async (e) => {
    e.preventDefault()
    const p = payment
    const values = {
      status: 'paid',
      paid_at: new Date(`${p.paid_on}T12:00:00`).toISOString(),
      amount_paid: Number(p.amount_paid) || 0,
      payment_method: p.payment_method || null,
      payment_reference: p.payment_reference.trim() || null,
      etr_cu_number: p.etr_cu_number.trim() || null,
    }
    const { data, error: err } = await api.from('invoices').update(values).eq('id', p.invoice.id).select().single()
    if (err) return notify(err.message, 'bad')
    notify(`Payment recorded. Receipt ${data?.receipt_number || ''} issued.`)
    setPayment(null)
    onChanged()
    if (p.openReceipt && data) window.open(`/portal/receipts/${data.id}`, '_blank', 'noopener')
  }

  const startPayment = (inv) =>
    setPayment({ invoice: inv, paid_on: today(), amount_paid: String(inv.amount ?? ''), payment_method: inv.payment_method || (billing?.methods?.mpesa?.enabled ? 'mpesa' : 'bank'), payment_reference: '', etr_cu_number: inv.etr_cu_number || '', openReceipt: true })

  const markUnpaid = (inv) => {
    if (!confirm(`Mark ${ref(inv)} as unpaid? The receipt ${inv.receipt_number || ''} will show as cancelled.`)) return
    update(inv, { status: 'unpaid', payment_method: null, payment_reference: null, amount_paid: null }, 'Marked unpaid')
  }

  const remove = async (inv) => {
    if (inv.status === 'paid' && !confirm(`${ref(inv)} is paid and has receipt ${inv.receipt_number || ''}. Voiding keeps a record; deleting removes it. Delete anyway?`)) return
    if (inv.status !== 'paid' && !confirm(`Delete invoice ${ref(inv)}? This cannot be undone.`)) return
    if (await attempt(api.from('invoices').delete().eq('id', inv.id), 'Invoice deleted')) onChanged()
  }

  const confirmVoid = async (e) => {
    e.preventDefault()
    await update(voiding.invoice, { status: 'void', void_reason: voiding.reason.trim() || null }, 'Invoice voided')
    setVoiding(null)
  }

  const client = (inv) => clientById.get(inv.client_id)
  const emailHref = (inv, kind = 'send') => {
    const c = client(inv)
    if (!c?.contact_email) return null
    const hello = `Hello ${c.contact_name || c.company_name},`
    const link = `${window.location.origin}/portal/invoices/${inv.id}`
    if (kind === 'receipt')
      return mailto(c.contact_email, `Receipt ${inv.receipt_number} for invoice ${ref(inv)}`, `${hello}\n\nThank you for your payment of ${formatMoney(inv.amount_paid ?? inv.amount, inv.currency)} for invoice ${ref(inv)}.\n\nYour receipt ${inv.receipt_number} is available here:\n${window.location.origin}/portal/receipts/${inv.id}\n\nMetlamarc Group`)
    if (kind === 'reminder') {
      const late = daysPastDue(inv.due_date)
      return mailto(c.contact_email, `Reminder: invoice ${ref(inv)} ${late > 0 ? 'is past due' : 'is due soon'}`, `${hello}\n\nThis is a friendly reminder that invoice ${ref(inv)} for ${formatMoney(inv.amount, inv.currency)} ${late > 0 ? `was due on ${formatDate(inv.due_date)} (${late} days ago)` : `is due on ${formatDate(inv.due_date)}`}.\n\nView and pay the invoice here:\n${link}\n\nIf you have already paid, please reply with the payment reference and we will update our records.\n\nThank you,\nMetlamarc Group`)
    }
    return mailto(c.contact_email, `Invoice ${ref(inv)} from Metlamarc Group`, `${hello}\n\nPlease find invoice ${ref(inv)} for ${formatMoney(inv.amount, inv.currency)}, due on ${formatDate(inv.due_date)}.\n\nView, download and pay it here:\n${link}\n\nThank you for your business,\nMetlamarc Group`)
  }

  const sendReminder = (inv) => {
    const href = emailHref(inv, 'reminder')
    if (!href) return notify('Add an email address to this client first.', 'bad')
    window.location.href = href
    update(inv, { reminder_sent_at: new Date().toISOString() }, 'Reminder opened in your email app')
  }

  // ---- bulk ----
  const selectedInvoices = invoices.filter((i) => sel.selected.has(i.id))
  const bulk = async (label, fn) => {
    let ok = 0
    for (const inv of selectedInvoices) if (await fn(inv)) ok++
    notify(`${label}: ${ok} of ${selectedInvoices.length}`)
    sel.clear()
    onChanged()
  }
  const bulkPaid = () => {
    const unpaid = selectedInvoices.filter((i) => i.status === 'unpaid')
    if (!unpaid.length) return notify('None of the selected invoices are unpaid.', 'bad')
    if (!confirm(`Mark ${unpaid.length} invoice(s) as paid today, for their full amount? Receipts will be issued.`)) return
    bulk('Marked paid', async (inv) => inv.status === 'unpaid' && !(await api.from('invoices').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', inv.id)).error)
  }
  const bulkVoid = () => {
    if (!confirm(`Void ${selectedInvoices.length} invoice(s)?`)) return
    bulk('Voided', async (inv) => inv.status !== 'paid' && !(await api.from('invoices').update({ status: 'void' }).eq('id', inv.id)).error)
  }
  const bulkDelete = () => {
    if (!confirm(`Delete ${selectedInvoices.length} invoice(s)? This cannot be undone.`)) return
    bulk('Deleted', async (inv) => !(await api.from('invoices').delete().eq('id', inv.id)).error)
  }

  const csvColumns = [
    { label: 'Invoice', get: (i) => ref(i) },
    { label: 'Client', get: (i) => clientName(i.client_id) },
    { label: 'Description', get: (i) => i.description },
    { label: 'Amount', get: (i) => i.amount },
    { label: 'Currency', get: (i) => i.currency },
    { label: 'Billing', get: (i) => BILLING_TYPE_LABELS[i.billing_type] },
    { label: 'Issued', get: (i) => i.issue_date },
    { label: 'Due', get: (i) => i.due_date },
    { label: 'Status', get: (i) => statusOf(i).label },
    { label: 'Paid at', get: (i) => i.paid_at },
    { label: 'Amount paid', get: (i) => i.amount_paid },
    { label: 'Method', get: (i) => PAYMENT_METHOD_LABELS[i.payment_method] || '' },
    { label: 'Reference', get: (i) => i.payment_reference },
    { label: 'Receipt', get: (i) => i.receipt_number },
  ]

  useOpenNew(() => clients.length && startAdd())

  const f = editor?.form
  const clientProjects = f ? projects.filter((p) => p.client_id === f.client_id) : []
  const total = editor ? linesTotal(editor.lines) : 0

  return (
    <div className="page">
      <KpiRow
        items={[
          { label: 'Outstanding', icon: 'invoice', value: sumByCurrency(open), sub: `${open.length} open invoice${open.length === 1 ? '' : 's'}`, onClick: () => setFilter('open'), active: filter === 'open' },
          { label: 'Overdue', icon: 'alert', value: sumByCurrency(overdue), sub: overdue.length ? `${overdue.length} past the grace period` : 'Nothing overdue', tone: overdue.length ? 'bad' : undefined, onClick: () => setFilter('overdue'), active: filter === 'overdue' },
          { label: 'Collected, last 30 days', icon: 'check', value: sumByCurrency(paid30, (i) => i.amount_paid ?? i.amount), sub: `${paid30.length} payment${paid30.length === 1 ? '' : 's'}`, tone: 'good', onClick: () => setFilter('paid'), active: filter === 'paid' },
          { label: 'Recurring billing', icon: 'refresh', value: `${new Set(recurring.map((r) => r.client_id)).size} clients`, sub: `${recurring.length} recurring invoices` },
        ]}
      />

      <div className="toolbar">
        <Chips
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'open', label: 'Open', count: counts.open },
            { value: 'overdue', label: 'Overdue', count: counts.overdue, tone: counts.overdue ? 'bad' : undefined },
            { value: 'paid', label: 'Paid', count: counts.paid },
            { value: 'void', label: 'Void', count: counts.void },
            { value: 'all', label: 'All', count: counts.all },
          ]}
        />
        <div className="toolbar-actions">
          <button className="btn btn-primary btn-sm" type="button" onClick={() => startAdd()} disabled={!clients.length} title={clients.length ? undefined : 'Add a client first'}>
            + New invoice
          </button>
        </div>
      </div>

      <ListTools q={q} setQ={setQ} shown={visible.length} total={invoices.length} placeholder="Search number, client, reference, receipt…" onExport={() => downloadCsv('invoices', csvColumns, visible)}>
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
        <EmptyPanel
          icon="building"
          title="Add a client first"
          text="Invoices belong to a client. Add the company you are billing, then come back."
          action={
            <button className="btn btn-primary btn-sm" type="button" onClick={() => onGoToTab?.('clients', { new: '1' })}>
              + Add client
            </button>
          }
        />
      ) : !visible.length ? (
        <EmptyPanel icon="invoice" title="No invoices in this view" text={invoices.length ? 'Try another filter or search.' : 'Create your first invoice. Payment details from Settings print on it automatically.'} />
      ) : (
        <div className="portal-card table-card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="col-check">
                    <SelectBox checked={sel.allSelected} onChange={sel.toggleAll} label="Select all" />
                  </th>
                  <th>Invoice</th>
                  <th>Client</th>
                  <th>Issued</th>
                  <th>Due</th>
                  <th className="num">Amount</th>
                  <th>Status</th>
                  <th className="col-actions" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {visible.map((inv) => {
                  const st = statusOf(inv)
                  const late = daysPastDue(inv.due_date)
                  const c = client(inv)
                  return (
                    <tr key={inv.id} className={sel.selected.has(inv.id) ? 'is-selected' : ''}>
                      <td className="col-check">
                        <SelectBox checked={sel.selected.has(inv.id)} onChange={() => sel.toggle(inv.id)} label={`Select ${ref(inv)}`} />
                      </td>
                      <td>
                        <button type="button" className="cell-link" onClick={() => startEdit(inv)}>
                          {ref(inv)}
                        </button>
                        <div className="muted-sm clamp-1">{inv.description || BILLING_TYPE_LABELS[inv.billing_type]}</div>
                      </td>
                      <td>
                        <div className="cell-entity">
                          <Avatar name={c?.company_name} size={28} />
                          <span>{clientName(inv.client_id)}</span>
                        </div>
                      </td>
                      <td>{formatDate(inv.issue_date)}</td>
                      <td>
                        {formatDate(inv.due_date)}
                        {inv.status === 'unpaid' && late > 0 ? <div className="muted-sm text-bad">{late} days late</div> : null}
                        {inv.status === 'paid' ? <div className="muted-sm">Paid {formatDate(inv.paid_at)}</div> : null}
                      </td>
                      <td className="num">
                        <strong>{formatMoney(inv.amount, inv.currency)}</strong>
                        {inv.billing_type === 'recurring' ? <div className="muted-sm">Monthly</div> : null}
                      </td>
                      <td>
                        <Tag tone={st.tone}>{st.label}</Tag>
                        {inv.receipt_number && inv.status === 'paid' ? <div className="muted-sm">{inv.receipt_number}</div> : null}
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          {inv.status === 'unpaid' ? (
                            <button className="btn btn-success btn-xs" type="button" onClick={() => startPayment(inv)}>
                              Record payment
                            </button>
                          ) : inv.status === 'paid' ? (
                            <a className="btn btn-ghost btn-xs" href={`/portal/receipts/${inv.id}`} target="_blank" rel="noreferrer">
                              Receipt
                            </a>
                          ) : null}
                          <RowMenu
                            items={[
                              { label: 'View invoice', icon: 'external', href: `/portal/invoices/${inv.id}`, external: true },
                              { label: 'View receipt', icon: 'printer', href: `/portal/receipts/${inv.id}`, external: true, hidden: inv.status !== 'paid' },
                              { label: 'Edit', icon: 'edit', onClick: () => startEdit(inv) },
                              { label: 'Duplicate', icon: 'plus', onClick: () => startEdit(inv, { duplicate: true }) },
                              { label: 'Bill next month', icon: 'calendar', onClick: () => startEdit(inv, { duplicate: true, nextMonth: true }), hidden: inv.billing_type !== 'recurring' },
                              'divider',
                              emailHref(inv) ? { label: 'Email invoice', icon: 'mail', href: emailHref(inv) } : { label: 'Email invoice', icon: 'mail', onClick: () => notify('Add an email address to this client first.', 'bad') },
                              { label: inv.reminder_sent_at ? `Send reminder (last ${formatDate(inv.reminder_sent_at)})` : 'Send payment reminder', icon: 'alert', onClick: () => sendReminder(inv), hidden: inv.status !== 'unpaid' },
                              { label: 'Email receipt', icon: 'mail', href: emailHref(inv, 'receipt') || undefined, hidden: inv.status !== 'paid' || !emailHref(inv) },
                              'divider',
                              { label: 'Record payment', icon: 'check', onClick: () => startPayment(inv), hidden: inv.status !== 'unpaid' },
                              { label: 'Mark unpaid', icon: 'refresh', onClick: () => markUnpaid(inv), hidden: inv.status !== 'paid' },
                              { label: 'Void invoice', icon: 'close', onClick: () => setVoiding({ invoice: inv, reason: '' }), hidden: inv.status !== 'unpaid' },
                              { label: 'Restore (unvoid)', icon: 'refresh', onClick: () => update(inv, { status: 'unpaid' }, 'Invoice restored'), hidden: inv.status !== 'void' },
                              { label: 'Open client', icon: 'building', onClick: () => onGoToTab?.('clients', { q: clientName(inv.client_id) }) },
                              'divider',
                              { label: 'Delete', icon: 'trash', danger: true, onClick: () => remove(inv) },
                            ]}
                          />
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
        <button type="button" className="btn btn-sm btn-success" onClick={bulkPaid}>
          Mark paid
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => downloadCsv('invoices-selected', csvColumns, selectedInvoices)}>
          Export
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={bulkVoid}>
          Void
        </button>
        <button type="button" className="btn btn-sm btn-danger" onClick={bulkDelete}>
          Delete
        </button>
      </BulkBar>

      {/* ---- create / edit ---- */}
      <Drawer
        open={Boolean(editor)}
        wide
        title={editor?.id ? `Edit invoice ${f?.invoice_number || ''}` : 'New invoice'}
        subtitle={editor?.locked ? 'This invoice is paid. Changing it does not change the receipt already issued.' : 'Amounts include tax. Payment instructions from Settings print on the invoice.'}
        onClose={() => setEditor(null)}
        footer={
          <>
            <span className="drawer-total">
              Total <strong>{formatMoney(total, f?.currency)}</strong>
            </span>
            <div className="btn-row">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditor(null)}>
                Cancel
              </button>
              <button type="submit" form="invoice-form" className="btn btn-primary btn-sm" disabled={saving || loadingItems}>
                {saving ? 'Saving…' : editor?.id ? 'Save changes' : 'Create invoice'}
              </button>
            </div>
          </>
        }
      >
        {editor ? (
          <form id="invoice-form" className="drawer-form" onSubmit={save}>
            {error ? <p className="form-error">{error}</p> : null}
            <div className="settings-fields drawer-fields">
              <label className="span-2">
                Client *
                <select value={f.client_id} onChange={setField('client_id')} required>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.company_name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Invoice number
                <input value={f.invoice_number} onChange={setField('invoice_number')} placeholder="INV-2026-001" maxLength={60} />
              </label>
              <label>
                Project
                <select value={f.project_id} onChange={setField('project_id')}>
                  <option value="">None</option>
                  {clientProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Issue date *
                <input type="date" value={f.issue_date} onChange={setField('issue_date')} required />
              </label>
              <label>
                Due date *
                <input type="date" value={f.due_date} onChange={setField('due_date')} required />
                <span className="field-hint">
                  {[7, 14, 30].map((d) => (
                    <button key={d} type="button" className="link-btn" onClick={() => setEditor((cur) => ({ ...cur, form: { ...cur.form, due_date: addDays(cur.form.issue_date, d) } }))}>
                      +{d} days
                    </button>
                  ))}
                </span>
              </label>
              <label>
                Currency
                <select value={f.currency} onChange={setField('currency')}>
                  {[...new Set([f.currency, ...CURRENCIES])].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Billing
                <select value={f.billing_type} onChange={setField('billing_type')}>
                  <option value="one_time">One-time</option>
                  <option value="recurring">Monthly recurring</option>
                </select>
              </label>
            </div>

            <p className="drawer-section">Line items</p>
            <LineItemsEditor lines={editor.lines} setLines={setLines} currency={f.currency} loading={loadingItems} />
            <TotalsBox subtotal={total} currency={f.currency} taxRate={billing?.tax_rate || 0} taxLabel={billing?.tax_label} />

            <p className="drawer-section">Signed by</p>
            <div className="settings-fields drawer-subfields">
              <label>
                Name
                <input value={f.signed_by_name} onChange={setField('signed_by_name')} placeholder="Leave empty to show the department only" maxLength={120} />
              </label>
              <label>
                Title or department
                <input value={f.signed_by_title} onChange={setField('signed_by_title')} placeholder="Finance Department" maxLength={120} />
              </label>
            </div>

            <label className="block-field">
              Note to the client
              <textarea rows={3} value={f.description} onChange={setField('description')} placeholder="Shown on the invoice, for example the period covered or a purchase order number" maxLength={2000} />
            </label>
          </form>
        ) : null}
      </Drawer>

      {/* ---- record payment ---- */}
      <Drawer
        open={Boolean(payment)}
        title={payment ? `Record payment for ${ref(payment.invoice)}` : ''}
        subtitle={payment ? `${clientName(payment.invoice.client_id)} · ${formatMoney(payment.invoice.amount, payment.invoice.currency)} due ${formatDate(payment.invoice.due_date)}` : ''}
        onClose={() => setPayment(null)}
        footer={
          <>
            <span className="muted-sm">A receipt number is issued automatically.</span>
            <button type="submit" form="payment-form" className="btn btn-success btn-sm">
              Save payment
            </button>
          </>
        }
      >
        {payment ? (
          <form id="payment-form" className="settings-fields drawer-fields" onSubmit={recordPayment}>
            <label>
              Amount received *
              <input type="number" step="0.01" min="0" value={payment.amount_paid} onChange={(e) => setPayment((p) => ({ ...p, amount_paid: e.target.value }))} required />
            </label>
            <label>
              Date received *
              <input type="date" value={payment.paid_on} max={today()} onChange={(e) => setPayment((p) => ({ ...p, paid_on: e.target.value }))} required />
            </label>
            <label>
              Method
              <select value={payment.payment_method} onChange={(e) => setPayment((p) => ({ ...p, payment_method: e.target.value }))}>
                {Object.entries(PAYMENT_METHOD_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Reference
              <input value={payment.payment_reference} onChange={(e) => setPayment((p) => ({ ...p, payment_reference: e.target.value }))} placeholder={payment.payment_method === 'mpesa' ? 'M-Pesa code, e.g. SL12AB34CD' : 'Transaction or cheque number'} maxLength={120} />
            </label>
            <label className="span-2">
              ETR / eTIMS invoice number (optional)
              <input value={payment.etr_cu_number} onChange={(e) => setPayment((p) => ({ ...p, etr_cu_number: e.target.value }))} placeholder="From your KRA ETR or eTIMS system" maxLength={80} />
              <span className="field-hint">Only enter a number issued by your real ETR or eTIMS. The portal never generates one.</span>
            </label>
            {Number(payment.amount_paid) > 0 && Number(payment.amount_paid) < Number(payment.invoice.amount) ? (
              <p className="form-note span-2">This is less than the invoice total. The invoice is still marked paid; issue a new invoice for any balance.</p>
            ) : null}
            <label className="check span-2">
              <input type="checkbox" checked={payment.openReceipt} onChange={(e) => setPayment((p) => ({ ...p, openReceipt: e.target.checked }))} />
              Open the receipt after saving
            </label>
          </form>
        ) : null}
      </Drawer>

      {/* ---- void ---- */}
      <Drawer
        open={Boolean(voiding)}
        title={voiding ? `Void ${ref(voiding.invoice)}` : ''}
        subtitle="A void invoice stays on record but is no longer owed."
        onClose={() => setVoiding(null)}
        footer={
          <>
            <span />
            <button type="submit" form="void-form" className="btn btn-danger btn-sm">
              Void invoice
            </button>
          </>
        }
      >
        {voiding ? (
          <form id="void-form" className="settings-fields drawer-fields" onSubmit={confirmVoid}>
            <label className="span-2">
              Reason
              <input value={voiding.reason} onChange={(e) => setVoiding((v) => ({ ...v, reason: e.target.value }))} placeholder="Issued in error, replaced by INV-…" maxLength={300} />
            </label>
          </form>
        ) : null}
      </Drawer>
    </div>
  )
}

export default InvoicesTab
