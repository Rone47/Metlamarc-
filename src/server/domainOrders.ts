import 'server-only'
import { randomBytes } from 'node:crypto'
import { newId } from './auth'
import { checkAvailability } from './domains'
import { emailConfigured, sendEmail } from './email'
import { HttpError, nowIso } from './http'
import { getDb } from './mongo'
import { priceCart, type DomainSettings, type PricedOrder } from '@/lib/domainPricing'

// Domain orders placed from the public cart. No payment happens here: the order
// is saved for the team, who confirm availability and price, then invoice it.

export const ORDER_STATUSES = ['new', 'contacted', 'awaiting_payment', 'paid', 'registered', 'cancelled'] as const
export const PAYMENT_PREFERENCES = ['mpesa', 'bank', 'card', 'paypal', 'other'] as const

const EMAIL_RE = /^[^@\s]{1,100}@[^@\s]{1,100}\.[^@\s]{2,}$/
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')
const COUNTRY_RE = /^[A-Z]{2}$/

/** Prices the cart, turning pricing errors into 400s. */
export function quote(body: Record<string, unknown>, domains: DomainSettings): PricedOrder {
  try {
    return priceCart(body.items as never, body.order_addons as never, domains)
  } catch (err) {
    throw new HttpError(400, (err as Error).message)
  }
}

type Contact = { name: string; email: string; phone: string; company: string }
type Registrant = { name: string; organisation: string; email: string; phone: string; address: string; city: string; region: string; postal_code: string; country: string }

function readContact(raw: unknown): Contact {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const c = { name: text(o.name, 120), email: text(o.email, 200).toLowerCase(), phone: text(o.phone, 40), company: text(o.company, 160) }
  if (!c.name) throw new HttpError(400, 'Add your full name.')
  if (!EMAIL_RE.test(c.email)) throw new HttpError(400, 'Enter a valid email address.')
  if (!/^[+0-9 ()-]{7,40}$/.test(c.phone)) throw new HttpError(400, 'Enter a phone number we can reach you on.')
  return c
}

function readRegistrant(raw: unknown, contact: Contact): Registrant {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const same = o.same_as_contact === true
  const r: Registrant = {
    name: same ? contact.name : text(o.name, 120),
    organisation: text(o.organisation, 160) || (same ? contact.company : ''),
    email: same ? contact.email : text(o.email, 200).toLowerCase(),
    phone: same ? contact.phone : text(o.phone, 40),
    address: text(o.address, 200),
    city: text(o.city, 80),
    region: text(o.region, 80),
    postal_code: text(o.postal_code, 20),
    country: text(o.country, 2).toUpperCase(),
  }
  if (!r.name) throw new HttpError(400, 'Add the registrant name (the legal owner of the domain).')
  if (!EMAIL_RE.test(r.email)) throw new HttpError(400, 'Enter a valid registrant email.')
  if (!/^[+0-9 ()-]{7,40}$/.test(r.phone)) throw new HttpError(400, 'Enter the registrant phone number.')
  if (!r.address || !r.city) throw new HttpError(400, 'Add the registrant street address and city. Registries require them.')
  if (!COUNTRY_RE.test(r.country)) throw new HttpError(400, 'Choose the registrant country.')
  return r
}

function orderNumber() {
  const d = new Date()
  const ymd = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const tail = [...randomBytes(5)].map((b) => alphabet[b % alphabet.length]).join('')
  return `DOM-${ymd}-${tail}`
}

const money = (v: number | null, c: string) => (v === null ? 'to be confirmed' : `${c} ${v.toFixed(2)}`)

export async function placeOrder(body: Record<string, unknown>, domains: DomainSettings) {
  const priced = quote(body, domains)
  const customer = readContact(body.customer)
  const registrant = readRegistrant(body.registrant, customer)
  const payment = String(body.payment_preference || '')
  if (!(PAYMENT_PREFERENCES as readonly string[]).includes(payment)) throw new HttpError(400, 'Choose how you would like to pay.')
  if (body.accept_terms !== true) throw new HttpError(400, 'Please accept the order terms.')
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 2000) : ''

  // Check again now: a name may have been taken since the search.
  const toRegister = priced.items.filter((i) => i.action === 'register')
  const byLabel = new Map<string, string[]>()
  for (const i of toRegister) byLabel.set(i.label, [...(byLabel.get(i.label) || []), i.tld])
  const status: Record<string, string> = {}
  for (const [label, tlds] of byLabel) {
    const res = await checkAvailability(label, tlds)
    for (const t of tlds) status[`${label}.${t}`] = res[t]
  }
  const taken = toRegister.filter((i) => status[i.domain] === 'taken').map((i) => i.domain)
  if (taken.length) throw new HttpError(409, `${taken.join(', ')} ${taken.length === 1 ? 'is' : 'are'} no longer available. Remove ${taken.length === 1 ? 'it' : 'them'} from your cart, or choose Transfer if you own ${taken.length === 1 ? 'it' : 'them'}.`)

  const now = nowIso()
  const doc = {
    _id: newId(),
    order_number: orderNumber(),
    status: 'new',
    customer,
    registrant,
    items: priced.items.map((i) => ({ ...i, availability: i.action === 'register' ? status[i.domain] || 'unknown' : 'transfer', registered_on: null, expires_on: null })),
    order_addons: priced.order_addons,
    currency: priced.currency,
    upfront: priced.upfront,
    monthly: priced.monthly,
    has_unpriced: priced.has_unpriced,
    payment_preference: payment,
    customer_note: note || null,
    admin_notes: null,
    client_id: null,
    invoice_id: null,
    history: [{ at: now, by: 'Website', text: 'Order placed by the customer' }],
    created_at: now,
    updated_at: now,
  }
  const db = await getDb()
  await db.collection('domain_orders').insertOne(doc as never)

  if (emailConfigured()) {
    const lines = [
      `Hello ${customer.name.split(' ')[0]},`,
      '',
      `Thank you for your order ${doc.order_number} with Metlamarc Group.`,
      '',
      ...doc.items.map((i) => `- ${i.domain} (${i.action === 'transfer' ? 'transfer' : 'registration'}, ${i.years} ${i.years === 1 ? 'year' : 'years'}): ${money(i.domain_total, doc.currency)}`),
      ...doc.order_addons.map((x) => `- ${x.name}: ${money(x.total, doc.currency)}${x.period === 'month' ? ' per month' : ''}`),
      '',
      `Estimated total due now: ${doc.currency} ${doc.upfront.toFixed(2)}${doc.has_unpriced ? ' plus items we will confirm' : ''}`,
      '',
      'No payment has been taken. Our team will confirm availability and the final price, then send your invoice.',
      '',
      'Metlamarc Group',
    ]
    // Email is a courtesy; the order is saved either way.
    sendEmail(customer.email, `Order received: ${doc.order_number}`, lines.join('\n')).catch(() => {})
    if (process.env.ORDERS_NOTIFY_EMAIL) sendEmail(process.env.ORDERS_NOTIFY_EMAIL, `New domain order ${doc.order_number}`, `${customer.name} <${customer.email}> ordered:\n${doc.items.map((i) => i.domain).join('\n')}\n\nOpen Admin > Sales > Domain Orders.`).catch(() => {})
  }

  return { order_number: doc.order_number, email: customer.email, priced }
}
