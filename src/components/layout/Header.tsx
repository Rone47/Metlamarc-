'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { primaryNav, site } from '@/content/site'
import { Logo } from '../brand/Logo'
import { Icon, type IconName } from '../ui/Icon'
import { cn } from '../ui/primitives'

export type NavService = { label: string; href: string; description: string; icon: IconName }
export type Announcement = { enabled: boolean; text: string; link: string }

export function Header({ services, announcement }: { services: NavService[]; announcement?: Announcement }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [servicesOpen, setServicesOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  // After a dropdown link is clicked, keep the menu shut until the pointer leaves it.
  const [menuHeld, setMenuHeld] = useState(false)
  const closeDropdown = () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    setMenuHeld(true)
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Close menus after navigating.
  const [lastPath, setLastPath] = useState(pathname)
  if (pathname !== lastPath) {
    setLastPath(pathname)
    setOpen(false)
    setServicesOpen(false)
  }

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href))
  const showAnnouncement = Boolean(announcement?.enabled && announcement.text)

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 transition-all duration-300',
        scrolled || open ? 'bg-ink-950/90 shadow-[0_1px_0_rgb(255_255_255/0.06)] backdrop-blur-xl' : 'bg-transparent',
      )}
    >
      {showAnnouncement && !scrolled ? (
        <div className="border-b border-white/10 bg-electric-600/95 text-white">
          <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 px-5 py-2 text-center text-[0.82rem] font-medium sm:px-8">
            <span>{announcement!.text}</span>
            {announcement!.link ? (
              <Link href={announcement!.link} className="inline-flex items-center gap-1 underline-offset-4 hover:underline">
                Learn more <Icon name="arrow" className="size-3.5" />
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between gap-6 px-5 sm:px-8">
        <Link href="/" aria-label={`${site.brand} home`} className="shrink-0">
          <Logo />
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-0.5 lg:flex">
          {primaryNav.map((item) =>
            item.children ? (
              <div key={item.href} className="group relative" onMouseLeave={() => setMenuHeld(false)}>
                <Link
                  href={item.href}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-3 py-2 text-[0.9rem] font-medium transition-colors',
                    isActive(item.href) ? 'text-white' : 'text-slate-300 hover:text-white',
                  )}
                >
                  {item.label}
                  <Icon name="chevron" className={cn('size-3.5 opacity-70 transition-transform', !menuHeld && 'group-hover:rotate-180')} />
                </Link>
                <div
                  className={cn(
                    'invisible absolute left-1/2 top-full w-[44rem] -translate-x-1/2 pt-3 opacity-0 transition-all duration-200',
                    !menuHeld && 'group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100',
                  )}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('a')) closeDropdown()
                  }}
                >
                  <div className="overflow-hidden rounded-2xl bg-white shadow-[0_24px_60px_-12px_rgb(3_8_23/0.45)] ring-1 ring-black/5">
                    <div className="grid grid-cols-2 gap-1 p-3">
                      {services.map((child) => (
                        <Link key={child.href} href={child.href} className="group/item flex gap-3.5 rounded-xl p-3 transition-colors hover:bg-slate-50">
                          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-electric-100 text-electric-700 transition-colors group-hover/item:bg-electric-600 group-hover/item:text-white">
                            <Icon name={child.icon} className="size-5" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[0.92rem] font-semibold text-ink-900">{child.label}</span>
                            <span className="mt-0.5 block text-[0.8rem] leading-5 text-slate-500">{child.description}</span>
                          </span>
                        </Link>
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-4 border-t border-slate-100 bg-slate-50/80 px-6 py-3.5">
                      <p className="text-[0.82rem] text-slate-600">Not sure where to start? Our engineers will scope it with you.</p>
                      <div className="flex shrink-0 items-center gap-4 text-[0.84rem] font-semibold">
                        <Link href="/services/" className="text-ink-900 hover:text-electric-600">
                          All services
                        </Link>
                        <Link href="/contact/" className="inline-flex items-center gap-1 text-electric-600 hover:text-electric-700">
                          Talk to an engineer <Icon name="arrow" className="size-3.5" />
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'relative rounded-full px-3 py-2 text-[0.9rem] font-medium transition-colors',
                  isActive(item.href) ? 'text-white' : 'text-slate-300 hover:text-white',
                )}
              >
                {item.label}
                {isActive(item.href) ? <span className="absolute inset-x-3 -bottom-0.5 h-0.5 rounded-full bg-electric-400" /> : null}
              </Link>
            ),
          )}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          <a
            href={site.portalUrl}
            className="inline-flex items-center gap-2 rounded-full border border-white/20 px-4 py-2 text-sm font-medium text-white transition-colors hover:border-white/50"
          >
            <Icon name="lock" className="size-3.5" />
            Client Login
          </a>
          <Link
            href="/contact/"
            className="inline-flex items-center gap-1.5 rounded-full bg-electric-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-electric-700"
          >
            Get a Consultation
            <Icon name="arrow" className="size-3.5" />
          </Link>
        </div>

        <button
          type="button"
          className="inline-flex size-10 items-center justify-center rounded-full text-white lg:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((v) => !v)}
        >
          <Icon name={open ? 'close' : 'menu'} className="size-6" />
        </button>
      </div>

      {open ? (
        <nav id="mobile-nav" aria-label="Mobile" className="max-h-[calc(100dvh-4.5rem)] overflow-y-auto border-t border-white/10 px-4 pb-8 pt-3 lg:hidden">
          <ul className="space-y-1">
            {primaryNav.map((item) =>
              item.children ? (
                <li key={item.href} className="rounded-2xl bg-white/[0.03] ring-1 ring-white/5">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between px-4 py-3.5 text-left text-[0.98rem] font-semibold text-white"
                    aria-expanded={servicesOpen}
                    aria-controls="mobile-services"
                    onClick={() => setServicesOpen((v) => !v)}
                  >
                    {item.label}
                    <Icon name="chevron" className={cn('size-4 text-slate-400 transition-transform', servicesOpen && 'rotate-180')} />
                  </button>
                  {servicesOpen ? (
                    <ul id="mobile-services" className="grid gap-0.5 px-2 pb-2">
                      {services.map((child) => (
                        <li key={child.href}>
                          <Link href={child.href} className="flex min-w-0 items-center gap-3 overflow-hidden rounded-xl px-2.5 py-2.5 hover:bg-white/5">
                            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-electric-500/15 text-electric-300">
                              <Icon name={child.icon} className="size-[1.05rem]" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[0.9rem] font-medium text-white">{child.label}</span>
                              <span className="block truncate text-[0.78rem] text-slate-400">{child.description}</span>
                            </span>
                          </Link>
                        </li>
                      ))}
                      <li>
                        <Link href="/services/" className="mt-1 flex items-center justify-center gap-1 rounded-xl py-2.5 text-[0.85rem] font-semibold text-electric-300 hover:bg-white/5">
                          View all services <Icon name="arrow" className="size-3.5" />
                        </Link>
                      </li>
                    </ul>
                  ) : null}
                </li>
              ) : (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={cn(
                      'flex items-center justify-between rounded-2xl px-4 py-3.5 text-[0.98rem] font-semibold transition-colors hover:bg-white/5',
                      isActive(item.href) ? 'bg-white/[0.06] text-white' : 'text-slate-200',
                    )}
                  >
                    {item.label}
                    <Icon name="chevronRight" className="size-4 text-slate-500" />
                  </Link>
                </li>
              ),
            )}
            <li>
              <Link href="/contact/" className="flex items-center justify-between rounded-2xl px-4 py-3.5 text-[0.98rem] font-semibold text-slate-200 hover:bg-white/5">
                Contact
                <Icon name="chevronRight" className="size-4 text-slate-500" />
              </Link>
            </li>
          </ul>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <a href={site.portalUrl} className="inline-flex items-center justify-center gap-2 rounded-full border border-white/20 py-3 text-sm font-semibold text-white">
              <Icon name="lock" className="size-3.5" />
              Client Login
            </a>
            <Link href="/contact/" className="rounded-full bg-electric-600 py-3 text-center text-sm font-semibold text-white">
              Get a Consultation
            </Link>
          </div>
        </nav>
      ) : null}
    </header>
  )
}
