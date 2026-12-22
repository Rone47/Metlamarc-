import '../globals.css'
import { Footer } from '@/components/layout/Footer'
import { Header, type NavService } from '@/components/layout/Header'
import { site } from '@/content/site'
import { getSiteContent } from '@/server/siteConfig'
import { maintenanceActive } from '@/lib/settingsSchema'
import { Logo } from '@/components/brand/Logo'

// Content is managed in the admin portal and refreshed when it changes.
export const revalidate = 300

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const { settings, services } = await getSiteContent()

  // Maintenance mode, switched on (or scheduled) in Admin > Settings > Website.
  if (maintenanceActive(settings.maintenance)) {
    const until = settings.maintenance.ends_at ? new Date(settings.maintenance.ends_at) : null
    return (
      <main id="main" className="grid min-h-screen place-items-center bg-ink-950 px-6 text-center text-white">
        <div className="max-w-xl">
          <div className="mb-10 flex justify-center">
            <Logo />
          </div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-electric-300">Scheduled maintenance</p>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">We are improving our website</h1>
          <p className="mt-5 text-lg text-white/70">{settings.maintenance.message || 'The website is briefly offline while we carry out maintenance. Client services are not affected.'}</p>
          {until ? (
            <p className="mt-4 text-sm text-white/60">
              Expected back by {until.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' })} (Nairobi time)
            </p>
          ) : null}
          <p className="mt-10 text-sm text-white/60">
            Need us urgently? Email <a className="text-white underline" href={`mailto:${settings.contact.email}`}>{settings.contact.email}</a>
            {settings.contact.phones[0] ? (
              <>
                {' '}or call <a className="text-white underline" href={`tel:${settings.contact.phones[0].tel}`}>{settings.contact.phones[0].display}</a>
              </>
            ) : null}
            .
          </p>
        </div>
      </main>
    )
  }

  // Hosting has its own top-level menu item.
  const navServices: NavService[] = [
    ...services
      .filter((s) => s.slug !== 'hosting')
      .map((s) => ({ label: s.name, href: s.href, description: s.navDescription || s.short, icon: s.icon })),
    { label: 'Hardware & Sourcing', href: '/hardware/', description: 'Laptops, servers, networking and CCTV, sourced for you', icon: 'cpu' },
  ]

  const organizationJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: site.brand,
    legalName: site.legalName,
    url: site.url,
    logo: `${site.url}/favicon.svg`,
    slogan: site.tagline,
    email: settings.contact.email,
    contactPoint: settings.contact.phones.map((p) => ({
      '@type': 'ContactPoint',
      telephone: p.tel,
      contactType: 'sales',
      areaServed: p.label,
    })),
  }

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-ink-900">
        Skip to content
      </a>
      <Header services={navServices} announcement={settings.announcement} />
      <main id="main">{children}</main>
      <Footer settings={settings} services={services.map((s) => ({ label: s.name, href: s.href }))} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }} />
    </>
  )
}
