import Link from 'next/link'
import type { ReactNode } from 'react'
import type { Article } from '@/content/insights'
import type { Project } from '@/content/projects'
import type { Service } from '@/content/services'
import { Icon } from '../ui/Icon'
import { Button, Container, IconBadge, Tag, cn } from '../ui/primitives'

/* Dark hero used at the top of every inner page. */
export function PageHero({
  eyebrow,
  title,
  lead,
  actions,
  aside,
  crumbs,
}: {
  eyebrow: string
  title: ReactNode
  lead?: ReactNode
  actions?: ReactNode
  aside?: ReactNode
  crumbs?: { label: string; href: string }[]
}) {
  return (
    <section className="surface-dark relative overflow-hidden pt-36 pb-20 sm:pt-44 sm:pb-24">
      <Backdrop />
      <Container className="relative">
        <div className={cn('grid grid-cols-1 items-center gap-14', Boolean(aside) && 'lg:grid-cols-[1.15fr_1fr]')}>
          <div className="min-w-0 animate-fade-up">
            {crumbs ? (
              <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <Link href="/" className="hover:text-white">Home</Link>
                {crumbs.map((c) => (
                  <span key={c.href} className="flex items-center gap-2">
                    <span className="text-slate-600">/</span>
                    <Link href={c.href} className="hover:text-white">{c.label}</Link>
                  </span>
                ))}
              </nav>
            ) : null}
            <p className="eyebrow">{eyebrow}</p>
            <h1 className="mt-5 text-[2.1rem] font-extrabold leading-[1.08] break-words sm:text-5xl lg:text-[3.5rem]">{title}</h1>
            {lead ? <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-300">{lead}</p> : null}
            {actions ? <div className="mt-9 flex flex-wrap gap-3">{actions}</div> : null}
          </div>
          {aside ? <div className="min-w-0 animate-fade-up [animation-delay:150ms]">{aside}</div> : null}
        </div>
      </Container>
    </section>
  )
}

export function Backdrop() {
  return (
    <>
      <div className="bg-grid bg-grid-fade pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[36rem] w-[60rem] -translate-x-1/2 rounded-full bg-electric-600/25 blur-[120px]" />
      <div className="pointer-events-none absolute -right-40 bottom-0 h-80 w-80 rounded-full bg-signal-400/10 blur-[100px]" />
    </>
  )
}

/* Closing call-to-action band. */
export function CtaBand({
  title = 'Let’s build something that moves your business forward.',
  lead = 'Tell us where you are today and where you need to be. We’ll come back with a clear, practical plan.',
  primary = { label: 'Get a Consultation', href: '/contact/' },
  secondary = { label: 'View Our Projects', href: '/projects/' },
}: {
  title?: string
  lead?: string
  primary?: { label: string; href: string }
  secondary?: { label: string; href: string }
}) {
  return (
    <section className="bg-white px-5 py-20 sm:px-8">
      <div className="surface-dark relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] px-8 py-14 sm:px-14 sm:py-16">
        <Backdrop />
        <div className="relative flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-extrabold leading-tight sm:text-4xl">{title}</h2>
            <p className="mt-4 text-lg text-slate-300">{lead}</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <Button href={primary.href}>{primary.label}</Button>
            <Button href={secondary.href} variant="secondary" icon={null}>
              {secondary.label}
            </Button>
          </div>
        </div>
      </div>
    </section>
  )
}

export function ServiceCard({ service, tone = 'light' }: { service: Service; tone?: 'light' | 'dark' }) {
  return (
    <Link
      href={service.href}
      className={cn(
        'group relative flex h-full flex-col rounded-[var(--radius-card)] p-7 transition-all duration-300',
        tone === 'light'
          ? 'border border-mist-200 bg-white hover:-translate-y-1 hover:border-electric-400/50 hover:shadow-[0_20px_50px_-20px_rgb(29_99_234/0.35)]'
          : 'glass hover:-translate-y-1 hover:border-electric-400/40 hover:bg-white/[0.07]',
      )}
    >
      <IconBadge name={service.icon} tone={tone} />
      <h3 className="mt-6 text-lg font-bold">{service.name}</h3>
      <p className={cn('mt-2.5 flex-1 text-[0.95rem] leading-7', tone === 'dark' && 'text-slate-400')}>{service.short}</p>
      <span className={cn('mt-6 inline-flex items-center gap-1.5 text-sm font-semibold', tone === 'light' ? 'text-electric-600' : 'text-electric-300')}>
        Learn more <Icon name="arrow" className="size-4 transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  )
}

export function ProjectCard({ project }: { project: Project }) {
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-mist-200 bg-white transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_20px_50px_-20px_rgb(6_16_38/0.3)]">
      <div className="surface-dark relative flex h-44 items-end overflow-hidden p-6">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-70" />
        <div className="pointer-events-none absolute -right-10 -top-10 size-48 rounded-full bg-electric-500/30 blur-3xl transition-transform duration-500 group-hover:scale-125" />
        <Icon name={project.icon} className="absolute right-6 top-6 size-14 text-electric-300/40" />
        <Tag tone="dark">{project.category}</Tag>
      </div>
      <div className="flex flex-1 flex-col p-7">
        {project.client ? <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{project.client}</p> : null}
        <h3 className={project.client ? 'mt-2 text-xl font-bold' : 'text-xl font-bold'}>{project.name}</h3>
        <p className="mt-3 flex-1 leading-7">{project.summary}</p>
        {project.stack.length ? (
          <div className="mt-5 flex flex-wrap gap-1.5">
            {project.stack.slice(0, 5).map((s) => (
              <span key={s} className="rounded-md bg-mist-100 px-2 py-1 text-xs font-medium text-ink-700">
                {s}
              </span>
            ))}
            {project.stack.length > 5 ? <span className="rounded-md px-2 py-1 text-xs font-medium text-slate-500">+{project.stack.length - 5} more</span> : null}
          </div>
        ) : null}
        <Link href={`/projects/#${project.slug}`} className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-electric-600">
          Read case study <Icon name="arrow" className="size-4 transition-transform group-hover:translate-x-1" />
        </Link>
      </div>
    </article>
  )
}

export function ArticleCard({ article, headingLevel = 'h3' }: { article: Article; headingLevel?: 'h2' | 'h3' }) {
  const Heading = headingLevel
  return (
    <Link
      href={`/insights/${article.slug}/`}
      className="group flex h-full flex-col rounded-[var(--radius-card)] border border-mist-200 bg-white p-7 transition-all duration-300 hover:-translate-y-1 hover:border-electric-400/50 hover:shadow-[0_20px_50px_-20px_rgb(29_99_234/0.3)]"
    >
      <div className="flex items-center gap-3 text-xs text-slate-500">
        <Tag>{article.category}</Tag>
        <span>{new Date(article.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        <span>· {article.readMinutes} min read</span>
      </div>
      <Heading className="mt-5 text-lg font-bold leading-snug group-hover:text-electric-600">{article.title}</Heading>
      <p className="mt-3 flex-1 leading-7">{article.excerpt}</p>
      <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-electric-600">
        Read article <Icon name="arrow" className="size-4 transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  )
}

export function ProcessSteps({ steps, tone = 'light' }: { steps: { title: string; text: string }[]; tone?: 'light' | 'dark' }) {
  return (
    <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {steps.map((step, i) => (
        <li
          key={step.title}
          className={cn(
            'relative rounded-[var(--radius-card)] p-7',
            tone === 'light' ? 'border border-mist-200 bg-white' : 'glass',
          )}
        >
          <span className={cn('font-mono text-sm font-medium', tone === 'light' ? 'text-electric-600' : 'text-electric-300')}>
            {String(i + 1).padStart(2, '0')}
          </span>
          <h3 className="mt-4 text-lg font-bold">{step.title}</h3>
          <p className={cn('mt-2.5 leading-7', tone === 'dark' && 'text-slate-400')}>{step.text}</p>
        </li>
      ))}
    </ol>
  )
}
