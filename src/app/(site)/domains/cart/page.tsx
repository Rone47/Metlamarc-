import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Backdrop } from '@/components/blocks/blocks'
import { Container } from '@/components/ui/primitives'
import { getSiteContent } from '@/server/siteConfig'
import CartCheckout from './CartCheckout'

export const metadata: Metadata = {
  title: 'Domain Cart',
  description: 'Review your domains and add-ons, then place your order. Nothing is charged until we confirm.',
  robots: { index: false, follow: false },
}

export default async function DomainCartPage() {
  const { domains } = await getSiteContent()
  if (!domains.enabled) notFound()
  return (
    <>
      <section className="surface-dark relative overflow-hidden pt-32 pb-10 sm:pt-36">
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
            <span className="text-slate-300">Cart</span>
          </nav>
          <h1 className="text-3xl font-extrabold sm:text-4xl">Your cart</h1>
          <p className="mt-2 text-slate-300">Choose years and add-ons, give the registrant details, and place your order. Nothing is charged until we confirm.</p>
        </Container>
      </section>
      <section className="bg-mist-50 pt-10 pb-24">
        <Container>
          <CartCheckout />
        </Container>
      </section>
    </>
  )
}
