import Link from 'next/link'
import { footerNav, site } from '@/content/site'
import type { SiteSettings } from '@/lib/settingsSchema'
import { Logo } from '../brand/Logo'
import { Icon } from '../ui/Icon'
import { SocialIcon } from '../ui/SocialIcon'
import { COMPANY_SOCIALS } from '@/lib/settingsSchema'
import { socialLabel } from '@/lib/socials'

type FooterLink = { label: string; href: string }

export function Footer({ settings, services }: { settings: SiteSettings; services: FooterLink[] }) {
  const year = new Date().getFullYear()
  const { contact, social } = settings
  const groups = footerNav.map((g) =>
    g.title === 'Services'
      ? { ...g, links: [...services, { label: 'Hardware & Sourcing', href: '/hardware/' }] }
      : g.title === 'Hosting' && settings.status_page.enabled
        ? { ...g, links: [...g.links, { label: 'System Status', href: '/status/' }] }
        : g,
  )
  const socials = COMPANY_SOCIALS.map((key) => ({ key, label: socialLabel(key).replace(' (Twitter)', ''), href: social?.[key] })).filter((s) => s.href)
  const whatsapp = contact.phones.find((p) => p.whatsapp)

  return (
    <footer className="surface-dark relative overflow-hidden border-t border-white/5">
      <div className="bg-grid bg-grid-fade pointer-events-none absolute inset-0 opacity-50" />
      <div className="relative mx-auto max-w-7xl px-5 pt-16 pb-10 sm:px-8">
        <div className="grid gap-12 lg:grid-cols-[1.2fr_2fr]">
          <div>
            <Logo />
            <p className="mt-5 max-w-sm text-sm leading-7 text-slate-400">{site.tagline} Managed infrastructure, cybersecurity, software engineering and cloud solutions for businesses and institutions.</p>
            <div className="mt-6 space-y-2.5 text-sm">
              <a href={`mailto:${contact.email}`} className="flex items-center gap-2.5 break-all text-slate-300 hover:text-white">
                <Icon name="mail" className="size-4 shrink-0 text-electric-300" />
                {contact.email}
              </a>
              {contact.phones.map((p) => (
                <a key={p.tel} href={`tel:${p.tel}`} className="flex items-center gap-2.5 text-slate-300 hover:text-white">
                  <Icon name="phone" className="size-4 text-electric-300" />
                  {p.display} {p.label ? <span className="text-slate-500">· {p.label}</span> : null}
                </a>
              ))}
              {whatsapp ? (
                <a href={`https://wa.me/${whatsapp.whatsapp}`} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 text-slate-300 hover:text-white">
                  <Icon name="message" className="size-4 text-electric-300" />
                  WhatsApp
                </a>
              ) : null}
              {contact.address ? <p className="flex gap-2.5 text-slate-400"><Icon name="building" className="mt-0.5 size-4 shrink-0 text-electric-300" />{contact.address}</p> : null}
              {contact.hours ? <p className="pl-6.5 text-slate-500">{contact.hours}</p> : null}
            </div>
            {socials.length ? (
              <div className="mt-7">
                <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-slate-500">Follow us</p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {socials.map((s) => (
                    <li key={s.key}>
                      <a
                        href={s.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Metlamarc on ${s.label}`}
                        title={s.label}
                        className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-slate-300 transition-colors hover:border-electric-400 hover:bg-electric-500/15 hover:text-white"
                      >
                        <SocialIcon type={s.key} className="size-[1.05rem]" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-10 sm:grid-cols-3">
            {groups.map((group) => (
              <div key={group.title}>
                <p className="text-[0.78rem] font-semibold uppercase tracking-[0.12em] text-white">{group.title}</p>
                <ul className="mt-4 space-y-2.5">
                  {group.links.map((link) => (
                    <li key={link.href}>
                      {link.href.startsWith('/portal') ? (
                        <a href={link.href} className="text-sm text-slate-400 transition-colors hover:text-white">
                          {link.label}
                        </a>
                      ) : (
                        <Link href={link.href} className="text-sm text-slate-400 transition-colors hover:text-white">
                          {link.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-14 flex flex-col gap-4 border-t border-white/10 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {site.legalName}. All rights reserved.
          </p>
          <div className="flex gap-5">
            <Link href="/legal/privacy/" className="hover:text-white">Privacy Policy</Link>
            <Link href="/legal/terms/" className="hover:text-white">Terms of Service</Link>
            <Link href="/legal/security/" className="hover:text-white">Security</Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
