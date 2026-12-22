import type { Metadata } from 'next'
import { CtaBand, PageHero } from '@/components/blocks/blocks'
import { Icon } from '@/components/ui/Icon'
import { Container, Section, SectionHeading } from '@/components/ui/primitives'
import { LEARN_CATEGORIES } from '@/content/learn'
import { getLearnLibrary } from '@/server/learn'
import { LearnBrowser } from './LearnBrowser'
import { CATEGORY_ICON, ResourceCard, toCard } from './learnShared'

export const revalidate = 300

export const metadata: Metadata = {
  title: 'Learning Hub',
  description: 'Free guides, integration docs, checklists and templates from Metlamarc Group: payments, DNS and email, server security, Docker and SOC operations.',
}

export default async function LearnPage() {
  const library = await getLearnLibrary()
  // The browser does not need article bodies.
  const cards = library.map(toCard)
  const featured = cards.filter((r) => r.featured).slice(0, 3)
  const downloadable = cards.length

  return (
    <>
      <PageHero
        eyebrow="Learning Hub"
        title={
          <>
            Learn how modern technology <span className="text-gradient">is built and run.</span>
          </>
        }
        lead="Practical guides, integration docs, checklists and templates written by our engineers. Read them here, download them, and use them with your team."
        actions={
          <div className="flex flex-wrap gap-x-8 gap-y-3 text-sm text-slate-300">
            <span className="inline-flex items-center gap-2">
              <Icon name="book" className="size-5 text-electric-300" /> {cards.length} resources
            </span>
            <span className="inline-flex items-center gap-2">
              <Icon name="download" className="size-5 text-electric-300" /> {downloadable} free downloads
            </span>
            <span className="inline-flex items-center gap-2">
              <Icon name="learn" className="size-5 text-electric-300" /> Beginner to advanced
            </span>
          </div>
        }
      />

      {featured.length ? (
        <Section>
          <Container>
            <SectionHeading eyebrow="Start here" title="Featured resources." />
            <div className="mt-10 grid gap-5 lg:grid-cols-3">
              {featured.map((r) => (
                <ResourceCard key={r.slug} r={r} big />
              ))}
            </div>
          </Container>
        </Section>
      ) : null}

      <Section tone="mist">
        <Container>
          <SectionHeading eyebrow="The library" title="Browse everything." lead="Filter by type, level or topic. Every resource can be downloaded and shared inside your organisation." />
          <div className="mt-10">
            <LearnBrowser items={cards} />
          </div>
        </Container>
      </Section>

      <Section>
        <Container>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {LEARN_CATEGORIES.map((c) => (
              <div key={c.value} className="rounded-[var(--radius-card)] border border-mist-200 bg-white p-6">
                <span className="grid size-10 place-items-center rounded-xl bg-electric-50 text-electric-600">
                  <Icon name={CATEGORY_ICON[c.value]} className="size-5" />
                </span>
                <h3 className="mt-4 font-bold">{c.plural}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{c.description}</p>
              </div>
            ))}
          </div>
        </Container>
      </Section>

      <CtaBand title="Want us to implement it for you?" lead="Our team builds payment integrations, hardens servers, sets up email and runs security monitoring for organisations across the region." primary={{ label: 'Talk to an engineer', href: '/contact/' }} secondary={{ label: 'Explore services', href: '/services/' }} />
    </>
  )
}
