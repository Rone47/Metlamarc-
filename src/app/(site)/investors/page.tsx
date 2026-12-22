import type { Metadata } from 'next'
import { Backdrop, CtaBand, PageHero } from '@/components/blocks/blocks'
import { Icon, type IconName } from '@/components/ui/Icon'
import { Button, CheckList, Container, IconBadge, Section, SectionHeading } from '@/components/ui/primitives'
import { PhotoBand } from '@/components/media/PhotoBand'

export const metadata: Metadata = {
  title: 'Partners & Investors',
  description: 'Partner with or invest in Metlamarc Group: managed infrastructure, cybersecurity and software engineering.',
}

const thesis: { icon: IconName; title: string; text: string }[] = [
  { icon: 'layers', title: 'Integrated model', text: 'Hosting, managed infrastructure, SOC Labs and engineering reinforce one another: each client relationship can grow across services.' },
  { icon: 'activity', title: 'Recurring revenue lines', text: 'Hosting, managed services and security monitoring are subscription-based, complementing project engineering revenue.' },
  { icon: 'server', title: 'Owned operating platform', text: 'We run our own hosting, billing and security infrastructure rather than reselling a platform we cannot control.' },
  { icon: 'shield', title: 'Security as a growth driver', text: 'Rising security expectations create demand for monitoring and assessment services that smaller organisations cannot build in-house.' },
]

const partnerTypes: { icon: IconName; title: string; text: string; points: string[] }[] = [
  { icon: 'handshake', title: 'Technology partners', text: 'Vendors and platforms that want an implementation and operations partner.', points: ['Joint solutions', 'Implementation services', 'Co-marketing'] },
  { icon: 'users', title: 'Referral & reseller partners', text: 'Agencies, consultants and IT firms that want to offer hosting, security or engineering.', points: ['Referral arrangements', 'White-label hosting', 'Shared delivery'] },
  { icon: 'server', title: 'Infrastructure partners', text: 'Data centre, connectivity and cloud providers supporting our platform growth.', points: ['Capacity partnerships', 'Regional expansion', 'Resilience'] },
  { icon: 'chart', title: 'Investors', text: 'Investors interested in technology services with recurring revenue in growth markets.', points: ['Investor briefing on request', 'Growth plan and use of funds', 'Governance and reporting'] },
]

export default function InvestorsPage() {
  return (
    <>
      <PageHero
        eyebrow="Partners & investors"
        title={<>Building the technology group <span className="text-gradient">businesses depend on.</span></>}
        lead="Metlamarc Group brings managed infrastructure, cybersecurity and software engineering together under one roof. We are looking for partners and investors who share a long-term view."
        actions={
          <>
            <Button href="/contact/?topic=investor">Request an Investor Briefing</Button>
            <Button href="/contact/?topic=partnership" variant="secondary" icon={null}>Become a Partner</Button>
          </>
        }
      />

      <Section>
        <Container>
          <SectionHeading eyebrow="Why Metlamarc" title="The opportunity." lead="A services group designed for long-term client relationships, not one-off transactions." />
          <div className="mt-14 grid gap-5 md:grid-cols-2">
            {thesis.map((t) => (
              <div key={t.title} className="flex gap-5 rounded-[var(--radius-card)] border border-mist-200 p-7">
                <IconBadge name={t.icon} />
                <div>
                  <h3 className="text-lg font-bold">{t.title}</h3>
                  <p className="mt-2 leading-7">{t.text}</p>
                </div>
              </div>
            ))}
          </div>
        </Container>
      </Section>

      <Section tone="dark">
        <Backdrop />
        <Container className="relative">
          <SectionHeading eyebrow="Partnership models" title="Ways to work together." align="center" />
          <div className="mt-14 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {partnerTypes.map((p) => (
              <div key={p.title} className="glass flex flex-col rounded-[var(--radius-card)] p-7">
                <Icon name={p.icon} className="size-7 text-electric-300" />
                <h3 className="mt-5 text-lg font-bold">{p.title}</h3>
                <p className="mt-2 flex-1 text-sm leading-6 text-slate-400">{p.text}</p>
                <CheckList tone="dark" items={p.points} className="mt-5 text-sm" />
              </div>
            ))}
          </div>
        </Container>
      </Section>

      <Section tone="mist">
        <Container>
          <div className="rounded-[2rem] border border-mist-200 bg-white p-8 sm:p-12">
            <h2 className="text-2xl font-bold">Investor information</h2>
            <p className="mt-3 max-w-3xl leading-7">
              Financial information, growth plans and governance details are shared directly with qualified investors under appropriate confidentiality.
              Contact us to arrange a briefing with the leadership team.
            </p>
            <Button href="/contact/?topic=investor" className="mt-7">Contact Leadership</Button>
          </div>
        </Container>
      </Section>

      <div className="bg-white pt-16 empty:hidden sm:pt-20">
        <PhotoBand slot="investors-company" />
      </div>

      <CtaBand title="Let’s build a stronger digital future together." primary={{ label: 'Get in Touch', href: '/contact/?topic=partnership' }} secondary={{ label: 'About Metlamarc', href: '/about/' }} />
    </>
  )
}
