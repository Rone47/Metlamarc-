import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/apiClient'
import { ListTools, downloadCsv, matchesQuery, nextNumber, takeDraft, useListSearch, useOpenNew } from '../../lib/tableTools'
import { callAtomic } from '../../lib/atomicSave'
import { fallbackCurrency, useBillingSettings } from '../../lib/billingSettings'
import { formatDate, formatMoney } from '../../lib/billing'
import { QUOTE_STATUS_LABELS, computeQuoteTotals, isQuoteExpired, quoteBreakdown } from '../../lib/pricing'
import { QUOTE_KINDS, QUOTE_KIND_INFO, UNITS } from '@/lib/pricebook'
import { Avatar, BulkBar, Chips, Drawer, EmptyPanel, KpiRow, RowMenu, SelectBox, Tag, attempt, mailto, notify, useSelection } from '../../components/AdminUi'
import { LineItemsEditor, includedTax, lineAmount, linesForSave, linesFromRows, linesTotal, newLine } from '../../components/LineItems'

// Pricing & quotes: quote anything (our services, products we source, one-off or
// recurring work), send, follow up and convert accepted quotes into invoices.

const CURRENCIES = ['USD', 'KES', 'EUR', 'GBP', 'UGX', 'TZS', 'RWF', 'ZAR']
const TONE = { draft: 'muted', sent: 'info', accepted: 'good', declined: 'bad', expired: 'warn' }
const today = () => new Date().toISOString().slice(0, 10)
const addDays = (iso, days) => {
  const d = new Date(iso)
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}
const ref = (x) => x.quote_number || x.id.slice(0, 8).toUpperCase()
const effectiveStatus = (x) => (isQuoteExpired(x) && ['draft', 'sent'].includes(x.status) ? 'expired' : x.status)

function sumByCurrency(list, totalOf) {
  const by = {}
  for (const x of list) by[x.currency || 'USD'] = (by[x.currency || 'USD'] || 0) + totalOf(x)
  const e = Object.entries(by)
  return e.length ? e.map(([c, v]) => formatMoney(v, c)).join(' · ') : formatMoney(0, fallbackCurrency())
}

const kindLabel = (k) => QUOTE_KIND_INFO[k]?.label || 'Quote'

function QuotesTab({ clients, quotes, quotesUnavailable, onChanged, onGoToTab, catalogue = [], onOpenPriceList }) {
  const billing = useBillingSettings()
  const [q, setQ] = useListSearch()
  const [filter, setFilter] = useState('open')
  const [items, setItems] = useState([])
  const [editor, setEditor] = useState(null)
  const [loadingItems, setLoadingItems] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [picker, setPicker] = useState(null)

  // Totals need the line items, so load them all once (admins only).
  const loadItems = useCallback(async () => {
    const { data } = await api.from('quote_items').select('*').order('position').limit(2000)
    setItems(data || [])
  }, [])
  useEffect(() => {
    Promise.resolve().then(loadItems)
  }, [loadItems, quotes])

  const totals = useMemo(() => {
    const byQuote = new Map()
    for (const it of items) byQuote.set(it.quote_id, [...(byQuote.get(it.quote_id) || []), it])
    const out = new Map()
    for (const x of quotes) out.set(x.id, computeQuoteTotals(byQuote.get(x.id) || [], x.discount_type, x.discount_value))
    return out
  }, [items, quotes])
  const totalOf = (x) => totals.get(x.id)?.total || 0

  const clientById = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients])
  const recipient = (x) => clientById.get(x.client_id)?.company_name || x.prospect_company || x.prospect_name || 'Untitled'
  const recipientEmail = (x) => clientById.get(x.client_id)?.contact_email || x.prospect_email

  const withStatus = quotes.map((x) => ({ ...x, _status: effectiveStatus(x) }))
  const count = (s) => withStatus.filter((x) => x._status === s).length
  const visible = withStatus
    .filter((x) => (filter === 'all' ? true : filter === 'open' ? ['draft', 'sent'].includes(x._status) : x._status === filter))
    .filter((x) => matchesQuery(q, x.quote_number, x.id, x.prospect_name, x.prospect_company, x.prospect_email, recipient(x), x.notes))
  const sel = useSelection(visible.map((x) => x.id))

  const sent = withStatus.filter((x) => x._status === 'sent')
  const yearStart = `${new Date().getFullYear()}-01-01`
  const acceptedYear = withStatus.filter((x) => x.status === 'accepted' && x.issue_date >= yearStart)
  const decided = withStatus.filter((x) => ['accepted', 'declined'].includes(x.status))
  const winRate = decided.length ? Math.round((withStatus.filter((x) => x.status === 'accepted').length / decided.length) * 100) : null
  const soon = withStatus.filter((x) => x._status === 'sent' && x.valid_until && x.valid_until <= addDays(today(), 7))

  // ---- editor ----
  const startAdd = () => {
    const draft = takeDraft('quote') || {}
    setError(null)
    setEditor({
      form: {
        targetType: draft.targetType || (clients.length ? 'client' : 'prospect'),
        client_id: draft.client_id || clients[0]?.id || '',
        prospect_name: draft.prospect_name || '',
        prospect_company: draft.prospect_company || '',
        prospect_email: draft.prospect_email || '',
        prospect_phone: draft.prospect_phone || '',
        quote_number: nextNumber('QT', quotes.map((x) => x.quote_number)),
        status: 'draft',
        currency: draft.currency || billing?.default_currency || 'USD',
        issue_date: today(),
        valid_until: addDays(today(), 14),
        notes: draft.notes || '',
        discount_type: 'none',
        discount_value: '',
        kind: draft.kind || 'custom',
        title: draft.title || '',
        intro: draft.intro || '',
        payment_terms: draft.payment_terms ?? QUOTE_KIND_INFO[draft.kind || 'custom'].payment_terms,
        deposit_percent: '',
        delivery_time: draft.delivery_time ?? QUOTE_KIND_INFO[draft.kind || 'custom'].delivery,
      },
      lines: draft.lines?.length ? linesFromRows(draft.lines) : [newLine()],
    })
    setPicker(null)
  }

  const startEdit = async (x, { duplicate = false } = {}) => {
    setError(null)
    setLoadingItems(true)
    setEditor({
      id: duplicate ? null : x.id,
      form: {
        targetType: x.client_id ? 'client' : 'prospect',
        client_id: x.client_id || clients[0]?.id || '',
        prospect_name: x.prospect_name || '',
        prospect_company: x.prospect_company || '',
        prospect_email: x.prospect_email || '',
        prospect_phone: x.prospect_phone || '',
        quote_number: duplicate ? nextNumber('QT', quotes.map((y) => y.quote_number)) : x.quote_number || '',
        status: duplicate ? 'draft' : x.status,
        currency: x.currency || 'USD',
        issue_date: duplicate ? today() : x.issue_date,
        valid_until: duplicate ? addDays(today(), 14) : x.valid_until || '',
        notes: x.notes || '',
        discount_type: x.discount_type || 'none',
        discount_value: x.discount_value || '',
        kind: x.kind || 'custom',
        title: x.title || '',
        intro: x.intro || '',
        payment_terms: x.payment_terms || '',
        deposit_percent: x.deposit_percent ?? '',
        delivery_time: x.delivery_time || '',
      },
      lines: [newLine()],
    })
    setPicker(null)
    const { data, error: e } = await api.from('quote_items').select('*').eq('quote_id', x.id).order('position')
    if (e) setError(e.message)
    else setEditor((cur) => (cur ? { ...cur, lines: linesFromRows(data || []) } : cur))
    setLoadingItems(false)
  }

  const setField = (k) => (e) => setEditor((cur) => ({ ...cur, form: { ...cur.form, [k]: e.target.value } }))
  /** Switching the quote type suggests its usual payment terms, delivery and validity, without overwriting your own text. */
  const setKind = (kind) =>
    setEditor((cur) => {
      const prev = QUOTE_KIND_INFO[cur.form.kind] || QUOTE_KIND_INFO.custom
      const next = QUOTE_KIND_INFO[kind]
      const keep = (field, prevDefault, nextDefault) => (!cur.form[field] || cur.form[field] === prevDefault ? nextDefault : cur.form[field])
      return {
        ...cur,
        form: {
          ...cur.form,
          kind,
          payment_terms: keep('payment_terms', prev.payment_terms, next.payment_terms),
          delivery_time: keep('delivery_time', prev.delivery, next.delivery),
          valid_until: cur.id ? cur.form.valid_until : addDays(cur.form.issue_date || today(), next.validity),
        },
      }
    })
  const addFromCatalogue = (entry) => {
    setLines((cur) => {
      const blank = cur.length === 1 && !cur[0].label && !Number(cur[0].unit_price) && cur[0].kind !== 'section'
      const line = { ...newLine(entry.category), label: entry.label, unit: entry.unit || 'item', billing: entry.billing || 'once', unit_price: entry.unit_price === null || entry.unit_price === undefined ? '' : String(entry.unit_price) }
      return blank ? [line] : [...cur, line]
    })
    if (entry.currency && entry.currency !== editor.form.currency) notify(`${entry.name} is priced in ${entry.currency}; this quote is in ${editor.form.currency}. Check the price.`, 'bad')
    else notify(`Added ${entry.name}`)
  }
  const setLines = (fn) => setEditor((cur) => ({ ...cur, lines: typeof fn === 'function' ? fn(cur.lines) : fn }))

  const save = async (e) => {
    e.preventDefault()
    const f = editor.form
    const lineItems = linesForSave(editor.lines, { extended: true })
    if (!lineItems.some((l) => l.kind !== 'section')) return setError('Add at least one line with a description or an amount.')
    if (f.targetType === 'client' && !f.client_id) return setError('Choose a client, or switch to a new prospect.')
    if (f.targetType === 'prospect' && !f.prospect_name.trim()) return setError("Enter the prospect's name.")
    setSaving(true)
    setError(null)
    const prospect = f.targetType === 'prospect'
    const res = await callAtomic('save_quote', {
      p_quote_id: editor.id || null,
      p_quote: {
        client_id: prospect ? null : f.client_id,
        prospect_name: prospect ? f.prospect_name.trim() : null,
        prospect_company: prospect ? f.prospect_company || null : null,
        prospect_email: prospect ? f.prospect_email || null : null,
        prospect_phone: prospect ? f.prospect_phone || null : null,
        quote_number: f.quote_number.trim() || null,
        status: f.status,
        issue_date: f.issue_date,
        valid_until: f.valid_until || null,
        notes: f.notes,
        discount_type: f.discount_type === 'none' ? null : f.discount_type,
        discount_value: f.discount_type === 'none' ? 0 : Number(f.discount_value) || 0,
        currency: f.currency,
        kind: f.kind || null,
        title: f.title.trim() || null,
        intro: f.intro.trim() || null,
        payment_terms: f.payment_terms.trim() || null,
        deposit_percent: f.deposit_percent === '' ? null : Number(f.deposit_percent),
        delivery_time: f.delivery_time.trim() || null,
      },
      p_items: lineItems,
    })
    setSaving(false)
    if (!res.ok) return setError(res.error?.message || 'Could not save the quote.')
    notify(editor.id ? 'Quote updated' : 'Quote created')
    setEditor(null)
    onChanged()
  }

  // ---- actions ----
  const setStatus = async (x, status, message) => {
    if (await attempt(api.from('quotes').update({ status }).eq('id', x.id), message || `Marked ${QUOTE_STATUS_LABELS[status].toLowerCase()}`)) onChanged()
  }

  const emailHref = (x) => {
    const to = recipientEmail(x)
    if (!to) return null
    return mailto(
      to,
      `Quote ${ref(x)} from Metlamarc Group`,
      `Hello ${x.prospect_name || recipient(x)},\n\nThank you for the opportunity. Here is our quote ${ref(x)}${x.title ? ` for ${x.title}` : ''}, totalling ${formatMoney(totalOf(x), x.currency)}${x.valid_until ? `, valid until ${formatDate(x.valid_until)}` : ''}.\n\nView and download it here:\n${window.location.origin}/portal/quotes/${x.id}\n\nWe are happy to walk you through it or adjust the scope.\n\nKind regards,\nMetlamarc Group`,
    )
  }

  const send = (x) => {
    const href = emailHref(x)
    if (!href) return notify('Add an email address for this quote first.', 'bad')
    window.location.href = href
    if (x.status === 'draft') setStatus(x, 'sent', 'Marked sent')
  }

  const convert = async (x) => {
    if (!x.client_id) {
      notify('Link this quote to a client first: edit it and choose "Existing client", or convert the prospect to a client.', 'bad')
      return
    }
    if (!confirm(`Create an invoice from quote ${ref(x)}?`)) return
    const res = await callAtomic('convert_quote_to_invoice', { p_quote_id: x.id, p_due_days: billing?.payment_terms_days ?? 14 })
    if (!res.ok) return notify(res.error?.message || 'Could not convert the quote.', 'bad')
    if (x.status !== 'accepted') await api.from('quotes').update({ status: 'accepted' }).eq('id', x.id)
    notify('Invoice created from the quote')
    onChanged()
    onGoToTab?.('invoices')
  }

  const makeClient = async (x) => {
    if (!confirm(`Create a client account for ${x.prospect_company || x.prospect_name} and link this quote to it?`)) return
    const { data, error: e } = await api.from('clients').insert({ company_name: x.prospect_company || x.prospect_name, contact_name: x.prospect_name, contact_email: x.prospect_email || null, contact_phone: x.prospect_phone || null }).select().single()
    if (e) return notify(e.message, 'bad')
    await api.from('quotes').update({ client_id: data.id }).eq('id', x.id)
    notify(`${data.company_name} added as a client`)
    onChanged()
  }

  const remove = async (x) => {
    if (!confirm(`Delete quote ${ref(x)}?`)) return
    if (await attempt(api.from('quotes').delete().eq('id', x.id), 'Quote deleted')) onChanged()
  }

  const selected = quotes.filter((x) => sel.selected.has(x.id))
  const bulkStatus = async (status) => {
    let n = 0
    for (const x of selected) if (!(await api.from('quotes').update({ status }).eq('id', x.id)).error) n++
    notify(`${n} marked ${QUOTE_STATUS_LABELS[status].toLowerCase()}`)
    sel.clear()
    onChanged()
  }
  const bulkDelete = async () => {
    if (!confirm(`Delete ${selected.length} quotes?`)) return
    let n = 0
    for (const x of selected) if (!(await api.from('quotes').delete().eq('id', x.id)).error) n++
    notify(`${n} deleted`)
    sel.clear()
    onChanged()
  }

  const csv = [
    { label: 'Quote', get: (x) => ref(x) },
    { label: 'Title', get: (x) => x.title },
    { label: 'Type', get: (x) => (x.kind ? kindLabel(x.kind) : '') },
    { label: 'For', get: (x) => recipient(x) },
    { label: 'Email', get: (x) => recipientEmail(x) },
    { label: 'Status', get: (x) => QUOTE_STATUS_LABELS[effectiveStatus(x)] },
    { label: 'Total', get: (x) => totalOf(x) },
    { label: 'Currency', get: (x) => x.currency },
    { label: 'Issued', get: (x) => x.issue_date },
    { label: 'Valid until', get: (x) => x.valid_until },
  ]

  useOpenNew(startAdd)

  if (quotesUnavailable) return <EmptyPanel icon="tag" title="Quotes are not available" text="The quotes table could not be loaded." />

  const f = editor?.form
  const sub = editor ? linesTotal(editor.lines) : 0 // billable lines only
  const disc = editor ? computeQuoteTotals([{ amount: sub }], f.discount_type === 'none' ? null : f.discount_type, f.discount_value).discountAmount : 0

  return (
    <div className="page">
      <KpiRow
        items={[
          { label: 'Awaiting answer', icon: 'tag', value: sumByCurrency(sent, totalOf), sub: `${sent.length} sent quote${sent.length === 1 ? '' : 's'}`, onClick: () => setFilter('sent'), active: filter === 'sent' },
          { label: 'Won this year', icon: 'check', value: sumByCurrency(acceptedYear, totalOf), sub: `${acceptedYear.length} accepted`, tone: 'good', onClick: () => setFilter('accepted'), active: filter === 'accepted' },
          { label: 'Win rate', icon: 'target', value: winRate === null ? 'No data' : `${winRate}%`, sub: `${decided.length} decided` },
          { label: 'Expiring within 7 days', icon: 'calendar', value: soon.length, sub: soon.length ? 'Follow up now' : 'Nothing expiring', tone: soon.length ? 'warn' : undefined },
        ]}
      />

      <div className="toolbar">
        <Chips
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'open', label: 'Open', count: count('draft') + count('sent') },
            { value: 'draft', label: 'Draft', count: count('draft') },
            { value: 'sent', label: 'Sent', count: count('sent') },
            { value: 'accepted', label: 'Accepted', count: count('accepted') },
            { value: 'declined', label: 'Declined', count: count('declined') },
            { value: 'expired', label: 'Expired', count: count('expired') },
            { value: 'all', label: 'All', count: quotes.length },
          ]}
        />
        <div className="toolbar-actions">
          <button className="btn btn-primary btn-sm" type="button" onClick={startAdd}>
            + New quote
          </button>
        </div>
      </div>

      <ListTools q={q} setQ={setQ} shown={visible.length} total={quotes.length} placeholder="Search quote number, client, prospect…" onExport={() => downloadCsv('quotes', csv, visible)} />

      {!visible.length ? (
        <EmptyPanel icon="tag" title="No quotes in this view" text={quotes.length ? 'Try another filter.' : 'Create a quote for a client or a new prospect. Accepted quotes turn into invoices in one click.'} />
      ) : (
        <div className="portal-card table-card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="col-check">
                    <SelectBox checked={sel.allSelected} onChange={sel.toggleAll} label="Select all" />
                  </th>
                  <th>Quote</th>
                  <th>For</th>
                  <th>Issued</th>
                  <th>Valid until</th>
                  <th className="num">Total</th>
                  <th>Status</th>
                  <th className="col-actions" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {visible.map((x) => {
                  const st = x._status
                  const t = totals.get(x.id)
                  return (
                    <tr key={x.id} className={sel.selected.has(x.id) ? 'is-selected' : ''}>
                      <td className="col-check">
                        <SelectBox checked={sel.selected.has(x.id)} onChange={() => sel.toggle(x.id)} label={`Select ${ref(x)}`} />
                      </td>
                      <td>
                        <button type="button" className="cell-link" onClick={() => startEdit(x)}>
                          {ref(x)}
                        </button>
                        <div className="muted-sm clamp-1">{[x.kind ? kindLabel(x.kind) : null, x.title || x.notes].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td>
                        <div className="cell-entity">
                          <Avatar name={recipient(x)} size={28} />
                          <div>
                            <span>{recipient(x)}</span>
                            <div className="muted-sm">{x.client_id ? 'Client' : 'Prospect'}</div>
                          </div>
                        </div>
                      </td>
                      <td>{formatDate(x.issue_date)}</td>
                      <td>{x.valid_until ? formatDate(x.valid_until) : 'No expiry'}</td>
                      <td className="num">
                        <strong>{formatMoney(totalOf(x), x.currency)}</strong>
                        {t?.discountAmount > 0 ? <div className="muted-sm">after {formatMoney(t.discountAmount, x.currency)} off</div> : null}
                      </td>
                      <td>
                        <Tag tone={TONE[st]}>{QUOTE_STATUS_LABELS[st]}</Tag>
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          {st === 'draft' ? (
                            <button className="btn btn-ghost btn-xs" type="button" onClick={() => send(x)}>
                              Send
                            </button>
                          ) : st === 'sent' ? (
                            <button className="btn btn-success btn-xs" type="button" onClick={() => setStatus(x, 'accepted')}>
                              Accepted
                            </button>
                          ) : st === 'accepted' ? (
                            <button className="btn btn-primary btn-xs" type="button" onClick={() => convert(x)}>
                              Invoice it
                            </button>
                          ) : null}
                          <RowMenu
                            items={[
                              { label: 'View / print', icon: 'external', href: `/portal/quotes/${x.id}`, external: true },
                              { label: 'Edit', icon: 'edit', onClick: () => startEdit(x) },
                              { label: 'Duplicate', icon: 'plus', onClick: () => startEdit(x, { duplicate: true }) },
                              { label: 'Email quote', icon: 'mail', onClick: () => send(x) },
                              'divider',
                              { label: 'Mark sent', icon: 'mail', onClick: () => setStatus(x, 'sent'), hidden: x.status === 'sent' },
                              { label: 'Mark accepted', icon: 'check', onClick: () => setStatus(x, 'accepted'), hidden: x.status === 'accepted' },
                              { label: 'Mark declined', icon: 'close', onClick: () => setStatus(x, 'declined'), hidden: x.status === 'declined' },
                              { label: 'Extend by 14 days', icon: 'calendar', onClick: () => attempt(api.from('quotes').update({ valid_until: addDays(x.valid_until && x.valid_until > today() ? x.valid_until : today(), 14) }).eq('id', x.id), 'Validity extended').then((ok) => ok && onChanged()) },
                              'divider',
                              { label: 'Convert to invoice', icon: 'invoice', onClick: () => convert(x) },
                              { label: 'Make prospect a client', icon: 'building', onClick: () => makeClient(x), hidden: Boolean(x.client_id) },
                              'divider',
                              { label: 'Delete', icon: 'trash', danger: true, onClick: () => remove(x) },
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
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => bulkStatus('sent')}>
          Mark sent
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => bulkStatus('declined')}>
          Declined
        </button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => downloadCsv('quotes-selected', csv, selected)}>
          Export
        </button>
        <button type="button" className="btn btn-sm btn-danger" onClick={bulkDelete}>
          Delete
        </button>
      </BulkBar>

      <Drawer
        open={Boolean(editor)}
        wide
        title={editor?.id ? `Edit quote ${f?.quote_number || ''}` : 'New quote'}
        subtitle="Amounts include tax. The quote can be viewed and downloaded from the link you send."
        onClose={() => setEditor(null)}
        footer={
          <>
            <span className="drawer-total">
              Total <strong>{formatMoney(sub - disc, f?.currency)}</strong>
            </span>
            <div className="btn-row">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditor(null)}>
                Cancel
              </button>
              <button type="submit" form="quote-form" className="btn btn-primary btn-sm" disabled={saving || loadingItems}>
                {saving ? 'Saving…' : editor?.id ? 'Save changes' : 'Create quote'}
              </button>
            </div>
          </>
        }
      >
        {editor ? (
          <form id="quote-form" className="drawer-form" onSubmit={save}>
            {error ? <p className="form-error">{error}</p> : null}
            <div className="segmented" role="tablist" aria-label="Quote for" style={{ marginBottom: 14 }}>
              <button type="button" role="tab" aria-selected={f.targetType === 'client'} className={f.targetType === 'client' ? 'is-active' : ''} onClick={() => setEditor((c) => ({ ...c, form: { ...c.form, targetType: 'client' } }))} disabled={!clients.length}>
                Existing client
              </button>
              <button type="button" role="tab" aria-selected={f.targetType === 'prospect'} className={f.targetType === 'prospect' ? 'is-active' : ''} onClick={() => setEditor((c) => ({ ...c, form: { ...c.form, targetType: 'prospect' } }))}>
                New prospect
              </button>
            </div>
            <div className="quote-kinds" role="radiogroup" aria-label="Quote type">
              {QUOTE_KINDS.map((k) => (
                <button key={k} type="button" role="radio" aria-checked={f.kind === k} className={f.kind === k ? 'is-active' : ''} onClick={() => setKind(k)} title={QUOTE_KIND_INFO[k].hint}>
                  {QUOTE_KIND_INFO[k].label}
                </button>
              ))}
            </div>
            <p className="muted-sm quote-kind-hint">{QUOTE_KIND_INFO[f.kind]?.hint} Any line can be anything: our services, products from other suppliers, or work we do not usually offer.</p>

            <div className="settings-fields drawer-fields">
              <label className="span-2">
                Quote title
                <input value={f.title} onChange={setField('title')} maxLength={200} placeholder="e.g. Company website and three years of hosting" />
              </label>
              {f.targetType === 'client' ? (
                <label className="span-2">
                  Client *
                  <select value={f.client_id} onChange={setField('client_id')}>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.company_name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <>
                  <label>
                    Name *
                    <input value={f.prospect_name} onChange={setField('prospect_name')} maxLength={200} />
                  </label>
                  <label>
                    Company
                    <input value={f.prospect_company} onChange={setField('prospect_company')} maxLength={200} />
                  </label>
                  <label>
                    Email
                    <input type="email" value={f.prospect_email} onChange={setField('prospect_email')} maxLength={200} />
                  </label>
                  <label>
                    Phone
                    <input value={f.prospect_phone} onChange={setField('prospect_phone')} maxLength={60} />
                  </label>
                </>
              )}
              <label>
                Quote number
                <input value={f.quote_number} onChange={setField('quote_number')} maxLength={60} />
              </label>
              <label>
                Status
                <select value={f.status} onChange={setField('status')}>
                  {Object.entries(QUOTE_STATUS_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Issue date
                <input type="date" value={f.issue_date} onChange={setField('issue_date')} required />
              </label>
              <label>
                Valid until
                <input type="date" value={f.valid_until} onChange={setField('valid_until')} />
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
                Discount
                <span style={{ display: 'flex', gap: 6 }}>
                  <select value={f.discount_type} onChange={setField('discount_type')} style={{ flex: 1 }}>
                    <option value="none">None</option>
                    <option value="percent">Percent</option>
                    <option value="fixed">Amount</option>
                  </select>
                  {f.discount_type !== 'none' ? <input type="number" min="0" step="0.01" value={f.discount_value} onChange={setField('discount_value')} style={{ width: 110 }} aria-label="Discount value" /> : null}
                </span>
              </label>
            </div>

            <label className="block-field">
              Introduction and scope
              <textarea rows={3} value={f.intro} onChange={setField('intro')} placeholder="What the client asked for, what this quote covers and what it does not." maxLength={5000} />
            </label>

            <div className="quote-lines-head">
              <p className="drawer-section">Line items</p>
              <span className="muted-sm">Optional extras are listed but not added to the total. Section headings group the lines below them.</span>
            </div>
            {picker !== null ? <CataloguePicker catalogue={catalogue} q={picker} setQ={setPicker} onAdd={addFromCatalogue} onClose={() => setPicker(null)} onOpenPriceList={onOpenPriceList} currency={f.currency} /> : null}
            <LineItemsEditor lines={editor.lines} setLines={setLines} currency={f.currency} loading={loadingItems} extended units={UNITS} onAddFromCatalogue={() => setPicker((p) => (p === null ? '' : null))} />
            <QuoteTotals lines={editor.lines} discount={disc} currency={f.currency} taxRate={billing?.tax_rate || 0} taxLabel={billing?.tax_label} deposit={f.deposit_percent} />

            <p className="drawer-section">Terms</p>
            <div className="settings-fields drawer-fields">
              <label className="span-2">
                Payment terms
                <input value={f.payment_terms} onChange={setField('payment_terms')} maxLength={1000} placeholder="e.g. 50% deposit to start, 50% on delivery" />
              </label>
              <label>
                Deposit to start (%)
                <input type="number" min="0" max="100" step="1" value={f.deposit_percent} onChange={setField('deposit_percent')} placeholder="None" />
              </label>
              <label>
                Delivery or lead time
                <input value={f.delivery_time} onChange={setField('delivery_time')} maxLength={200} placeholder="e.g. 4 weeks from deposit" />
              </label>
            </div>
            <label className="block-field">
              Other terms and notes
              <textarea rows={3} value={f.notes} onChange={setField('notes')} placeholder="Assumptions, exclusions, warranty, what the client provides…" maxLength={5000} />
            </label>
          </form>
        ) : null}
      </Drawer>
    </div>
  )
}

/** Search everything priced (price list, hosting, domains, hardware) and add it as a line. */
function CataloguePicker({ catalogue, q, setQ, onAdd, onClose, onOpenPriceList, currency }) {
  const [source, setSource] = useState('all')
  const sources = [...new Set(catalogue.map((c) => c.source))]
  const list = catalogue.filter((c) => (source === 'all' ? true : c.source === source)).filter((c) => matchesQuery(q, c.name, c.label, c.group, c.category)).slice(0, 80)
  return (
    <div className="quote-picker">
      <div className="quote-picker-head">
        <input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search services, plans, domains, hardware…" aria-label="Search the price list" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="quote-picker-sources">
        {['all', ...sources].map((src) => (
          <button key={src} type="button" className={source === src ? 'is-active' : ''} onClick={() => setSource(src)}>
            {src === 'all' ? 'All' : src} <span>{src === 'all' ? catalogue.length : catalogue.filter((c) => c.source === src).length}</span>
          </button>
        ))}
      </div>
      {!list.length ? (
        <p className="muted-sm quote-picker-empty">
          {catalogue.length ? 'Nothing matches. Add a custom line instead, or ' : 'Nothing priced yet. '}
          {onOpenPriceList ? (
            <button type="button" className="link-btn" onClick={onOpenPriceList}>
              open the price list
            </button>
          ) : null}
          .
        </p>
      ) : (
        <ul className="quote-picker-list">
          {list.map((c) => (
            <li key={c.id}>
              <div>
                <strong>{c.name}</strong>
                <span className="muted-sm">
                  {c.source} · {c.group}
                  {c.billing && c.billing !== 'once' ? ` · ${c.billing === 'month' ? 'monthly' : 'yearly'}` : ''}
                </span>
              </div>
              <span className={`quote-picker-price${c.currency && c.currency !== currency ? ' is-other' : ''}`}>{c.unit_price === null || c.unit_price === undefined ? 'Set price' : formatMoney(c.unit_price, c.currency || currency)}</span>
              <button type="button" className="btn btn-primary btn-xs" onClick={() => onAdd(c)}>
                Add
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Totals for a quote: one-off and recurring amounts, optional extras, discount, included tax and deposit. */
function QuoteTotals({ lines, discount = 0, currency, taxRate = 0, taxLabel = 'VAT', deposit }) {
  const b = quoteBreakdown(lines.map((l) => ({ ...l, amount: lineAmount(l) })))
  const subtotal = b.once + b.month + b.year
  const total = Math.round((subtotal - discount) * 100) / 100
  const tax = includedTax(total, taxRate)
  const dep = Number(deposit) > 0 ? Math.round(total * Math.min(Number(deposit), 100)) / 100 : 0
  const recurring = b.month > 0 || b.year > 0
  return (
    <dl className="totals-box quote-totals">
      {recurring ? (
        <>
          {b.once ? (
            <div>
              <dt>One-off</dt>
              <dd>{formatMoney(b.once, currency)}</dd>
            </div>
          ) : null}
          {b.month ? (
            <div>
              <dt>Monthly (first month)</dt>
              <dd>{formatMoney(b.month, currency)}</dd>
            </div>
          ) : null}
          {b.year ? (
            <div>
              <dt>Yearly (first year)</dt>
              <dd>{formatMoney(b.year, currency)}</dd>
            </div>
          ) : null}
        </>
      ) : (
        <div>
          <dt>Subtotal</dt>
          <dd>{formatMoney(subtotal, currency)}</dd>
        </div>
      )}
      {discount > 0 ? (
        <div>
          <dt>Discount</dt>
          <dd>-{formatMoney(discount, currency)}</dd>
        </div>
      ) : null}
      {taxRate > 0 ? (
        <div>
          <dt>
            {taxLabel} {taxRate}% (included)
          </dt>
          <dd>{formatMoney(tax, currency)}</dd>
        </div>
      ) : null}
      <div className="totals-grand">
        <dt>{recurring ? 'Total for the first period' : 'Total'}</dt>
        <dd>{formatMoney(total, currency)}</dd>
      </div>
      {recurring ? (
        <div className="quote-totals-note">
          <dt>Then</dt>
          <dd>{[b.month ? `${formatMoney(b.month, currency)} / month` : null, b.year ? `${formatMoney(b.year, currency)} / year` : null].filter(Boolean).join(' + ')}</dd>
        </div>
      ) : null}
      {dep ? (
        <div className="quote-totals-note">
          <dt>Deposit to start ({Number(deposit)}%)</dt>
          <dd>{formatMoney(dep, currency)}</dd>
        </div>
      ) : null}
      {b.optionalCount ? (
        <div className="quote-totals-note">
          <dt>
            Optional extras ({b.optionalCount}), not included
          </dt>
          <dd>{formatMoney(b.optional, currency)}</dd>
        </div>
      ) : null}
    </dl>
  )
}

export default QuotesTab
