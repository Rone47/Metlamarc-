// Domain prices shown on the public Domains page, edited in Admin > Pricing & Quotes > Domains.
//
// Starting cost prices are Cloudflare Registrar's at-cost list (USD per year) as
// published on cfdomainpricing.com on 2026-12-22. Cloudflare does not resell to
// Metlamarc, so treat them as a reference: confirm the cost with the registrar
// Metlamarc actually buys from, then set the markup. Prices left empty show as
// "Price on request".
//
// "Your price" (price_register / price_renew) is what Metlamarc charges, set by
// hand. When it is filled in it is shown as is, ignoring the cost and markup.
// Use it for extensions without a cost price, such as .co.ke and .ke.

export type TldPrice = {
  tld: string
  /** Cost price per year (what we pay). */
  register: number | null
  renew: number | null
  /** Our own selling price per year; overrides cost + markup when set. */
  price_register?: number | null
  price_renew?: number | null
  featured: boolean
  enabled: boolean
}
/** Extra a customer can add to a domain order (privacy, email, hosting...). */
export type DomainAddon = {
  key: string
  name: string
  description: string
  /** Selling price. null means "quoted after the order"; 0 means included. */
  price: number | null
  period: 'year' | 'month' | 'once'
  /** Charged for each domain in the cart, or once for the whole order. */
  per: 'domain' | 'order'
  default_on: boolean
  enabled: boolean
}
/** A name the registry sells at a premium price, entered by an admin after checking it. */
export type PremiumName = { domain: string; register: number | null; renew: number | null }

export type DomainSettings = {
  enabled: boolean
  show_prices: boolean
  currency: string
  /** Added to the cost price: percent first, then a fixed amount per year. */
  markup_percent: number
  markup_fixed: number
  note: string
  tlds: TldPrice[]
  addons: DomainAddon[]
  premium: PremiumName[]
  /** Names this short or shorter are flagged "premium price possible". 0 turns it off. */
  premium_short_length: number
  /** Whether visitors can place orders from the cart (otherwise only requests). */
  orders_enabled: boolean
  /** Shown on the checkout before the order is placed. */
  terms: string
}

export const YEAR_OPTIONS = [1, 2, 3, 5, 10] as const

const a = (key: string, name: string, description: string, period: DomainAddon['period'], per: DomainAddon['per'], price: number | null = null, default_on = false): DomainAddon => ({ key, name, description, price, period, per, default_on, enabled: true })

// Prices start empty ("quoted after the order") until an admin sets them.
// Managed DNS is included, as the Domains page already promises.
export const ADDON_DEFAULTS: DomainAddon[] = [
  a('dns', 'Managed DNS', 'We set up and manage the DNS records for your website and email.', 'year', 'domain', 0, true),
  a('privacy', 'WHOIS privacy', 'Keeps your personal contact details out of the public WHOIS lookup where the registry allows it.', 'year', 'domain', null, true),
  a('ssl', 'SSL certificate', 'HTTPS certificate installed and renewed for the domain.', 'year', 'domain'),
  a('email', 'Business email', 'Professional mailboxes on your domain, such as you@yourbusiness.co.ke. Priced per mailbox.', 'month', 'domain'),
  a('forwarding', 'Domain and email forwarding', 'Point the domain to another website or forward its email to an existing inbox.', 'year', 'domain'),
  a('hosting', 'Web hosting', 'A hosting plan for your website, managed by Metlamarc.', 'month', 'order'),
  a('website', 'Website design and setup', 'We design and launch a website on your new domain.', 'once', 'order'),
]

const p = (tld: string, register: number | null, renew: number | null, featured = false): TldPrice => ({ tld, register, renew, featured, enabled: true })

export const DOMAIN_DEFAULTS: DomainSettings = {
  enabled: true,
  show_prices: true,
  currency: 'USD',
  markup_percent: 0,
  markup_fixed: 0,
  note: 'Prices are per year. Registration is confirmed by our team before you pay.',
  addons: ADDON_DEFAULTS,
  premium: [],
  premium_short_length: 3,
  orders_enabled: true,
  terms: 'Placing an order does not charge you. Our team confirms availability and the final price, then sends an invoice. The domain is registered in the registrant name you give once the invoice is paid. Domain fees are not refundable after registration.',
  tlds: [
    p('co.ke', null, null, true),
    p('com', 11.17, 11.17, true),
    p('ke', null, null, true),
    p('africa', null, null, true),
    p('net', 11.86, 11.86, true),
    p('org', 8.5, 11.2, true),
    p('io', 32, 50, true),
    p('co', 30, 30, true),
    p('ai', 80, 80, true),
    p('app', 8.2, 14.2, true),
    p('dev', 8.2, 12.2),
    p('tech', 9.99, 49.2),
    p('online', 4.99, 27.7),
    p('store', 4.99, 42.2),
    p('site', 4.99, 27.7),
    p('cloud', 9.99, 20.2),
    p('info', 21.2, 21.2),
    p('biz', 18.2, 18.2),
    p('me', 16.56, 16.56),
    p('xyz', 13.5, 13.5),
    p('uk', 5.3, 5.3),
    p('co.uk', 5.3, 5.3),
    p('us', 6.5, 6.5),
    p('ca', 9.19, 9.19),
    p('digital', 33.2, 33.2),
    p('agency', 26.2, 26.2),
    p('solutions', 30.2, 30.2),
    p('company', 18.2, 18.2),
    p('business', 18.2, 18.2),
    p('shop', 30.2, 30.2),
    p('blog', 20.2, 20.2),
    p('studio', 40.2, 40.2),
    p('design', 45.2, 45.2),
    p('network', 30.2, 30.2),
    p('systems', 30.2, 30.2),
    p('host', 79.2, 79.2),
    p('page', 10.2, 10.2),
  ],
}

const TLD_RE = /^[a-z0-9]{2,24}(\.[a-z0-9]{2,24})?$/
const money = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 && n < 100000 ? Math.round(n * 100) / 100 : null
}

export function sanitizeDomains(input: unknown): DomainSettings {
  const i = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const list = Array.isArray(i.tlds) ? i.tlds : DOMAIN_DEFAULTS.tlds
  const seen = new Set<string>()
  const tlds: TldPrice[] = []
  for (const raw of list.slice(0, 200)) {
    const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
    const tld = String(o.tld ?? '').trim().toLowerCase().replace(/^\./, '')
    if (!TLD_RE.test(tld) || seen.has(tld)) continue
    seen.add(tld)
    tlds.push({
      tld,
      register: money(o.register),
      renew: money(o.renew),
      price_register: money(o.price_register),
      price_renew: money(o.price_renew),
      featured: o.featured === true,
      enabled: o.enabled !== false,
    })
  }
  const cur = String(i.currency ?? 'USD').toUpperCase()
  const pct = Number(i.markup_percent)
  const fixed = Number(i.markup_fixed)
  return {
    enabled: i.enabled !== false,
    show_prices: i.show_prices !== false,
    currency: /^[A-Z]{3}$/.test(cur) ? cur : 'USD',
    markup_percent: Number.isFinite(pct) ? Math.min(Math.max(pct, 0), 500) : 0,
    markup_fixed: Number.isFinite(fixed) ? Math.min(Math.max(fixed, 0), 10000) : 0,
    note: typeof i.note === 'string' ? i.note.trim().slice(0, 300) : DOMAIN_DEFAULTS.note,
    tlds,
    addons: sanitizeAddons(i.addons),
    premium: sanitizePremium(i.premium),
    premium_short_length: Number.isFinite(Number(i.premium_short_length)) && i.premium_short_length !== null && i.premium_short_length !== '' ? Math.min(Math.max(Math.round(Number(i.premium_short_length)), 0), 6) : DOMAIN_DEFAULTS.premium_short_length,
    orders_enabled: i.orders_enabled !== false,
    terms: typeof i.terms === 'string' ? i.terms.trim().slice(0, 2000) : DOMAIN_DEFAULTS.terms,
  }
}

const KEY_RE = /^[a-z0-9_-]{2,40}$/
function sanitizeAddons(input: unknown): DomainAddon[] {
  if (!Array.isArray(input)) return ADDON_DEFAULTS
  const seen = new Set<string>()
  const out: DomainAddon[] = []
  for (const raw of input.slice(0, 30)) {
    const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
    const key = String(o.key ?? '').trim().toLowerCase()
    const name = String(o.name ?? '').trim().slice(0, 80)
    if (!KEY_RE.test(key) || seen.has(key) || !name) continue
    seen.add(key)
    out.push({
      key,
      name,
      description: String(o.description ?? '').trim().slice(0, 300),
      price: money(o.price),
      period: o.period === 'month' || o.period === 'once' ? o.period : 'year',
      per: o.per === 'order' ? 'order' : 'domain',
      default_on: o.default_on === true,
      enabled: o.enabled !== false,
    })
  }
  return out
}

function sanitizePremium(input: unknown): PremiumName[] {
  if (!Array.isArray(input)) return []
  const seen = new Set<string>()
  const out: PremiumName[] = []
  for (const raw of input.slice(0, 500)) {
    const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
    const domain = String(o.domain ?? '').trim().toLowerCase()
    if (!/^[a-z0-9-]{1,63}(\.[a-z0-9]{2,24}){1,2}$/.test(domain) || seen.has(domain)) continue
    seen.add(domain)
    out.push({ domain, register: money(o.register), renew: money(o.renew) })
  }
  return out
}

/** Selling price from a cost price. Rounded up to the next .99 so prices look tidy. */
export function sellPrice(cost: number | null, s: Pick<DomainSettings, 'markup_percent' | 'markup_fixed'>): number | null {
  if (cost === null) return null
  if (!s.markup_percent && !s.markup_fixed) return cost
  const raw = cost * (1 + s.markup_percent / 100) + s.markup_fixed
  return Math.ceil(raw) - 0.01
}

/** What visitors pay for one extension: your own price if set, otherwise cost plus markup. */
export function priceFor(t: TldPrice, s: Pick<DomainSettings, 'markup_percent' | 'markup_fixed'>): { register: number | null; renew: number | null; own: boolean } {
  const register = t.price_register ?? sellPrice(t.register, s)
  // Renewal falls back to the first-year price when only that was set by hand.
  const renew = t.price_renew ?? (t.price_register != null && t.renew == null ? t.price_register : sellPrice(t.renew, s))
  return { register, renew, own: t.price_register != null || t.price_renew != null }
}

/** Splits "My Business.co.ke" into a clean label and an optional known TLD. */
export function parseDomainQuery(q: string, known: string[]): { label: string; tld: string | null } {
  let s = q.trim().toLowerCase()
  // "My Business.co.ke" becomes "mybusiness.co.ke".
  s = s.replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0].replace(/\s+/g, '')
  // Longest known suffix first, so "co.ke" wins over "ke".
  const sorted = [...known].sort((a, b) => b.length - a.length)
  for (const t of sorted) {
    if (s.endsWith(`.${t}`)) return { label: cleanLabel(s.slice(0, -(t.length + 1))), tld: t }
  }
  const dot = s.indexOf('.')
  return { label: cleanLabel(dot > 0 ? s.slice(0, dot) : s), tld: null }
}

function cleanLabel(s: string) {
  return s
    .replace(/\./g, '')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
}

// ---------------------------------------------------------------------------
// Premium names and order pricing (shared by the search, cart and order APIs)
// ---------------------------------------------------------------------------

export type PremiumFlag = { kind: 'listed'; register: number | null; renew: number | null } | { kind: 'possible' } | null

/** "listed": an admin confirmed a premium price. "possible": a short name that registries often price higher. */
export function premiumFor(label: string, tld: string, s: Pick<DomainSettings, 'premium' | 'premium_short_length'>): PremiumFlag {
  const hit = s.premium.find((p) => p.domain === `${label}.${tld}`)
  if (hit) return { kind: 'listed', register: hit.register, renew: hit.renew }
  if (s.premium_short_length > 0 && label.length <= s.premium_short_length) return { kind: 'possible' }
  return null
}

export type CartItemInput = { domain: string; action?: string; years?: number; addons?: string[]; auto_renew?: boolean }
export type PricedAddon = { key: string; name: string; period: DomainAddon['period']; unit: number | null; quantity: number; total: number | null }
export type PricedItem = {
  domain: string
  label: string
  tld: string
  action: 'register' | 'transfer'
  years: number
  auto_renew: boolean
  premium: 'listed' | 'possible' | null
  /** First-year (or transfer) price and yearly renewal. */
  register: number | null
  renew: number | null
  domain_total: number | null
  addons: PricedAddon[]
}
export type PricedOrder = {
  currency: string
  items: PricedItem[]
  order_addons: PricedAddon[]
  /** Paid up front: domains, yearly and one-time extras. */
  upfront: number
  /** Monthly extras (email, hosting), billed monthly after setup. */
  monthly: number
  /** Something in the cart has no price yet; the team confirms it. */
  has_unpriced: boolean
}

const r2 = (v: number) => Math.round(v * 100) / 100

/**
 * Prices a cart from the admin's price list. The browser never sends prices;
 * the cart page and the order API both call this. Throws Error with a message
 * for anything invalid.
 */
export function priceCart(raw: CartItemInput[], rawOrderAddons: string[], s: DomainSettings): PricedOrder {
  if (!Array.isArray(raw) || !raw.length) throw new Error('Your cart is empty.')
  if (raw.length > 20) throw new Error('Up to 20 domains per order.')
  const tlds = s.tlds.filter((t) => t.enabled)
  const addons = new Map(s.addons.filter((x) => x.enabled).map((x) => [x.key, x]))
  const seen = new Set<string>()
  let unpriced = false
  let upfront = 0
  let monthly = 0

  const priceAddon = (x: DomainAddon, years: number): PricedAddon => {
    const quantity = x.period === 'year' ? years : 1
    const total = x.price === null ? null : r2(x.price * quantity)
    if (total === null) unpriced = true
    else if (x.period === 'month') monthly += x.price as number
    else upfront += total
    return { key: x.key, name: x.name, period: x.period, unit: x.price, quantity, total }
  }

  const items = raw.map((it) => {
    const { label, tld } = parseDomainQuery(String(it?.domain ?? ''), tlds.map((t) => t.tld))
    const entry = tlds.find((t) => t.tld === tld)
    if (!entry || label.length < 2) throw new Error(`${String(it?.domain ?? 'A domain')} is not an extension we offer.`)
    const domain = `${label}.${entry.tld}`
    if (seen.has(domain)) throw new Error(`${domain} is in the cart twice.`)
    seen.add(domain)
    const action = it.action === 'transfer' ? 'transfer' : 'register'
    const years = (YEAR_OPTIONS as readonly number[]).includes(Number(it.years)) ? Number(it.years) : 1
    const base = priceFor(entry, s)
    const prem = premiumFor(label, entry.tld, s)
    let register = action === 'transfer' ? base.renew : base.register
    let renew = base.renew
    if (prem?.kind === 'listed') {
      register = action === 'transfer' ? prem.renew : prem.register
      renew = prem.renew
    }
    // Transfers add one year at the renewal price; each extra year is a renewal.
    const domain_total = register === null || (years > 1 && renew === null) ? null : r2(register + (years - 1) * (renew ?? 0))
    if (domain_total === null || prem?.kind === 'possible') unpriced = true
    if (domain_total !== null) upfront += domain_total
    const picked = [...new Set((Array.isArray(it.addons) ? it.addons : []).map(String))]
    const itemAddons = picked
      .map((k) => addons.get(k))
      .filter((x): x is DomainAddon => Boolean(x && x.per === 'domain'))
      .map((x) => priceAddon(x, years))
    return { domain, label, tld: entry.tld, action, years, auto_renew: it.auto_renew !== false, premium: prem?.kind ?? null, register, renew, domain_total, addons: itemAddons } satisfies PricedItem
  })

  const order_addons = [...new Set((Array.isArray(rawOrderAddons) ? rawOrderAddons : []).map(String))]
    .map((k) => addons.get(k))
    .filter((x): x is DomainAddon => Boolean(x && x.per === 'order'))
    .map((x) => priceAddon(x, 1))

  return { currency: s.currency, items, order_addons, upfront: r2(upfront), monthly: r2(monthly), has_unpriced: unpriced }
}

/** Name ideas built from the searched label, for the "Suggestions" list. */
export function suggestLabels(label: string): string[] {
  const base = label.replace(/-/g, '')
  const ideas = [`get${base}`, `${base}hq`, `my${base}`, `${base}group`, `${base}online`, `${base}africa`, `the${base}`, `${base}ke`, `${base}app`, `go${base}`]
  return [...new Set(ideas)].filter((x) => x !== label && x.length <= 63)
}
