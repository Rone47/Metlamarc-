import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import PortalHeader from '../../components/PortalHeader'
import Icon from '../../components/Icon'
import { useAdminData } from './useAdminData'
import OverviewTab from './OverviewTab'
import ClientsTab from './ClientsTab'
import ProjectsTab from './ProjectsTab'
import InvoicesTab from './InvoicesTab'
import PricingTab from './PricingTab'
import LeadsTab from './LeadsTab'
import SupportTab from './SupportTab'
import CaseStudiesTab from './CaseStudiesTab'
import AuditLogTab from './AuditLogTab'
import AccountsTab from './AccountsTab'
import TeamTab from './TeamTab'
import MediaTab from './MediaTab'
import ServicesTab from './ServicesTab'
import HealthTab from './HealthTab'
import HardwareTab from './HardwareTab'
import SettingsTab from './SettingsTab'
import ContainersTab from './ContainersTab'
import FinanceTab from './FinanceTab'
import DomainOrdersTab from './DomainOrdersTab'
import LearnTab from './LearnTab'
import { useAuth } from '../../context/auth-context'
import { sectionLevel } from '@/lib/adminAccess'
import { Toaster } from '../../components/AdminUi'
import { AdminDocuments } from '../../components/Documents'
import { SecuritySettings } from '../../components/Mfa'
import { isInvoiceOverdue } from '../../lib/billing'
import '../portal.css'
import './admin-v2.css'

const t = (id, label, icon, desc) => ({ id, label, icon, desc })

const groups = [
  { label: 'Dashboard', tabs: [t('overview', 'Overview', 'gauge', 'Money, work and requests that need you today.')] },
  {
    label: 'Operations',
    tabs: [
      t('health', 'Service Health', 'pulse', 'Live uptime of websites, SOC Labs and servers, with CPU, memory and disk from the server agent.'),
      t('containers', 'Containers', 'box', 'Docker containers on your servers. Start, stop and restart them, link them to clients, and switch sites off automatically when invoices go unpaid.'),
      t('services', 'Services', 'stack', 'Every Metlamarc service: what the website shows, whether it is taking work, and its health.'),
    ],
  },
  {
    label: 'Sales',
    tabs: [
      t('leads', 'Leads', 'mail', 'Enquiries from the website contact form and domain requests. Qualify, contact and convert them.'),
      t('domains', 'Domain Orders', 'globe', 'Orders from the website domain cart: confirm, invoice, register and track expiry dates.'),
      t('quotes', 'Pricing & Quotes', 'tag', 'Quote anything, keep your price list, and set hosting, domain and hardware prices.'),
      t('hardware', 'Hardware & Sourcing', 'cpu', 'Hardware requests from clients and the website, suppliers and margins, and the public product catalog.'),
    ],
  },
  {
    label: 'Clients',
    tabs: [
      t('clients', 'Clients', 'building', 'Companies you work with, their contacts, status and balances.'),
      t('accounts', 'Accounts', 'users', 'Portal sign ins, roles, client links and two-step status.'),
      t('projects', 'Projects', 'folder', 'Delivery work per client, from planning to live.'),
    ],
  },
  {
    label: 'Billing',
    tabs: [
      t('invoices', 'Invoices', 'invoice', 'Issue invoices, record payments and follow up overdue balances. Payment methods are set in Settings.'),
      t('finance', 'Finance', 'activity', 'Cash in and out by day, week, month and year, money owed to us, expenses and every transaction.'),
    ],
  },
  {
    label: 'Service',
    tabs: [
      t('support', 'Support', 'support', 'Client tickets and replies. Tickets waiting on us are shown first.'),
      t('documents', 'Documents', 'file', 'Contracts, proposals and reports shared privately with clients.'),
    ],
  },
  {
    label: 'Website',
    tabs: [
      t('case-studies', 'Case Studies', 'briefcase', 'Client work. Private until the client approves and you publish it.'),
      t('team', 'Leadership Team', 'users', 'Profiles and portraits shown on the About page.'),
      t('media', 'Website Photos', 'image', 'Photos used across the public website.'),
      t('learn', 'Learning Hub', 'file', 'Guides, integration docs, checklists and templates on the public Learning Hub, with downloads.'),
    ],
  },
  {
    label: 'System',
    tabs: [
      t('settings', 'Settings', 'settings', 'Company details, website and maintenance mode, invoices and receipts, payment methods, and data.'),
      t('audit', 'Audit Log', 'stamp', 'Every change made by administrators, with before and after values.'),
      t('security', 'Security', 'lock', 'Your password, two-step verification and signed-in devices.'),
    ],
  },
]
const allTabs = groups.flatMap((g) => g.tabs.map((t) => ({ ...t, group: g.label })))
// Always available to every administrator.
const OPEN_TABS = new Set(['overview', 'security'])

const newActions = [
  { tab: 'clients', label: 'Client', icon: 'building' },
  { tab: 'invoices', label: 'Invoice', icon: 'invoice' },
  { tab: 'quotes', label: 'Quote', icon: 'tag' },
  { tab: 'projects', label: 'Project', icon: 'folder' },
  { tab: 'hardware', label: 'Sourcing request', icon: 'cpu' },
  { tab: 'leads', label: 'Lead', icon: 'mail' },
]

function useClickOutside(ref, open, close) {
  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) close()
    }
    const onKey = (e) => e.key === 'Escape' && close()
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [ref, open, close])
}

/** Ctrl/Cmd+K palette: jump to any page or search a record across clients, invoices, quotes, projects and leads. */
function CommandPalette({ onClose, onGo, data, tabs, actions }) {
  const [q, setQ] = useState('')
  const [index, setIndex] = useState(0)

  const results = useMemo(() => {
    const term = q.trim().toLowerCase()
    const has = (...v) => v.some((x) => x && String(x).toLowerCase().includes(term))
    const pages = tabs
      .filter((t) => !term || has(t.label, t.group, t.desc))
      .map((t) => ({
        key: `p-${t.id}`,
        kind: 'Go to',
        icon: t.icon,
        title: t.label,
        sub: t.group,
        run: () => onGo(t.id),
      }))
    if (!term)
      return [
        ...actions.map((a) => ({
          key: `n-${a.tab}`,
          kind: 'Create',
          icon: 'plus',
          title: `New ${a.label.toLowerCase()}`,
          sub: 'Quick action',
          run: () => onGo(a.tab, { new: '1' }),
        })),
        ...pages,
      ]
    const clientName = (id) => data.clients.find((c) => c.id === id)?.company_name || ''
    const records = [
      ...data.clients
        .filter((c) => has(c.company_name, c.contact_name, c.email))
        .map((c) => ({
          key: `c-${c.id}`,
          kind: 'Client',
          icon: 'building',
          title: c.company_name,
          sub: c.email || c.contact_name,
          run: () => onGo('clients', { q: c.company_name }),
        })),
      ...data.invoices
        .filter((i) => has(i.invoice_number, i.id, i.description, clientName(i.client_id)))
        .map((i) => ({
          key: `i-${i.id}`,
          kind: 'Invoice',
          icon: 'invoice',
          title: i.invoice_number || `Invoice ${i.id.slice(0, 8)}`,
          sub: [clientName(i.client_id), i.status].filter(Boolean).join(' · '),
          run: () =>
            onGo('invoices', {
              q: i.invoice_number || clientName(i.client_id),
            }),
        })),
      ...data.quotes
        .filter((x) => has(x.quote_number, x.title, x.prospect_company, x.prospect_name, clientName(x.client_id)))
        .map((x) => ({
          key: `q-${x.id}`,
          kind: 'Quote',
          icon: 'tag',
          title: x.quote_number || x.title || `Quote ${x.id.slice(0, 8)}`,
          sub: clientName(x.client_id) || x.prospect_company,
          run: () => onGo('quotes', { q: x.quote_number || x.title || '' }),
        })),
      ...data.projects
        .filter((p) => has(p.title, clientName(p.client_id)))
        .map((p) => ({
          key: `pr-${p.id}`,
          kind: 'Project',
          icon: 'folder',
          title: p.title,
          sub: clientName(p.client_id),
          run: () => onGo('projects', { q: p.title }),
        })),
      ...data.leads
        .filter((l) => has(l.name, l.email, l.company))
        .map((l) => ({
          key: `l-${l.id}`,
          kind: 'Lead',
          icon: 'mail',
          title: l.name,
          sub: l.company || l.email,
          run: () => onGo('leads', { q: l.email }),
        })),
    ]
    return [...pages, ...records].slice(0, 40)
  }, [q, data, onGo, tabs, actions])

  const choose = (r) => {
    r.run()
    onClose()
  }
  const onKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setIndex((i) => Math.min(i + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setIndex((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter' && results[index]) {
      e.preventDefault()
      choose(results[index])
    } else if (e.key === 'Escape') onClose()
  }

  return (
    <div className="cmdk-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Search the admin">
        <div className="cmdk-input">
          <Icon type="search" />
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setIndex(0)
            }}
            onKeyDown={onKey}
            placeholder="Search clients, invoices, quotes, projects, leads or pages…"
            aria-label="Search"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-list"
            aria-activedescendant={results[index] ? `cmdk-${results[index].key}` : undefined}
          />
          <kbd>Esc</kbd>
        </div>
        <ul className="cmdk-list" id="cmdk-list" role="listbox">
          {results.length === 0 ? <li className="cmdk-empty">No matches for “{q}”.</li> : null}
          {results.map((r, i) => (
            <li
              key={r.key}
              id={`cmdk-${r.key}`}
              role="option"
              aria-selected={i === index}
              className={i === index ? 'is-active' : ''}
              onPointerMove={() => setIndex(i)}
              onClick={() => choose(r)}
            >
              <span className="cmdk-icon">
                <Icon type={r.icon} />
              </span>
              <span className="cmdk-text">
                <strong>{r.title}</strong>
                {r.sub ? <span>{r.sub}</span> : null}
              </span>
              <span className="cmdk-kind">{r.kind}</span>
            </li>
          ))}
        </ul>
        <div className="cmdk-foot">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> to move
          </span>
          <span>
            <kbd>Enter</kbd> to open
          </span>
        </div>
      </div>
    </div>
  )
}

function updatedLabel(ts, now) {
  if (!ts) return ''
  const s = Math.round((now - ts) / 1000)
  if (s < 60) return 'Updated just now'
  if (s < 3600) return `Updated ${Math.floor(s / 60)} min ago`
  return `Updated ${new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
}

function AdminDashboard() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { permissions } = useAuth()
  const levelOf = (id) => (OPEN_TABS.has(id) ? 'edit' : sectionLevel(permissions, id))
  const tabs = allTabs.filter((tab) => levelOf(tab.id) !== 'none')
  const visibleGroups = groups.map((g) => ({ ...g, tabs: g.tabs.filter((tab) => levelOf(tab.id) !== 'none') })).filter((g) => g.tabs.length)
  const visibleNew = newActions.filter((a) => levelOf(a.tab) === 'edit')
  const activeTab = tabs.some((tab) => tab.id === searchParams.get('tab')) ? searchParams.get('tab') : 'overview'
  const viewOnly = levelOf(activeTab) === 'view'
  const data = useAdminData()
  const { clients, projects, invoices, quotes, quotesUnavailable, leads, leadsUnavailable, tickets, activity, monitors, sourcing, updatedAt, loading, error, refresh } = data

  const [paletteOpen, setPaletteOpen] = useState(false)
  const [newOpen, setNewOpen] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const newRef = useRef(null)
  const mainRef = useRef(null)
  useClickOutside(newRef, newOpen, () => setNewOpen(false))

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const goTo = (tabId, extra) => {
    setSearchParams(tabId === 'overview' && !extra ? {} : { tab: tabId, ...(extra || {}) })
    setNavOpen(false)
    setNewOpen(false)
    mainRef.current?.scrollTo({ top: 0 })
  }

  const doRefresh = async () => {
    setRefreshing(true)
    try {
      await refresh()
    } finally {
      setRefreshing(false)
    }
  }

  const badges = {
    leads: leads.filter((l) => l.status === 'new').length,
    support: tickets.filter((t) => t.status === 'open').length,
    invoices: invoices.filter(isInvoiceOverdue).length,
  }
  badges.hardware = sourcing.filter((r) => r.status === 'new').length
  badges.health = monitors.filter((m) => m.enabled !== false && m.last_status === 'down').length
  const badgeTone = { invoices: 'alert', support: 'warn', hardware: 'warn', health: 'alert' }

  const active = tabs.find((tab) => tab.id === activeTab)

  return (
    <div className="portal-shell admin-app">
      <PortalHeader tag="Admin" />
      <div className="admin-layout">
        <aside className={`admin-sidebar ${navOpen ? 'is-open' : ''}`} aria-label="Admin sections">
          <button type="button" className="sidebar-search" onClick={() => setPaletteOpen(true)}>
            <Icon type="search" />
            <span>Search</span>
            <kbd>Ctrl K</kbd>
          </button>
          <nav>
            {visibleGroups.map((group) => (
              <div className="admin-nav-group" key={group.label}>
                {group.label !== 'Dashboard' ? <p className="admin-sidebar-label">{group.label}</p> : null}
                {group.tabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`admin-sidebar-link ${activeTab === tab.id ? 'is-active' : ''}`}
                    aria-current={activeTab === tab.id ? 'page' : undefined}
                    onClick={() => goTo(tab.id)}
                  >
                    <Icon type={tab.icon} />
                    <span className="admin-sidebar-text">{tab.label}</span>
                    {badges[tab.id] ? (
                      <span className={`nav-badge ${badgeTone[tab.id] ? `nav-badge-${badgeTone[tab.id]}` : ''}`} aria-label={`${badges[tab.id]} need attention`}>
                        {badges[tab.id]}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </aside>
        {navOpen ? <div className="admin-scrim" onClick={() => setNavOpen(false)} aria-hidden="true" /> : null}

        <main className="admin-main" ref={mainRef}>
          <div className="admin-topbar">
            <button type="button" className="icon-btn admin-nav-toggle" onClick={() => setNavOpen((v) => !v)} aria-label="Open menu" aria-expanded={navOpen}>
              <Icon type="menu" />
            </button>
            <div className="admin-crumbs">
              <span>Admin</span>
              <span aria-hidden="true">/</span>
              <span>{active.group}</span>
              {active.group !== active.label ? (
                <>
                  <span aria-hidden="true">/</span>
                  <strong>{active.label}</strong>
                </>
              ) : null}
            </div>
            <div className="admin-topbar-actions">
              <button type="button" className="topbar-search" onClick={() => setPaletteOpen(true)}>
                <Icon type="search" />
                <span>Search anything</span>
                <kbd>Ctrl K</kbd>
              </button>
              <span className="updated-at" aria-live="polite">
                {updatedLabel(updatedAt, now)}
              </span>
              <button type="button" className={`icon-btn ${refreshing ? 'is-spinning' : ''}`} onClick={doRefresh} aria-label="Refresh data" title="Refresh data">
                <Icon type="refresh" />
              </button>
              {visibleNew.length ? (
              <div className="menu-wrap" ref={newRef}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setNewOpen((v) => !v)} aria-haspopup="menu" aria-expanded={newOpen}>
                  <Icon type="plus" /> New
                </button>
                {newOpen ? (
                  <div className="menu" role="menu">
                    {visibleNew.map((a) => (
                      <button key={a.tab} type="button" role="menuitem" onClick={() => goTo(a.tab, { new: '1' })}>
                        <Icon type={a.icon} />
                        {a.label}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              ) : null}
            </div>
          </div>

          <div className="admin-content">
            {activeTab !== 'overview' ? (
              <div className="portal-page-heading">
                <h1>{active.label}</h1>
                <p>{active.desc}</p>
              </div>
            ) : null}

            {viewOnly ? (
              <div className="view-only-banner" role="note">
                <Icon type="eye" />
                <span>
                  <strong>View only.</strong> You can look at this page but not change it. Ask a super admin if you need to make changes.
                </span>
              </div>
            ) : null}
            {error ? <p className="form-error">{error}</p> : null}

            {loading ? (
              <div className="skeleton-grid" aria-busy="true" aria-label="Loading dashboard data">
                {Array.from({ length: 8 }, (_, i) => (
                  <div key={i} className="skeleton" />
                ))}
              </div>
            ) : (
              <>
                {activeTab === 'overview' && (
                  <OverviewTab clients={clients} invoices={invoices} projects={projects} quotes={quotes} leads={leads} tickets={tickets} activity={activity} monitors={monitors} sourcing={sourcing} onGoToTab={goTo} />
                )}
                {activeTab === 'accounts' && <AccountsTab clients={clients} onGoToTab={goTo} />}
                {activeTab === 'support' && <SupportTab />}
                {activeTab === 'case-studies' && <CaseStudiesTab />}
                {activeTab === 'team' && <TeamTab />}
                {activeTab === 'documents' && <AdminDocuments clients={clients} />}
                {activeTab === 'media' && <MediaTab />}
                {activeTab === 'audit' && <AuditLogTab />}
                {activeTab === 'security' && <SecuritySettings isAdmin />}
                {activeTab === 'health' && <HealthTab onChanged={refresh} />}
                {activeTab === 'services' && <ServicesTab monitors={monitors} onGoToTab={goTo} />}
                {activeTab === 'hardware' && <HardwareTab clients={clients} onChanged={refresh} onGoToTab={goTo} />}
                {activeTab === 'containers' && <ContainersTab clients={clients} projects={projects} monitors={monitors} invoices={invoices} onGoToTab={goTo} />}
                {activeTab === 'settings' && <SettingsTab />}
                {activeTab === 'leads' && <LeadsTab leads={leads} leadsUnavailable={leadsUnavailable} clients={clients} onChanged={refresh} onGoToTab={goTo} />}
                {activeTab === 'clients' && <ClientsTab clients={clients} invoices={invoices} projects={projects} quotes={quotes} tickets={tickets} onChanged={refresh} onGoToTab={goTo} />}
                {activeTab === 'projects' && <ProjectsTab clients={clients} projects={projects} invoices={invoices} onChanged={refresh} onGoToTab={goTo} />}
                {activeTab === 'quotes' && <PricingTab clients={clients} quotes={quotes} quotesUnavailable={quotesUnavailable} onChanged={refresh} onGoToTab={goTo} />}
                {activeTab === 'invoices' && <InvoicesTab clients={clients} projects={projects} invoices={invoices} onChanged={refresh} onGoToTab={goTo} />}
                {activeTab === 'domains' && <DomainOrdersTab clients={clients} invoices={invoices} canEdit={levelOf('domains') === 'edit'} onChanged={refresh} onGoToTab={goTo} />}
                {activeTab === 'learn' && <LearnTab canEdit={levelOf('learn') === 'edit'} />}
                {activeTab === 'finance' && <FinanceTab clients={clients} invoices={invoices} canEdit={levelOf('finance') === 'edit'} onGoToTab={goTo} />}
              </>
            )}
          </div>
        </main>
      </div>
      <Toaster />
      {paletteOpen ? <CommandPalette onClose={() => setPaletteOpen(false)} onGo={goTo} tabs={tabs} actions={visibleNew} data={{ clients, invoices, quotes, projects, leads }} /> : null}
    </div>
  )
}

export default AdminDashboard
