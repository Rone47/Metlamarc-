import { HttpError, assertSameOrigin, clientIp, handle, json, rateLimit, readJson } from '@/server/http'
import { placeOrder } from '@/server/domainOrders'
import { getSiteContent } from '@/server/siteConfig'

// POST /api/domains/order/  Places a domain order from the cart.
// Prices are worked out on the server; nothing is charged here.

export const dynamic = 'force-dynamic'

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req)
  const body = await readJson(req, 30_000)
  // Honeypot: people never fill this hidden field.
  if (typeof body.website === 'string' && body.website.trim()) return json({ ok: true, order_number: 'received' })
  await rateLimit(`domain-order-ip:${clientIp(req)}`, 10, 600)
  const { domains } = await getSiteContent()
  if (!domains.enabled || !domains.orders_enabled) throw new HttpError(403, 'Online domain orders are paused. Use "Ask us" and our team will help.')
  const out = await placeOrder(body, domains)
  return json({ ok: true, order_number: out.order_number, email: out.email })
})
