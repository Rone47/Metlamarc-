import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CtaBand, PageHero, ProcessSteps, ServiceCard } from '@/components/blocks/blocks'
import { PriceList } from '@/components/blocks/PriceList'
import { Icon } from '@/components/ui/Icon'
import { Button, CheckList, Container, IconBadge, Section, SectionHeading } from '@/components/ui/primitives'
import { detailServices } from '@/content/services'
import { getService, getSiteContent } from '@/server/siteConfig'

type Props = { params: Promise<{ slug: string }> }

// Built-in services are prerendered; services added in the admin render on first visit.
export const dynamicParams = true
export const revalidate = 300

export function generateStaticParams() {
  return detailServices.map((s) => ({ slug: s.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const service = await getService((await params).slug)
  if (!service) return {}
  return { title: service.name, description: service.intro }
}

export default async function ServicePage({ params }: Props) {
  const service = await getService((await params).slug)
  if (!service || !service.hasDetailPage) notFound()

  const { services, prices } = await getSiteContent()
  const related = service.related.map((slug) => services.find((s) => s.slug === slug)).filter((s) => s !== undefined)

  return (
    <>
      <PageHero
        crumbs={[{ label: 'Services', href: '/services/' }, { label: service.name, href: service.href }]}
        eyebrow={service.name}
        title={service.headline}
        lead={service.intro}
        actions={
          <>
            <Button href={`/contact/?topic=${service.slug}`}>Enquire About {service.name}</Button>
            {service.process.length ? (
              <Button href="#process" variant="secondary" icon={null}>
                How It Works
              </Button>
            ) : null}
          </>
        }
        aside={
          service.problem.points.length ? (
          <div className="glass rounded-[var(--radius-card)] p-8">
            <IconBadge name={service.icon} tone="dark" />
            <p className="mt-6 font-mono text-xs uppercase tracking-[0.18em] text-electric-300">{service.problem.title}</p>
            <ul className="mt-4 space-y-3.5">
              {service.problem.points.map((p) => (
                <li key={p} className="flex gap-3 text-[0.95rem] leading-6 text-slate-300">
                  <Icon name="target" className="mt-0.5 size-4 shrink-0 text-alert-400" />
                  {p}
                </li>
              ))}
            </ul>
          </div>
          ) : undefined
        }
      />

      {service.availability !== 'available' ? (
        <div className="border-b border-amber-200 bg-amber-50">
          <Container>
            <p className="py-3 text-sm font-medium text-amber-900">
              {service.availability === 'paused'
                ? 'We are not taking new engagements for this service at the moment. Contact us to join the waiting list.'
                : 'Limited capacity: new engagements for this service are scheduled as capacity allows.'}
            </p>
          </Container>
        </div>
      ) : null}

      {service.solution.pillars.length ? (
      <Section>
        <Container>
          <div className="grid grid-cols-1 gap-14 lg:grid-cols-[1fr_1.4fr]">
            <SectionHeading eyebrow="Our solution" title={service.solution.title} lead={service.solution.text} />
            <div className="grid gap-5 sm:grid-cols-2">
              {service.solution.pillars.map((p, i) => (
                <div key={p.title} className="rounded-[var(--radius-card)] border border-mist-200 p-6">
                  <span className="font-mono text-sm text-electric-600">{String(i + 1).padStart(2, '0')}</span>
                  <h3 className="mt-3 text-lg font-bold">{p.title}</h3>
                  <p className="mt-2 leading-7">{p.text}</p>
                </div>
              ))}
            </div>
          </div>
        </Container>
      </Section>
      ) : null}

      {service.deliverables.length || service.audience.length ? (
      <Section tone="mist">
        <Container>
          <div className="grid grid-cols-1 gap-14 lg:grid-cols-2">
            <div>
              <SectionHeading eyebrow="Deliverables" title="What you receive." />
              <CheckList items={service.deliverables} className="mt-8 text-[1.02rem]" />
            </div>
            <div>
              <SectionHeading eyebrow="Who it’s for" title="Designed for." />
              <div className="mt-8 space-y-4">
                {service.audience.map((a) => (
                  <div key={a} className="flex items-center gap-4 rounded-2xl border border-mist-200 bg-white p-5">
                    <Icon name="users" className="size-5 shrink-0 text-electric-600" />
                    <span className="font-medium text-ink-900">{a}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Container>
      </Section>
      ) : null}

      {service.process.length ? (
      <Section id="process">
        <Container>
          <SectionHeading eyebrow="Engagement process" title="How an engagement runs." align="center" />
          <div className="mt-14">
            <ProcessSteps steps={service.process} />
          </div>
        </Container>
      </Section>
      ) : null}

      <PriceList items={prices[service.slug] ?? []} quoteHref={`/contact/?topic=${service.slug}`} tone="light" />

      {related.length ? (
        <Section tone="mist">
          <Container>
            <SectionHeading eyebrow="Related services" title="Often combined with." />
            <div className="mt-12 grid gap-5 md:grid-cols-3">
              {related.map((s) => (
                <ServiceCard key={s.slug} service={s} />
              ))}
            </div>
          </Container>
        </Section>
      ) : null}

      <CtaBand
        title={`Ready to talk about ${service.name.toLowerCase()}?`}
        primary={{ label: 'Start an Enquiry', href: `/contact/?topic=${service.slug}` }}
        secondary={{ label: 'All Services', href: '/services/' }}
      />
    </>
  )
}
