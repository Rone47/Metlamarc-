import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PageHero } from '@/components/blocks/blocks'
import { Icon } from '@/components/ui/Icon'
import { Container, Section } from '@/components/ui/primitives'
import { site } from '@/content/site'
import { ContactForm } from './ContactForm'
import { PhotoBand } from '@/components/media/PhotoBand'
import { getSiteContent } from '@/server/siteConfig'

export const revalidate = 300

export const metadata: Metadata = {
  title: 'Contact',
  description: 'Contact Metlamarc Group for consultations, security assessments, hosting and partnership enquiries.',
}

export default async function ContactPage() {
  const { contact } = (await getSiteContent()).settings
  return (
    <>
      <PageHero
        eyebrow="Contact"
        title={<>Let’s talk about <span className="text-gradient">what you’re building.</span></>}
        lead="Tell us about your organisation and what you need. We respond to every serious enquiry with clear next steps."
      />
      <Section tone="mist">
        <Container className="grid gap-10 lg:grid-cols-[1fr_1.7fr]">
          <aside className="space-y-5">
            <PhotoBand slot="contact-office" contained={false} />
            <div className="rounded-[var(--radius-card)] bg-ink-900 p-8 text-slate-300">
              <h2 className="text-xl font-bold text-white">Reach us directly</h2>
              <div className="mt-6 space-y-5 text-sm">
                <a href={`mailto:${contact.email}`} className="flex gap-3 hover:text-white">
                  <Icon name="mail" className="mt-0.5 size-5 shrink-0 text-electric-300" />
                  <span className="break-all">{contact.email}</span>
                </a>
                {contact.phones.map((p) => (
                  <a key={p.tel} href={`tel:${p.tel}`} className="flex gap-3 hover:text-white">
                    <Icon name="phone" className="mt-0.5 size-5 shrink-0 text-electric-300" />
                    <span>
                      <span className="block font-semibold text-white">{p.label}</span>
                      {p.display}
                    </span>
                  </a>
                ))}
                {contact.phones.filter((p) => p.whatsapp).map((p) => (
                  <a key={p.whatsapp} href={`https://wa.me/${p.whatsapp}`} target="_blank" rel="noreferrer" className="flex gap-3 hover:text-white">
                    <Icon name="message" className="mt-0.5 size-5 shrink-0 text-electric-300" />
                    WhatsApp {p.label}
                  </a>
                ))}
              </div>
            </div>
            <div className="rounded-[var(--radius-card)] border border-mist-200 bg-white p-8">
              <h2 className="font-bold">Existing client?</h2>
              <p className="mt-2 text-sm leading-6">Track projects, quotes and invoices in the client portal.</p>
              <a href={site.portalUrl} className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-electric-600">
                Client login <Icon name="arrow" className="size-4" />
              </a>
            </div>
            <div className="rounded-[var(--radius-card)] border border-mist-200 bg-white p-8">
              <h2 className="font-bold">Helpful to include</h2>
              <ul className="mt-3 space-y-1.5 text-sm">
                <li>· Your organisation and sector</li>
                <li>· The systems or services involved</li>
                <li>· The outcome you need, and any deadline</li>
              </ul>
            </div>
          </aside>
          <Suspense fallback={<div className="h-[36rem] rounded-[var(--radius-card)] border border-mist-200 bg-white" />}>
            <ContactForm email={contact.email} />
          </Suspense>
        </Container>
      </Section>
    </>
  )
}
