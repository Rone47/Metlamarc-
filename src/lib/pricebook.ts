// Pricing & Quotes: quote types, units, and the price list (rate card).
// Shared by the server (validation) and the admin portal (editor).

/** What a quote is for. Only a label: every quote can hold any mix of lines. */
export const QUOTE_KINDS = ['custom', 'software', 'website', 'hosting', 'domains', 'hardware', 'security', 'consulting', 'support'] as const
export type QuoteKind = (typeof QUOTE_KINDS)[number]

export const QUOTE_KIND_INFO: Record<QuoteKind, { label: string; hint: string; payment_terms: string; delivery: string; validity: number }> = {
  custom: { label: 'Anything else', hint: 'Any product or service, including items we source from other suppliers.', payment_terms: 'Payment due on acceptance.', delivery: '', validity: 14 },
  software: { label: 'Software project', hint: 'Apps, systems and integrations, usually priced in phases or milestones.', payment_terms: '40% deposit to start, 30% at the midpoint milestone, 30% on delivery.', delivery: '8 to 12 weeks from deposit', validity: 30 },
  website: { label: 'Website', hint: 'Design and build of a website or online store.', payment_terms: '50% deposit to start, 50% before launch.', delivery: '3 to 6 weeks from deposit', validity: 30 },
  hosting: { label: 'Hosting and servers', hint: 'Web hosting, VPS, managed servers and email, usually billed monthly or yearly.', payment_terms: 'Billed in advance for each period.', delivery: 'Set up within 2 working days of payment', validity: 14 },
  domains: { label: 'Domains', hint: 'Registration, renewal and transfer of domain names.', payment_terms: 'Payment due before registration.', delivery: 'Registered within 1 working day of payment', validity: 7 },
  hardware: { label: 'Hardware and sourcing', hint: 'Laptops, servers, networking and CCTV, supplied and installed.', payment_terms: '70% deposit on order, 30% on delivery.', delivery: 'Lead time confirmed per item', validity: 7 },
  security: { label: 'Security (SOC Labs)', hint: 'Assessments, monitoring, website protection and incident response.', payment_terms: 'Projects: 50% to start, 50% on report. Monitoring: billed monthly in advance.', delivery: 'Starts within 5 working days of acceptance', validity: 30 },
  consulting: { label: 'Consulting', hint: 'Advice, audits and workshops, usually by the hour or day.', payment_terms: 'Invoiced monthly for time used.', delivery: '', validity: 30 },
  support: { label: 'Support plan', hint: 'Ongoing maintenance or IT support, billed monthly.', payment_terms: 'Billed monthly in advance.', delivery: 'Starts on the first day of the next month', validity: 30 },
}

export const UNITS = ['item', 'hour', 'day', 'week', 'month', 'year', 'user', 'device', 'licence', 'site', 'mailbox', 'domain', 'GB', 'project', 'milestone', 'lot'] as const

export const BILLING_LABELS = { once: 'One-off', month: 'Monthly', year: 'Yearly' } as const
export type Billing = keyof typeof BILLING_LABELS

/** A price list entry: a standard rate for something we sell (or resell). */
export type PriceItem = {
  id: string
  name: string
  category: string
  description: string
  unit: string
  price: number | null
  currency: string
  billing: Billing
  price_from: boolean
  /** Shown on the related service page on the website. */
  public: boolean
  /** Service page slug it belongs to (e.g. "soc-labs", "software-engineering"), or ''. */
  service: string
  /** Internal cost, for margin. Never shown publicly. */
  cost: number | null
  notes: string
}

export type PricebookSettings = { items: PriceItem[]; default_markup: number }

export const PRICE_CATEGORIES = ['Software', 'Websites', 'Hosting', 'Domains', 'Security', 'Infrastructure', 'Hardware', 'Support', 'Consulting', 'Third-party', 'Other']

export const PRICEBOOK_DEFAULTS: PricebookSettings = { items: [], default_markup: 0 }

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const money = (v: unknown) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e10 ? Math.round(n * 100) / 100 : null
}

export function sanitizePricebook(input: unknown): PricebookSettings {
  const o = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const ids = new Set<string>()
  const items: PriceItem[] = []
  for (const raw of Array.isArray(o.items) ? o.items.slice(0, 500) : []) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    const name = str(r.name, 120)
    if (!name) continue
    let id = str(r.id, 40).replace(/[^a-z0-9-]/gi, '') || `p-${items.length + 1}`
    while (ids.has(id)) id = `${id}-x`
    ids.add(id)
    const currency = str(r.currency, 3).toUpperCase()
    const billing = (['once', 'month', 'year'] as const).find((b) => b === r.billing) ?? 'once'
    const price = money(r.price)
    items.push({
      id,
      name,
      category: str(r.category, 60) || 'Other',
      description: str(r.description, 400),
      unit: str(r.unit, 40) || 'item',
      price,
      currency: /^[A-Z]{3}$/.test(currency) ? currency : 'USD',
      billing,
      price_from: r.price_from === true,
      public: r.public === true && price !== null,
      service: str(r.service, 80).replace(/[^a-z0-9-]/g, ''),
      cost: money(r.cost),
      notes: str(r.notes, 400),
    })
  }
  const markup = typeof o.default_markup === 'number' && Number.isFinite(o.default_markup) ? Math.min(Math.max(o.default_markup, 0), 500) : 0
  return { items, default_markup: markup }
}

/** Only what the website may show for a service: public priced items, no cost or notes. */
export function publicPriceItems(s: PricebookSettings, service: string) {
  return s.items
    .filter((i) => i.public && i.price !== null && i.service === service)
    .map(({ id, name, description, unit, price, currency, billing, price_from }) => ({ id, name, description, unit, price: price as number, currency, billing, price_from }))
}
export type PublicPriceItem = ReturnType<typeof publicPriceItems>[number]
