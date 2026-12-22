import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PageHero } from '@/components/blocks/blocks'
import { Container, Section } from '@/components/ui/primitives'
import { site } from '@/content/site'

// TODO(owner): have these reviewed by a legal adviser before launch.
const pages: Record<string, { title: string; intro: string; sections: { heading: string; body: string }[] }> = {
  privacy: {
    title: 'Privacy Policy',
    intro: `${site.legalName}, trading as ${site.brand}, respects the privacy of clients, partners and website visitors. This policy explains how we handle information shared through this website and our services.`,
    sections: [
      { heading: 'Information we collect', body: 'Contact details, organisation information and messages you submit through our enquiry form, email or phone, and account information for clients who use our portal. We collect only what we need to respond and to deliver services.' },
      { heading: 'How we use information', body: 'To respond to enquiries, prepare proposals, deliver and bill for services, provide support and maintain client relationships. We do not sell personal information.' },
      { heading: 'Where information is stored', body: 'Enquiries and portal data are stored with our database provider, protected by access controls that limit each client to their own records. Hosting and security monitoring data is stored on infrastructure we operate.' },
      { heading: 'Security and retention', body: 'We apply administrative and technical safeguards against unauthorised access, misuse or disclosure, and retain information only as long as needed for operations, legal obligations and legitimate business records.' },
      { heading: 'Your choices', body: `You may ask us to access, correct or delete your personal information by emailing ${site.email}.` },
    ],
  },
  terms: {
    title: 'Terms of Service',
    intro: `These terms govern use of the ${site.brand} website. Services are provided under separate proposals, statements of work or signed service agreements.`,
    sections: [
      { heading: 'Website content', body: 'Website content is general business information. No statement on this website creates a binding service obligation or warranty without written agreement.' },
      { heading: 'Client engagements', body: 'Timelines, responsibilities, deliverables, service levels, confidentiality and commercial terms are defined in engagement-specific agreements.' },
      { heading: 'Hosting services', body: 'Hosting, domain and email services are subject to the plan terms, acceptable use requirements and billing terms provided at the time of order.' },
      { heading: 'Acceptable use', body: 'You may not misuse this website or our services, attempt unauthorised access, interfere with availability, or use Metlamarc materials in ways that misrepresent the company.' },
    ],
  },
  security: {
    title: 'Security & Responsible Disclosure',
    intro: 'Security is central to what we do. If you believe you have found a security vulnerability in a Metlamarc website or service, we want to hear from you.',
    sections: [
      { heading: 'How to report', body: `Email ${site.email} with the subject “Security report”, a description of the issue, steps to reproduce and any supporting evidence.` },
      { heading: 'Please', body: 'Give us reasonable time to investigate and fix the issue before disclosing it; avoid accessing, modifying or deleting data that is not yours; and do not degrade service availability or test using social engineering.' },
      { heading: 'Our commitment', body: 'We will acknowledge your report, keep you informed of progress, and will not pursue action against good-faith research that follows these guidelines.' },
    ],
  },
}

type Props = { params: Promise<{ slug: string }> }

export const dynamicParams = false
export function generateStaticParams() {
  return Object.keys(pages).map((slug) => ({ slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = pages[(await params).slug]
  return page ? { title: page.title } : {}
}

export default async function LegalPage({ params }: Props) {
  const page = pages[(await params).slug]
  if (!page) notFound()
  return (
    <>
      <PageHero eyebrow="Legal" title={page.title} lead={page.intro} />
      <Section>
        <Container>
          <div className="prose-mm mx-auto max-w-3xl">
            {page.sections.map((s) => (
              <div key={s.heading}>
                <h2>{s.heading}</h2>
                <p>{s.body}</p>
              </div>
            ))}
            <p className="text-sm text-slate-500">Last updated: December 2026</p>
          </div>
        </Container>
      </Section>
    </>
  )
}
