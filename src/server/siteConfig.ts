import 'server-only'
import { unstable_cache } from 'next/cache'
import type { IconName } from '@/components/ui/Icon'
import { services as builtinServices, type Service } from '@/content/services'
import { getDb } from './mongo'
import { publicStatus } from './monitor'
import { SITE_DEFAULTS, sanitizeSite, type SiteSettings } from '@/lib/settingsSchema'
import { DOMAIN_DEFAULTS, sanitizeDomains, type DomainSettings } from '@/lib/domainPricing'
import { HOSTING_DEFAULTS, publicHosting, sanitizeHosting, type HostingSettings } from '@/lib/hostingPlans'
import { publicPriceItems, sanitizePricebook, type PublicPriceItem } from '@/lib/pricebook'

/** Public price list items grouped by service page; cost and internal notes never leave the server. */
function publicPricesByService(data: unknown): Record<string, PublicPriceItem[]> {
  if (!data) return {}
  const book = sanitizePricebook(data)
  const out: Record<string, PublicPriceItem[]> = {}
  for (const service of new Set(book.items.map((i) => i.service).filter(Boolean))) {
    const items = publicPriceItems(book, service)
    if (items.length) out[service] = items
  }
  return out
}

// Website content that admins manage from the portal (services, settings,
// hardware catalog). Cached and refreshed when an admin saves a change
// (revalidateTag in /api/db). If the database is unreachable, for example
// during a build without credentials, the built-in content is used.

export const SITE_CONTENT_TAG = 'site-content'

export type SiteService = Service & {
  availability: 'available' | 'limited' | 'paused'
  navDescription: string
  sortOrder: number
}

export type HardwareItem = {
  id: string
  name: string
  category: string
  brand: string | null
  model: string | null
  description: string | null
  image_url: string | null
  price: number | null
  currency: string | null
  availability: string
  lead_time: string | null
}

export type PublicProject = {
  id: string
  title: string
  service: string | null
  summary: string | null
  client: string | null
  url: string | null
  live: boolean
  year: string | null
}

export type SiteContent = { settings: SiteSettings; services: SiteService[]; hardware: HardwareItem[]; projects: PublicProject[]; domains: DomainSettings; hosting: HostingSettings; prices: Record<string, PublicPriceItem[]>; fromDatabase: boolean }

const ICONS = new Set(['activity', 'chart', 'briefcase', 'building', 'cloud', 'code', 'compass', 'cpu', 'eye', 'globe', 'layers', 'lock', 'radar', 'rocket', 'server', 'shield', 'cart', 'spark', 'target', 'truck', 'users', 'zap'])

// Short descriptions used in the navigation menu for the built-in services.
const NAV_DESCRIPTIONS: Record<string, string> = {
  'managed-infrastructure': 'Servers, networks and operations, run for you',
  cybersecurity: 'Monitoring, SIEM, assessments and response',
  'software-engineering': 'Custom platforms, web and mobile products',
  'cloud-devops': 'Automation, CI/CD and resilient cloud',
  hosting: 'Web hosting, VPS, domains and business email',
  'it-consulting': 'Strategy, architecture and transformation',
  'ai-automation': 'Practical AI and workflow automation',
}

function withTimeout<T>(p: Promise<T>, ms: number) {
  return Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))])
}

type Row = Record<string, unknown>
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [])
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined)

export function mergeServices(rows: Row[]): SiteService[] {
  const bySlug = new Map(rows.map((r) => [String(r._id), r]))
  const merged: SiteService[] = builtinServices.map((s, i) => {
    const r = bySlug.get(s.slug) || {}
    const points = list(r.problem_points)
    const deliverables = list(r.deliverables)
    const audience = list(r.audience)
    return {
      ...s,
      name: text(r.name) || s.name,
      short: text(r.short) || s.short,
      icon: (text(r.icon) && ICONS.has(r.icon as string) ? r.icon : s.icon) as IconName,
      href: text(r.href) || s.href,
      headline: text(r.headline) || s.headline,
      intro: text(r.intro) || s.intro,
      problem: points.length ? { ...s.problem, points } : s.problem,
      deliverables: deliverables.length ? deliverables : s.deliverables,
      audience: audience.length ? audience : s.audience,
      availability: (r.availability as SiteService['availability']) || 'available',
      navDescription: text(r.nav_description) || NAV_DESCRIPTIONS[s.slug] || '',
      sortOrder: typeof r.sort_order === 'number' && bySlug.has(s.slug) ? r.sort_order : (i + 1) * 10,
      published: r.published === undefined ? true : Boolean(r.published),
    } as SiteService & { published: boolean }
  })
  // Services added in the admin that are not built in.
  for (const r of rows) {
    const slug = String(r._id)
    if (builtinServices.some((s) => s.slug === slug)) continue
    merged.push({
      slug,
      name: String(r.name || slug),
      short: text(r.short) || '',
      icon: (text(r.icon) && ICONS.has(r.icon as string) ? r.icon : 'layers') as IconName,
      href: text(r.href) || `/services/${slug}/`,
      hasDetailPage: !text(r.href),
      headline: text(r.headline) || String(r.name || ''),
      intro: text(r.intro) || text(r.short) || '',
      problem: { title: 'The problem', points: list(r.problem_points) },
      solution: { title: '', text: '', pillars: [] },
      deliverables: list(r.deliverables),
      process: [],
      audience: list(r.audience),
      related: [],
      availability: (r.availability as SiteService['availability']) || 'available',
      navDescription: text(r.nav_description) || '',
      sortOrder: typeof r.sort_order === 'number' ? r.sort_order : 1000,
      published: Boolean(r.published),
    } as SiteService & { published: boolean })
  }
  return (merged as (SiteService & { published: boolean })[])
    .filter((s) => s.published)
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

const builtinContent = (): SiteContent => ({ settings: SITE_DEFAULTS, services: mergeServices([]), hardware: [], projects: [], domains: DOMAIN_DEFAULTS, hosting: publicHosting(HOSTING_DEFAULTS), prices: {}, fromDatabase: false })

async function loadSiteContent(): Promise<SiteContent> {
  if (!process.env.MONGODB_URI) return builtinContent()
  try {
    return await withTimeout(
      (async () => {
        const db = await getDb()
        const [settingsDoc, serviceRows, hardwareRows, projectRows, domainsDoc, hostingDoc, pricebookDoc] = await Promise.all([
          db.collection('settings').findOne({ _id: 'site' as never }),
          db.collection('services').find({}).toArray(),
          db.collection('hardware_items').find({ published: true }).sort({ sort_order: 1, name: 1 }).limit(500).toArray(),
          db.collection('projects').find({ show_on_website: true }).sort({ delivered_date: -1, created_at: -1 }).limit(60).toArray(),
          db.collection('settings').findOne({ _id: 'domains' as never }),
          db.collection('settings').findOne({ _id: 'hosting' as never }),
          db.collection('settings').findOne({ _id: 'pricebook' as never }),
        ])
        const clientIds = projectRows.filter((p) => p.show_client_name && p.client_id).map((p) => p.client_id)
        const clientRows = clientIds.length ? await db.collection('clients').find({ _id: { $in: clientIds as never[] } }, { projection: { company_name: 1 } }).toArray() : []
        const clientName = new Map(clientRows.map((c) => [String(c._id), String(c.company_name || '')]))
        return {
          settings: settingsDoc?.data ? sanitizeSite(settingsDoc.data) : SITE_DEFAULTS,
          services: mergeServices(serviceRows as Row[]),
          hardware: hardwareRows.map((h) => ({
            id: String(h._id),
            name: h.name,
            category: h.category,
            brand: h.brand ?? null,
            model: h.model ?? null,
            description: h.description ?? null,
            image_url: h.image_url ?? null,
            // Prices are only public when the admin chose to show them.
            price: h.show_price && typeof h.price === 'number' ? h.price : null,
            currency: h.show_price ? (h.currency ?? 'USD') : null,
            availability: h.availability,
            lead_time: h.lead_time ?? null,
          })),
          // Only the fields meant for the public; never notes, invoices or internal links.
          projects: projectRows.map((p) => ({
            id: String(p._id),
            title: String(p.title || ''),
            service: p.service_type ?? null,
            summary: p.public_summary || null,
            client: p.show_client_name ? clientName.get(String(p.client_id)) || null : null,
            url: p.status === 'live' && typeof p.live_url === 'string' && /^https:\/\//.test(p.live_url) ? p.live_url : null,
            live: p.status === 'live',
            year: typeof (p.delivered_date || p.start_date) === 'string' ? String(p.delivered_date || p.start_date).slice(0, 4) : null,
          })),
          domains: domainsDoc?.data ? sanitizeDomains(domainsDoc.data) : DOMAIN_DEFAULTS,
          hosting: publicHosting(hostingDoc?.data ? sanitizeHosting(hostingDoc.data) : HOSTING_DEFAULTS),
          prices: publicPricesByService(pricebookDoc?.data),
          fromDatabase: true,
        }
      })(),
      6000,
    )
  } catch {
    return builtinContent()
  }
}

export const getSiteContent = unstable_cache(loadSiteContent, ['site-content-v4'], { revalidate: 300, tags: [SITE_CONTENT_TAG] })

export async function getService(slug: string) {
  const { services } = await getSiteContent()
  return services.find((s) => s.slug === slug)
}

async function loadStatus() {
  if (!process.env.MONGODB_URI) return { components: [], available: false }
  try {
    return { components: await withTimeout(publicStatus(), 6000), available: true }
  } catch {
    return { components: [], available: false }
  }
}

export const getPublicStatus = unstable_cache(loadStatus, ['public-status-v1'], { revalidate: 60, tags: [SITE_CONTENT_TAG] })
