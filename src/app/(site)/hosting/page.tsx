import type { Metadata } from 'next'
import Link from 'next/link'
import { CtaBand, PageHero } from '@/components/blocks/blocks'
import { Icon } from '@/components/ui/Icon'
import { Button, CheckList, Container, IconBadge, Section, SectionHeading, cn } from '@/components/ui/primitives'
import { formatHostingPrice, type HostingPlanData } from '@/lib/hostingPlans'
import { getSiteContent } from '@/server/siteConfig'
import { site } from '@/content/site'
import { PhotoBand } from '@/components/media/PhotoBand'

export const metadata: Metadata = {
  title: 'Hosting, Domains & Email',
  description: 'Web hosting, VPS, managed servers, domains, SSL, business email and managed infrastructure from Metlamarc Group.',
}

function PlanCard({ plan, categoryId }: { plan: HostingPlanData; categoryId: string }) {
  const planRef = encodeURIComponent(`${categoryId}:${plan.name}`)
  const quoteHref = `/contact/?topic=hosting&plan=${planRef}`
  const orderHref = `/contact/?topic=hosting&plan=${planRef}&intent=order`
  const priced = plan.show_price && plan.price !== null
  const showOrder = priced && plan.allow_order
  const showQuote = !priced || plan.allow_quote
  const period = plan.period === 'once' ? 'one-off' : plan.period
  return (
    <div
      className={cn(
        'relative flex flex-col rounded-[var(--radius-card)] border bg-white p-7',
        plan.highlighted ? 'border-electric-500 shadow-[0_20px_50px_-20px_rgb(29_99_234/0.45)]' : 'border-mist-200',
      )}
    >
      {plan.highlighted ? (
        <span className="absolute -top-3 left-7 rounded-full bg-electric-600 px-3 py-1 font-mono text-[0.65rem] uppercase tracking-wider text-white">
          Recommended
        </span>
      ) : null}
      <h3 className="text-lg font-bold">{plan.name}</h3>
      {plan.summary ? <p className="mt-1.5 text-sm">{plan.summary}</p> : null}

      <div className="mt-6 border-y border-mist-200 py-5">
        {priced ? (
          <>
            <p className="flex flex-wrap items-baseline gap-x-1.5">
              {plan.price_from ? <span className="text-sm font-semibold text-slate-500">From</span> : null}
              <span className="text-3xl font-extrabold text-ink-900">{plan.price === 0 ? 'Free' : formatHostingPrice(plan.price as number, plan.currency)}</span>
              {plan.price ? <span className="text-sm text-slate-500">/ {period}</span> : null}
            </p>
            {plan.setup_fee ? <p className="mt-1 text-xs text-slate-500">+ {formatHostingPrice(plan.setup_fee, plan.currency)} one-off setup</p> : null}
            {plan.price_note ? <p className="mt-1 text-xs text-slate-500">{plan.price_note}</p> : null}
          </>
        ) : (
          <p>
            <span className="text-lg font-bold text-ink-900">Pricing on request</span>
            <span className="mt-1 block text-xs text-slate-500">We’ll quote to your requirements.</span>
          </p>
        )}
        {priced && plan.specs.length ? (
          <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
            {plan.specs.map((sp) => (
              <div key={sp.label}>
                <dt className="text-xs text-slate-500">{sp.label}</dt>
                <dd className="font-semibold text-ink-900">{sp.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>

      <CheckList items={plan.features} className="mt-6 flex-1 text-sm" />
      <div className="mt-8 grid gap-2.5">
        {showOrder ? (
          <Button href={orderHref} variant={plan.highlighted ? 'primary' : 'ghost'}>
            Order Now
          </Button>
        ) : null}
        {showQuote ? (
          showOrder ? (
            <Link href={quoteHref} className="inline-flex items-center justify-center gap-1.5 py-1.5 text-sm font-semibold text-electric-600 hover:underline">
              Need something custom? Request a Quote <Icon name="arrow" className="size-4" />
            </Link>
          ) : (
            <Button href={quoteHref} variant={plan.highlighted ? 'primary' : 'ghost'}>
              Request a Quote
            </Button>
          )
        ) : null}
      </div>
    </div>
  )
}

export const revalidate = 300

export default async function HostingPage() {
  const hostingCategories = (await getSiteContent()).hosting.categories
  return (
    <>
      <PageHero
        eyebrow="Hosting store"
        title={
          <>
            Hosting you can <span className="text-gradient">rely on.</span>
          </>
        }
        lead="Web hosting, VPS, managed servers, domains, SSL and business email, all run on infrastructure Metlamarc operates and monitors itself."
        actions={
          <>
            <Button href={`#${hostingCategories[0]?.id ?? 'web-hosting'}`}>Browse Plans</Button>
            <Button href={site.portalUrl} variant="secondary" icon="lock">
              Existing Client Login
            </Button>
          </>
        }
        aside={
          <form action="/domains/search/" method="get" role="search" className="glass rounded-[var(--radius-card)] p-8">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-electric-300">Find your domain</p>
            <h2 className="mt-3 text-2xl font-bold">Start with the right name.</h2>
            <label htmlFor="domain" className="sr-only">
              Domain name
            </label>
            <div className="mt-6 flex overflow-hidden rounded-full bg-white p-1.5">
              <input
                id="domain"
                name="q"
                autoComplete="off"
                spellCheck={false}
                required
                placeholder="yourbusiness.co.ke"
                className="min-w-0 flex-1 bg-transparent px-4 text-ink-900 outline-none placeholder:text-slate-400"
              />
              <button type="submit" className="rounded-full bg-electric-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-electric-700">
                Search
              </button>
            </div>
            <p className="mt-4 text-xs text-slate-400">
              See what is free across .co.ke, .com, .africa and more, with yearly prices.{' '}
              <Link href="/domains/" className="text-electric-300 hover:text-white">
                All extensions
              </Link>
            </p>
          </form>
        }
      />

      <div className="sticky top-18 z-30 border-b border-mist-200 bg-white/90 backdrop-blur-xl">
        <Container>
          <nav aria-label="Hosting categories" className="flex gap-1 overflow-x-auto py-3">
            {hostingCategories.map((c) => (
              <Link
                key={c.id}
                href={`#${c.id}`}
                className="inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-ink-700 hover:bg-mist-100"
              >
                <Icon name={c.icon} className="size-4 text-electric-600" />
                {c.name}
              </Link>
            ))}
          </nav>
        </Container>
      </div>

      {hostingCategories.map((category, idx) => (
        <Section key={category.id} id={category.id} tone={idx % 2 ? 'mist' : 'light'} className="py-16 sm:py-20">
          <Container>
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div className="flex gap-5">
                <IconBadge name={category.icon} />
                <div>
                  <h2 className="text-2xl font-extrabold sm:text-3xl">{category.name}</h2>
                  <p className="mt-1 font-semibold text-electric-600">{category.tagline}</p>
                  <p className="mt-3 max-w-2xl leading-7">{category.description}</p>
                </div>
              </div>
            </div>
            <div className={cn('mt-10 grid gap-5', category.plans.length >= 3 ? 'md:grid-cols-3' : category.plans.length === 2 ? 'md:grid-cols-2' : 'md:max-w-md')}>
              {category.plans.map((plan) => (
                <PlanCard key={plan.id} plan={plan} categoryId={category.id} />
              ))}
            </div>
          </Container>
        </Section>
      ))}

      <Section>
        <Container>
          <SectionHeading eyebrow="Included" title="Every hosting service includes." align="center" />
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                { icon: 'lock', t: 'SSL by default', d: 'Encrypted connections on every site.' },
                { icon: 'layers', t: 'Backups', d: 'Scheduled backups with restore assistance.' },
                { icon: 'shield', t: 'Security hardening', d: 'Hardened servers monitored by SOC Labs tooling.' },
                { icon: 'message', t: 'Human support', d: 'Talk to engineers who run the platform.' },
              ] as const
            ).map((f) => (
              <div key={f.t} className="rounded-[var(--radius-card)] border border-mist-200 p-6 text-center">
                <Icon name={f.icon} className="mx-auto size-7 text-electric-600" />
                <h3 className="mt-4 font-bold">{f.t}</h3>
                <p className="mt-1.5 text-sm">{f.d}</p>
              </div>
            ))}
          </div>
        </Container>
      </Section>

      <div className="bg-white pt-16 empty:hidden sm:pt-20">
        <PhotoBand slot="hosting-infrastructure" />
      </div>

      <CtaBand
        title="Not sure which plan fits?"
        lead="Tell us about your site or application and we’ll recommend and quote the right hosting."
        primary={{ label: 'Get a Hosting Recommendation', href: '/contact/?topic=hosting' }}
        secondary={{ label: 'Managed Infrastructure', href: '/services/managed-infrastructure/' }}
      />
    </>
  )
}
