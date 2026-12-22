import type { Metadata } from 'next'
import { CtaBand, PageHero } from '@/components/blocks/blocks'
import { Button, CheckList, Container, IconBadge, Section } from '@/components/ui/primitives'
import { industries } from '@/content/industries'

export const metadata: Metadata = {
  title: 'Industries',
  description: 'Technology, infrastructure and security for finance, healthcare, logistics, retail, non-profits, institutions and SMEs.',
}

export default function IndustriesPage() {
  return (
    <>
      <PageHero
        eyebrow="Industries"
        title={<>Technology shaped by <span className="text-gradient">how your sector works.</span></>}
        lead="Different industries carry different risks. We bring the same engineering discipline to each, adapted to its regulations, users and pressures."
        actions={<Button href="/contact/">Talk to Our Team</Button>}
      />
      <Section tone="mist">
        <Container className="grid gap-6 md:grid-cols-2">
          {industries.map((ind) => (
            <article key={ind.id} id={ind.id} className="scroll-mt-28 rounded-[var(--radius-card)] border border-mist-200 bg-white p-8">
              <div className="flex items-start gap-5">
                <IconBadge name={ind.icon} />
                <div>
                  <h2 className="text-xl font-bold">{ind.name}</h2>
                  <p className="mt-2 leading-7">{ind.summary}</p>
                </div>
              </div>
              <div className="mt-7 grid gap-6 border-t border-mist-200 pt-6 sm:grid-cols-2">
                <div>
                  <p className="eyebrow">Common challenges</p>
                  <ul className="mt-3 space-y-2 text-sm">
                    {ind.challenges.map((c) => (
                      <li key={c} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-slate-400" aria-hidden="true" />{c}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="eyebrow">How we help</p>
                  <CheckList items={ind.help} className="mt-3 text-sm" />
                </div>
              </div>
            </article>
          ))}
        </Container>
      </Section>
      <CtaBand />
    </>
  )
}
