import { newId } from '@/server/auth'
import { HttpError, assertSameOrigin, clientIp, handle, json, nowIso, rateLimit, readJson } from '@/server/http'
import { getDb } from '@/server/mongo'
import { getSiteContent } from '@/server/siteConfig'
import { parseDomainQuery, premiumFor, priceFor } from '@/lib/domainPricing'

// POST /api/domains/request/  { domain, years, action, name, email, phone, company, note, contact_by }
// A visitor asks us to register a domain. Saved as a lead (topic "domain-request")
// so it appears in Admin > Sales > Leads. The price is worked out here from the
// admin's price list, never taken from the browser.

const EMAIL_RE = /^[^@\s]{1,100}@[^@\s]{1,100}\.[^@\s]{2,}$/
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req)
  const body = await readJson(req, 10_000)
  // Honeypot: people never fill this hidden field.
  if (text(body.website, 200)) return json({ ok: true })
  await rateLimit(`domain-req-ip:${clientIp(req)}`, 6, 600)

  const { domains } = await getSiteContent()
  if (!domains.enabled) throw new HttpError(404, 'Domain requests are turned off.')
  const list = domains.tlds.filter((t) => t.enabled)
  const { label, tld } = parseDomainQuery(text(body.domain, 200), list.map((t) => t.tld))
  const entry = list.find((t) => t.tld === tld)
  if (!entry || label.length < 2) throw new HttpError(400, 'Choose a domain from the search results.')

  const name = text(body.name, 120)
  const email = text(body.email, 200)
  const phone = text(body.phone, 40)
  const company = text(body.company, 160)
  const note = text(body.note, 1500)
  const years = Math.min(Math.max(Math.round(Number(body.years) || 1), 1), 10)
  if (!name) throw new HttpError(400, 'Add your name.')
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Enter a valid email address.')

  const domain = `${label}.${entry.tld}`
  const action = body.action === 'transfer' ? 'transfer' : 'register'
  const contactBy = ['email', 'phone', 'whatsapp'].includes(String(body.contact_by)) ? String(body.contact_by) : 'email'
  const prem = premiumFor(label, entry.tld, domains)
  const base = priceFor(entry, domains)
  const listed = prem?.kind === 'listed' ? { register: prem.register, renew: prem.renew } : base
  // A transfer costs one year at the renewal price.
  const price = action === 'transfer' ? { register: listed.renew, renew: listed.renew } : listed
  const priceLine =
    domains.show_prices && price.register !== null
      ? `Price shown: ${domains.currency} ${price.register.toFixed(2)} ${action === 'transfer' ? 'for the transfer' : 'first year'}${price.renew !== null ? `, renews at ${domains.currency} ${price.renew.toFixed(2)}` : ''}`
      : 'Price: on request (set it in Pricing & Quotes > Domains)'
  const message = [`Domain request: ${domain}`, `Type: ${action === 'transfer' ? 'Transfer in' : 'New registration'}`, `Years: ${years}`, priceLine, prem ? `Premium: ${prem.kind === 'listed' ? 'premium price set by admin' : 'short name, premium price possible'}` : '', `Preferred contact: ${contactBy}`, note ? `\nNote from the visitor:\n${note}` : ''].filter(Boolean).join('\n')

  const db = await getDb()
  await db.collection('leads').insertOne({
    _id: newId(),
    name,
    company: company || null,
    email,
    phone: phone || null,
    topic: 'domain-request',
    message,
    source_page: '/domains/',
    status: 'new',
    notes: null,
    details: {
      kind: 'domain-request',
      domain,
      action,
      years,
      currency: domains.currency,
      price_register: domains.show_prices ? price.register : null,
      price_renew: domains.show_prices ? price.renew : null,
      premium: prem?.kind ?? null,
      contact_by: contactBy,
      note: note || null,
    },
    created_at: nowIso(),
  } as never)
  return json({ ok: true, domain })
})
