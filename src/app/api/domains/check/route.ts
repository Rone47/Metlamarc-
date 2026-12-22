import { HttpError, clientIp, handle, json, rateLimit } from '@/server/http'
import { checkAvailability } from '@/server/domains'
import { getSiteContent } from '@/server/siteConfig'
import { parseDomainQuery, premiumFor, priceFor, suggestLabels, type DomainSettings, type TldPrice } from '@/lib/domainPricing'

// GET /api/domains/check/?q=mybusiness.co.ke            every extension the admin turned on
// GET /api/domains/check/?q=mybusiness&suggest=1        name ideas on the popular extensions
// Availability comes from the registries (RDAP); prices from Admin > Pricing & Quotes > Domains.

export const dynamic = 'force-dynamic'

const MAX_TLDS = 60

function row(label: string, t: TldPrice, status: string, d: DomainSettings) {
  const price = priceFor(t, d)
  const prem = premiumFor(label, t.tld, d)
  const listed = prem?.kind === 'listed' ? prem : null
  return {
    domain: `${label}.${t.tld}`,
    label,
    tld: t.tld,
    status,
    featured: t.featured,
    premium: prem?.kind ?? null,
    register: d.show_prices ? (listed ? listed.register : price.register) : null,
    renew: d.show_prices ? (listed ? listed.renew : price.renew) : null,
    // Moving a name you already own: one year at the renewal price.
    transfer: d.show_prices ? (listed ? listed.renew : price.renew) : null,
  }
}

export const GET = handle(async (req: Request) => {
  const params = new URL(req.url).searchParams
  const q = params.get('q') || ''
  const suggest = params.get('suggest') === '1'
  const { domains } = await getSiteContent()
  if (!domains.enabled) throw new HttpError(404, 'Domain search is turned off.')
  const list = domains.tlds.filter((t) => t.enabled)
  const { label, tld } = parseDomainQuery(q, list.map((t) => t.tld))
  if (label.length < 2) throw new HttpError(400, 'Type at least two letters or numbers.')
  await rateLimit(`domain-ip:${clientIp(req)}`, suggest ? 40 : 30, 600)

  const base = {
    label,
    requested: tld,
    currency: domains.currency,
    show_prices: domains.show_prices,
    orders_enabled: domains.orders_enabled,
    note: domains.note,
    // Extras ticked by default when a domain goes into the cart.
    default_addons: domains.addons.filter((a) => a.enabled && a.per === 'domain' && a.default_on).map((a) => a.key),
    premium_short_length: domains.premium_short_length,
  }

  if (suggest) {
    // A few ideas on the two or three most popular extensions.
    const top = list.filter((t) => t.featured).slice(0, 3)
    const tlds = top.length ? top : list.slice(0, 2)
    const labels = suggestLabels(label).slice(0, 6)
    const checks = await Promise.all(labels.map((l) => checkAvailability(l, tlds.map((t) => t.tld))))
    const results = labels.flatMap((l, i) => tlds.map((t) => row(l, t, checks[i][t.tld] || 'unknown', domains))).filter((r) => r.status === 'available')
    return json({ ...base, results: results.slice(0, 10) }, { headers: { 'Cache-Control': 'no-store' } })
  }

  // The extension typed first, then popular ones, then the rest.
  const ordered = [...list].sort((a, b) => Number(b.tld === tld) - Number(a.tld === tld) || Number(b.featured) - Number(a.featured))
  const chosen = ordered.slice(0, MAX_TLDS)
  const status = await checkAvailability(label, chosen.map((t) => t.tld))

  return json({ ...base, results: chosen.map((t) => row(label, t, status[t.tld] || 'unknown', domains)) }, { headers: { 'Cache-Control': 'no-store' } })
})
