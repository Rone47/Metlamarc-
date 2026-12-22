import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PageHero } from '@/components/blocks/blocks'
import { Icon } from '@/components/ui/Icon'
import { Container, Section } from '@/components/ui/primitives'
import { getPublicStatus, getSiteContent } from '@/server/siteConfig'

export const revalidate = 60

export const metadata: Metadata = {
  title: 'System Status',
  description: 'Live availability of Metlamarc Group public services.',
}

const LABEL = { up: 'Operational', degraded: 'Degraded performance', down: 'Outage', unknown: 'No data yet' } as const
const DOT = { up: 'bg-emerald-500', degraded: 'bg-amber-500', down: 'bg-red-500', unknown: 'bg-slate-400' } as const
const GROUP: Record<string, string> = {
  website: 'Website',
  hosting: 'Hosting',
  cybersecurity: 'SOC Labs',
  'managed-infrastructure': 'Managed Infrastructure',
  'cloud-devops': 'Cloud & DevOps',
  'software-engineering': 'Applications',
  portal: 'Client Portal',
  general: 'Services',
}

export default async function StatusPage() {
  const { settings, services } = await getSiteContent()
  if (!settings.status_page.enabled) notFound()
  const { components, available } = await getPublicStatus()

  const overall = !components.length
    ? 'unknown'
    : components.some((c) => c.status === 'down')
      ? 'down'
      : components.some((c) => c.status === 'degraded')
        ? 'degraded'
        : components.every((c) => c.status === 'up')
          ? 'up'
          : 'unknown'
  const headline =
    overall === 'up' ? 'All systems operational' : overall === 'down' ? 'Some systems are experiencing an outage' : overall === 'degraded' ? 'Some systems are degraded' : 'Status information is not available yet'
  const groupName = (g: string) => GROUP[g] || services.find((s) => s.slug === g)?.name || g
  const groups = [...new Set(components.map((c) => c.group))]

  return (
    <>
      <PageHero eyebrow="System status" title="Service availability." lead="Live checks of our public services, measured automatically. Internal security and monitoring systems are not listed here." />
      <Section tone="mist">
        <Container>
          <div className="mx-auto max-w-4xl">
          <div className="flex items-center gap-4 rounded-2xl border border-mist-200 bg-white p-6">
            <span className={`size-3.5 shrink-0 rounded-full ${DOT[overall]}`} />
            <div>
              <h2 className="text-xl font-bold">{headline}</h2>
              <p className="mt-0.5 text-sm text-slate-600">{available ? 'Updated about every minute.' : 'The status service is temporarily unavailable.'}</p>
            </div>
          </div>

          {groups.map((g) => (
            <div key={g} className="mt-8">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-600">{groupName(g)}</h3>
              <ul className="mt-3 divide-y divide-mist-200 overflow-hidden rounded-2xl border border-mist-200 bg-white">
                {components
                  .filter((c) => c.group === g)
                  .map((c) => (
                    <li key={c.name} className="flex items-center justify-between gap-4 px-6 py-4">
                      <span className="font-medium text-ink-900">{c.name}</span>
                      <span className="flex items-center gap-4 text-sm">
                        {c.uptime_30d !== null ? <span className="hidden text-slate-500 sm:inline">{c.uptime_30d.toFixed(2)}% of checks passed, 30 days</span> : null}
                        <span className="flex items-center gap-2 font-medium text-slate-700">
                          <span className={`size-2.5 rounded-full ${DOT[c.status]}`} />
                          {LABEL[c.status]}
                        </span>
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          ))}

          {!components.length ? (
            <p className="mt-8 flex items-center gap-2 text-sm text-slate-600">
              <Icon name="activity" className="size-4" />
              No public components are being monitored yet.
            </p>
          ) : null}
          </div>
        </Container>
      </Section>
    </>
  )
}
