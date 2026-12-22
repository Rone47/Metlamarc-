import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArticleCard, CtaBand, PageHero } from '@/components/blocks/blocks'
import { Container, Section } from '@/components/ui/primitives'
import { articles, getArticle } from '@/content/insights'

type Props = { params: Promise<{ slug: string }> }

export const dynamicParams = false

export function generateStaticParams() {
  return articles.map((a) => ({ slug: a.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = getArticle((await params).slug)
  if (!article) return {}
  return {
    title: article.title,
    description: article.excerpt,
    openGraph: { type: 'article', title: article.title, description: article.excerpt, publishedTime: article.date },
  }
}

export default async function ArticlePage({ params }: Props) {
  const article = getArticle((await params).slug)
  if (!article) notFound()
  const more = articles.filter((a) => a.slug !== article.slug).slice(0, 2)

  return (
    <>
      <PageHero
        crumbs={[{ label: 'Insights', href: '/insights/' }]}
        eyebrow={`${article.category} · ${article.readMinutes} min read`}
        title={article.title}
        lead={article.excerpt}
      />
      <Section>
        <Container>
          <article className="prose-mm mx-auto max-w-3xl">
            <p className="!mt-0 text-sm text-slate-500">
              Published {new Date(article.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} · Metlamarc Group
            </p>
            {article.body.map((block, i) => {
              if (block.type === 'h2') return <h2 key={i}>{block.text}</h2>
              if (block.type === 'ul')
                return (
                  <ul key={i}>
                    {block.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                )
              return <p key={i}>{block.text}</p>
            })}
            <p className="border-t border-mist-200 pt-6 text-base">
              Want help applying this? <Link href="/contact/" className="font-semibold text-electric-600">Talk to our team →</Link>
            </p>
          </article>
        </Container>
      </Section>
      <Section tone="mist">
        <Container>
          <h2 className="text-2xl font-bold">More insights</h2>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {more.map((a) => (
              <ArticleCard key={a.slug} article={a} />
            ))}
          </div>
        </Container>
      </Section>
      <CtaBand />
    </>
  )
}
