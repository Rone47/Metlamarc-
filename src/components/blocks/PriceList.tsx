import type { PublicPriceItem } from '@/lib/pricebook'
import { Button, Container, Section, SectionHeading } from '../ui/primitives'

// Standard prices published from Admin > Pricing & Quotes > Price list
// ("Show on website"). Nothing renders when a service has no public prices.

const money = (amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: Number.isInteger(amount) ? 0 : 2 }).format(amount)
  } catch {
    return `${currency} ${amount}`
  }
}

const per = (i: PublicPriceItem) => {
  const unit = i.unit && i.unit !== 'item' ? i.unit : ''
  if (i.billing === 'month') return unit && unit !== 'month' ? `per ${unit} / month` : 'per month'
  if (i.billing === 'year') return unit && unit !== 'year' ? `per ${unit} / year` : 'per year'
  return unit ? `per ${unit}` : 'one-off'
}

export function PriceList({ items, quoteHref, tone = 'mist', title = 'Standard pricing.' }: { items: PublicPriceItem[]; quoteHref: string; tone?: 'mist' | 'light'; title?: string }) {
  if (!items.length) return null
  return (
    <Section tone={tone} id="pricing" className="py-16 sm:py-20">
      <Container>
        <SectionHeading eyebrow="Pricing" title={title} lead="Typical rates. Every project is confirmed in a written quote, and we can quote for anything not listed here." />
        <div className="mt-10 overflow-hidden rounded-[var(--radius-card)] border border-mist-200 bg-white">
          <ul className="divide-y divide-mist-200">
            {items.map((i) => (
              <li key={i.id} className="flex flex-col gap-2 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold text-ink-900">{i.name}</p>
                  {i.description ? <p className="mt-0.5 text-sm text-slate-500">{i.description}</p> : null}
                </div>
                <p className="shrink-0 text-right">
                  {i.price_from ? <span className="mr-1 text-xs font-semibold text-slate-500">From</span> : null}
                  <span className="text-lg font-extrabold text-ink-900">{i.price === 0 ? 'Included' : money(i.price, i.currency)}</span>
                  <span className="ml-1.5 text-xs text-slate-500">{per(i)}</span>
                </p>
              </li>
            ))}
          </ul>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button href={quoteHref}>Request a Quote</Button>
          <p className="text-sm text-slate-500">Prices include applicable taxes.</p>
        </div>
      </Container>
    </Section>
  )
}
