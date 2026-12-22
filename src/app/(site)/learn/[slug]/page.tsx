import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Backdrop, CtaBand } from '@/components/blocks/blocks'
import { Icon } from '@/components/ui/Icon'
import { Container } from '@/components/ui/primitives'
import { builtinResources } from '@/content/learn'
import { Markdown, parseMarkdown } from '@/lib/miniMarkdown'
import { getLearnLibrary, getLearnResource } from '@/server/learn'
import { CATEGORY_ICON, ResourceCard, categoryLabel, levelLabel, toCard } from '../learnShared'
import { PrintButton } from '../PrintButton'
import { CopyrightNotice, PrintLetterhead, PrintPageStyle, PrintWatermark, learnRef } from '../PrintBrand'
import { site } from '@/content/site'

type Props = { params: Promise<{ slug: string }> }

export const revalidate = 300

export function generateStaticParams() {
  return builtinResources.map((r) => ({ slug: r.slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await getLearnResource((await params).slug)
  if (!r) return {}
  return { title: r.title, description: r.summary, openGraph: { type: 'article', title: r.title, description: r.summary } }
}

const fileLabel = (name: string | null, url: string) => {
  const ext = (name || url).split('?')[0].split('.').pop()?.toUpperCase()
  return ext && ext.length <= 4 ? ext : 'file'
}

export default async function LearnResourcePage({ params }: Props) {
  const r = await getLearnResource((await params).slug)
  if (!r) notFound()
  const blocks = parseMarkdown(r.body)
  const toc = blocks.filter((b): b is Extract<typeof b, { type: 'h' }> => b.type === 'h' && b.level === 2)
  const library = await getLearnLibrary()
  const related = library.filter((x) => x.slug !== r.slug && (x.category === r.category || x.tags.some((t) => r.tags.includes(t)))).slice(0, 3)
  const downloadHref = `/api/learn/download/${r.slug}/`
  const updated = r.updated_at ? new Date(r.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : null
  const year = new Date().getFullYear()
  const pageUrl = `${site.url}/learn/${r.slug}/`
  const reference = learnRef(r.slug)
  const meta = [categoryLabel(r.category), levelLabel(r.level), `${r.read_minutes} min read`, r.author, updated ? `Updated ${updated}` : null].filter(Boolean).join(' · ')
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    headline: r.title,
    description: r.summary,
    url: pageUrl,
    dateModified: r.updated_at || undefined,
    author: { '@type': 'Organization', name: site.brand },
    publisher: { '@type': 'Organization', name: site.legalName, url: site.url },
    copyrightHolder: { '@type': 'Organization', name: site.legalName },
    copyrightYear: year,
    copyrightNotice: `© ${year} ${site.legalName}. All rights reserved.`,
  }

  return (
    <>
      <PrintPageStyle title={r.title} url={pageUrl} year={year} />
      <PrintWatermark />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <PrintLetterhead title={r.title} summary={r.summary} meta={meta} reference={reference} url={pageUrl} />
      <section className="surface-dark no-print relative overflow-hidden pt-32 pb-14 sm:pt-40">
        <Backdrop />
        <Container className="relative">
          <nav aria-label="Breadcrumb" className="no-print mb-6 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <Link href="/" className="hover:text-white">
              Home
            </Link>
            <span className="text-slate-600">/</span>
            <Link href="/learn/" className="hover:text-white">
              Learning Hub
            </Link>
            <span className="text-slate-600">/</span>
            <span className="text-slate-300">{categoryLabel(r.category)}</span>
          </nav>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 font-semibold text-electric-300">
              <Icon name={CATEGORY_ICON[r.category] || 'book'} className="size-4" />
              {categoryLabel(r.category)}
            </span>
            <span className="rounded-full bg-white/10 px-3 py-1 text-slate-300">{levelLabel(r.level)}</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-slate-300">
              <Icon name="clock" className="size-4" /> {r.read_minutes} min read
            </span>
          </div>
          <h1 className="mt-5 max-w-4xl text-3xl font-extrabold leading-tight sm:text-5xl">{r.title}</h1>
          <p className="mt-5 max-w-3xl text-lg leading-8 text-slate-300">{r.summary}</p>
          <p className="mt-5 text-sm text-slate-400">
            {r.author}
            {updated ? ` · Updated ${updated}` : ''}
          </p>
          <div className="no-print mt-8 flex flex-wrap gap-3">
            <a href={downloadHref} className="inline-flex items-center gap-2 rounded-full bg-electric-600 px-5 py-3 font-semibold text-white hover:bg-electric-700">
              <Icon name="download" className="size-4" /> {r.file_url ? `Download ${fileLabel(r.file_name, r.file_url)}` : 'Download (Markdown)'}
            </a>
            <PrintButton className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-3 font-semibold text-white hover:bg-white/5" />
            {r.external_url ? (
              <a href={r.external_url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-3 font-semibold text-white hover:bg-white/5">
                Official documentation <Icon name="external" className="size-4" />
              </a>
            ) : null}
          </div>
        </Container>
      </section>

      <section className="learn-body bg-white py-14 sm:py-20">
        <Container>
          <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_280px]">
            <article className="learn-article min-w-0 max-w-3xl">
              <Markdown blocks={blocks} />
              {r.tags.length ? (
                <div className="no-print mt-12 flex flex-wrap gap-2 border-t border-mist-200 pt-6">
                  {r.tags.map((t) => (
                    <span key={t} className="rounded-full bg-mist-100 px-3 py-1 text-sm text-slate-600">
                      {t}
                    </span>
                  ))}
                </div>
              ) : null}
              <CopyrightNotice year={year} url={pageUrl} reference={reference} />
            </article>

            <aside className="no-print">
              <div className="grid gap-5 lg:sticky lg:top-28">
                {toc.length > 1 ? (
                  <nav aria-label="On this page" className="rounded-2xl border border-mist-200 p-5">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">On this page</p>
                    <ol className="mt-3 grid gap-2 text-sm">
                      {toc.map((h) => (
                        <li key={h.id}>
                          <a href={`#${h.id}`} className="text-slate-600 hover:text-electric-600">
                            {h.text.replace(/[`*]/g, '')}
                          </a>
                        </li>
                      ))}
                    </ol>
                  </nav>
                ) : null}
                <div className="rounded-2xl bg-ink-950 p-5 text-slate-300">
                  <p className="font-semibold text-white">Keep a copy</p>
                  <p className="mt-1 text-sm">Download this {categoryLabel(r.category).toLowerCase()} to share with your team.</p>
                  <a href={downloadHref} className="mt-4 inline-flex items-center gap-2 rounded-full bg-electric-500 px-4 py-2 text-sm font-semibold text-white hover:bg-electric-600">
                    <Icon name="download" className="size-4" /> Download
                  </a>
                </div>
                <div className="rounded-2xl border border-mist-200 p-5">
                  <p className="font-semibold text-ink-900">Need it done for you?</p>
                  <p className="mt-1 text-sm text-slate-600">Our engineers can implement this for your organisation.</p>
                  <Link href="/contact/" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-electric-600 hover:underline">
                    Talk to us <Icon name="arrow" className="size-4" />
                  </Link>
                </div>
              </div>
            </aside>
          </div>
        </Container>
      </section>

      {related.length ? (
        <section className="no-print bg-mist-50 py-16">
          <Container>
            <div className="flex items-end justify-between gap-4">
              <h2 className="text-2xl font-bold">Keep learning</h2>
              <Link href="/learn/" className="text-sm font-semibold text-electric-600 hover:underline">
                All resources
              </Link>
            </div>
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((x) => (
                <ResourceCard key={x.slug} r={toCard(x)} />
              ))}
            </div>
          </Container>
        </section>
      ) : null}
      <div className="no-print">
        <CtaBand />
      </div>
    </>
  )
}
