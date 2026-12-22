import { useMemo, useState } from 'react'
import Icon from '../../components/Icon'
import { useAuth } from '../../context/auth-context'
import { GRACE_PERIOD_DAYS, computeClientStatus, formatDate, formatDateTime, formatMoney, isInvoiceOverdue } from '../../lib/billing'
import { PROJECT_STATUS_LABELS } from '../../lib/projects'

// Admin home: what needs doing today, money in and out, and recent activity.
// Money is never added across currencies: every figure is for the selected one.

const DAY = 86400000
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const monthLabel = (key) =>
  new Date(`${key}-01T00:00:00`).toLocaleDateString('en-US', {
    month: 'short',
  })

function compactMoney(amount, currency) {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      notation: amount >= 10000 ? 'compact' : 'standard',
      maximumFractionDigits: amount >= 10000 ? 1 : 0,
    }).format(amount)
  } catch {
    return `${currency} ${Math.round(amount)}`
  }
}

function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`
  return formatDate(iso)
}

const TABLE_NAMES = {
  clients: 'client',
  invoices: 'invoice',
  quotes: 'quote',
  profiles: 'account',
  case_studies: 'case study',
  tickets: 'ticket',
  team_members: 'team profile',
  documents: 'document',
}
const invLabel = (i) => i.invoice_number || `#${i.id.slice(0, 8)}`
const ACTIONS = { INSERT: 'created', UPDATE: 'updated', DELETE: 'deleted' }

function activityText(a) {
  const what = TABLE_NAMES[a.table_name] || a.table_name
  const data = a.new_data || a.old_data || {}
  const name = data.company_name || data.invoice_number || data.quote_number || data.name || data.title || data.subject || data.email || ''
  return { what, verb: ACTIONS[a.action] || a.action.toLowerCase(), name }
}

/** Single-series column chart: collected per month. Values on caps, hover tooltip, table view. */
function CollectedChart({ months, currency }) {
  const [hover, setHover] = useState(null)
  const [asTable, setAsTable] = useState(false)
  const max = Math.max(...months.map((m) => m.value), 1)
  const step = Math.max(1, niceStep(max))
  const empty = months.every((m) => m.value === 0)
  const top = Math.ceil(max / step) * step
  const ticks = [0, 1, 2, 3, 4].map((i) => (top / 4) * i)

  return (
    <div className="viz">
      <div className="viz-head">
        <div>
          <h3>Payments received</h3>
          <p>Paid invoices by month paid, last 6 months, {currency}</p>
        </div>
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
          {asTable ? 'Show chart' : 'Show table'}
        </button>
      </div>
      {empty && !asTable ? (
        <div className="viz-empty">
          <p>No paid invoices in {currency} in the last 6 months.</p>
          <span>Payments appear here when you mark invoices as paid.</span>
        </div>
      ) : asTable ? (
        <table className="data-table viz-table">
          <thead>
            <tr>
              <th>Month</th>
              <th>Received</th>
              <th>Invoices paid</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.key}>
                <td>{new Date(`${m.key}-01T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</td>
                <td>{formatMoney(m.value, currency)}</td>
                <td>{m.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="viz-plot" onPointerLeave={() => setHover(null)}>
          <div className="viz-grid" aria-hidden="true">
            {ticks
              .slice()
              .reverse()
              .map((t) => (
                <div key={t} className="viz-gridline">
                  <span>{compactMoney(t, currency)}</span>
                </div>
              ))}
          </div>
          <div className="viz-cols" role="list" aria-label={`Payments received per month in ${currency}`}>
            {months.map((m, i) => (
              <button
                key={m.key}
                type="button"
                role="listitem"
                className={`viz-col ${hover === i ? 'is-hover' : ''}`}
                onPointerEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                aria-label={`${monthLabel(m.key)}: ${formatMoney(m.value, currency)} from ${m.count} invoice${m.count === 1 ? '' : 's'}`}
              >
                <span className="viz-bar-wrap">
                  {m.value > 0 ? <span className="viz-value">{compactMoney(m.value, currency)}</span> : null}
                  <span className="viz-bar" style={{ height: `${(m.value / top) * 100}%` }} />
                </span>
                <span className="viz-x">{monthLabel(m.key)}</span>
                {hover === i ? (
                  <span className="viz-tip" role="tooltip">
                    <strong>{formatMoney(m.value, currency)}</strong>
                    <span>
                      {monthLabel(m.key)} · {m.count} paid
                    </span>
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function niceStep(max) {
  const raw = max / 4
  const pow = 10 ** Math.floor(Math.log10(raw || 1))
  const n = raw / pow
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow
}

function Kpi({ label, value, sub, tone, icon, onClick }) {
  return (
    <button type="button" className={`kpi ${tone ? `kpi-${tone}` : ''}`} onClick={onClick}>
      <span className="kpi-top">
        <span className="kpi-label">{label}</span>
        <span className="kpi-icon">
          <Icon type={icon} />
        </span>
      </span>
      <strong className="kpi-value">{value}</strong>
      {sub ? <span className="kpi-sub">{sub}</span> : null}
    </button>
  )
}

function OverviewTab({ clients, invoices, projects, quotes, leads, tickets, activity, monitors = [], sourcing = [], onGoToTab }) {
  const { profile } = useAuth()

  const currencies = useMemo(() => {
    const counts = {}
    for (const i of invoices) counts[i.currency || 'USD'] = (counts[i.currency || 'USD'] || 0) + 1
    const list = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([c]) => c)
    return list.length ? list : ['USD']
  }, [invoices])
  const [picked, setPicked] = useState(null)
  const currency = picked && currencies.includes(picked) ? picked : currencies[0]

  const now = new Date()
  const thisMonth = monthKey(now)
  const lastMonth = monthKey(new Date(now.getFullYear(), now.getMonth() - 1, 1))
  const inCur = invoices.filter((i) => (i.currency || 'USD') === currency)

  const months = useMemo(() => {
    const keys = Array.from({ length: 6 }, (_, k) => monthKey(new Date(now.getFullYear(), now.getMonth() - 5 + k, 1)))
    return keys.map((key) => {
      const paid = inCur.filter((i) => i.status === 'paid' && i.paid_at && monthKey(new Date(i.paid_at)) === key)
      return {
        key,
        value: paid.reduce((s, i) => s + (Number(i.amount) || 0), 0),
        count: paid.length,
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoices, currency])

  const collectedThis = months.find((m) => m.key === thisMonth)?.value || 0
  const collectedLast = months.find((m) => m.key === lastMonth)?.value || 0
  const delta = collectedLast ? Math.round(((collectedThis - collectedLast) / collectedLast) * 100) : null
  const unpaid = inCur.filter((i) => i.status === 'unpaid')
  const outstanding = unpaid.reduce((s, i) => s + (Number(i.amount) || 0), 0)
  const overdue = unpaid.filter(isInvoiceOverdue)
  const overdueTotal = overdue.reduce((s, i) => s + (Number(i.amount) || 0), 0)
  const dueSoon = unpaid.filter((i) => {
    const d = new Date(`${i.due_date}T00:00:00`).getTime() - Date.now()
    return d >= -DAY && d <= 7 * DAY
  })

  const statuses = clients.map((c) => ({
    client: c,
    ...computeClientStatus(c, invoices),
  }))
  const suspended = statuses.filter((s) => s.isSuspended).length
  const awaitingReply = tickets.filter((t) => t.status === 'open')
  const openTickets = tickets.filter((t) => ['open', 'in_progress', 'waiting_client'].includes(t.status))
  const newLeads = leads.filter((l) => l.status === 'new')
  const leads30 = leads.filter((l) => Date.now() - new Date(l.created_at).getTime() < 30 * DAY)
  const activeProjects = projects.filter((p) => !['live', 'on_hold'].includes(p.status))
  const openQuotes = quotes.filter((q) => q.status === 'sent')
  const expiringQuotes = openQuotes.filter((q) => q.valid_until && new Date(`${q.valid_until}T23:59:59`).getTime() - Date.now() < 7 * DAY)
  const clientName = (id) => clients.find((c) => c.id === id)?.company_name || 'Unknown client'

  const failing = monitors.filter((m) => m.enabled !== false && (m.last_status === 'down' || m.last_status === 'degraded'))
  const newSourcing = sourcing.filter((r) => r.status === 'new')
  const attention = [
    ...failing.map((m) => ({
      key: `m-${m.id}`,
      tone: m.last_status === 'down' ? 'alert' : 'warn',
      icon: 'pulse',
      title: `${m.last_status === 'down' ? 'Down' : 'Degraded'}: ${m.name}`,
      meta: `${m.last_error || 'Health check failing'} · since ${timeAgo(m.status_since || m.last_checked_at)}`,
      tab: 'health',
      q: m.service || '',
    })),
    ...overdue.map((i) => ({
      key: `inv-${i.id}`,
      tone: 'alert',
      icon: 'invoice',
      title: `Overdue invoice ${invLabel(i)} · ${clientName(i.client_id)}`,
      meta: `${formatMoney(i.amount, i.currency)} · due ${formatDate(i.due_date)}`,
      tab: 'invoices',
      q: i.invoice_number || i.id.slice(0, 8),
    })),
    ...awaitingReply.map((t) => ({
      key: `t-${t.id}`,
      tone: t.priority === 'urgent' || t.priority === 'high' ? 'alert' : 'warn',
      icon: 'support',
      title: `Reply needed: ${t.subject}`,
      meta: `${t.clients?.company_name || 'Client'} · ${t.priority} priority · ${timeAgo(t.last_message_at)}`,
      tab: 'support',
      q: t.subject,
    })),
    ...newLeads.slice(0, 5).map((l) => ({
      key: `l-${l.id}`,
      tone: 'info',
      icon: 'mail',
      title: `New enquiry from ${l.name}${l.company ? `, ${l.company}` : ''}`,
      meta: `${l.topic || 'General'} · ${timeAgo(l.created_at)}`,
      tab: 'leads',
      q: l.email,
    })),
    ...expiringQuotes.map((q) => ({
      key: `q-${q.id}`,
      tone: 'warn',
      icon: 'tag',
      title: `Quote expiring: ${q.quote_number || 'quote'} · ${q.prospect_company || clientName(q.client_id)}`,
      meta: `valid until ${formatDate(q.valid_until)}`,
      tab: 'quotes',
      q: q.quote_number || '',
    })),
    ...newSourcing.slice(0, 5).map((r) => ({
      key: `s-${r.id}`,
      tone: 'info',
      icon: 'cpu',
      title: `Hardware request from ${r.company || r.name}`,
      meta: `${String(r.items).slice(0, 70)} · ${timeAgo(r.created_at)}`,
      tab: 'hardware',
      q: r.email,
    })),
  ]

  const pipeline = Object.entries(PROJECT_STATUS_LABELS).map(([status, label]) => ({
    status,
    label,
    count: projects.filter((p) => p.status === status).length,
  }))
  const pipelineMax = Math.max(...pipeline.map((p) => p.count), 1)
  const recentInvoices = [...invoices].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 6)
  const isEmpty = !clients.length && !invoices.length && !leads.length

  const hour = now.getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const firstName = (profile?.full_name || '').split(' ')[0]

  return (
    <div className="overview">
      <div className="overview-hello">
        <div>
          <h1>
            {greeting}
            {firstName ? `, ${firstName}` : ''}
          </h1>
          <p>
            {now.toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            })}{' '}
            · {attention.length ? `${attention.length} item${attention.length === 1 ? '' : 's'} need your attention` : 'Nothing needs your attention right now'}
          </p>
        </div>
        {currencies.length > 1 ? (
          <div className="segmented" role="group" aria-label="Currency">
            {currencies.map((c) => (
              <button key={c} type="button" className={c === currency ? 'is-active' : ''} onClick={() => setPicked(c)} aria-pressed={c === currency}>
                {c}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {isEmpty ? (
        <div className="portal-card setup-card">
          <div>
            <h3>Set up your workspace</h3>
            <p>Your portal database is empty. Bring your existing records across or start adding them here.</p>
          </div>
          <ol className="setup-steps">
            <li>
              <span className="setup-num">1</span>
              <div>
                <strong>Copy existing data from Supabase</strong>
                <p>
                  Run <code>npm run migrate:mongo</code> on your computer. It reads Supabase only and keeps anything already here.
                </p>
              </div>
            </li>
            <li>
              <span className="setup-num">2</span>
              <div>
                <strong>Or add your first client</strong>
                <p>Clients hold projects, invoices, quotes, documents and support tickets.</p>
              </div>
              <button className="btn btn-primary btn-sm" type="button" onClick={() => onGoToTab('clients', { new: '1' })}>
                Add client
              </button>
            </li>
            <li>
              <span className="setup-num">3</span>
              <div>
                <strong>Complete your public profile</strong>
                <p>Add your portrait and bio for the About page.</p>
              </div>
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => onGoToTab('team')}>
                Leadership team
              </button>
            </li>
          </ol>
        </div>
      ) : null}

      <div className="kpi-grid">
        <Kpi
          label="Received this month"
          icon="activity"
          value={formatMoney(collectedThis, currency)}
          sub={delta === null ? `${formatMoney(collectedLast, currency)} last month` : `${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}% vs last month`}
          onClick={() => onGoToTab('invoices')}
        />
        <Kpi
          label="Outstanding"
          icon="invoice"
          value={formatMoney(outstanding, currency)}
          sub={`${unpaid.length} unpaid · ${dueSoon.length} due within 7 days`}
          onClick={() => onGoToTab('invoices')}
        />
        <Kpi
          label="Overdue"
          icon="alert"
          tone={overdue.length ? 'alert' : undefined}
          value={formatMoney(overdueTotal, currency)}
          sub={`${overdue.length} invoice${overdue.length === 1 ? '' : 's'} past ${GRACE_PERIOD_DAYS}-day grace`}
          onClick={() => onGoToTab('invoices')}
        />
        <Kpi
          label="Clients"
          icon="building"
          value={clients.length}
          sub={`${clients.length - suspended} active · ${suspended} suspended`}
          tone={suspended ? 'warn' : undefined}
          onClick={() => onGoToTab('clients')}
        />
        <Kpi
          label="Open tickets"
          icon="support"
          value={openTickets.length}
          sub={`${awaitingReply.length} awaiting our reply`}
          tone={awaitingReply.length ? 'warn' : undefined}
          onClick={() => onGoToTab('support')}
        />
        <Kpi label="New enquiries" icon="mail" value={newLeads.length} sub={`${leads30.length} in the last 30 days`} onClick={() => onGoToTab('leads')} />
        <Kpi
          label="Projects in progress"
          icon="folder"
          value={activeProjects.length}
          sub={`${projects.filter((p) => p.status === 'live').length} live`}
          onClick={() => onGoToTab('projects')}
        />
        <Kpi
          label="Open quotes"
          icon="tag"
          value={openQuotes.length}
          sub={`${expiringQuotes.length} expiring within 7 days`}
          tone={expiringQuotes.length ? 'warn' : undefined}
          onClick={() => onGoToTab('quotes')}
        />
      </div>

      <div className="overview-grid">
        <div className="portal-card">
          <CollectedChart months={months} currency={currency} />
        </div>

        <div className="portal-card">
          <div className="card-head">
            <h3>Needs attention</h3>
            <span className="count-pill">{attention.length}</span>
          </div>
          {attention.length === 0 ? (
            <div className="empty-calm">
              <Icon type="check" />
              <p>All clear. No overdue invoices, unanswered tickets or new enquiries.</p>
            </div>
          ) : (
            <ul className="attention-list">
              {attention.slice(0, 8).map((a) => (
                <li key={a.key}>
                  <button type="button" onClick={() => onGoToTab(a.tab, a.q ? { q: a.q } : undefined)}>
                    <span className={`attention-icon tone-${a.tone}`}>
                      <Icon type={a.icon} />
                    </span>
                    <span className="attention-text">
                      <strong>{a.title}</strong>
                      <span>{a.meta}</span>
                    </span>
                    <Icon type="arrow-right" />
                  </button>
                </li>
              ))}
              {attention.length > 8 ? <li className="attention-more">+ {attention.length - 8} more</li> : null}
            </ul>
          )}
        </div>
      </div>

      <div className="overview-grid">
        <div className="portal-card">
          <div className="card-head">
            <h3>Recent invoices</h3>
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => onGoToTab('invoices')}>
              View all
            </button>
          </div>
          {recentInvoices.length === 0 ? (
            <p className="empty-state">No invoices yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table data-table-compact">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Client</th>
                    <th className="num">Amount</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentInvoices.map((i) => {
                    const status = isInvoiceOverdue(i) ? 'overdue' : i.status
                    return (
                      <tr key={i.id}>
                        <td>
                          <a href={`/portal/invoices/${i.id}`}>{invLabel(i)}</a>
                        </td>
                        <td>{clientName(i.client_id)}</td>
                        <td className="num">{formatMoney(i.amount, i.currency)}</td>
                        <td>
                          <span className={`badge badge-${status === 'overdue' ? 'suspended' : status}`}>{status}</span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="overview-stack">
          <div className="portal-card">
            <div className="card-head">
              <h3>Project pipeline</h3>
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => onGoToTab('projects')}>
                View all
              </button>
            </div>
            <ul className="pipeline">
              {pipeline.map((p) => (
                <li key={p.status}>
                  <span className="pipeline-label">{p.label}</span>
                  <span className="pipeline-track" aria-hidden="true">
                    <span className="pipeline-fill" style={{ width: `${(p.count / pipelineMax) * 100}%` }} />
                  </span>
                  <span className="pipeline-count">{p.count}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="portal-card">
            <div className="card-head">
              <h3>Recent activity</h3>
              <button className="btn btn-ghost btn-sm" type="button" onClick={() => onGoToTab('audit')}>
                Audit log
              </button>
            </div>
            {activity.length === 0 ? (
              <p className="empty-state">Changes made by administrators appear here.</p>
            ) : (
              <ul className="activity">
                {activity.slice(0, 8).map((a) => {
                  const t = activityText(a)
                  return (
                    <li key={a.id}>
                      <span className={`activity-dot act-${(a.action || '').toLowerCase()}`} aria-hidden="true" />
                      <div>
                        <p>
                          <strong>{a.actor_email || 'System'}</strong> {t.verb} {t.what}
                          {t.name ? <> “{t.name}”</> : null}
                        </p>
                        <time dateTime={a.occurred_at} title={formatDateTime(a.occurred_at)}>
                          {timeAgo(a.occurred_at)}
                        </time>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default OverviewTab
