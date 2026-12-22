import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../lib/apiClient'
import { formatMoney } from '../../lib/billing'
import { downloadCsv, matchesQuery } from '../../lib/tableTools'
import { Chips, Drawer, EmptyPanel, KpiRow, RowMenu, Tag, notify } from '../../components/AdminUi'
import { DOMAIN_DEFAULTS, priceFor } from '@/lib/domainPricing'
import { HOSTING_DEFAULTS } from '@/lib/hostingPlans'
import { BILLING_LABELS, PRICEBOOK_DEFAULTS, PRICE_CATEGORIES, UNITS } from '@/lib/pricebook'
import { services as siteServices } from '@/content/services'
import QuotesTab from './QuotesTab'
import { DomainSettings, HostingPlanSettings } from './PricingCatalogs'
import { SaveBar, useSettings } from './settingsHooks'

// Sales > Pricing & Quotes: every price the company uses lives here.
//   Quotes        quotes for anything, including items we source or do not normally sell
//   Price list    standard rates for services, products and third-party items
//   Hosting plans the cards on the public Hosting page
//   Domains       domain prices, add-ons and premium names on the public Domains page
//   Hardware      selling prices of the hardware catalogue

const VIEWS = [
  { id: 'quotes', label: 'Quotes' },
  { id: 'pricelist', label: 'Price list' },
  { id: 'hosting', label: 'Hosting plans' },
  { id: 'domains', label: 'Domains' },
  { id: 'hardware', label: 'Hardware' },
]
const CURRENCIES = ['USD', 'KES', 'EUR', 'GBP', 'UGX', 'TZS', 'RWF', 'ZAR']
const SERVICE_PAGES = [...siteServices.map((s) => [s.slug, s.name]), ['soc-labs', 'SOC Labs'], ['hardware', 'Hardware & Sourcing']]

/** Everything priced, in one list, for adding to a quote. */
function buildCatalogue({ pricebook, hosting, domains, hardware }) {
  const out = []
  for (const i of pricebook?.items || []) {
    out.push({ id: `pl-${i.id}`, source: 'Price list', group: i.category, category: i.category, label: i.description ? `${i.name}: ${i.description}` : i.name, name: i.name, unit: i.unit, billing: i.billing, unit_price: i.price, currency: i.currency })
  }
  for (const c of hosting?.categories || []) {
    for (const p of c.plans || []) {
      const billing = p.period === 'once' ? 'once' : p.period
      out.push({ id: `h-${c.id}-${p.id}`, source: 'Hosting', group: c.name, category: 'Hosting', label: `${c.name}: ${p.name}${p.summary ? ` (${p.summary})` : ''}`, name: `${c.name}: ${p.name}`, unit: billing === 'once' ? 'item' : billing, billing, unit_price: p.price, currency: p.currency })
      if (p.setup_fee) out.push({ id: `h-${c.id}-${p.id}-setup`, source: 'Hosting', group: c.name, category: 'Hosting', label: `${c.name}: ${p.name} setup`, name: `${p.name} setup fee`, unit: 'item', billing: 'once', unit_price: p.setup_fee, currency: p.currency })
    }
  }
  if (domains) {
    for (const t of domains.tlds || []) {
      if (!t.enabled) continue
      const pr = priceFor(t, domains)
      out.push({ id: `d-${t.tld}-reg`, source: 'Domains', group: 'Registration', category: 'Domain Name', label: `Domain registration (.${t.tld}), first year`, name: `.${t.tld} registration`, unit: 'year', billing: 'once', unit_price: pr.register, currency: domains.currency })
      out.push({ id: `d-${t.tld}-renew`, source: 'Domains', group: 'Renewal and transfer', category: 'Domain Name', label: `Domain renewal or transfer (.${t.tld}), per year`, name: `.${t.tld} renewal / transfer`, unit: 'year', billing: 'year', unit_price: pr.renew, currency: domains.currency })
    }
    for (const a of domains.addons || []) {
      if (!a.enabled) continue
      out.push({ id: `d-addon-${a.key}`, source: 'Domains', group: 'Add-ons', category: 'Domain Name', label: a.description ? `${a.name}: ${a.description}` : a.name, name: a.name, unit: a.period === 'month' ? 'month' : a.period === 'year' ? 'year' : 'item', billing: a.period === 'month' ? 'month' : a.period === 'year' ? 'year' : 'once', unit_price: a.price, currency: domains.currency })
    }
  }
  for (const h of hardware || []) {
    const detail = [h.brand, h.model].filter(Boolean).join(' ')
    out.push({ id: `hw-${h.id}`, source: 'Hardware', group: h.category || 'Hardware', category: 'Hardware', label: detail ? `${h.name} (${detail})` : h.name, name: h.name, unit: 'device', billing: 'once', unit_price: typeof h.price === 'number' ? h.price : null, currency: h.currency || 'USD' })
  }
  return out
}

function PricingTab(props) {
  const [params, setParams] = useSearchParams()
  const view = VIEWS.some((v) => v.id === params.get('view')) ? params.get('view') : 'quotes'
  const setView = (id) =>
    setParams((p) => {
      const next = new URLSearchParams(p)
      if (id === 'quotes') next.delete('view')
      else next.set('view', id)
      return next
    })
  const hosting = useSettings('hosting', HOSTING_DEFAULTS)
  const domains = useSettings('domains', DOMAIN_DEFAULTS)
  const pricebook = useSettings('pricebook', PRICEBOOK_DEFAULTS)
  const [hardware, setHardware] = useState([])
  const [hardwareError, setHardwareError] = useState(null)
  const loadHardware = useCallback(async () => {
    const { data, error } = await api.from('hardware_items').select('*').order('name').limit(1000)
    if (error) setHardwareError(error.message)
    else setHardware(data || [])
  }, [])
  useEffect(() => {
    Promise.resolve().then(loadHardware)
  }, [loadHardware])

  const catalogue = useMemo(() => buildCatalogue({ pricebook: pricebook.saved, hosting: hosting.saved, domains: domains.saved, hardware }), [pricebook.saved, hosting.saved, domains.saved, hardware])
  const err = hosting.error || domains.error || pricebook.error
  const ok = hosting.ok || domains.ok || pricebook.ok
  const counts = { pricelist: pricebook.saved?.items?.length || 0, hardware: hardware.length, hosting: (hosting.saved?.categories || []).reduce((n, c) => n + (c.plans || []).length, 0), domains: (domains.saved?.tlds || []).filter((t) => t.enabled).length }

  return (
    <div className="pricing-page">
      <div className="settings-tabs pricing-views" role="tablist" aria-label="Pricing">
        {VIEWS.map((v) => (
          <button key={v.id} type="button" role="tab" aria-selected={view === v.id} className={view === v.id ? 'is-active' : ''} onClick={() => setView(v.id)}>
            {v.label}
            {counts[v.id] ? <span className="pricing-count">{counts[v.id]}</span> : null}
          </button>
        ))}
      </div>
      {view !== 'quotes' && err ? <p className="settings-toast is-error">{err}</p> : null}
      {view !== 'quotes' && ok ? <p className="settings-toast is-success">{ok}</p> : null}

      {view === 'quotes' ? <QuotesTab {...props} catalogue={catalogue} onOpenPriceList={() => setView('pricelist')} /> : null}
      {view === 'pricelist' ? <PriceListEditor s={pricebook} /> : null}
      {view === 'hosting' ? <HostingPlanSettings s={hosting} /> : null}
      {view === 'domains' ? (
        <div className="settings-page">
          <DomainSettings s={domains} />
        </div>
      ) : null}
      {view === 'hardware' ? <HardwarePrices items={hardware} error={hardwareError} onChanged={loadHardware} onGoToTab={props.onGoToTab} /> : null}
    </div>
  )
}

export default PricingTab

// ---------------------------------------------------------------- Price list

const blankItem = () => ({ id: `p-${Date.now().toString(36)}`, name: '', category: 'Software', description: '', unit: 'item', price: null, currency: 'USD', billing: 'once', price_from: false, public: false, service: '', cost: null, notes: '' })
const margin = (i) => (i.cost != null && i.price ? Math.round(((i.price - i.cost) / i.price) * 100) : null)

function PriceListEditor({ s }) {
  const items = s.draft.items || []
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const [editing, setEditing] = useState(null)
  const cats = [...new Set(items.map((i) => i.category))].sort()
  const visible = items.filter((i) => (cat === 'all' ? true : i.category === cat)).filter((i) => matchesQuery(q, i.name, i.description, i.category, i.notes))
  const setItems = (fn) => s.setDraft((x) => ({ ...x, items: fn(x.items || []) }))
  const saveItem = () => {
    const it = editing.item
    if (!it.name.trim()) return notify('Give the item a name.', 'bad')
    setItems((list) => (editing.index === null ? [...list, it] : list.map((x, j) => (j === editing.index ? it : x))))
    setEditing(null)
    notify('Added to the list. Save changes to keep it.')
  }
  const priced = items.filter((i) => i.price !== null && i.price !== '').length
  const publicCount = items.filter((i) => i.public).length
  const set = (k, v) => setEditing((e) => ({ ...e, item: { ...e.item, [k]: v } }))
  const it = editing?.item
  const num = (v) => (v === '' ? null : Number(v))

  return (
    <div className="page">
      <p className="settings-note">
        Your standard rates for anything you sell or resell: development hours, support plans, security services, licences, third-party products. Add them to any quote in one click with “Add from price list”. Items marked “Show on website” appear on the matching service page. Cost and notes stay internal.
      </p>
      <KpiRow
        items={[
          { label: 'Items', icon: 'tag', value: items.length, sub: `${cats.length} categories` },
          { label: 'With a price', icon: 'check', value: priced, sub: items.length - priced ? `${items.length - priced} priced per quote` : 'All priced' },
          { label: 'On the website', icon: 'globe', value: publicCount, sub: 'Shown on service pages' },
        ]}
      />
      <div className="toolbar">
        <Chips value={cat} onChange={setCat} options={[{ value: 'all', label: 'All', count: items.length }, ...cats.map((c) => ({ value: c, label: c, count: items.filter((i) => i.category === c).length }))]} />
        <div className="toolbar-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() =>
              downloadCsv(
                'price-list',
                [
                  { label: 'Name', get: (i) => i.name },
                  { label: 'Category', get: (i) => i.category },
                  { label: 'Description', get: (i) => i.description },
                  { label: 'Unit', get: (i) => i.unit },
                  { label: 'Billing', get: (i) => BILLING_LABELS[i.billing] },
                  { label: 'Price', get: (i) => i.price },
                  { label: 'Currency', get: (i) => i.currency },
                  { label: 'Cost', get: (i) => i.cost },
                ],
                visible,
              )
            }
          >
            Export CSV
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing({ index: null, item: blankItem() })}>
            + New price
          </button>
        </div>
      </div>
      <input className="pricing-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the price list…" aria-label="Search the price list" />

      {!visible.length ? (
        <EmptyPanel icon="tag" title={items.length ? 'Nothing matches' : 'Your price list is empty'} text={items.length ? 'Try another search or category.' : 'Add your standard rates, for example "Web development, per hour" or "Managed monitoring, per server per month".'} />
      ) : (
        <div className="portal-card table-card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Category</th>
                  <th>Unit</th>
                  <th>Billed</th>
                  <th className="num">Price</th>
                  <th className="num">Margin</th>
                  <th>Website</th>
                  <th className="col-actions" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {visible.map((i) => {
                  const index = items.indexOf(i)
                  const m = margin(i)
                  return (
                    <tr key={i.id}>
                      <td>
                        <button type="button" className="cell-link" onClick={() => setEditing({ index, item: { ...i } })}>
                          {i.name}
                        </button>
                        {i.description ? <div className="muted-sm clamp-1">{i.description}</div> : null}
                      </td>
                      <td>{i.category}</td>
                      <td>{i.unit}</td>
                      <td>{BILLING_LABELS[i.billing]}</td>
                      <td className="num">
                        <strong>{i.price === null || i.price === '' ? 'Per quote' : `${i.price_from ? 'From ' : ''}${formatMoney(Number(i.price), i.currency)}`}</strong>
                      </td>
                      <td className="num">{m === null ? <span className="muted-sm">n/a</span> : <Tag tone={m < 15 ? 'warn' : 'good'}>{m}%</Tag>}</td>
                      <td>{i.public ? <Tag tone="info">{SERVICE_PAGES.find(([k]) => k === i.service)?.[1] || 'Shown'}</Tag> : <span className="muted-sm">Internal</span>}</td>
                      <td className="col-actions">
                        <RowMenu
                          items={[
                            { label: 'Edit', icon: 'edit', onClick: () => setEditing({ index, item: { ...i } }) },
                            { label: 'Duplicate', icon: 'plus', onClick: () => setItems((list) => [...list.slice(0, index + 1), { ...i, id: `p-${Date.now().toString(36)}`, name: `${i.name} copy` }, ...list.slice(index + 1)]) },
                            { label: i.public ? 'Hide from website' : 'Show on website', icon: 'globe', onClick: () => setItems((list) => list.map((x, j) => (j === index ? { ...x, public: !x.public } : x))), hidden: i.price === null || !i.service },
                            'divider',
                            { label: 'Delete', icon: 'trash', danger: true, onClick: () => confirm(`Remove ${i.name} from the price list?`) && setItems((list) => list.filter((_, j) => j !== index)) },
                          ]}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="pricing-savebar">
        <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} savedAt={s.savedAt} />
      </div>

      <Drawer
        open={Boolean(editing)}
        title={editing?.index === null ? 'New price' : `Edit ${it?.name || 'price'}`}
        subtitle="Prices include tax, like your quotes and invoices."
        onClose={() => setEditing(null)}
        footer={
          <div className="btn-row">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={saveItem}>
              {editing?.index === null ? 'Add to price list' : 'Update'}
            </button>
          </div>
        }
      >
        {it ? (
          <div className="drawer-form">
            <div className="settings-fields drawer-fields">
              <label className="span-2">
                Name *
                <input value={it.name} maxLength={120} onChange={(e) => set('name', e.target.value)} placeholder="Web development" />
              </label>
              <label className="span-2">
                Description
                <input value={it.description} maxLength={400} onChange={(e) => set('description', e.target.value)} placeholder="Senior developer time, billed in 15-minute steps" />
              </label>
              <label>
                Category
                <input list="price-categories" value={it.category} maxLength={60} onChange={(e) => set('category', e.target.value)} />
                <datalist id="price-categories">
                  {PRICE_CATEGORIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </label>
              <label>
                Unit
                <input list="price-units" value={it.unit} maxLength={40} onChange={(e) => set('unit', e.target.value)} />
                <datalist id="price-units">
                  {UNITS.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </label>
              <p className="drawer-section span-2">Price</p>
              <label>
                Selling price
                <input type="number" min={0} step="0.01" value={it.price ?? ''} placeholder="Empty = priced per quote" onChange={(e) => set('price', num(e.target.value))} />
              </label>
              <div className="hosting-two">
                <label>
                  Currency
                  <select value={it.currency} onChange={(e) => set('currency', e.target.value)}>
                    {[...new Set([it.currency, ...CURRENCIES])].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Billed
                  <select value={it.billing} onChange={(e) => set('billing', e.target.value)}>
                    {Object.entries(BILLING_LABELS).map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Your cost (internal)
                <input type="number" min={0} step="0.01" value={it.cost ?? ''} onChange={(e) => set('cost', num(e.target.value))} placeholder="What it costs you" />
                <small>{margin(it) === null ? 'Add a cost to see the margin.' : `Margin ${margin(it)}%`}</small>
              </label>
              <label className="check">
                <input type="checkbox" checked={it.price_from} onChange={(e) => set('price_from', e.target.checked)} /> Show “From” before the price
              </label>
              <p className="drawer-section span-2">Website</p>
              <label>
                Service page
                <select value={it.service} onChange={(e) => set('service', e.target.value)}>
                  <option value="">None (internal only)</option>
                  {SERVICE_PAGES.map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="check">
                <input type="checkbox" checked={it.public} disabled={it.price === null || !it.service} onChange={(e) => set('public', e.target.checked)} /> Show this price on that page
              </label>
              <label className="span-2">
                Internal notes
                <textarea rows={2} maxLength={400} value={it.notes} onChange={(e) => set('notes', e.target.value)} placeholder="Supplier, when to use it, what is excluded…" />
              </label>
            </div>
          </div>
        ) : null}
      </Drawer>
    </div>
  )
}

// ---------------------------------------------------------------- Hardware prices

function HardwarePrices({ items, error, onChanged, onGoToTab }) {
  const [edits, setEdits] = useState({})
  const [q, setQ] = useState('')
  const [saving, setSaving] = useState(false)
  const row = (h) => ({ price: h.price ?? '', currency: h.currency || 'USD', show_price: Boolean(h.show_price), ...edits[h.id] })
  const set = (h, k, v) => setEdits((e) => ({ ...e, [h.id]: { ...row(h), ...e[h.id], [k]: v } }))
  const changed = Object.keys(edits)
  const visible = items.filter((h) => matchesQuery(q, h.name, h.brand, h.model, h.category))
  const save = async () => {
    setSaving(true)
    let n = 0
    for (const id of changed) {
      const e = edits[id]
      const price = e.price === '' || e.price === null ? null : Number(e.price)
      const { error: err } = await api.from('hardware_items').update({ price, currency: e.currency, show_price: Boolean(e.show_price) && price !== null }).eq('id', id)
      if (err) notify(err.message, 'bad')
      else n++
    }
    setSaving(false)
    setEdits({})
    notify(`${n} price${n === 1 ? '' : 's'} saved`)
    onChanged()
  }
  if (error) return <EmptyPanel icon="tag" title="Hardware prices are not available" text={error} />
  return (
    <div className="page">
      <p className="settings-note">Selling prices for the hardware catalogue. Tick “Show” to publish a price on the Hardware page; otherwise visitors request a quote. Add or describe products in Operations &gt; Hardware &amp; Sourcing.</p>
      <div className="toolbar">
        <input className="pricing-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search hardware…" aria-label="Search hardware" />
        <div className="toolbar-actions">
          {onGoToTab ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onGoToTab('hardware')}>
              Manage products
            </button>
          ) : null}
          <button type="button" className="btn btn-primary btn-sm" disabled={!changed.length || saving} onClick={save}>
            {saving ? 'Saving…' : changed.length ? `Save ${changed.length} change${changed.length === 1 ? '' : 's'}` : 'No changes'}
          </button>
        </div>
      </div>
      {!visible.length ? (
        <EmptyPanel icon="cpu" title={items.length ? 'Nothing matches' : 'No hardware yet'} text={items.length ? 'Try another search.' : 'Add products in Hardware & Sourcing, then price them here.'} />
      ) : (
        <div className="portal-card table-card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Availability</th>
                  <th className="num">Price</th>
                  <th>Currency</th>
                  <th>Show on website</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((h) => {
                  const r = row(h)
                  return (
                    <tr key={h.id} className={edits[h.id] ? 'is-selected' : ''}>
                      <td>
                        <strong>{h.name}</strong>
                        {h.brand || h.model ? <div className="muted-sm">{[h.brand, h.model].filter(Boolean).join(' ')}</div> : null}
                      </td>
                      <td>{h.category}</td>
                      <td>{String(h.availability || '').replace('_', ' ')}</td>
                      <td className="num">
                        <input className="tld-price tld-own" type="number" min={0} step="0.01" value={r.price} placeholder="Quote" onChange={(e) => set(h, 'price', e.target.value)} aria-label={`${h.name} price`} />
                      </td>
                      <td>
                        <select value={r.currency} onChange={(e) => set(h, 'currency', e.target.value)} aria-label={`${h.name} currency`}>
                          {[...new Set([r.currency, ...CURRENCIES])].map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input type="checkbox" checked={r.show_price && r.price !== ''} disabled={r.price === ''} onChange={(e) => set(h, 'show_price', e.target.checked)} aria-label={`Show ${h.name} price`} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
