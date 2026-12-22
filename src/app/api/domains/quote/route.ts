import { HttpError, assertSameOrigin, clientIp, handle, json, rateLimit, readJson } from '@/server/http'
import { quote } from '@/server/domainOrders'
import { getSiteContent } from '@/server/siteConfig'

// POST /api/domains/quote/  { items: [{ domain, action, years, addons }], order_addons }
// Prices the cart from the admin's price list. Used by the cart page so the
// totals shown are the same ones the order will be saved with.

export const dynamic = 'force-dynamic'

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req)
  await rateLimit(`domain-quote-ip:${clientIp(req)}`, 120, 600)
  const body = await readJson(req, 20_000)
  const { domains } = await getSiteContent()
  if (!domains.enabled) throw new HttpError(404, 'Domains are turned off.')
  return json({
    ...quote(body, domains),
    addons: domains.addons.filter((a) => a.enabled),
    orders_enabled: domains.orders_enabled,
    terms: domains.terms,
    show_prices: domains.show_prices,
  })
})
