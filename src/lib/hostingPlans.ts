import { hostingCategories } from '@/content/hosting'

// Hosting catalogue edited in the admin (Pricing & Quotes > Hosting plans) and shown on /hosting.
//
// Master spec: a price and its resource limits are published ONLY after the
// owner confirms them (show_price). Until then the card says "Pricing on
// request". A plan can show its price AND offer a quote at the same time.

export type HostingPeriod = 'month' | 'year' | 'once'

export type HostingPlanData = {
  id: string
  name: string
  summary: string
  features: string[]
  /** Resource limits, e.g. { label: 'Storage', value: '50 GB NVMe' }. Shown with the price. */
  specs: { label: string; value: string }[]
  highlighted: boolean
  visible: boolean
  price: number | null
  currency: string
  period: HostingPeriod
  /** Shows "From" before the price. */
  price_from: boolean
  setup_fee: number | null
  /** Small line under the price, e.g. "Billed yearly. VAT included." */
  price_note: string
  /** The admin confirmed this price and its limits: only then are they shown. */
  show_price: boolean
  /** "Order now" button (shown with a price). Orders arrive as enquiries until online checkout exists. */
  allow_order: boolean
  /** "Request a Quote" button, alone or beside the order button. */
  allow_quote: boolean
}

export type HostingCategoryData = {
  id: string
  name: string
  icon: HostingIcon
  tagline: string
  description: string
  visible: boolean
  plans: HostingPlanData[]
}

export type HostingSettings = { categories: HostingCategoryData[] }

export const HOSTING_ICONS = ['globe', 'cpu', 'server', 'link', 'mail', 'layers', 'shield', 'cloud', 'database', 'lock'] as const
export type HostingIcon = (typeof HOSTING_ICONS)[number]
export const HOSTING_PERIODS: [HostingPeriod, string][] = [
  ['month', 'per month'],
  ['year', 'per year'],
  ['once', 'one-off'],
]
export const HOSTING_CURRENCIES = ['USD', 'KES', 'EUR', 'GBP'] as const

export const slugId = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'plan'

export const newPlan = (name = 'New plan'): HostingPlanData => ({
  id: slugId(name),
  name,
  summary: '',
  features: [],
  specs: [],
  highlighted: false,
  visible: true,
  price: null,
  currency: 'USD',
  period: 'month',
  price_from: false,
  setup_fee: null,
  price_note: '',
  show_price: false,
  allow_order: true,
  allow_quote: true,
})

export const HOSTING_DEFAULTS: HostingSettings = {
  categories: hostingCategories.map((c) => ({
    id: c.id,
    name: c.name,
    icon: ((HOSTING_ICONS as readonly string[]).includes(c.icon) ? c.icon : 'globe') as HostingIcon,
    tagline: c.tagline,
    description: c.description,
    visible: true,
    plans: c.plans.map((p) => ({
      ...newPlan(p.name),
      summary: p.summary,
      features: [...p.features],
      specs: p.specs ? p.specs.map((s) => ({ ...s })) : [],
      highlighted: Boolean(p.highlighted),
      price: p.price?.amount ?? null,
      currency: p.price?.currency ?? 'USD',
      period: p.price?.period ?? 'month',
      show_price: Boolean(p.verified && p.price),
    })),
  })),
}

const str = (v: unknown, max: number, fallback = '') => (typeof v === 'string' ? v.trim().slice(0, max) : fallback)
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)
const money = (v: unknown) => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e9 ? Math.round(n * 100) / 100 : null
}
const uniqueId = (wanted: string, taken: Set<string>) => {
  let id = wanted
  for (let n = 2; taken.has(id); n++) id = `${wanted.slice(0, 44)}-${n}`
  taken.add(id)
  return id
}

function sanitizePlan(input: unknown, taken: Set<string>): HostingPlanData | null {
  if (!input || typeof input !== 'object') return null
  const p = input as Record<string, unknown>
  const name = str(p.name, 80)
  if (!name) return null
  const price = money(p.price)
  const currency = str(p.currency, 3).toUpperCase()
  const period = (['month', 'year', 'once'] as const).find((x) => x === p.period) ?? 'month'
  const showPrice = bool(p.show_price, false) && price !== null
  const allowOrder = bool(p.allow_order, true)
  return {
    id: uniqueId(slugId(str(p.id, 48) || name), taken),
    name,
    summary: str(p.summary, 200),
    features: (Array.isArray(p.features) ? p.features : []).map((f) => str(f, 120)).filter(Boolean).slice(0, 14),
    specs: (Array.isArray(p.specs) ? p.specs : [])
      .map((s) => (s && typeof s === 'object' ? { label: str((s as Record<string, unknown>).label, 40), value: str((s as Record<string, unknown>).value, 60) } : null))
      .filter((s): s is { label: string; value: string } => Boolean(s && s.label && s.value))
      .slice(0, 8),
    highlighted: bool(p.highlighted, false),
    visible: bool(p.visible, true),
    price,
    currency: /^[A-Z]{3}$/.test(currency) ? currency : 'USD',
    period,
    price_from: bool(p.price_from, false),
    setup_fee: money(p.setup_fee),
    price_note: str(p.price_note, 160),
    show_price: showPrice,
    allow_order: allowOrder,
    // A card without a shown price always offers a quote, so visitors are never stuck.
    allow_quote: showPrice ? bool(p.allow_quote, true) || !allowOrder : true,
  }
}

export function sanitizeHosting(input: unknown): HostingSettings {
  const raw = input && typeof input === 'object' && Array.isArray((input as Record<string, unknown>).categories) ? ((input as Record<string, unknown>).categories as unknown[]) : null
  if (!raw) return structuredClone(HOSTING_DEFAULTS)
  const catIds = new Set<string>()
  const categories: HostingCategoryData[] = []
  for (const item of raw.slice(0, 16)) {
    if (!item || typeof item !== 'object') continue
    const c = item as Record<string, unknown>
    const name = str(c.name, 80)
    if (!name) continue
    const planIds = new Set<string>()
    categories.push({
      id: uniqueId(slugId(str(c.id, 48) || name), catIds),
      name,
      icon: ((HOSTING_ICONS as readonly string[]).includes(String(c.icon)) ? c.icon : 'globe') as HostingIcon,
      tagline: str(c.tagline, 160),
      description: str(c.description, 500),
      visible: bool(c.visible, true),
      plans: (Array.isArray(c.plans) ? c.plans : [])
        .slice(0, 8)
        .map((p) => sanitizePlan(p, planIds))
        .filter((p): p is HostingPlanData => Boolean(p)),
    })
  }
  return { categories }
}

/** What the public page may see: hidden categories and plans removed, unconfirmed prices and limits stripped. */
export function publicHosting(s: HostingSettings): HostingSettings {
  return {
    categories: s.categories
      .filter((c) => c.visible)
      .map((c) => ({
        ...c,
        plans: c.plans
          .filter((p) => p.visible)
          .map((p) => (p.show_price ? p : { ...p, price: null, setup_fee: null, specs: [], price_note: '', price_from: false, allow_quote: true })),
      }))
      .filter((c) => c.plans.length > 0),
  }
}

export function formatHostingPrice(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: Number.isInteger(amount) ? 0 : 2 }).format(amount)
  } catch {
    return `${currency} ${amount.toLocaleString('en-US')}`
  }
}
