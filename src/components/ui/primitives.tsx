import Link from 'next/link'
import type { ComponentProps, ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ')
}

/* ---------------------------------------------------------------- Layout */

export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('mx-auto w-full max-w-7xl px-5 sm:px-8', className)}>{children}</div>
}

type Tone = 'light' | 'mist' | 'dark'

export function Section({
  tone = 'light',
  className,
  id,
  children,
}: {
  tone?: Tone
  className?: string
  id?: string
  children: ReactNode
}) {
  const toneClass = {
    light: 'bg-white',
    mist: 'bg-mist-50',
    dark: 'surface-dark relative overflow-hidden',
  }[tone]
  return (
    <section id={id} className={cn('py-20 sm:py-28 scroll-mt-24', toneClass, className)}>
      {children}
    </section>
  )
}

export function SectionHeading({
  eyebrow,
  title,
  lead,
  align = 'left',
  className,
}: {
  eyebrow?: string
  title: ReactNode
  lead?: ReactNode
  align?: 'left' | 'center'
  className?: string
}) {
  return (
    <div className={cn('max-w-3xl', align === 'center' && 'mx-auto text-center', className)}>
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <h2 className="mt-4 text-3xl font-extrabold leading-tight sm:text-[2.6rem] sm:leading-[1.1]">{title}</h2>
      {lead ? <p className="mt-5 text-lg leading-8">{lead}</p> : null}
    </div>
  )
}

/* --------------------------------------------------------------- Buttons */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'light'

const buttonStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-electric-600 text-white shadow-[0_8px_30px_-8px_rgb(46_123_255/0.7)] hover:bg-electric-700 hover:shadow-[0_10px_40px_-8px_rgb(46_123_255/0.9)]',
  secondary: 'border border-white/25 text-white hover:border-white/60 hover:bg-white/5',
  ghost: 'border border-ink-900/15 text-ink-900 hover:border-electric-500 hover:text-electric-600',
  light: 'bg-white text-ink-900 hover:bg-electric-100',
}

export function Button({
  href,
  variant = 'primary',
  icon = 'arrow',
  className,
  children,
  ...rest
}: { href: string; variant?: ButtonVariant; icon?: IconName | null } & Omit<ComponentProps<typeof Link>, 'href'>) {
  const isExternal = href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('/portal')
  const classes = cn(
    'group inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-all duration-200',
    buttonStyles[variant],
    className,
  )
  const content = (
    <>
      {children}
      {icon ? <Icon name={icon} className="size-4 transition-transform group-hover:translate-x-0.5" /> : null}
    </>
  )
  // The portal is a separate client app: use a full page load, not client routing.
  if (isExternal) {
    return (
      <a href={href} className={classes} {...(href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})}>
        {content}
      </a>
    )
  }
  return (
    <Link href={href} className={classes} {...rest}>
      {content}
    </Link>
  )
}

export function TextLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={cn('group inline-flex items-center gap-1.5 text-sm font-semibold text-electric-600 hover:text-electric-500', className)}
    >
      {children}
      <Icon name="arrow" className="size-4 transition-transform group-hover:translate-x-0.5" />
    </Link>
  )
}

/* ------------------------------------------------------------ Data bits */

export function IconBadge({ name, tone = 'light', className }: { name: IconName; tone?: 'light' | 'dark'; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex size-12 shrink-0 items-center justify-center rounded-xl',
        tone === 'light'
          ? 'bg-electric-100 text-electric-600'
          : 'bg-electric-500/15 text-electric-300 ring-1 ring-electric-400/25',
        className,
      )}
    >
      <Icon name={name} className="size-6" />
    </span>
  )
}

export function CheckList({ items, tone = 'light', className }: { items: string[]; tone?: 'light' | 'dark'; className?: string }) {
  return (
    <ul className={cn('space-y-3', className)}>
      {items.map((item) => (
        <li key={item} className="flex gap-3">
          <span
            className={cn(
              'mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full',
              tone === 'light' ? 'bg-electric-100 text-electric-600' : 'bg-electric-500/20 text-electric-300',
            )}
          >
            <Icon name="check" className="size-3.5" strokeWidth={2.5} />
          </span>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  )
}

export function Tag({ children, tone = 'light' }: { children: ReactNode; tone?: 'light' | 'dark' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-3 py-1 font-mono text-[0.68rem] font-medium uppercase tracking-wider',
        tone === 'light' ? 'bg-electric-100 text-electric-700' : 'bg-electric-500/15 text-electric-300 ring-1 ring-electric-400/30',
      )}
    >
      {children}
    </span>
  )
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'rounded-[var(--radius-card)] border border-mist-200 bg-white p-7 shadow-[0_1px_2px_rgb(6_16_38/0.04)] transition-all duration-300',
        className,
      )}
    >
      {children}
    </div>
  )
}
