import type { Metadata } from 'next'
import { CtaBand, PageHero, ProcessSteps } from '@/components/blocks/blocks'
import { Icon } from '@/components/ui/Icon'
import { Button, Container, Section, SectionHeading } from '@/components/ui/primitives'
import { categoryLabel, hardwareCategories } from '@/content/hardware'
import { getSiteContent } from '@/server/siteConfig'
import { PriceList } from '@/components/blocks/PriceList'
import { SourcingForm } from './SourcingForm'

export const revalidate = 300

export const metadata: Metadata = {
  title: 'Hardware & Sourcing',
  description: 'Laptops, servers, networking, storage, CCTV, power and licences sourced, configured and delivered by Metlamarc Group.',
}

const steps = [
  { title: 'Tell us what you need', text: 'Share models or the specification, quantity, budget and delivery date.' },
  { title: 'We source and quote', text: 'We compare suppliers and send a written quote with availability and lead time.' },
  { title: 'Configure', text: 'Optional imaging, setup, labelling and asset registration before delivery.' },
  { title: 'Deliver and support', text: 'Delivery to your site, installation on request, and warranty follow-up.' },
]

const availabilityLabel: Record<string, string> = { in_stock: 'In stock', on_order: 'On order', discontinued: 'Discontinued' }

function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount)
  } catch {
    return `${currency} ${amount}`
  }
}

export default async function HardwarePage() {
  const { hardware, settings, prices } = await getSiteContent()
  const grouped = hardwareCategories.map((c) => ({ ...c, items: hardware.filter((h) => h.category === c.value) })).filter((g) => g.items.length)

  return (
    <>
      <PageHero
        eyebrow="Hardware & Sourcing"
        title={<>The right equipment, <span className="text-gradient">sourced and set up.</span></>}
        lead="From a single laptop to a full server room, we find the right hardware at the right price, configure it to your standards and deliver it ready to work."
        actions={
          <>
            <Button href="#request">Request a Quote</Button>
            <Button href="#categories" variant="secondary" icon={null}>
              What We Source
            </Button>
          </>
        }
      />

      <Section tone="mist" id="categories">
        <Container>
          <SectionHeading eyebrow="Categories" title="What we source." lead="Tell us the specification or the outcome you need. We handle suppliers, logistics and setup." />
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {hardwareCategories.map((c) => (
              <div key={c.value} className="rounded-2xl border border-mist-200 bg-white p-5">
                <span className="grid size-10 place-items-center rounded-lg bg-electric-100 text-electric-700">
                  <Icon name={c.icon} className="size-5" />
                </span>
                <h3 className="mt-4 text-[0.98rem] font-semibold text-ink-900">{c.label}</h3>
                <p className="mt-1.5 text-sm leading-6 text-slate-600">{c.text}</p>
              </div>
            ))}
          </div>
        </Container>
      </Section>

      {grouped.length ? (
        <Section>
          <Container>
            <SectionHeading eyebrow="Catalog" title="Available to order." lead="Prices, where shown, are indicative. Your written quote confirms the final price and lead time." />
            <div className="mt-12 space-y-12">
              {grouped.map((g) => (
                <div key={g.value}>
                  <h3 className="flex items-center gap-2 text-lg font-bold">
                    <Icon name={g.icon} className="size-5 text-electric-600" />
                    {categoryLabel(g.value)}
                  </h3>
                  <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {g.items.map((item) => (
                      <article key={item.id} className="flex flex-col overflow-hidden rounded-2xl border border-mist-200 bg-white">
                        {item.image_url ? (
                          <img src={item.image_url} alt="" className="aspect-[4/3] w-full bg-mist-50 object-contain p-4" loading="lazy" />
                        ) : null}
                        <div className="flex flex-1 flex-col p-5">
                          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{[item.brand, item.model].filter(Boolean).join(' · ')}</p>
                          <h4 className="mt-1 font-semibold text-ink-900">{item.name}</h4>
                          {item.description ? <p className="mt-2 text-sm leading-6 text-slate-600">{item.description}</p> : null}
                          <div className="mt-auto flex items-center justify-between gap-3 pt-5 text-sm">
                            <span className="font-semibold text-ink-900">{item.price !== null && item.currency ? money(item.price, item.currency) : 'Price on request'}</span>
                            <span className="rounded-full bg-mist-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                              {availabilityLabel[item.availability] || item.availability}
                              {item.lead_time ? ` · ${item.lead_time}` : ''}
                            </span>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </Container>
        </Section>
      ) : null}

      <Section>
        <Container>
          <SectionHeading eyebrow="How it works" title="From request to delivery." align="center" />
          <div className="mt-14">
            <ProcessSteps steps={steps} />
          </div>
        </Container>
      </Section>

      <Section tone="mist" id="request">
        <Container className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
          <div>
            <SectionHeading eyebrow="Request a quote" title="Tell us what you need." lead="We reply with availability, pricing and delivery time. There is no obligation to order." />
            <ul className="mt-8 space-y-3 text-sm text-slate-700">
              {['Business and education volume orders', 'Imaging, setup and asset tagging on request', 'Delivery and installation', 'Warranty and replacement follow-up'].map((t) => (
                <li key={t} className="flex gap-3">
                  <Icon name="check" className="mt-0.5 size-4 shrink-0 text-electric-600" />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <SourcingForm email={settings.contact.email} />
        </Container>
      </Section>

      <PriceList items={prices.hardware ?? []} quoteHref="#request" title="Installation and service rates." />

      <CtaBand />
    </>
  )
}
