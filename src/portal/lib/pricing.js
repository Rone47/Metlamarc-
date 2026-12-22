export const QUOTE_STATUS_LABELS = {
  draft: 'Draft',
  sent: 'Sent',
  accepted: 'Accepted',
  declined: 'Declined',
  expired: 'Expired',
}

const round2 = (n) => Math.round(n * 100) / 100

/** Lines that count towards the total: not section headings, not optional extras. */
export const billableItems = (items) => items.filter((it) => it.kind !== 'section' && !it.optional)

/** Totals split by billing: one-off, monthly and yearly; optional extras listed separately. */
export function quoteBreakdown(items) {
  const out = { once: 0, month: 0, year: 0, optional: 0, optionalCount: 0 }
  for (const it of items) {
    if (it.kind === 'section') continue
    const amount = Number(it.amount) || 0
    if (it.optional) {
      out.optional += amount
      out.optionalCount++
      continue
    }
    out[it.billing === 'month' || it.billing === 'year' ? it.billing : 'once'] += amount
  }
  for (const k of ['once', 'month', 'year', 'optional']) out[k] = round2(out[k])
  return out
}

export function computeQuoteTotals(allItems, discountType, discountValue) {
  const items = billableItems(allItems)
  const subtotal = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  const rawDiscount = Number(discountValue) || 0

  let discountAmount = 0
  if (discountType === 'percent') {
    discountAmount = subtotal * (Math.min(Math.max(rawDiscount, 0), 100) / 100)
  } else if (discountType === 'fixed') {
    discountAmount = Math.min(Math.max(rawDiscount, 0), subtotal)
  }

  return {
    subtotal,
    discountAmount,
    total: subtotal - discountAmount,
  }
}

export function isQuoteExpired(quote) {
  if (!quote.valid_until) return false
  if (quote.status === 'accepted' || quote.status === 'declined') return false
  const validUntil = new Date(quote.valid_until)
  validUntil.setHours(23, 59, 59, 999)
  return validUntil < new Date()
}
