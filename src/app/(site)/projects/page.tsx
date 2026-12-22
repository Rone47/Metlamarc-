import type { Metadata } from 'next'
import { CtaBand, PageHero } from '@/components/blocks/blocks'
import { CaseStudy } from '@/components/blocks/CaseStudy'
import { Icon } from '@/components/ui/Icon'
import { Button, Card, Container, Section, SectionHeading, Tag } from '@/components/ui/primitives'
import { publishedProjects } from '@/content/projects'
import { getSiteContent } from '@/server/siteConfig'
import { PublishedCaseStudies } from './PublishedCaseStudies'

export const revalidate = 300

export const metadata: Metadata = {
  title: 'Projects & Case Studies',
  description: 'Platforms and infrastructure built and operated by Metlamarc Group.',
}

export default async function ProjectsPage() {
  const { projects } = await getSiteContent()
  return (
    <>
      <PageHero
        eyebrow="Projects & case studies"
        title={<>Real projects. <span className="text-gradient">Real systems in production.</span></>}
        lead="A selection of platforms we have engineered and operate. Client case studies are published with each client’s approval."
        actions={<Button href="/contact/">Start Your Project</Button>}
      />

      <Section>
        <Container className="grid gap-6 lg:grid-cols-2">
          {publishedProjects.map((p, i) => (
            <CaseStudy key={p.slug} study={p} flip={i % 2 === 1} />
          ))}
          <PublishedCaseStudies offset={publishedProjects.length} />

          <div className="rounded-[var(--radius-card)] border border-dashed border-mist-200 bg-mist-50 p-8 text-center lg:col-span-2">
            <Icon name="briefcase" className="mx-auto size-8 text-electric-600" />
            <h2 className="mt-4 text-xl font-bold">More client case studies coming soon</h2>
            <p className="mx-auto mt-2 max-w-xl leading-7">
              We have delivered platforms across fintech, e-commerce and ministry. Detailed write-ups are published as clients approve them. Ask us for
              references relevant to your project.
            </p>
            <Button href="/contact/?topic=references" variant="ghost" className="mt-6">
              Request References
            </Button>
          </div>
        </Container>
      </Section>

      {projects.length ? (
        <Section tone="mist">
          <Container>
            <SectionHeading eyebrow="Recent work" title="More projects we have delivered" lead="A selection of client work, shared with permission." />
            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {projects.map((p) => (
                <Card key={p.id} className="flex flex-col">
                  <div className="flex flex-wrap items-center gap-2">
                    {p.service ? <Tag>{p.service}</Tag> : null}
                    <span className={p.live ? 'text-xs font-semibold text-emerald-600' : 'text-xs font-semibold text-slate-500'}>{p.live ? 'Live' : 'In progress'}</span>
                    {p.year ? <span className="ml-auto font-mono text-xs text-slate-400">{p.year}</span> : null}
                  </div>
                  <h3 className="mt-4 text-lg font-bold">{p.title}</h3>
                  {p.client ? <p className="mt-1 text-sm font-medium text-slate-500">{p.client}</p> : null}
                  {p.summary ? <p className="mt-3 flex-1 leading-7">{p.summary}</p> : <span className="flex-1" />}
                  {p.url ? (
                    <a href={p.url} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-electric-600 hover:text-electric-700">
                      Visit site <Icon name="external" className="size-4" />
                    </a>
                  ) : null}
                </Card>
              ))}
            </div>
          </Container>
        </Section>
      ) : null}

      <CtaBand title="Have a project in mind?" secondary={{ label: 'Explore Services', href: '/services/' }} />
    </>
  )
}
