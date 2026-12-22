import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { CtaBand, PageHero, ProcessSteps } from '@/components/blocks/blocks'
import { Icon, type IconName } from '@/components/ui/Icon'
import { CheckList, Container, Section, SectionHeading } from '@/components/ui/primitives'
import { getSiteContent } from '@/server/siteConfig'
import { priceFor, type DomainAddon } from '@/lib/domainPricing'
import { CartBar, DomainSearchBox, LegacyQueryRedirect } from './DomainSearch'

export const revalidate = 300

export const metadata: Metadata = {
  title: 'Domain Names',
  description: 'Search, register and transfer domain names: .co.ke, .com, .africa and more, with DNS, email and hosting set up by Metlamarc Group.',
}

const money = (v: number, currency: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2 }).format(v)

const ADDON_ICONS: Record<string, IconName> = { dns: 'router', privacy: 'lock', ssl: 'shield', email: 'mail', forwarding: 'link', hosting: 'server', website: 'layout' }
const PERIOD: Record<DomainAddon['period'], string> = { year: '/yr', month: '/mo', once: ' one time' }

function addonPrice(a: DomainAddon, currency: string) {
  if (a.price === null) return 'Quoted for you'
  if (a.price === 0) return 'Included'
  return `${money(a.price, currency)}${PERIOD[a.period]}`
}

const FAQ = [
  {
    q: 'Do I pay when I place an order?',
    a: 'No. Placing an order reserves nothing and charges nothing. Our team confirms availability and the final price, then sends an invoice you can pay by M-Pesa, bank transfer or card. We register the domain once the invoice is paid.',
  },
  {
    q: 'Who owns the domain?',
    a: 'You do. We register it in the registrant name and organisation you give at checkout, so the domain belongs to you or your company, not to Metlamarc.',
  },
  {
    q: 'What is a premium domain?',
    a: 'Registries set higher prices for some names, often very short or common words. Where a name may be premium, we flag it and confirm the exact price with you before you pay.',
  },
  {
    q: 'Why do some extensions say “To confirm”?',
    a: 'A few registries do not offer a public availability lookup. For those, our team checks the name by hand and confirms it with you.',
  },
  {
    q: 'How do I transfer a domain I already own?',
    a: 'Search for it and choose Transfer. Unlock the domain at your current registrar and request its authorisation (EPP) code. After you order, we contact you to collect the code securely. Never send it by public chat or social media.',
  },
  {
    q: 'What does renewal cost?',
    a: 'Each extension shows its renewal price next to the first year price. Some extensions are cheaper in the first year, so check both. We remind you before the domain expires.',
  },
]

export default async function DomainsPage() {
  const { domains } = await getSiteContent()
  if (!domains.enabled) notFound()
  const list = domains.tlds.filter((t) => t.enabled)
  const featured = list.filter((t) => t.featured).slice(0, 8)
  const addons = domains.addons.filter((a) => a.enabled)

  return (
    <>
      <Suspense fallback={null}>
        <LegacyQueryRedirect />
      </Suspense>
      <PageHero
        eyebrow="Domains"
        crumbs={[
          { label: 'Hosting', href: '/hosting/' },
          { label: 'Domains', href: '/domains/' },
        ]}
        title={
          <>
            Find the right name <span className="text-gradient">for your business.</span>
          </>
        }
        lead="Search every extension we offer in one go, add names to your cart, and check out in minutes. We register it in your name, set up DNS, and connect it to your website and email."
        actions={
          <div className="w-full max-w-2xl">
            <DomainSearchBox />
            {domains.show_prices && featured.length ? (
              <div className="mt-5 flex flex-wrap gap-2">
                {featured.map((t) => {
                  const price = priceFor(t, domains).register
                  return (
                    <span key={t.tld} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-slate-300">
                      <b className="text-white">.{t.tld}</b>
                      {price !== null ? money(price, domains.currency) : 'on request'}
                    </span>
                  )
                })}
              </div>
            ) : null}
            <p className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Icon name="check" className="size-4 text-emerald-400" /> Live registry availability
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Icon name="check" className="size-4 text-emerald-400" /> No payment until we confirm
              </span>
              <a href="#transfer" className="inline-flex items-center gap-1.5 text-electric-300 hover:text-white">
                <Icon name="transfer" className="size-4" /> Transfer a domain
              </a>
            </p>
          </div>
        }
      />

      <Section>
        <Container>
          <SectionHeading eyebrow="How it works" title="From search to live in four steps." />
          <div className="mt-12">
            <ProcessSteps
              steps={[
                { title: 'Search', text: 'Check your name across every extension at once, with first year and renewal prices side by side.' },
                { title: 'Add to cart', text: 'Choose the years, privacy, email, SSL and hosting you need. Your cart totals update as you go.' },
                { title: 'Place your order', text: 'Give the registrant details. No card needed: we confirm availability and the final price first.' },
                { title: 'Pay and go live', text: 'Pay the invoice by M-Pesa, bank or card. We register the domain, set up DNS and connect your services.' },
              ]}
            />
          </div>
        </Container>
      </Section>

      {addons.length ? (
        <Section tone="mist">
          <Container>
            <SectionHeading eyebrow="Add-ons" title="Everything your domain needs, in one order." lead="Pick extras in the cart for each domain. Prices marked “Quoted for you” depend on your setup, and we confirm them before you pay." />
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {addons.map((a) => (
                <div key={a.key} className="flex flex-col rounded-[var(--radius-card)] border border-mist-200 bg-white p-6">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid size-11 place-items-center rounded-xl bg-electric-50 text-electric-600">
                      <Icon name={ADDON_ICONS[a.key] || 'spark'} className="size-5" />
                    </span>
                    <span className={a.price === 0 ? 'rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700' : 'text-sm font-semibold text-ink-900'}>{addonPrice(a, domains.currency)}</span>
                  </div>
                  <h3 className="mt-5 text-lg font-bold">{a.name}</h3>
                  <p className="mt-2 flex-1 leading-7 text-slate-600">{a.description}</p>
                  <p className="mt-4 text-xs font-medium uppercase tracking-wider text-slate-400">{a.per === 'domain' ? 'Per domain' : 'Per order'}</p>
                </div>
              ))}
            </div>
          </Container>
        </Section>
      ) : null}

      <Section>
        <Container>
          <div className="grid gap-10 lg:grid-cols-[1fr_1.3fr]">
            <div>
              <SectionHeading eyebrow="What you get" title="More than a name." />
              <CheckList
                className="mt-8"
                items={[
                  'Registered in your company’s name, so you own it',
                  'DNS set up and managed for you',
                  'Connected to your website, hosting and business email',
                  'Renewal reminders before it expires',
                  'Transfers in from another registrar',
                  'One invoice for the domain and every add-on',
                ]}
              />
              <Link href="/domains/cart/" className="mt-8 inline-flex items-center gap-2 rounded-full border border-ink-900/15 px-5 py-2.5 text-sm font-semibold text-ink-900 hover:border-electric-500 hover:text-electric-600">
                <Icon name="cart" className="size-4" /> Go to your cart
              </Link>
            </div>
            {domains.show_prices ? (
              <div>
                <div className="overflow-hidden rounded-2xl border border-mist-200 bg-white">
                  <div className="flex items-center justify-between border-b border-mist-200 bg-mist-50 px-5 py-3">
                    <h2 className="font-semibold">Extension prices</h2>
                    <span className="text-xs text-slate-500">{domains.currency} per year</span>
                  </div>
                  <div className="max-h-[480px] overflow-y-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-white text-left text-xs uppercase tracking-wider text-slate-500 shadow-[0_1px_0_rgb(226_232_240)]">
                        <tr>
                          <th className="px-5 py-2.5 font-medium">Extension</th>
                          <th className="px-5 py-2.5 text-right font-medium">Register</th>
                          <th className="px-5 py-2.5 text-right font-medium">Renew</th>
                          <th className="px-5 py-2.5 text-right font-medium">Transfer</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-mist-100">
                        {list.map((t) => {
                          const { register: reg, renew: ren } = priceFor(t, domains)
                          const cell = (v: number | null) => (v !== null ? money(v, domains.currency) : <span className="text-slate-400">On request</span>)
                          return (
                            <tr key={t.tld}>
                              <td className="px-5 py-2.5 font-semibold text-ink-900">
                                .{t.tld}
                                {t.featured ? <span className="ml-2 rounded bg-electric-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-electric-700">Popular</span> : null}
                              </td>
                              <td className="px-5 py-2.5 text-right tabular-nums">{cell(reg)}</td>
                              <td className="px-5 py-2.5 text-right tabular-nums text-slate-600">{cell(ren)}</td>
                              <td className="px-5 py-2.5 text-right tabular-nums text-slate-600">{cell(ren)}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
                <p className="mt-3 flex items-start gap-2 text-sm text-slate-500">
                  <Icon name="shield" className="mt-0.5 size-4 shrink-0" />
                  {domains.note}
                </p>
              </div>
            ) : null}
          </div>
        </Container>
      </Section>

      <Section tone="mist" id="transfer">
        <Container>
          <div className="grid items-start gap-10 lg:grid-cols-2">
            <div>
              <SectionHeading eyebrow="Transfers" title="Already own a domain? Bring it to us." lead="Move it from your current registrar and manage it with your hosting and email in one place. A transfer normally adds one year to the registration." />
              <div className="mt-8 max-w-xl">
                <DomainSearchBox tone="light" compact />
              </div>
            </div>
            <ol className="grid gap-4">
              {[
                ['Unlock it', 'At your current registrar, turn off the transfer lock and make sure the domain is not in its first 60 days or close to expiry.'],
                ['Get the authorisation code', 'Request the EPP or authorisation code. Keep it private: it works like a password for the domain.'],
                ['Order the transfer', 'Search the domain here, choose Transfer and place the order. We contact you to collect the code securely.'],
                ['Approve and done', 'Approve the transfer email from the registry. We move the DNS so your site and email keep working.'],
              ].map(([title, text], i) => (
                <li key={title} className="flex gap-4 rounded-2xl border border-mist-200 bg-white p-5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-electric-600 font-mono text-sm font-semibold text-white">{i + 1}</span>
                  <div>
                    <h3 className="font-bold">{title}</h3>
                    <p className="mt-1 leading-7 text-slate-600">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </Container>
      </Section>

      <Section>
        <Container>
          <SectionHeading eyebrow="Questions" title="Domain questions, answered." align="center" />
          <div className="mx-auto mt-12 max-w-3xl divide-y divide-mist-200 rounded-2xl border border-mist-200 bg-white">
            {FAQ.map((f) => (
              <details key={f.q} className="group px-6 py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink-900">
                  {f.q}
                  <Icon name="chevron" className="size-5 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 leading-7 text-slate-600">{f.a}</p>
              </details>
            ))}
          </div>
        </Container>
      </Section>
      <CtaBand title="Need a domain, website and email together?" lead="Tell us what you are building. We set up the domain, hosting and business email as one package." primary={{ label: 'Talk to us', href: '/contact/' }} secondary={{ label: 'Hosting plans', href: '/hosting/' }} />
      <CartBar />
    </>
  )
}
