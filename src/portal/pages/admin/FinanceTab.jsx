import { useEffect, useMemo, useState } from 'react'
import { api } from '../../lib/apiClient'
import { ListTools, downloadCsv, matchesQuery, useListSearch } from '../../lib/tableTools'
import { fallbackCurrency } from '../../lib/billingSettings'
import { daysPastDue, formatDate, formatMoney } from '../../lib/billing'
import { Chips, Drawer, EmptyPanel, KpiRow, RowMenu, Tag, attempt, notify } from '../../components/AdminUi'
import Icon from '../../components/Icon'
import { PAYMENT_METHOD_LABELS } from './InvoicesTab'

// Finance: money in (invoice payments and other income) and money out (expenses),
// by day, week, month or year, with receivables and a full ledger.
// Invoice payments are read from the invoices; they are never copied into entries.

const EXPENSE_CATEGORIES = {
  salaries: 'Salaries and wages',
  contractors: 'Contractors',
  hosting: 'Hosting and servers',
  software: 'Software and subscriptions',
  hardware: 'Hardware purchases',
  rent: 'Rent and utilities',
  internet: 'Internet and phone',
  marketing: 'Marketing',
  transport: 'Transport and travel',
  taxes: 'Taxes and licences',
  bank_fees: 'Bank and M-Pesa charges',
  other: 'Other expense',
}
const INCOME_CATEGORIES = {
  sales: 'Sales (not invoiced)',
  investment: 'Investment',
  loan: 'Loan received',
  refund: 'Refund received',
  interest: 'Interest',
  other: 'Other income',
}
const CURRENCIES = ['USD', 'KES', 'EUR', 'GBP', 'UGX', 'TZS', 'RWF', 'ZAR']

const VIEWS = {
  day: { label: 'Daily', buckets: 14, current: 'Today', previous: 'yesterday' },
  week: { label: 'Weekly', buckets: 12, current: 'This week', previous: 'last week' },
  month: { label: 'Monthly', buckets: 12, current: 'This month', previous: 'last month' },
  year: { label: 'Yearly', buckets: 5, current: 'This year', previous: 'last year' },
}

const pad = (n) => String(n).padStart(2, '0')
const invoicesWord = (n) => `${n} ${n === 1 ? 'invoice' : 'invoices'}`
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
/** Local calendar date for an ISO timestamp or a YYYY-MM-DD date. */
const toDate = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00`) : new Date(v))

function startOf(view, d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  if (view === 'week') x.setDate(x.getDate() - ((x.getDay() + 6) % 7)) // weeks start on Monday
  if (view === 'month') x.setDate(1)
  if (view === 'year') x.setMonth(0, 1)
  return x
}
function shift(view, d, n) {
  const x = new Date(d)
  if (view === 'day') x.setDate(x.getDate() + n)
  if (view === 'week') x.setDate(x.getDate() + 7 * n)
  if (view === 'month') x.setMonth(x.getMonth() + n)
  if (view === 'year') x.setFullYear(x.getFullYear() + n)
  return x
}
function bucketLabel(view, d, short) {
  if (view === 'day') return d.toLocaleDateString('en-GB', short ? { day: 'numeric', month: 'short' } : { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  if (view === 'week') {
    const end = shift('day', d, 6)
    return short ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} to ${end.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`
  }
  if (view === 'month') return d.toLocaleDateString('en-GB', short ? { month: 'short' } : { month: 'long', year: 'numeric' })
  return String(d.getFullYear())
}

/** Compact money for chart axes. */
function compact(v, currency) {
  const abs = Math.abs(v)
  const s = abs >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : abs >= 1e4 ? `${Math.round(v / 1e3)}k` : abs >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : String(Math.round(v))
  return `${currency} ${s}`
}

function pctChange(now, before) {
  if (!before) return now ? null : 0
  return Math.round(((now - before) / Math.abs(before)) * 100)
}

const blankEntry = (kind) => ({ kind, entry_date: isoDay(new Date()), amount: '', currency: fallbackCurrency(), category: kind === 'income' ? 'other' : 'hosting', description: '', counterparty: '', payment_method: '', reference: '', client_id: '', notes: '' })

function FinanceTab({ clients, invoices, canEdit = true, onGoToTab }) {
  const [entries, setEntries] = useState([])
  const [loadError, setLoadError] = useState(null)
  const [view, setView] = useState('month')
  const [currency, setCurrency] = useState(() => fallbackCurrency())
  const [selected, setSelected] = useState(null) // bucket key picked in the chart
  const [flow, setFlow] = useState('all')
  const [q, setQ] = useListSearch()
  const [editor, setEditor] = useState(null)
  const [saving, setSaving] = useState(false)
  const [hover, setHover] = useState(null)

  const load = async () => {
    const { data, error } = await api.from('finance_entries').select('*').order('entry_date', { ascending: false })
    if (error) setLoadError(error.message)
    else {
      setLoadError(null)
      setEntries(data || [])
    }
  }
  useEffect(() => {
    let live = true
    api
      .from('finance_entries')
      .select('*')
      .order('entry_date', { ascending: false })
      .then(({ data, error }) => {
        if (!live) return
        if (error) setLoadError(error.message)
        else setEntries(data || [])
      })
    return () => {
      live = false
    }
  }, [])

  const clientName = useMemo(() => {
    const m = new Map(clients.map((c) => [c.id, c.company_name]))
    return (id) => m.get(id) || ''
  }, [clients])

  // Every currency that has money in it, so nothing is hidden.
  const currencies = useMemo(() => {
    const set = new Set([fallbackCurrency()])
    for (const i of invoices) if (i.status !== 'void') set.add(i.currency || 'USD')
    for (const e of entries) set.add(e.currency || 'USD')
    return [...set]
  }, [invoices, entries])

  // One ledger of cash movements in the chosen currency.
  const ledger = useMemo(() => {
    const rows = []
    for (const inv of invoices) {
      if (inv.status !== 'paid' || !inv.paid_at || (inv.currency || 'USD') !== currency) continue
      rows.push({
        id: `inv-${inv.id}`,
        source: 'invoice',
        flow: 'in',
        date: toDate(inv.paid_at),
        amount: Number(inv.amount_paid ?? inv.amount) || 0,
        category: 'Invoice payment',
        description: `${inv.invoice_number || 'Invoice'} paid`,
        party: clientName(inv.client_id),
        method: PAYMENT_METHOD_LABELS[inv.payment_method] || '',
        reference: inv.payment_reference || inv.receipt_number || '',
        invoice: inv,
      })
    }
    for (const e of entries) {
      if ((e.currency || 'USD') !== currency) continue
      rows.push({
        id: `fe-${e.id}`,
        source: 'entry',
        flow: e.kind === 'income' ? 'in' : 'out',
        date: toDate(e.entry_date),
        amount: Number(e.amount) || 0,
        category: (e.kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES)[e.category] || e.category,
        categoryKey: e.category,
        description: e.description,
        party: e.counterparty || clientName(e.client_id),
        method: PAYMENT_METHOD_LABELS[e.payment_method] || '',
        reference: e.reference || '',
        entry: e,
      })
    }
    return rows.sort((a, b) => b.date - a.date)
  }, [invoices, entries, currency, clientName])

  // Buckets for the chart, oldest first.
  const buckets = useMemo(() => {
    const now = startOf(view, new Date())
    const list = []
    for (let i = VIEWS[view].buckets - 1; i >= 0; i--) {
      const start = shift(view, now, -i)
      list.push({ key: isoDay(start), start, end: shift(view, start, 1), in: 0, out: 0 })
    }
    for (const r of ledger) {
      const b = list.find((x) => r.date >= x.start && r.date < x.end)
      if (b) b[r.flow] += r.amount
    }
    return list
  }, [ledger, view])

  const current = buckets[buckets.length - 1]
  const previous = buckets[buckets.length - 2]
  const focus = buckets.find((b) => b.key === selected) || null
  const range = focus ? { start: focus.start, end: focus.end } : { start: buckets[0].start, end: current.end }
  const inRange = ledger.filter((r) => r.date >= range.start && r.date < range.end)

  // Receivables in this currency.
  const open = invoices.filter((i) => i.status === 'unpaid' && (i.currency || 'USD') === currency)
  const outstanding = open.reduce((s, i) => s + (Number(i.amount) || 0), 0)
  const aging = [
    { label: 'Not yet due', test: (d) => d <= 0 },
    { label: '1 to 30 days late', test: (d) => d >= 1 && d <= 30 },
    { label: '31 to 60 days late', test: (d) => d > 30 && d <= 60 },
    { label: '61 to 90 days late', test: (d) => d > 60 && d <= 90 },
    { label: 'Over 90 days late', test: (d) => d > 90 },
  ].map((a) => {
    const list = open.filter((i) => a.test(daysPastDue(i.due_date)))
    return { ...a, count: list.length, total: list.reduce((s, i) => s + (Number(i.amount) || 0), 0) }
  })
  const overdueTotal = aging.slice(1).reduce((s, a) => s + a.total, 0)
  const in30 = new Date()
  in30.setDate(in30.getDate() + 30)
  const expected = open.filter((i) => toDate(i.due_date) <= in30).reduce((s, i) => s + (Number(i.amount) || 0), 0)

  const net = current.in - current.out
  const prevNet = previous ? previous.in - previous.out : 0
  const money = (v) => formatMoney(v, currency)
  const trend = (now, before) => {
    const p = pctChange(now, before)
    if (p === null) return `New vs ${VIEWS[view].previous}`
    if (p === 0) return `Same as ${VIEWS[view].previous}`
    const up = p > 0
    return `${up ? '▲' : '▼'} ${Math.abs(p)}% vs ${VIEWS[view].previous}`
  }

  // Breakdowns for the selected range.
  const outByCat = groupSum(inRange.filter((r) => r.flow === 'out'), (r) => r.category)
  const inBySource = groupSum(inRange.filter((r) => r.flow === 'in'), (r) => (r.source === 'invoice' ? r.party || 'Unknown client' : r.category))
  const byMethod = groupSum(inRange.filter((r) => r.flow === 'in'), (r) => r.method || 'Not recorded')
  const totalIn = inRange.filter((r) => r.flow === 'in').reduce((s, r) => s + r.amount, 0)
  const totalOut = inRange.filter((r) => r.flow === 'out').reduce((s, r) => s + r.amount, 0)

  const rows = inRange.filter((r) => (flow === 'all' || r.flow === flow) && matchesQuery(q, r.description, r.party, r.category, r.reference, r.method))

  const csvColumns = [
    { label: 'Date', get: (r) => isoDay(r.date) },
    { label: 'Direction', get: (r) => (r.flow === 'in' ? 'In' : 'Out') },
    { label: 'Category', get: (r) => r.category },
    { label: 'Description', get: (r) => r.description },
    { label: 'From / to', get: (r) => r.party },
    { label: 'Method', get: (r) => r.method },
    { label: 'Reference', get: (r) => r.reference },
    { label: `Amount (${currency})`, get: (r) => (r.flow === 'in' ? r.amount : -r.amount).toFixed(2) },
  ]

  // ---- entries ----
  const startEntry = (kind) => setEditor({ form: blankEntry(kind) })
  const editEntry = (e) =>
    setEditor({
      id: e.id,
      form: { ...blankEntry(e.kind), ...Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v ?? ''])), amount: String(e.amount ?? '') },
    })
  const setField = (k, v) => setEditor((ed) => ({ ...ed, form: { ...ed.form, [k]: v } }))
  const saveEntry = async (ev) => {
    ev.preventDefault()
    const f = editor.form
    const amount = Number(f.amount)
    if (!(amount > 0)) return notify('Enter an amount greater than zero.', 'bad')
    if (!f.description.trim()) return notify('Add a short description.', 'bad')
    const payload = {
      kind: f.kind,
      entry_date: f.entry_date,
      amount,
      currency: f.currency,
      category: f.category,
      description: f.description.trim(),
      counterparty: f.counterparty.trim() || null,
      payment_method: f.payment_method || null,
      reference: f.reference.trim() || null,
      client_id: f.client_id || null,
      notes: f.notes.trim() || null,
    }
    setSaving(true)
    const ok = await attempt(editor.id ? api.from('finance_entries').update(payload).eq('id', editor.id) : api.from('finance_entries').insert(payload), editor.id ? 'Entry updated' : f.kind === 'income' ? 'Income recorded' : 'Expense recorded')
    setSaving(false)
    if (ok) {
      setEditor(null)
      if (f.currency !== currency) setCurrency(f.currency)
      load()
    }
  }
  const deleteEntry = async (e) => {
    if (!window.confirm(`Delete "${e.description}" (${formatMoney(e.amount, e.currency)})? This cannot be undone.`)) return
    if (await attempt(api.from('finance_entries').delete().eq('id', e.id), 'Entry deleted')) {
      setEditor(null)
      load()
    }
  }

  // ---- chart geometry ----
  const W = 760
  const H = 240
  const padL = 64
  const padB = 28
  const padT = 12
  const maxV = Math.max(1, ...buckets.flatMap((b) => [b.in, b.out]))
  const step = niceStep(maxV / 4)
  const top = Math.ceil(maxV / step) * step
  const y = (v) => padT + (H - padT - padB) * (1 - v / top)
  const slot = (W - padL) / buckets.length
  const barW = Math.min(26, (slot - 10) / 2)

  return (
    <div className="fin">
      <div className="toolbar fin-toolbar">
        <Chips
          label="Period"
          value={view}
          onChange={(v) => {
            setView(v)
            setSelected(null)
          }}
          options={Object.entries(VIEWS).map(([value, v]) => ({ value, label: v.label }))}
        />
        <div className="toolbar-actions">
          <label className="fin-currency">
            <span>Currency</span>
            <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          {canEdit ? (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEntry('income')}>
                <Icon type="plus" /> Income
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => startEntry('expense')}>
                <Icon type="plus" /> Expense
              </button>
            </>
          ) : null}
        </div>
      </div>

      {loadError ? <p className="form-error">{loadError}</p> : null}

      <KpiRow
        items={[
          { label: `Cash in · ${VIEWS[view].current}`, icon: 'download', value: money(current.in), sub: trend(current.in, previous?.in), tone: 'good' },
          { label: `Cash out · ${VIEWS[view].current}`, icon: 'tag', value: money(current.out), sub: trend(current.out, previous?.out) },
          { label: `Net cash flow · ${VIEWS[view].current}`, icon: 'gauge', value: money(net), sub: trend(net, prevNet), tone: net < 0 ? 'bad' : undefined },
          { label: 'Owed to us', icon: 'invoice', value: money(outstanding), sub: `${invoicesWord(open.length)} open · ${money(expected)} due in 30 days`, onClick: () => onGoToTab?.('invoices') },
          { label: 'Overdue', icon: 'alert', value: money(overdueTotal), sub: `${invoicesWord(aging.slice(1).reduce((s, a) => s + a.count, 0))} past due`, tone: overdueTotal ? 'bad' : undefined, onClick: () => onGoToTab?.('invoices') },
        ]}
      />

      <div className="fin-grid">
        <section className="portal-card fin-chart-card">
          <header className="fin-card-head">
            <div>
              <h2>Cash flow</h2>
              <p>
                {VIEWS[view].label} totals in {currency}. {focus ? `Showing ${bucketLabel(view, focus.start)}.` : 'Click a period to see its details.'}
              </p>
            </div>
            <div className="fin-legend" aria-hidden="true">
              <span>
                <i className="fin-sw fin-sw-in" /> Cash in
              </span>
              <span>
                <i className="fin-sw fin-sw-out" /> Cash out
              </span>
              {focus ? (
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => setSelected(null)}>
                  Show all
                </button>
              ) : null}
            </div>
          </header>
          <div className="fin-chart-wrap" onMouseLeave={() => setHover(null)}>
            <svg viewBox={`0 0 ${W} ${H}`} className="fin-chart" role="img" aria-label={`Cash in and out, ${VIEWS[view].label.toLowerCase()}, in ${currency}`}>
              {Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => (
                <g key={v}>
                  <line x1={padL} x2={W} y1={y(v)} y2={y(v)} className={v === 0 ? 'fin-axis' : 'fin-grid-line'} />
                  <text x={padL - 8} y={y(v) + 4} textAnchor="end" className="fin-tick">
                    {compact(v, currency)}
                  </text>
                </g>
              ))}
              {buckets.map((b, i) => {
                const cx = padL + slot * i + slot / 2
                const dim = focus && focus.key !== b.key
                return (
                  <g
                    key={b.key}
                    className={`fin-bucket ${dim ? 'is-dim' : ''}`}
                    onMouseEnter={() => setHover({ b, x: cx })}
                    onClick={() => setSelected((s) => (s === b.key ? null : b.key))}
                  >
                    <rect x={padL + slot * i} y={padT} width={slot} height={H - padT - padB} className="fin-hit" />
                    {bar(cx - barW - 1, y(b.in), barW, y(0) - y(b.in), 'fin-bar-in')}
                    {bar(cx + 1, y(b.out), barW, y(0) - y(b.out), 'fin-bar-out')}
                    <text x={cx} y={H - 8} textAnchor="middle" className="fin-tick">
                      {bucketLabel(view, b.start, true)}
                    </text>
                  </g>
                )
              })}
            </svg>
            {hover ? (
              <div className="fin-tip" style={{ left: `${(hover.x / W) * 100}%` }}>
                <strong>{bucketLabel(view, hover.b.start)}</strong>
                <span>
                  <i className="fin-sw fin-sw-in" /> In <b>{money(hover.b.in)}</b>
                </span>
                <span>
                  <i className="fin-sw fin-sw-out" /> Out <b>{money(hover.b.out)}</b>
                </span>
                <span className="fin-tip-net">
                  Net <b>{money(hover.b.in - hover.b.out)}</b>
                </span>
              </div>
            ) : null}
          </div>
          <div className="fin-period-totals">
            <div>
              <span>Cash in</span>
              <strong>{money(totalIn)}</strong>
            </div>
            <div>
              <span>Cash out</span>
              <strong>{money(totalOut)}</strong>
            </div>
            <div>
              <span>Net</span>
              <strong className={totalIn - totalOut < 0 ? 'text-bad' : ''}>{money(totalIn - totalOut)}</strong>
            </div>
            <div>
              <span>Margin</span>
              <strong>{totalIn ? `${Math.round(((totalIn - totalOut) / totalIn) * 100)}%` : 'None yet'}</strong>
            </div>
          </div>
        </section>

        <section className="portal-card fin-side">
          <h2>Money owed to us</h2>
          <p className="muted-sm">Open invoices in {currency}, by how late they are.</p>
          <ul className="fin-aging">
            {aging.map((a, i) => (
              <li key={a.label} className={i > 0 && a.total ? 'is-late' : ''}>
                <span>
                  {a.label}
                  <small>{invoicesWord(a.count)}</small>
                </span>
                <strong>{money(a.total)}</strong>
              </li>
            ))}
          </ul>
          <div className="fin-aging-total">
            <span>Total outstanding</span>
            <strong>{money(outstanding)}</strong>
          </div>
        </section>
      </div>

      <div className="fin-breakdowns">
        <Breakdown title="Where money came from" empty="No money in for this period." rows={inBySource} total={totalIn} money={money} tone="in" />
        <Breakdown title="Where money went" empty="No expenses recorded for this period." rows={outByCat} total={totalOut} money={money} tone="out" />
        <Breakdown title="How clients paid" empty="No payments for this period." rows={byMethod} total={totalIn} money={money} tone="in" />
      </div>

      <div className="fin-ledger-head">
        <h2>Transactions {focus ? <span className="muted-sm">· {bucketLabel(view, focus.start)}</span> : <span className="muted-sm">· last {VIEWS[view].buckets} {view === 'day' ? 'days' : `${view}s`}</span>}</h2>
        <Chips
          label="Direction"
          value={flow}
          onChange={setFlow}
          options={[
            { value: 'all', label: 'All', count: inRange.length },
            { value: 'in', label: 'Money in', count: inRange.filter((r) => r.flow === 'in').length },
            { value: 'out', label: 'Money out', count: inRange.filter((r) => r.flow === 'out').length },
          ]}
        />
      </div>
      <ListTools q={q} setQ={setQ} shown={rows.length} total={inRange.length} placeholder="Search description, client, supplier, reference…" onExport={() => downloadCsv(`finance-${currency}`, csvColumns, rows)} />

      {rows.length === 0 ? (
        <EmptyPanel
          icon="invoice"
          title="No transactions here"
          text="Paid invoices appear automatically. Record expenses and other income with the buttons above."
          action={
            canEdit ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => startEntry('expense')}>
                Record an expense
              </button>
            ) : null
          }
        />
      ) : (
        <div className="portal-card table-card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Description</th>
                  <th>Category</th>
                  <th>Method</th>
                  <th className="num">Amount</th>
                  <th className="col-actions" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="nowrap">{formatDate(isoDay(r.date))}</td>
                    <td>
                      {r.entry && canEdit ? (
                        <button type="button" className="cell-link" onClick={() => editEntry(r.entry)}>
                          {r.description}
                        </button>
                      ) : (
                        <strong>{r.description}</strong>
                      )}
                      {r.party ? <div className="muted-sm clamp-1">{r.party}</div> : null}
                    </td>
                    <td>
                      <Tag tone={r.flow === 'in' ? 'good' : 'muted'}>{r.category}</Tag>
                    </td>
                    <td>
                      {r.method || <span className="muted-sm">Not recorded</span>}
                      {r.reference ? <div className="muted-sm">{r.reference}</div> : null}
                    </td>
                    <td className={`num fin-amt ${r.flow === 'in' ? 'is-in' : 'is-out'}`}>
                      {r.flow === 'in' ? '+' : '−'}
                      {money(r.amount)}
                    </td>
                    <td className="col-actions">
                      <RowMenu
                        items={
                          r.invoice
                            ? [
                                { label: 'Open invoice', icon: 'invoice', href: `/portal/invoices/${r.invoice.id}`, external: true },
                                { label: 'Open receipt', icon: 'file', href: `/portal/receipts/${r.invoice.id}`, external: true },
                              ]
                            : [
                                { label: 'Edit', icon: 'edit', onClick: () => editEntry(r.entry), hidden: !canEdit },
                                { label: 'Duplicate', icon: 'copy', onClick: () => setEditor({ form: { ...blankEntry(r.entry.kind), ...pick(r.entry), entry_date: isoDay(new Date()), amount: String(r.entry.amount) } }), hidden: !canEdit },
                                'divider',
                                { label: 'Delete', icon: 'trash', danger: true, onClick: () => deleteEntry(r.entry), hidden: !canEdit },
                              ]
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Drawer
        open={Boolean(editor)}
        title={editor?.id ? 'Edit entry' : editor?.form.kind === 'income' ? 'Record income' : 'Record an expense'}
        subtitle={editor?.form.kind === 'income' ? 'Money received that is not an invoice payment. Invoice payments are counted automatically.' : 'Money paid out by the company.'}
        onClose={() => setEditor(null)}
        footer={
          editor ? (
            <>
              {editor.id ? (
                <button type="button" className="btn btn-ghost btn-sm text-bad" onClick={() => deleteEntry(editor.form)}>
                  Delete
                </button>
              ) : (
                <span />
              )}
              <div className="btn-row">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditor(null)}>
                  Cancel
                </button>
                <button type="submit" form="finance-form" className="btn btn-primary btn-sm" disabled={saving}>
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </>
          ) : null
        }
      >
        {editor ? (
          <form id="finance-form" className="drawer-form" onSubmit={saveEntry}>
            <div className="settings-fields drawer-fields">
              <div className="span-2 fin-kind" role="radiogroup" aria-label="Type">
                {['expense', 'income'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={editor.form.kind === k}
                    className={editor.form.kind === k ? 'is-active' : ''}
                    onClick={() => setEditor((ed) => ({ ...ed, form: { ...ed.form, kind: k, category: k === 'income' ? 'other' : 'hosting' } }))}
                  >
                    {k === 'expense' ? 'Money out (expense)' : 'Money in (income)'}
                  </button>
                ))}
              </div>
              <label className="span-2">
                Description *
                <input value={editor.form.description} onChange={(e) => setField('description', e.target.value)} maxLength={300} placeholder={editor.form.kind === 'income' ? 'For example: Investor deposit' : 'For example: Hetzner server, December'} required />
              </label>
              <label>
                Amount *
                <input type="number" min="0.01" step="0.01" inputMode="decimal" value={editor.form.amount} onChange={(e) => setField('amount', e.target.value)} required />
              </label>
              <label>
                Currency
                <select value={editor.form.currency} onChange={(e) => setField('currency', e.target.value)}>
                  {[...new Set([...CURRENCIES, editor.form.currency])].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Date *
                <input type="date" value={editor.form.entry_date} onChange={(e) => setField('entry_date', e.target.value)} required />
              </label>
              <label>
                Category
                <select value={editor.form.category} onChange={(e) => setField('category', e.target.value)}>
                  {Object.entries(editor.form.kind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {editor.form.kind === 'income' ? 'Received from' : 'Paid to'}
                <input value={editor.form.counterparty} onChange={(e) => setField('counterparty', e.target.value)} maxLength={200} placeholder={editor.form.kind === 'income' ? 'Person or company' : 'Supplier or person'} />
              </label>
              <label>
                Client (optional)
                <select value={editor.form.client_id} onChange={(e) => setField('client_id', e.target.value)}>
                  <option value="">None</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.company_name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Payment method
                <select value={editor.form.payment_method} onChange={(e) => setField('payment_method', e.target.value)}>
                  <option value="">Not recorded</option>
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Reference
                <input value={editor.form.reference} onChange={(e) => setField('reference', e.target.value)} maxLength={120} placeholder="M-Pesa code, bank ref, receipt no." />
              </label>
              <label className="span-2">
                Notes
                <textarea rows={3} value={editor.form.notes} onChange={(e) => setField('notes', e.target.value)} maxLength={2000} />
              </label>
            </div>
          </form>
        ) : null}
      </Drawer>
    </div>
  )
}

function pick(e) {
  const { kind, currency, category, description, counterparty, payment_method, reference, client_id, notes } = e
  return Object.fromEntries(Object.entries({ kind, currency, category, description, counterparty, payment_method, reference, client_id, notes }).map(([k, v]) => [k, v ?? '']))
}

function groupSum(list, key) {
  const m = new Map()
  for (const r of list) m.set(key(r), (m.get(key(r)) || 0) + r.amount)
  return [...m.entries()].map(([label, total]) => ({ label, total })).sort((a, b) => b.total - a.total)
}

function niceStep(raw) {
  if (raw <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(raw))
  const n = raw / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
}

/** Bar with 4px rounded top, square at the baseline. */
function bar(x, yTop, w, h, cls) {
  if (h <= 0.5) return null
  const r = Math.min(4, w / 2, h)
  const yb = yTop + h
  return <path className={cls} d={`M${x},${yb} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + w - r} Q${x + w},${yTop} ${x + w},${yTop + r} V${yb} Z`} />
}

function Breakdown({ title, rows, total, money, empty, tone }) {
  const shown = rows.slice(0, 6)
  const rest = rows.slice(6).reduce((s, r) => s + r.total, 0)
  if (rest) shown.push({ label: 'Everything else', total: rest })
  return (
    <section className="portal-card fin-break">
      <h2>{title}</h2>
      {shown.length === 0 ? (
        <p className="muted-sm">{empty}</p>
      ) : (
        <ul>
          {shown.map((r) => (
            <li key={r.label}>
              <div className="fin-break-row">
                <span className="clamp-1">{r.label}</span>
                <strong>{money(r.total)}</strong>
              </div>
              <div className="fin-meter" aria-hidden="true">
                <i className={`fin-meter-${tone}`} style={{ width: `${total ? Math.max(2, (r.total / total) * 100) : 0}%` }} />
              </div>
              <small>{total ? `${Math.round((r.total / total) * 100)}%` : ''}</small>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default FinanceTab
