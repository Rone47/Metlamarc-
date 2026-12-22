import { useState } from 'react'
import { SettingsRow } from '../../components/AdminUi'
import { ADDON_DEFAULTS, DOMAIN_DEFAULTS, priceFor } from '@/lib/domainPricing'
import { HOSTING_CURRENCIES, HOSTING_DEFAULTS, HOSTING_ICONS, HOSTING_PERIODS, formatHostingPrice, newPlan, slugId } from '@/lib/hostingPlans'
import { SaveBar } from './settingsHooks'

// Price catalogues shown on the public website, edited in Sales > Pricing & Quotes:
// domain prices, add-ons and premium names (/domains) and hosting plans (/hosting).

/** Domain search and price list for the public /domains page. */
export function DomainSettings({ s }) {
  const [newTld, setNewTld] = useState('')
  const d = s.draft
  const tlds = d.tlds || []
  const setTld = (i, k, v) => s.setDraft((x) => ({ ...x, tlds: x.tlds.map((t, j) => (j === i ? { ...t, [k]: v } : t)) }))
  const move = (i, dir) =>
    s.setDraft((x) => {
      const list = [...x.tlds]
      const j = i + dir
      if (j < 0 || j >= list.length) return x
      ;[list[i], list[j]] = [list[j], list[i]]
      return { ...x, tlds: list }
    })
  const unpriced = tlds.filter((t) => t.enabled && priceFor(t, d).register === null)
  const add = () => {
    const tld = newTld.trim().toLowerCase().replace(/^\./, '')
    if (!/^[a-z0-9]{2,24}(\.[a-z0-9]{2,24})?$/.test(tld) || tlds.some((t) => t.tld === tld)) return
    s.setDraft((x) => ({ ...x, tlds: [...x.tlds, { tld, register: null, renew: null, price_register: null, price_renew: null, featured: false, enabled: true }] }))
    setNewTld('')
  }
  const priceInput = (i, k) => ({
    type: 'number',
    min: 0,
    step: '0.01',
    value: tlds[i][k] ?? '',
    placeholder: 'None',
    onChange: (e) => setTld(i, k, e.target.value === '' ? null : Number(e.target.value)),
  })
  return (
    <>
      <SettingsRow title="Domain search" text="The public Domains page checks availability live with each registry (RDAP). Visitors send a request; you register the name and invoice them.">
        <div className="settings-card">
          <div className="settings-fields">
            <label className="check span-2">
              <input type="checkbox" {...s.bind('enabled', 'check')} /> Show the Domains page and search
            </label>
            <label className="check span-2">
              <input type="checkbox" {...s.bind('show_prices', 'check')} /> Show prices (otherwise visitors see availability only)
            </label>
            <label>
              Currency
              <select {...s.bind('currency')}>
                {['USD', 'KES', 'EUR', 'GBP'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <small>Cost prices below are in this currency.</small>
            </label>
            <label>
              Note under the prices
              <input maxLength={300} {...s.bind('note')} />
            </label>
            <label>
              Markup (%)
              <input type="number" min={0} max={500} step="1" {...s.bind('markup_percent', 'number')} />
            </label>
            <label>
              Plus a fixed amount per year
              <input type="number" min={0} step="0.5" {...s.bind('markup_fixed', 'number')} />
              <small>With a markup, prices round up to the next .99.</small>
            </label>
          </div>
          <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} savedAt={s.savedAt} />
        </div>
      </SettingsRow>

      <SettingsRow
        full
        title="Extensions and prices"
        text="Two ways to price an extension. Type YOUR PRICE to charge exactly that amount. Or leave it empty and enter the COST: the visitor then pays cost plus the markup above. Starting costs are Cloudflare Registrar's at-cost list (USD, 22 Dec 2026); confirm them with your registrar. With no price at all, visitors see 'Price on request'."
      >
        <div className="settings-card">
          {unpriced.length ? (
            <div className="tld-warn" role="note">
              <strong>{unpriced.length} {unpriced.length === 1 ? 'extension has' : 'extensions have'} no price yet:</strong> {unpriced.map((t) => `.${t.tld}`).join(', ')}. Type your price in the highlighted boxes.
            </div>
          ) : null}
          <div className="table-wrap">
            <table className="data-table tld-table">
              <thead>
                <tr>
                  <th>Extension</th>
                  <th className="num">Your price</th>
                  <th className="num">Your renewal</th>
                  <th className="num">Cost</th>
                  <th className="num">Cost renew</th>
                  <th className="num">Visitor pays</th>
                  <th>Popular</th>
                  <th>Shown</th>
                  <th className="col-actions" aria-label="Order" />
                </tr>
              </thead>
              <tbody>
                {tlds.map((t, i) => {
                  const price = priceFor(t, d)
                  const sell = price.register
                  const missing = t.enabled && sell === null
                  return (
                    <tr key={t.tld} className={`${t.enabled ? '' : 'is-muted'} ${missing ? 'is-missing' : ''}`}>
                      <td>
                        <strong>.{t.tld}</strong>
                      </td>
                      <td className="num">
                        <input className="tld-price tld-own" aria-label={`.${t.tld} your price`} {...priceInput(i, 'price_register')} placeholder={missing ? 'Price' : 'Auto'} />
                      </td>
                      <td className="num">
                        <input className="tld-price tld-own" aria-label={`.${t.tld} your renewal price`} {...priceInput(i, 'price_renew')} placeholder="Auto" />
                      </td>
                      <td className="num">
                        <input className="tld-price" aria-label={`.${t.tld} register cost`} {...priceInput(i, 'register')} />
                      </td>
                      <td className="num">
                        <input className="tld-price" aria-label={`.${t.tld} renew cost`} {...priceInput(i, 'renew')} />
                      </td>
                      <td className="num">
                        {sell === null ? (
                          <span className="tag tag-warn">No price</span>
                        ) : (
                          <>
                            <strong>{`${d.currency} ${sell.toFixed(2)}`}</strong>
                            <div className="muted-sm">{price.own ? 'Your price' : 'Cost + markup'}{price.renew !== null && price.renew !== sell ? ` · renews ${price.renew.toFixed(2)}` : ''}</div>
                          </>
                        )}
                      </td>
                      <td>
                        <input type="checkbox" checked={t.featured} onChange={(e) => setTld(i, 'featured', e.target.checked)} aria-label={`.${t.tld} popular`} />
                      </td>
                      <td>
                        <input type="checkbox" checked={t.enabled} onChange={(e) => setTld(i, 'enabled', e.target.checked)} aria-label={`.${t.tld} shown`} />
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          <button type="button" className="icon-btn" onClick={() => move(i, -1)} aria-label="Move up" disabled={i === 0}>
                            ↑
                          </button>
                          <button type="button" className="icon-btn" onClick={() => move(i, 1)} aria-label="Move down" disabled={i === tlds.length - 1}>
                            ↓
                          </button>
                          <button type="button" className="icon-btn" onClick={() => s.setDraft((x) => ({ ...x, tlds: x.tlds.filter((_, j) => j !== i) }))} aria-label={`Remove .${t.tld}`}>
                            ✕
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="tld-add">
            <input value={newTld} onChange={(e) => setNewTld(e.target.value)} placeholder="Add an extension, for example or.ke" onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={add}>
              Add
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => confirm('Put back the starting list and prices? Unsaved until you press Save.') && s.setDraft((x) => ({ ...x, tlds: structuredClone(DOMAIN_DEFAULTS.tlds) }))}>
              Restore starting list
            </button>
          </div>
          <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} savedAt={s.savedAt} />
        </div>
      </SettingsRow>

      <DomainOrderSettings s={s} />
    </>
  )
}

const ADDON_PERIODS = [
  ['year', 'Per year'],
  ['month', 'Per month'],
  ['once', 'One time'],
]

/** Cart, checkout, add-ons and premium names for domain orders. */
function DomainOrderSettings({ s }) {
  const [premiumName, setPremiumName] = useState('')
  const d = s.draft
  const addons = d.addons || []
  const premium = d.premium || []
  const setAddon = (i, k, v) => s.setDraft((x) => ({ ...x, addons: x.addons.map((a, j) => (j === i ? { ...a, [k]: v } : a)) }))
  const setPremium = (i, k, v) => s.setDraft((x) => ({ ...x, premium: x.premium.map((p, j) => (j === i ? { ...p, [k]: v } : p)) }))
  const num = (v) => (v === '' ? null : Number(v))
  const addAddon = () =>
    s.setDraft((x) => {
      let n = 1
      while (x.addons.some((a) => a.key === `extra-${n}`)) n++
      return { ...x, addons: [...x.addons, { key: `extra-${n}`, name: 'New add-on', description: '', price: null, period: 'year', per: 'domain', default_on: false, enabled: true }] }
    })
  const addPremium = () => {
    const name = premiumName.trim().toLowerCase()
    if (!/^[a-z0-9-]{1,63}(\.[a-z0-9]{2,24}){1,2}$/.test(name) || premium.some((p) => p.domain === name)) return
    s.setDraft((x) => ({ ...x, premium: [...(x.premium || []), { domain: name, register: null, renew: null }] }))
    setPremiumName('')
  }
  return (
    <>
      <SettingsRow title="Cart and orders" text="Visitors add names to a cart, choose add-ons and place an order. No payment is taken online: orders arrive in Sales > Domain Orders, you confirm and invoice them.">
        <div className="settings-card">
          <div className="settings-fields">
            <label className="check span-2">
              <input type="checkbox" {...s.bind('orders_enabled', 'check')} /> Let visitors place orders from the cart (otherwise they can only send a request)
            </label>
            <label>
              Flag short names as possibly premium
              <select value={d.premium_short_length ?? 3} onChange={(e) => s.setDraft((x) => ({ ...x, premium_short_length: Number(e.target.value) }))}>
                <option value={0}>Off</option>
                {[2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} characters or fewer
                  </option>
                ))}
              </select>
              <small>Registries often price short names higher. These show “Premium price possible” and are confirmed by your team.</small>
            </label>
            <label className="span-2">
              Order terms shown at checkout
              <textarea rows={4} maxLength={2000} {...s.bind('terms')} />
            </label>
          </div>
          <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} savedAt={s.savedAt} />
        </div>
      </SettingsRow>

      <SettingsRow full title="Add-ons" text="Extras customers can tick in the cart. Leave the price empty to show 'Quoted for you' and price it on the invoice; 0 shows 'Included'. Per domain extras are charged for each domain; per order extras once. Yearly prices multiply by the years chosen; monthly ones are shown separately.">
        <div className="settings-card">
          <div className="table-wrap">
            <table className="data-table tld-table addon-table">
              <thead>
                <tr>
                  <th>Name and description</th>
                  <th className="num">Price</th>
                  <th>Billed</th>
                  <th>Charged</th>
                  <th>Ticked by default</th>
                  <th>Shown</th>
                  <th className="col-actions" aria-label="Remove" />
                </tr>
              </thead>
              <tbody>
                {addons.map((a, i) => (
                  <tr key={a.key} className={a.enabled ? '' : 'is-muted'}>
                    <td>
                      <input className="addon-name" value={a.name} maxLength={80} onChange={(e) => setAddon(i, 'name', e.target.value)} aria-label="Add-on name" />
                      <input className="addon-desc" value={a.description} maxLength={300} onChange={(e) => setAddon(i, 'description', e.target.value)} placeholder="Short description for customers" aria-label="Add-on description" />
                    </td>
                    <td className="num">
                      <input className="tld-price tld-own" type="number" min={0} step="0.01" value={a.price ?? ''} placeholder="Quote" onChange={(e) => setAddon(i, 'price', num(e.target.value))} aria-label={`${a.name} price`} />
                    </td>
                    <td>
                      <select value={a.period} onChange={(e) => setAddon(i, 'period', e.target.value)} aria-label={`${a.name} billing period`}>
                        {ADDON_PERIODS.map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select value={a.per} onChange={(e) => setAddon(i, 'per', e.target.value)} aria-label={`${a.name} charged per`}>
                        <option value="domain">Per domain</option>
                        <option value="order">Per order</option>
                      </select>
                    </td>
                    <td>
                      <input type="checkbox" checked={a.default_on} disabled={a.per === 'order'} onChange={(e) => setAddon(i, 'default_on', e.target.checked)} aria-label={`${a.name} ticked by default`} />
                    </td>
                    <td>
                      <input type="checkbox" checked={a.enabled} onChange={(e) => setAddon(i, 'enabled', e.target.checked)} aria-label={`${a.name} shown`} />
                    </td>
                    <td className="col-actions">
                      <button type="button" className="icon-btn" onClick={() => s.setDraft((x) => ({ ...x, addons: x.addons.filter((_, j) => j !== i) }))} aria-label={`Remove ${a.name}`}>
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="tld-add">
            <button type="button" className="btn btn-ghost btn-sm" onClick={addAddon}>
              + Add an add-on
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => confirm('Put back the starting add-ons? Unsaved until you press Save.') && s.setDraft((x) => ({ ...x, addons: structuredClone(ADDON_DEFAULTS) }))}>
              Restore starting add-ons
            </button>
          </div>
          <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} savedAt={s.savedAt} />
        </div>
      </SettingsRow>

      <SettingsRow title="Premium names" text="Names the registry sells at a premium price. Add one after you confirm its price with the registrar: it then shows as Premium with this price instead of the normal one.">
        <div className="settings-card">
          {premium.length ? (
            <div className="table-wrap">
              <table className="data-table tld-table">
                <thead>
                  <tr>
                    <th>Domain</th>
                    <th className="num">First year</th>
                    <th className="num">Renewal</th>
                    <th className="col-actions" aria-label="Remove" />
                  </tr>
                </thead>
                <tbody>
                  {premium.map((p, i) => (
                    <tr key={p.domain}>
                      <td>
                        <strong>{p.domain}</strong>
                      </td>
                      <td className="num">
                        <input className="tld-price tld-own" type="number" min={0} step="0.01" value={p.register ?? ''} placeholder="Price" onChange={(e) => setPremium(i, 'register', num(e.target.value))} aria-label={`${p.domain} first year`} />
                      </td>
                      <td className="num">
                        <input className="tld-price" type="number" min={0} step="0.01" value={p.renew ?? ''} placeholder="Price" onChange={(e) => setPremium(i, 'renew', num(e.target.value))} aria-label={`${p.domain} renewal`} />
                      </td>
                      <td className="col-actions">
                        <button type="button" className="icon-btn" onClick={() => s.setDraft((x) => ({ ...x, premium: x.premium.filter((_, j) => j !== i) }))} aria-label={`Remove ${p.domain}`}>
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted-sm">No premium names yet.</p>
          )}
          <div className="tld-add">
            <input value={premiumName} onChange={(e) => setPremiumName(e.target.value)} placeholder="Full domain, for example ai.co.ke" onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addPremium())} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={addPremium}>
              Add
            </button>
          </div>
          <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} savedAt={s.savedAt} />
        </div>
      </SettingsRow>
    </>
  )
}


const moveItem = (list, i, dir) => {
  const j = i + dir
  if (j < 0 || j >= list.length) return list
  const next = [...list]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

function planStatus(p) {
  if (!p.visible) return { tone: 'muted', text: 'Hidden' }
  if (p.price === null || p.price === undefined || p.price === '') return { tone: 'info', text: 'Pricing on request' }
  const price = `${p.price_from ? 'From ' : ''}${Number(p.price) === 0 ? 'Free' : formatHostingPrice(Number(p.price), p.currency)}${Number(p.price) ? ` / ${p.period === 'once' ? 'one-off' : p.period}` : ''}`
  if (!p.show_price) return { tone: 'warn', text: `${price} (not shown yet)` }
  const buttons = [p.allow_order && 'Order', p.allow_quote && 'Quote'].filter(Boolean).join(' + ') || 'Quote'
  return { tone: 'good', text: `${price} · ${buttons}` }
}

/** Hosting catalogue for the public /hosting page: categories, plans, prices and quote buttons. */
export function HostingPlanSettings({ s }) {
  const [open, setOpen] = useState(null)
  const cats = s.draft.categories || []
  const setCats = (fn) => s.setDraft((x) => ({ ...x, categories: fn(x.categories || []) }))
  const setCat = (ci, k, v) => setCats((list) => list.map((c, i) => (i === ci ? { ...c, [k]: v } : c)))
  const setPlans = (ci, fn) => setCats((list) => list.map((c, i) => (i === ci ? { ...c, plans: fn(c.plans || []) } : c)))
  const setPlan = (ci, pi, k, v) => setPlans(ci, (plans) => plans.map((p, j) => (j === pi ? { ...p, [k]: v } : p)))
  const addCategory = () => {
    setCats((list) => {
      let n = 1
      while (list.some((c) => c.id === `category-${n}`)) n++
      return [...list, { id: `category-${n}`, name: 'New category', icon: 'server', tagline: '', description: '', visible: true, plans: [newPlan('New plan')] }]
    })
  }
  const addPlan = (ci) => {
    setPlans(ci, (plans) => {
      let n = plans.length + 1
      while (plans.some((p) => p.id === slugId(`Plan ${n}`))) n++
      return [...plans, newPlan(`Plan ${n}`)]
    })
    setOpen(`${ci}:${(cats[ci]?.plans || []).length}`)
  }
  const pricedCount = cats.reduce((n, c) => n + (c.visible ? (c.plans || []).filter((p) => p.visible && p.show_price && p.price !== null && p.price !== '').length : 0), 0)
  const planCount = cats.reduce((n, c) => n + (c.plans || []).length, 0)

  return (
    <>
      <p className="settings-note">
        These cards appear on the public Hosting page. Leave a price empty to show “Pricing on request”. A price appears only after you tick “Show this price”, which confirms the price and resource limits are correct on the real server. A plan can show its price and still offer “Request a Quote”. Online checkout is not connected yet, so “Order Now” opens the contact form with the plan filled in.
      </p>
      <div className="hosting-summary">
        <span>
          <strong>{cats.length}</strong> categories
        </span>
        <span>
          <strong>{planCount}</strong> plans
        </span>
        <span>
          <strong>{pricedCount}</strong> with a published price
        </span>
        <a className="btn btn-ghost btn-sm" href="/hosting/" target="_blank" rel="noreferrer">
          View Hosting page
        </a>
      </div>

      {cats.map((c, ci) => (
        <SettingsRow
          key={`${c.id}-${ci}`}
          full
          title={c.name || 'Untitled category'}
          text={c.visible ? `${(c.plans || []).filter((p) => p.visible).length} of ${(c.plans || []).length} plan${(c.plans || []).length === 1 ? '' : 's'} on the website.` : 'Hidden from the website.'}
        >
          <div className={`settings-card${c.visible ? '' : ' is-muted'}`}>
            <div className="settings-fields">
              <label>
                Category name
                <input value={c.name} maxLength={80} onChange={(e) => setCat(ci, 'name', e.target.value)} />
              </label>
              <label>
                Icon
                <select value={c.icon} onChange={(e) => setCat(ci, 'icon', e.target.value)}>
                  {HOSTING_ICONS.map((i) => (
                    <option key={i} value={i}>
                      {i}
                    </option>
                  ))}
                </select>
              </label>
              <label className="span-2">
                Tagline
                <input value={c.tagline} maxLength={160} onChange={(e) => setCat(ci, 'tagline', e.target.value)} />
              </label>
              <label className="span-2">
                Description
                <textarea rows={2} maxLength={500} value={c.description} onChange={(e) => setCat(ci, 'description', e.target.value)} />
              </label>
              <div className="span-2 btn-row">
                <label className="check">
                  <input type="checkbox" checked={c.visible} onChange={(e) => setCat(ci, 'visible', e.target.checked)} /> Show this category
                </label>
                <span className="hosting-spacer" />
                <button type="button" className="btn btn-ghost btn-sm" disabled={ci === 0} onClick={() => setCats((l) => moveItem(l, ci, -1))}>
                  Move up
                </button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={ci === cats.length - 1} onClick={() => setCats((l) => moveItem(l, ci, 1))}>
                  Move down
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    if (window.confirm(`Remove the ${c.name} category and its plans? This takes effect when you save.`)) setCats((l) => l.filter((_, i) => i !== ci))
                  }}
                >
                  Remove category
                </button>
              </div>
            </div>

            <div className="hosting-plans">
              {(c.plans || []).map((p, pi) => {
                const key = `${ci}:${pi}`
                const st = planStatus(p)
                const isOpen = open === key
                return (
                  <div key={`${p.id}-${pi}`} className={`hosting-plan${isOpen ? ' is-open' : ''}${p.visible ? '' : ' is-muted'}`}>
                    <button type="button" className="hosting-plan-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
                      <span className="hosting-plan-name">
                        {p.name || 'Untitled plan'}
                        {p.highlighted ? <span className="tag tag-violet">Recommended</span> : null}
                      </span>
                      <span className={`tag tag-${st.tone}`}>{st.text}</span>
                      <span className="hosting-chevron" aria-hidden="true">
                        {isOpen ? '▴' : '▾'}
                      </span>
                    </button>
                    {isOpen ? <PlanEditor p={p} set={(k, v) => setPlan(ci, pi, k, v)} /> : null}
                    {isOpen ? (
                      <div className="hosting-plan-foot btn-row">
                        <button type="button" className="btn btn-ghost btn-sm" disabled={pi === 0} onClick={() => { setPlans(ci, (l) => moveItem(l, pi, -1)); setOpen(`${ci}:${pi - 1}`) }}>
                          Move left
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={pi === (c.plans || []).length - 1} onClick={() => { setPlans(ci, (l) => moveItem(l, pi, 1)); setOpen(`${ci}:${pi + 1}`) }}>
                          Move right
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setPlans(ci, (l) => [...l.slice(0, pi + 1), { ...structuredClone(p), id: slugId(`${p.name} copy`), name: `${p.name} copy`, highlighted: false }, ...l.slice(pi + 1)])
                            setOpen(`${ci}:${pi + 1}`)
                          }}
                        >
                          Duplicate
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => {
                            if (window.confirm(`Remove the ${p.name} plan? This takes effect when you save.`)) {
                              setPlans(ci, (l) => l.filter((_, j) => j !== pi))
                              setOpen(null)
                            }
                          }}
                        >
                          Remove plan
                        </button>
                      </div>
                    ) : null}
                  </div>
                )
              })}
              {(c.plans || []).length < 8 ? (
                <button type="button" className="btn btn-ghost btn-sm hosting-add" onClick={() => addPlan(ci)}>
                  + Add a plan
                </button>
              ) : null}
            </div>
            <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} savedAt={s.savedAt} />
          </div>
        </SettingsRow>
      ))}

      <div className="btn-row hosting-bottom">
        <button type="button" className="btn btn-ghost btn-sm" onClick={addCategory} disabled={cats.length >= 16}>
          + Add a category
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            if (window.confirm('Replace every category and plan with the original catalogue? This takes effect when you save.')) s.setDraft(structuredClone(HOSTING_DEFAULTS))
          }}
        >
          Restore original plans
        </button>
        <SaveBar dirty={s.dirty} saving={s.saving} onSave={s.save} onReset={s.reset} savedAt={s.savedAt} />
      </div>
    </>
  )
}

function PlanEditor({ p, set }) {
  const priceEmpty = p.price === null || p.price === undefined || p.price === ''
  const specs = p.specs || []
  const setSpec = (i, k, v) => set('specs', specs.map((x, j) => (j === i ? { ...x, [k]: v } : x)))
  return (
    <div className="hosting-plan-body">
      <div className="settings-fields">
        <label>
          Plan name
          <input value={p.name} maxLength={80} onChange={(e) => set('name', e.target.value)} />
        </label>
        <label>
          Short description
          <input value={p.summary} maxLength={200} onChange={(e) => set('summary', e.target.value)} placeholder="A single business website." />
        </label>

        <p className="drawer-section span-2">Price</p>
        <label>
          Price
          <input type="number" min={0} step="0.01" value={p.price ?? ''} placeholder="Empty = Pricing on request" onChange={(e) => set('price', e.target.value === '' ? null : Number(e.target.value))} />
          <small>0 shows “Free”.</small>
        </label>
        <div className="hosting-two">
          <label>
            Currency
            <select value={p.currency} onChange={(e) => set('currency', e.target.value)}>
              {[...new Set([...HOSTING_CURRENCIES, p.currency])].map((cur) => (
                <option key={cur} value={cur}>
                  {cur}
                </option>
              ))}
            </select>
          </label>
          <label>
            Billed
            <select value={p.period} onChange={(e) => set('period', e.target.value)}>
              {HOSTING_PERIODS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          One-off setup fee (optional)
          <input type="number" min={0} step="0.01" value={p.setup_fee ?? ''} onChange={(e) => set('setup_fee', e.target.value === '' ? null : Number(e.target.value))} />
        </label>
        <label>
          Note under the price (optional)
          <input value={p.price_note} maxLength={160} onChange={(e) => set('price_note', e.target.value)} placeholder="Billed yearly. VAT included." />
        </label>
        <label className="check span-2">
          <input type="checkbox" checked={p.price_from} onChange={(e) => set('price_from', e.target.checked)} /> Show “From” before the price (the final price depends on the setup)
        </label>
        <label className={`check span-2 hosting-confirm${priceEmpty ? ' is-disabled' : ''}`}>
          <input type="checkbox" disabled={priceEmpty} checked={!priceEmpty && p.show_price} onChange={(e) => set('show_price', e.target.checked)} />
          <span>
            <strong>Show this price on the website.</strong> I have confirmed the price and the resource limits below match the real server.
          </span>
        </label>

        <p className="drawer-section span-2">Buttons on the card</p>
        <label className="check span-2">
          <input type="checkbox" checked={p.allow_order} disabled={priceEmpty || !p.show_price} onChange={(e) => set('allow_order', e.target.checked)} /> “Order Now” button (when a price is shown)
        </label>
        <label className="check span-2">
          <input type="checkbox" checked={priceEmpty || !p.show_price || p.allow_quote} disabled={priceEmpty || !p.show_price} onChange={(e) => set('allow_quote', e.target.checked)} /> “Request a Quote” button, also next to a price
        </label>
        {priceEmpty || !p.show_price ? <p className="muted-sm span-2">Without a published price the card always shows “Request a Quote”.</p> : null}

        <p className="drawer-section span-2">What is included</p>
        <label className="span-2">
          Features, one per line
          <textarea rows={5} value={(p.features || []).join('\n')} onChange={(e) => set('features', e.target.value.split('\n'))} />
        </label>
        <div className="span-2">
          <p className="hosting-label">Resource limits (shown with the price)</p>
          <div className="hosting-specs">
            {specs.map((sp, i) => (
              <div key={i} className="hosting-spec">
                <input value={sp.label} maxLength={40} placeholder="Storage" aria-label="Limit name" onChange={(e) => setSpec(i, 'label', e.target.value)} />
                <input value={sp.value} maxLength={60} placeholder="50 GB NVMe" aria-label="Limit value" onChange={(e) => setSpec(i, 'value', e.target.value)} />
                <button type="button" className="btn btn-ghost btn-sm" aria-label="Remove limit" onClick={() => set('specs', specs.filter((_, j) => j !== i))}>
                  Remove
                </button>
              </div>
            ))}
            {specs.length < 8 ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('specs', [...specs, { label: '', value: '' }])}>
                + Add a limit
              </button>
            ) : null}
          </div>
        </div>

        <p className="drawer-section span-2">Display</p>
        <label className="check">
          <input type="checkbox" checked={p.highlighted} onChange={(e) => set('highlighted', e.target.checked)} /> Mark as Recommended
        </label>
        <label className="check">
          <input type="checkbox" checked={p.visible} onChange={(e) => set('visible', e.target.checked)} /> Show this plan
        </label>
      </div>
    </div>
  )
}

