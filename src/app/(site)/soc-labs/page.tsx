import type { Metadata } from 'next'
import { Backdrop, CtaBand, PageHero, ProcessSteps } from '@/components/blocks/blocks'
import Link from 'next/link'
import { Icon } from '@/components/ui/Icon'
import { Button, CheckList, Container, Section, SectionHeading, Tag, cn } from '@/components/ui/primitives'
import { socDomains, socEngagements, webIncidentSteps, type SocService } from '@/content/soc'
import { SocConsole } from '@/components/visuals/SocConsole'
import { PriceList } from '@/components/blocks/PriceList'
import { getSiteContent } from '@/server/siteConfig'
import { PhotoBand } from '@/components/media/PhotoBand'

export const metadata: Metadata = {
  title: 'SOC Labs Security Operations',
  description:
    'Metlamarc SOC Labs: managed detection and response, Wazuh SIEM, website malware removal and firewall, patching, penetration testing, incident response, compliance readiness and security training.',
}

const process = [
  { title: 'Scope', text: 'Agree assets, coverage, escalation contacts and reporting needs.' },
  { title: 'Onboard', text: 'Deploy lightweight agents and connect log sources securely.' },
  { title: 'Baseline & tune', text: 'Learn normal behaviour and tune rules to reduce noise.' },
  { title: 'Monitor & report', text: 'Triage alerts, escalate what matters and report regularly.' },
]

export const revalidate = 300

export default async function SocLabsPage() {
  const { prices } = await getSiteContent()
  return (
    <>
      <PageHero
        eyebrow="Metlamarc SOC Labs"
        title={
          <>
            Intelligence. Visibility. <span className="text-gradient">Protection.</span>
          </>
        }
        lead="Our Security Operations Centre monitors, detects and helps you respond to threats, keeping your business safe and resilient. Operated on infrastructure Metlamarc manages itself."
        actions={
          <>
            <Button href="/contact/?topic=soc-assessment">Request a Security Assessment</Button>
            <Button href="#capabilities" variant="secondary" icon={null}>
              Explore Capabilities
            </Button>
          </>
        }
        aside={
          <div>
            <SocConsole />
            <p className="mt-3 text-center font-mono text-[0.65rem] tracking-wider text-slate-500">Sanitized demonstration with sample data</p>
          </div>
        }
      />

      <div className="sticky top-18 z-30 border-b border-mist-200 bg-white/90 backdrop-blur-xl">
        <Container>
          <nav aria-label="SOC Labs services" className="flex gap-1 overflow-x-auto py-3">
            {socDomains.map((d) => (
              <Link key={d.id} href={`#${d.id}`} className="shrink-0 rounded-full px-4 py-2 text-sm font-medium text-ink-700 hover:bg-mist-100">
                {d.eyebrow}
              </Link>
            ))}
            <Link href="#engagements" className="shrink-0 rounded-full px-4 py-2 text-sm font-medium text-ink-700 hover:bg-mist-100">
              Engagements
            </Link>
          </nav>
        </Container>
      </div>

      <Section id="capabilities" className="py-16 sm:py-20">
        <Container>
          <SectionHeading
            eyebrow="Capabilities"
            title="Security operations, end to end."
            lead={`${socDomains.reduce((n, d) => n + d.services.length, 0)} services across detection, prevention, website protection and governance. Pick one, or let us run the whole programme.`}
          />
        </Container>
      </Section>

      {socDomains.map((d, i) =>
        d.id === 'web-security' ? (
          <Section key={d.id} id={d.id} tone="dark" className="scroll-mt-32 py-16 sm:py-20">
            <Backdrop />
            <Container className="relative">
              <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:items-end">
                <SectionHeading eyebrow={d.eyebrow} title={d.title} lead={d.lead} />
                <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {webIncidentSteps.map((st, n) => (
                    <li key={st.title} className="glass rounded-xl p-3.5">
                      <p className="font-mono text-[0.65rem] text-electric-300">0{n + 1}</p>
                      <p className="mt-1 text-sm font-bold text-white">{st.title}</p>
                      <p className="mt-1 text-xs leading-5 text-slate-400">{st.text}</p>
                    </li>
                  ))}
                </ol>
              </div>
              <ServiceGrid services={d.services} dark />
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button href="/contact/?topic=soc-assessment&plan=SOC%20Labs%3A%20Website%20Protection">Protect My Website</Button>
                <Button href="/contact/?topic=soc-assessment&plan=SOC%20Labs%3A%20Hacked%20site%20recovery" variant="secondary" icon={null}>
                  My Site Has Been Hacked
                </Button>
              </div>
            </Container>
          </Section>
        ) : (
          <Section key={d.id} id={d.id} tone={i % 2 ? 'mist' : 'light'} className="scroll-mt-32 py-16 sm:py-20">
            <Container>
              <SectionHeading eyebrow={d.eyebrow} title={d.title} lead={d.lead} />
              <ServiceGrid services={d.services} />
            </Container>
          </Section>
        ),
      )}

      <Section id="engagements" tone="dark" className="scroll-mt-32 py-16 sm:py-20">
        <Backdrop />
        <Container className="relative">
          <SectionHeading eyebrow="Engagements" title="Ways to work with SOC Labs." align="center" />
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {socEngagements.map((e) => (
              <div key={e.name} className={cn('flex flex-col rounded-2xl p-5', e.featured ? 'bg-electric-500/10 ring-1 ring-electric-400/50' : 'glass')}>
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-lg font-bold">{e.name}</h3>
                  <Tag tone="dark">{e.tag}</Tag>
                </div>
                <p className="mt-2 flex-1 text-sm leading-6 text-slate-400">{e.text}</p>
                <CheckList tone="dark" items={e.points} className="mt-4 text-sm" />
                <Button href={`/contact/?topic=soc-assessment&plan=${encodeURIComponent(`SOC Labs: ${e.name}`)}`} variant={e.featured ? 'primary' : 'secondary'} className="mt-5 py-2.5 text-sm">
                  Enquire
                </Button>
              </div>
            ))}
          </div>
          <p className="mx-auto mt-8 max-w-2xl text-center text-sm text-slate-400">
            Coverage hours, escalation paths and response times are agreed per engagement and written into your service agreement. Some specialist services are delivered with vetted partners.
          </p>
        </Container>
      </Section>

      <Section>
        <Container>
          <SectionHeading eyebrow="Onboarding" title="From first call to full visibility." align="center" />
          <div className="mt-14">
            <ProcessSteps steps={process} />
          </div>
        </Container>
      </Section>

      <PriceList items={prices['soc-labs'] ?? []} quoteHref="/contact/?topic=soc-assessment" tone="light" title="SOC Labs pricing." />

      <Section tone="mist" className="py-10 sm:py-12">
        <Container>
          <div className="flex flex-col gap-4 rounded-2xl border border-mist-200 bg-white p-5 sm:flex-row sm:items-center sm:p-6">
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-ink-900 text-electric-300">
              <Icon name="lock" className="size-5" />
            </span>
            <div>
              <h2 className="text-base font-bold">Our own consoles stay private.</h2>
              <p className="mt-1 text-sm leading-6">
                SOC Labs monitoring platforms, including Wazuh, Grafana and Prometheus, are never exposed to the public internet. Everything shown on this
                site is a sanitized demonstration. Client reports are shared through secure channels agreed during onboarding.
              </p>
            </div>
          </div>
        </Container>
      </Section>

      <div className="bg-white pt-16 empty:hidden sm:pt-20">
        <PhotoBand slot="soc-labs-operations" />
      </div>

      <CtaBand
        title="Find out what is happening on your network."
        lead="Start with a security assessment and receive a prioritised, plain-language report."
        primary={{ label: 'Request a Security Assessment', href: '/contact/?topic=soc-assessment' }}
        secondary={{ label: 'Managed Infrastructure', href: '/services/managed-infrastructure/' }}
      />
    </>
  )
}

function ServiceGrid({ services, dark }: { services: SocService[]; dark?: boolean }) {
  return (
    <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {services.map((c) => (
        <div
          key={c.title}
          className={cn(
            'flex flex-col rounded-2xl p-5 transition-all hover:-translate-y-0.5',
            dark ? 'glass' : 'border border-mist-200 bg-white hover:shadow-[0_16px_40px_-20px_rgb(29_99_234/0.35)]',
          )}
        >
          <span className={cn('inline-flex size-10 items-center justify-center rounded-xl', dark ? 'bg-electric-500/15 text-electric-300' : 'bg-electric-50 text-electric-600')}>
            <Icon name={c.icon} className="size-5" />
          </span>
          <h3 className={cn('mt-4 font-bold', dark && 'text-white')}>{c.title}</h3>
          <p className={cn('mt-1.5 text-sm leading-6', dark && 'text-slate-400')}>{c.text}</p>
          <CheckList items={c.points} tone={dark ? 'dark' : undefined} className="mt-3 text-[0.8rem]" />
        </div>
      ))}
    </div>
  )
}
