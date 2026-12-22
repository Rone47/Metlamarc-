import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import PortalHeader from '../components/PortalHeader'
import Icon from '../components/Icon'
import { useAuth } from '../context/auth-context'
import { api } from '../lib/apiClient'
import { computeClientStatus, daysPastDue, formatDate, formatMoney, isInvoiceOverdue } from '../lib/billing'
import { useCompanyProfile } from '../lib/companyProfile'
import { PROJECT_STATUS_LABELS } from '../lib/projects'
import { QUOTE_STATUS_LABELS, isQuoteExpired } from '../lib/pricing'
import ClientSupport from './ClientSupport'
import { ClientDocuments } from '../components/Documents'
import { SecuritySettings } from '../components/Mfa'
import './portal.css'
import './client-portal.css'

// The client's own portal: account standing, projects, billing, quotes,
// documents, support and sign-in security.

const STAGES = ['planning', 'in_development', 'integrations', 'live']
const STAGE_SHORT = { planning: 'Planning', in_development: 'Building', integrations: 'Testing', live: 'Live' }

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

function sumByCurrency(list, pick = (i) => i.amount) {
  const by = {}
  for (const i of list) by[i.currency || 'USD'] = (by[i.currency || 'USD'] || 0) + (Number(pick(i)) || 0)
  const e = Object.entries(by)
  return e.length ? e.map(([c, v]) => formatMoney(v, c)).join(' · ') : null
}

function CopyValue({ value }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="cp-copy"
      onClick={() =>
        navigator.clipboard?.writeText(value).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        })
      }
    >
      <span>{value}</span>
      <Icon type={copied ? 'check' : 'copy'} />
    </button>
  )
}

function ProjectProgress({ status }) {
  if (status === 'on_hold') return <span className="cp-tag cp-tag-warn">On hold</span>
  const at = Math.max(0, STAGES.indexOf(status))
  return (
    <ol className="cp-stepper" aria-label={`Stage: ${PROJECT_STATUS_LABELS[status] || status}`}>
      {STAGES.map((s, i) => (
        <li key={s} className={i < at ? 'is-done' : i === at ? 'is-current' : ''}>
          <span className="cp-step-dot">{i < at || (s === 'live' && status === 'live') ? <Icon type="check" /> : null}</span>
          <span className="cp-step-label">{STAGE_SHORT[s]}</span>
        </li>
      ))}
    </ol>
  )
}

function InvoiceStatus({ invoice }) {
  if (invoice.status === 'paid') return <span className="cp-tag cp-tag-good">Paid</span>
  if (invoice.status === 'void') return <span className="cp-tag">Void</span>
  if (isInvoiceOverdue(invoice) || daysPastDue(invoice.due_date) > 0) return <span className="cp-tag cp-tag-bad">Overdue</span>
  return <span className="cp-tag cp-tag-info">Due {formatDate(invoice.due_date)}</span>
}

function PayPanel({ billing, reference }) {
  if (!billing) return null
  const m = billing.methods
  const blocks = []
  if (m.mpesa.enabled && (m.mpesa.paybill || m.mpesa.till))
    blocks.push(
      <div key="mpesa" className="cp-pay-block">
        <strong>M-Pesa</strong>
        {m.mpesa.paybill ? (
          <dl>
            <div>
              <dt>Paybill</dt>
              <dd>
                <CopyValue value={m.mpesa.paybill} />
              </dd>
            </div>
            <div>
              <dt>Account</dt>
              <dd>
                <CopyValue value={m.mpesa.account_ref || reference || 'Your invoice number'} />
              </dd>
            </div>
          </dl>
        ) : null}
        {m.mpesa.till ? (
          <dl>
            <div>
              <dt>Till (Buy Goods)</dt>
              <dd>
                <CopyValue value={m.mpesa.till} />
              </dd>
            </div>
          </dl>
        ) : null}
      </div>,
    )
  if (m.bank.enabled && m.bank.account_number)
    blocks.push(
      <div key="bank" className="cp-pay-block">
        <strong>Bank transfer{m.bank.currency ? ` (${m.bank.currency})` : ''}</strong>
        <dl>
          {[
            ['Bank', m.bank.bank_name],
            ['Account name', m.bank.account_name],
            ['Account no.', m.bank.account_number],
            ['Branch', m.bank.branch],
            ['SWIFT', m.bank.swift],
          ]
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{k === 'Account no.' ? <CopyValue value={v} /> : v}</dd>
              </div>
            ))}
        </dl>
      </div>,
    )
  if (m.card.enabled && m.card.checkout_url)
    blocks.push(
      <div key="card" className="cp-pay-block">
        <strong>Card</strong>
        <a className="cp-btn cp-btn-primary" href={m.card.checkout_url} target="_blank" rel="noopener noreferrer">
          Pay by card
        </a>
      </div>,
    )
  if (m.paypal.enabled && m.paypal.link)
    blocks.push(
      <div key="paypal" className="cp-pay-block">
        <strong>PayPal</strong>
        <a className="cp-btn" href={m.paypal.link} target="_blank" rel="noopener noreferrer">
          Pay with PayPal
        </a>
      </div>,
    )
  if (!blocks.length) return <p className="cp-muted">Contact us for payment details.</p>
  return <div className="cp-pay">{blocks}</div>
}

function ClientPortal() {
  const { profile, user } = useAuth()
  const company = useCompanyProfile()
  const [client, setClient] = useState(null)
  const [projects, setProjects] = useState([])
  const [invoices, setInvoices] = useState([])
  const [quotes, setQuotes] = useState([])
  const [tickets, setTickets] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [tab, setTab] = useState('overview')
  const [billFilter, setBillFilter] = useState('open')

  useEffect(() => {
    if (!profile?.client_id) return
    let isMounted = true
    ;(async () => {
      const id = profile.client_id
      const [clientRes, projectsRes, invoicesRes, quotesRes, ticketsRes] = await Promise.all([
        api.from('clients').select('*').eq('id', id).single(),
        api.from('projects').select('*').eq('client_id', id).order('created_at', { ascending: false }),
        api.from('invoices').select('*').eq('client_id', id).order('due_date', { ascending: false }),
        api.from('quotes').select('*').eq('client_id', id).order('created_at', { ascending: false }),
        api.from('tickets').select('*').eq('client_id', id).order('created_at', { ascending: false }),
      ])
      if (!isMounted) return
      const firstError = clientRes.error || projectsRes.error || invoicesRes.error
      if (firstError) setError(firstError.message)
      else {
        setClient(clientRes.data)
        setProjects(projectsRes.data || [])
        setInvoices(invoicesRes.data || [])
        setQuotes(quotesRes.error ? [] : (quotesRes.data || []).filter((q) => q.status !== 'draft'))
        setTickets(ticketsRes.error ? [] : ticketsRes.data || [])
      }
      setLoading(false)
    })()
    return () => {
      isMounted = false
    }
  }, [profile?.client_id])

  const unpaid = useMemo(() => invoices.filter((i) => i.status === 'unpaid'), [invoices])
  const overdue = unpaid.filter((i) => isInvoiceOverdue(i) || daysPastDue(i.due_date) > 0)
  const nextDue = [...unpaid].sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))[0]
  const thisYear = String(new Date().getFullYear())
  const paidYear = invoices.filter((i) => i.status === 'paid' && String(i.paid_at || '').startsWith(thisYear))
  const activeProjects = projects.filter((p) => p.status !== 'live' && p.status !== 'on_hold')
  const liveProjects = projects.filter((p) => p.status === 'live')
  const openTickets = tickets.filter((t) => !['resolved', 'closed'].includes(t.status))
  const openQuotes = quotes.filter((q) => q.status === 'sent' && !isQuoteExpired(q))
  const status = client ? computeClientStatus(client, invoices) : null
  const firstName = (profile?.full_name || user?.email || '').split(/[\s@]/)[0]
  const contactPhone = company?.phones?.[0]
  const billing = company?.billing

  const tabs = [
    { id: 'overview', label: 'Overview', icon: 'dashboard' },
    { id: 'projects', label: 'Projects', icon: 'folder', count: projects.length },
    { id: 'billing', label: 'Billing', icon: 'invoice', count: unpaid.length, alert: overdue.length > 0 },
    { id: 'quotes', label: 'Quotes', icon: 'tag', count: openQuotes.length, hidden: !quotes.length },
    { id: 'documents', label: 'Documents', icon: 'file' },
    { id: 'support', label: 'Support', icon: 'support', count: openTickets.length },
    { id: 'security', label: 'Security', icon: 'lock' },
  ].filter((t) => !t.hidden)

  const billList = invoices.filter((i) => (billFilter === 'open' ? i.status === 'unpaid' : billFilter === 'paid' ? i.status === 'paid' : true))

  const invoiceRow = (inv) => (
    <li key={inv.id} className="cp-invoice">
      <div className="cp-invoice-main">
        <strong>{inv.invoice_number || inv.id.slice(0, 8).toUpperCase()}</strong>
        <span className="cp-muted">{inv.description || `Issued ${formatDate(inv.issue_date)}`}</span>
      </div>
      <InvoiceStatus invoice={inv} />
      <strong className="cp-invoice-amount">{formatMoney(inv.amount, inv.currency)}</strong>
      <div className="cp-invoice-actions">
        <Link className="cp-btn cp-btn-sm" to={`/invoices/${inv.id}`} target="_blank">
          View
        </Link>
        {inv.status === 'paid' && inv.receipt_number ? (
          <Link className="cp-btn cp-btn-sm" to={`/receipts/${inv.id}`} target="_blank">
            Receipt
          </Link>
        ) : null}
      </div>
    </li>
  )

  const projectCard = (p) => (
    <article key={p.id} className="cp-project">
      <div className="cp-project-head">
        <div>
          <strong>{p.title}</strong>
          <span className="cp-muted">{p.service_type || 'Project'}</span>
        </div>
        {p.status === 'live' ? <span className="cp-tag cp-tag-good">Live</span> : null}
      </div>
      <ProjectProgress status={p.status} />
      <div className="cp-project-foot">
        <span className="cp-muted">{p.delivered_date ? `Delivered ${formatDate(p.delivered_date)}` : p.start_date ? `Started ${formatDate(p.start_date)}` : ''}</span>
        <div className="cp-invoice-actions">
          {p.live_url ? (
            <a className="cp-btn cp-btn-sm" href={p.live_url} target="_blank" rel="noreferrer">
              Visit site <Icon type="external" />
            </a>
          ) : null}
          {!p.live_url && p.subdomain_url ? (
            <a className="cp-btn cp-btn-sm" href={p.subdomain_url} target="_blank" rel="noreferrer">
              Preview <Icon type="external" />
            </a>
          ) : null}
        </div>
      </div>
    </article>
  )

  const body = () => {
    if (tab === 'security') return <SecuritySettings isAdmin={false} />
    if (!profile?.client_id)
      return (
        <div className="cp-card cp-empty-card">
          <Icon type="building" />
          <h2>Your login is not linked to a company yet</h2>
          <p>This happens when you sign up with a different email from the one Metlamarc has on file. Contact us and we will link your account.</p>
          {company?.email ? (
            <a className="cp-btn cp-btn-primary" href={`mailto:${company.email}?subject=${encodeURIComponent('Please link my portal account')}`}>
              Email {company.email}
            </a>
          ) : null}
        </div>
      )
    if (tab === 'documents') return <ClientDocuments />
    if (tab === 'support') return <ClientSupport clientId={profile.client_id} />
    if (loading) return <div className="cp-skeleton" aria-label="Loading your account" />
    if (error) return <p className="form-error">{error}</p>

    if (tab === 'projects')
      return (
        <section className="cp-card">
          <div className="cp-card-head">
            <h2>Projects</h2>
            <span className="cp-muted">
              {liveProjects.length} live · {activeProjects.length} in progress
            </span>
          </div>
          {projects.length ? <div className="cp-projects">{projects.map(projectCard)}</div> : <p className="cp-muted">No projects yet.</p>}
        </section>
      )

    if (tab === 'billing')
      return (
        <div className="cp-split">
          <section className="cp-card">
            <div className="cp-card-head">
              <h2>Invoices</h2>
              <div className="cp-seg" role="tablist">
                {[
                  ['open', `Unpaid (${unpaid.length})`],
                  ['paid', 'Paid'],
                  ['all', 'All'],
                ].map(([v, l]) => (
                  <button key={v} type="button" role="tab" aria-selected={billFilter === v} className={billFilter === v ? 'is-active' : ''} onClick={() => setBillFilter(v)}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {billList.length ? <ul className="cp-invoices">{billList.map(invoiceRow)}</ul> : <p className="cp-muted">{billFilter === 'open' ? 'Nothing to pay. Thank you!' : 'No invoices here yet.'}</p>}
          </section>
          <aside className="cp-card">
            <h2>How to pay</h2>
            <p className="cp-muted">Use your invoice number as the reference. Payments are confirmed by our finance team and your receipt appears here.</p>
            <PayPanel billing={billing} reference={nextDue?.invoice_number} />
          </aside>
        </div>
      )

    if (tab === 'quotes')
      return (
        <section className="cp-card">
          <div className="cp-card-head">
            <h2>Quotes</h2>
            <button type="button" className="cp-btn cp-btn-sm" onClick={() => setTab('support')}>
              Ask about a quote
            </button>
          </div>
          <ul className="cp-invoices">
            {quotes.map((q) => {
              const expired = isQuoteExpired(q)
              return (
                <li key={q.id} className="cp-invoice">
                  <div className="cp-invoice-main">
                    <strong>{q.quote_number || q.id.slice(0, 8).toUpperCase()}</strong>
                    <span className="cp-muted">{q.valid_until ? `Valid until ${formatDate(q.valid_until)}` : `Issued ${formatDate(q.issue_date)}`}</span>
                  </div>
                  <span className={`cp-tag ${expired ? 'cp-tag-bad' : q.status === 'accepted' ? 'cp-tag-good' : 'cp-tag-info'}`}>{expired ? 'Expired' : QUOTE_STATUS_LABELS[q.status]}</span>
                  <span />
                  <div className="cp-invoice-actions">
                    <Link className="cp-btn cp-btn-sm" to={`/quotes/${q.id}`} target="_blank">
                      View
                    </Link>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )

    // overview
    return (
      <>
        {status?.isSuspended ? (
          <div className="cp-banner cp-banner-bad">
            <Icon type="alert" />
            <div>
              <strong>Your services are suspended</strong>
              <span>An invoice is past due. Settle the balance to restore service. Already paid? Contact us and we will confirm it.</span>
            </div>
            <button type="button" className="cp-btn cp-btn-primary" onClick={() => setTab('billing')}>
              Pay now
            </button>
          </div>
        ) : overdue.length ? (
          <div className="cp-banner cp-banner-warn">
            <Icon type="alert" />
            <div>
              <strong>
                {overdue.length} invoice{overdue.length === 1 ? ' is' : 's are'} past due
              </strong>
              <span>Please pay soon to avoid any interruption to your services.</span>
            </div>
            <button type="button" className="cp-btn" onClick={() => setTab('billing')}>
              View billing
            </button>
          </div>
        ) : null}

        <div className="cp-stats">
          <button type="button" className={`cp-stat ${unpaid.length ? 'is-due' : 'is-good'}`} onClick={() => setTab('billing')}>
            <span className="cp-stat-label">
              <Icon type="invoice" /> Balance due
            </span>
            <strong>{sumByCurrency(unpaid) || 'Nothing due'}</strong>
            <span className="cp-muted">{nextDue ? `Next due ${formatDate(nextDue.due_date)}` : 'You are all paid up'}</span>
          </button>
          <button type="button" className="cp-stat" onClick={() => setTab('projects')}>
            <span className="cp-stat-label">
              <Icon type="folder" /> Projects
            </span>
            <strong>{activeProjects.length} in progress</strong>
            <span className="cp-muted">{liveProjects.length} live</span>
          </button>
          <button type="button" className="cp-stat" onClick={() => setTab('support')}>
            <span className="cp-stat-label">
              <Icon type="support" /> Support
            </span>
            <strong>{openTickets.length ? `${openTickets.length} open` : 'No open requests'}</strong>
            <span className="cp-muted">{tickets.length} in total</span>
          </button>
          <div className="cp-stat">
            <span className="cp-stat-label">
              <Icon type="check" /> Paid this year
            </span>
            <strong>{sumByCurrency(paidYear, (i) => i.amount_paid ?? i.amount) || formatMoney(0, billing?.default_currency || 'KES')}</strong>
            <span className="cp-muted">
              {paidYear.length} payment{paidYear.length === 1 ? '' : 's'}
            </span>
          </div>
        </div>

        <div className="cp-split">
          <div className="cp-stack">
            <section className="cp-card">
              <div className="cp-card-head">
                <h2>Your projects</h2>
                {projects.length > 3 ? (
                  <button type="button" className="cp-link" onClick={() => setTab('projects')}>
                    See all {projects.length}
                  </button>
                ) : null}
              </div>
              {projects.length ? <div className="cp-projects">{projects.slice(0, 3).map(projectCard)}</div> : <p className="cp-muted">No projects yet. When we start work for you, progress shows here.</p>}
            </section>

            <section className="cp-card">
              <div className="cp-card-head">
                <h2>Recent invoices</h2>
                <button type="button" className="cp-link" onClick={() => setTab('billing')}>
                  All billing
                </button>
              </div>
              {invoices.length ? <ul className="cp-invoices">{invoices.slice(0, 4).map(invoiceRow)}</ul> : <p className="cp-muted">No invoices yet.</p>}
            </section>
          </div>

          <aside className="cp-stack">
            <section className="cp-card">
              <h2>Quick actions</h2>
              <div className="cp-actions">
                <button type="button" onClick={() => setTab('support')}>
                  <Icon type="support" />
                  <span>
                    <strong>Get help</strong>
                    <small>Open a support request</small>
                  </span>
                </button>
                <button type="button" onClick={() => setTab('billing')}>
                  <Icon type="invoice" />
                  <span>
                    <strong>Pay an invoice</strong>
                    <small>M-Pesa, bank or card</small>
                  </span>
                </button>
                <a href="/contact/?topic=new-project">
                  <Icon type="spark" />
                  <span>
                    <strong>Start a new project</strong>
                    <small>Tell us what you need</small>
                  </span>
                </a>
                <a href="/hardware/">
                  <Icon type="cpu" />
                  <span>
                    <strong>Order hardware</strong>
                    <small>Laptops, servers, networking</small>
                  </span>
                </a>
                <a href="/status/" target="_blank" rel="noreferrer">
                  <Icon type="pulse" />
                  <span>
                    <strong>Service status</strong>
                    <small>Live status of our platforms</small>
                  </span>
                </a>
                <button type="button" onClick={() => setTab('documents')}>
                  <Icon type="file" />
                  <span>
                    <strong>Documents</strong>
                    <small>Contracts and shared files</small>
                  </span>
                </button>
              </div>
            </section>

            <section className="cp-card cp-contact">
              <h2>Talk to us</h2>
              <p className="cp-muted">Our team is here to help with your projects, services and billing.</p>
              <div className="cp-contact-list">
                {company?.email ? (
                  <a href={`mailto:${company.email}`}>
                    <Icon type="mail" /> {company.email}
                  </a>
                ) : null}
                {contactPhone?.tel ? (
                  <a href={`tel:${contactPhone.tel}`}>
                    <Icon type="phone" /> {contactPhone.display}
                  </a>
                ) : null}
                {contactPhone?.whatsapp ? (
                  <a href={`https://wa.me/${contactPhone.whatsapp}`} target="_blank" rel="noreferrer">
                    <Icon type="whatsapp" /> WhatsApp
                  </a>
                ) : null}
              </div>
            </section>
          </aside>
        </div>
      </>
    )
  }

  return (
    <div className="portal-shell cp-shell">
      <PortalHeader tag="Client" />
      <main className="cp-main">
        <header className="cp-hero">
          <div>
            <p className="cp-eyebrow">{client?.company_name || 'Client portal'}</p>
            <h1>
              {greeting()}
              {firstName ? `, ${firstName}` : ''}
            </h1>
            <p className="cp-muted">Your projects, billing and support with Metlamarc Group, in one place.</p>
          </div>
          {status ? (
            <span className={`cp-standing ${status.isSuspended ? 'is-bad' : overdue.length ? 'is-warn' : 'is-good'}`}>
              <i aria-hidden="true" />
              {status.isSuspended ? 'Services suspended' : overdue.length ? 'Payment overdue' : 'Account in good standing'}
            </span>
          ) : null}
        </header>

        <nav className="cp-tabs" role="tablist" aria-label="Portal sections">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'is-active' : ''} onClick={() => setTab(t.id)}>
              <Icon type={t.icon} />
              {t.label}
              {t.count ? <span className={`cp-count ${t.alert ? 'is-alert' : ''}`}>{t.count}</span> : null}
            </button>
          ))}
        </nav>

        <div className="cp-body">{body()}</div>
      </main>
    </div>
  )
}

export default ClientPortal
