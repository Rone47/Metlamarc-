import type { Metadata } from 'next'
import { CtaBand, PageHero } from '@/components/blocks/blocks'
import { Icon, type IconName } from '@/components/ui/Icon'
import { Button, Container, IconBadge, Section, SectionHeading } from '@/components/ui/primitives'
import { site } from '@/content/site'
import { PhotoBand } from '@/components/media/PhotoBand'
import { Leadership, TeamDots } from './Leadership'

export const metadata: Metadata = {
  title: 'About',
  description: 'Metlamarc Group is a technology group delivering managed infrastructure, cybersecurity, software engineering, cloud and digital transformation.',
}

const divisions: { icon: IconName; name: string; text: string }[] = [
  { icon: 'code', name: 'Metlamarc Engineering', text: 'Custom software, web and mobile products, integrations and AI automation.' },
  { icon: 'server', name: 'Metlamarc Infrastructure & Hosting', text: 'Managed servers, cloud and DevOps, hosting, domains and business email.' },
  { icon: 'shield', name: 'Metlamarc SOC Labs', text: 'Security monitoring, SIEM, vulnerability assessment and incident investigation.' },
]

const values: { icon: IconName; title: string; text: string }[] = [
  { icon: 'target', title: 'Quality', text: 'We build things properly, document them and stand behind them.' },
  { icon: 'eye', title: 'Integrity', text: 'Honest advice and honest claims, including when the answer is “you don’t need this”.' },
  { icon: 'lock', title: 'Security by default', text: 'Security is part of the definition of done, not an optional extra.' },
  { icon: 'users', title: 'Customer focus', text: 'We measure success by our clients’ outcomes, not our output.' },
  { icon: 'spark', title: 'Innovation', text: 'We adopt new technology where it is reliable and worth it.' },
  { icon: 'handshake', title: 'Teamwork', text: 'One team across engineering, infrastructure and security.' },
]

export default function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About Metlamarc Group"
        title={<>Engineering technology. <span className="text-gradient">Securing possibilities.</span></>}
        lead="Metlamarc Group is a technology group that builds, manages and secures the digital infrastructure organisations depend on, combining software engineering, managed infrastructure and security operations under one accountable team."
        actions={<Button href="/contact/">Work With Us</Button>}
      />

      <Section>
        <Container>
          <div className="grid grid-cols-1 gap-14 lg:grid-cols-2">
            <SectionHeading eyebrow="Our story" title="From software studio to technology group." />
            <div className="space-y-5 text-lg leading-8">
              <p>
                Metlamarc began as a software engineering practice, building custom platforms, websites and applications for businesses. As our clients grew,
                so did what they needed from us: somewhere reliable to run their systems, and someone to keep them secure.
              </p>
              <p>
                So we built our own infrastructure, including servers, hosting, billing and a security monitoring platform, and now operate it for clients. That platform
                became Metlamarc SOC Labs and our managed infrastructure and hosting services.
              </p>
              <p>Today Metlamarc Group serves clients across {site.locations.join(' and ')}, with one team accountable for building, running and protecting their technology.</p>
            </div>
          </div>
        </Container>
        <PhotoBand slot="about-story" spaced />
      </Section>

      <Section tone="mist">
        <Container>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-[var(--radius-card)] bg-ink-900 p-9 text-slate-300">
              <p className="eyebrow !text-electric-300">Mission</p>
              <p className="mt-4 text-xl font-semibold leading-8 text-white">
                To deliver reliable, secure and scalable technology that helps organisations operate with confidence and grow.
              </p>
            </div>
            <div className="rounded-[var(--radius-card)] border border-mist-200 bg-white p-9">
              <p className="eyebrow">Vision</p>
              <p className="mt-4 text-xl font-semibold leading-8 text-ink-900">
                To be the technology group businesses and institutions trust to build, run and protect what matters most to them.
              </p>
            </div>
          </div>
        </Container>
      </Section>

      <Section>
        <Container>
          <SectionHeading eyebrow="The group" title="Three practices. One team." align="center" />
          <div className="mt-14 grid gap-5 md:grid-cols-3">
            {divisions.map((d) => (
              <div key={d.name} className="rounded-[var(--radius-card)] border border-mist-200 p-8">
                <IconBadge name={d.icon} />
                <h3 className="mt-6 text-lg font-bold">{d.name}</h3>
                <p className="mt-2 leading-7">{d.text}</p>
              </div>
            ))}
          </div>
        </Container>
      </Section>

      <Section tone="mist">
        <Container>
          <SectionHeading eyebrow="Values" title="How we work." />
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {values.map((v) => (
              <div key={v.title} className="flex gap-4 rounded-[var(--radius-card)] border border-mist-200 bg-white p-6">
                <Icon name={v.icon} className="mt-0.5 size-6 shrink-0 text-electric-600" />
                <div>
                  <h3 className="font-bold">{v.title}</h3>
                  <p className="mt-1.5 text-[0.95rem] leading-7">{v.text}</p>
                </div>
              </div>
            ))}
          </div>
        </Container>
      </Section>

      <Section>
        <Container>
          <SectionHeading
            eyebrow="Leadership"
            title="Meet Our Team"
            lead="The people who answer directly for the quality, security and reliability of every engagement."
            align="center"
          />
          <TeamDots />
          <Leadership />
        </Container>
      </Section>

      <CtaBand />
    </>
  )
}
