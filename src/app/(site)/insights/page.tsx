import type { Metadata } from 'next'
import { ArticleCard, CtaBand, PageHero } from '@/components/blocks/blocks'
import { Container, Section } from '@/components/ui/primitives'
import { articles } from '@/content/insights'

export const metadata: Metadata = {
  title: 'Insights',
  description: 'Practical articles on cybersecurity, infrastructure, hosting and software engineering from Metlamarc Group.',
}

export default function InsightsPage() {
  const sorted = [...articles].sort((a, b) => b.date.localeCompare(a.date))
  return (
    <>
      <PageHero
        eyebrow="Insights"
        title={<>Practical thinking on <span className="text-gradient">security, infrastructure and software.</span></>}
        lead="Guidance from the team that builds and operates these systems every day."
      />
      <Section tone="mist">
        <Container className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {sorted.map((a) => (
            <ArticleCard key={a.slug} article={a} headingLevel="h2" />
          ))}
        </Container>
      </Section>
      <CtaBand title="Have a question we haven’t covered?" primary={{ label: 'Ask Our Team', href: '/contact/' }} secondary={{ label: 'SOC Labs', href: '/soc-labs/' }} />
    </>
  )
}
