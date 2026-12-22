import type { Metadata } from 'next'
import { CtaBand, PageHero, ProcessSteps, ServiceCard } from '@/components/blocks/blocks'
import { Button, Container, Section, SectionHeading } from '@/components/ui/primitives'
import { getSiteContent } from '@/server/siteConfig'

export const revalidate = 300

export const metadata: Metadata = {
  title: 'Services',
  description: 'Managed infrastructure, cybersecurity and SOC Labs, software engineering, cloud and DevOps, hosting, IT consulting and AI automation.',
}

const models = [
  { title: 'Projects', text: 'Fixed-scope delivery with agreed milestones, from discovery to launch.' },
  { title: 'Managed services', text: 'Ongoing operation of infrastructure, hosting or security under a service agreement.' },
  { title: 'Retainers', text: 'Reserved engineering and advisory capacity for continuous improvement.' },
  { title: 'Assessments', text: 'Short, focused reviews: security, infrastructure or technology strategy.' },
]

export default async function ServicesPage() {
  const { services } = await getSiteContent()
  return (
    <>
      <PageHero
        eyebrow="Services"
        title={<>End-to-end technology, <span className="text-gradient">engineered and secured.</span></>}
        lead="Connected practices that cover how modern organisations build, run and protect their technology, delivered by one accountable team."
        actions={<Button href="/contact/">Discuss Your Requirements</Button>}
      />
      <Section tone="mist">
        <Container>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((s) => (
              <ServiceCard key={s.slug} service={s} />
            ))}
          </div>
        </Container>
      </Section>
      <Section>
        <Container>
          <SectionHeading eyebrow="Engagement models" title="Work with us the way that fits your organisation." align="center" />
          <div className="mt-14">
            <ProcessSteps steps={models} />
          </div>
        </Container>
      </Section>
      <CtaBand />
    </>
  )
}
