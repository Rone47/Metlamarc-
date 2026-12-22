import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { Backdrop } from '@/components/blocks/blocks'
import { Icon } from '@/components/ui/Icon'
import { Container } from '@/components/ui/primitives'
import { getSiteContent } from '@/server/siteConfig'
import { CartBar, DomainResults, DomainSearchBox, DomainSearchFromUrl } from '../DomainSearch'

export const metadata: Metadata = {
  title: 'Domain Search Results',
  description: 'Check domain availability across every extension Metlamarc offers, with prices, premium names and transfers.',
  robots: { index: false, follow: true },
}

export default async function DomainSearchPage() {
  const { domains } = await getSiteContent()
  if (!domains.enabled) notFound()
  return (
    <>
      <section className="surface-dark relative overflow-hidden pt-32 pb-12 sm:pt-36">
        <Backdrop />
        <Container className="relative">
          <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <Link href="/" className="hover:text-white">
              Home
            </Link>
            <span className="text-slate-600">/</span>
            <Link href="/domains/" className="hover:text-white">
              Domains
            </Link>
            <span className="text-slate-600">/</span>
            <span className="text-slate-300">Search</span>
          </nav>
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-3xl font-extrabold sm:text-4xl">Find your domain</h1>
              <p className="mt-2 text-slate-300">Live availability from the registries, across every extension we offer.</p>
            </div>
            <Link href="/domains/cart/" className="inline-flex items-center gap-2 self-start rounded-full border border-white/20 px-4 py-2 text-sm font-semibold text-white hover:bg-white/5 lg:self-auto">
              <Icon name="cart" className="size-4" /> View cart
            </Link>
          </div>
          <div className="mt-7 max-w-3xl">
            <Suspense fallback={<DomainSearchBox />}>
              <DomainSearchFromUrl />
            </Suspense>
          </div>
        </Container>
      </section>
      <section className="bg-mist-50 pt-10 pb-36">
        <Container>
          <Suspense fallback={null}>
            <DomainResults />
          </Suspense>
        </Container>
      </section>
      <CartBar />
    </>
  )
}
