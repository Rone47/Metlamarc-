'use client'

import { useEffect, useState } from 'react'
import { PhotoBand } from '@/components/media/PhotoBand'
import { Icon } from '@/components/ui/Icon'
import { cn } from '@/components/ui/primitives'
import { SocialIcon } from '@/components/ui/SocialIcon'
import { socialLabel } from '@/lib/socials'
import { getTeam, type TeamMember } from '@/lib/siteContent'
import { BUILTIN_TEAM } from '@/content/team'

// Shown until the team list loads from the database (and if it can't be
// reached). Admins manage the live list in Admin > Website > Leadership Team.
const fallback: TeamMember[] = BUILTIN_TEAM

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase())
    .join('')

function Portrait({ member, className, round, sizes = 'text-5xl' }: { member: TeamMember; className?: string; round?: boolean; sizes?: string }) {
  return (
    <div className={cn('relative overflow-hidden bg-ink-900', round ? 'rounded-full' : 'rounded-[var(--radius-card)]', className)}>
      {member.photo_url ? (
        <img src={member.photo_url} alt={`${member.name}, ${member.title}`} loading="lazy" decoding="async" className="size-full object-cover object-top" />
      ) : (
        <div className="surface-dark flex size-full items-center justify-center bg-gradient-to-br from-ink-800 via-ink-900 to-ink-950">
          <div className="bg-grid absolute inset-0 opacity-40" aria-hidden="true" />
          <span className={cn('relative font-mono font-semibold tracking-[0.2em] text-white/90', sizes)} aria-hidden="true">
            {initials(member.name)}
          </span>
        </div>
      )}
    </div>
  )
}

function Links({ member, center }: { member: TeamMember; center?: boolean }) {
  const extra = (member.links || []).filter((l) => /^https:\/\//i.test(l.url) && !(l.type === 'linkedin' && l.url === member.linkedin_url))
  const items = [
    ...(member.linkedin_url ? [{ type: 'linkedin', url: member.linkedin_url }] : []),
    ...extra,
  ]
  if (!items.length && !member.email) return null
  const btn = 'grid size-9 place-items-center rounded-full border border-mist-200 bg-white text-ink-700 transition hover:border-electric-500 hover:text-electric-700'
  return (
    <div className={cn('mt-4 flex flex-wrap gap-2', center && 'justify-center')}>
      {items.map((l) => (
        <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className={btn} aria-label={`${member.name}: ${socialLabel(l.type)}`} title={socialLabel(l.type)}>
          <SocialIcon type={l.type} className="size-4" />
        </a>
      ))}
      {member.email ? (
        <a href={`mailto:${member.email}`} className={btn} aria-label={`Email ${member.name}`} title="Email">
          <Icon name="mail" className="size-4" />
        </a>
      ) : null}
    </div>
  )
}

/** Brand dots under the heading. */
export function TeamDots() {
  return (
    <div className="mt-5 flex justify-center gap-1.5" aria-hidden="true">
      {['bg-electric-700', 'bg-electric-500', 'bg-cyan-400', 'bg-electric-300', 'bg-ink-700'].map((c) => (
        <span key={c} className={cn('size-2.5 rounded-full', c)} />
      ))}
    </div>
  )
}

/** Round portraits on a navy band, leader in the middle and larger. */
function TeamRow({ team }: { team: TeamMember[] }) {
  // Leader in the centre, others alternating left and right.
  const [lead, ...rest] = team
  const left = rest.filter((_, i) => i % 2 === 1).reverse()
  const right = rest.filter((_, i) => i % 2 === 0)
  const ordered = [...left, lead, ...right]
  return (
    <div className="relative">
      <div className="surface-dark absolute inset-x-0 top-0 h-40 overflow-hidden rounded-[var(--radius-card)] sm:h-48" aria-hidden="true">
        <div className="bg-grid absolute inset-0 opacity-50" />
        <div className="absolute -right-16 -top-24 size-80 rounded-full bg-electric-500/25 blur-3xl" />
      </div>
      <ul className="relative flex flex-wrap items-start justify-center gap-x-10 gap-y-12 px-4 pt-14 sm:gap-x-14">
        {ordered.map((m, i) => {
          const isLead = m === lead
          const offset = isLead ? '' : i % 2 === 0 ? 'sm:mt-16' : 'sm:mt-8'
          return (
            <li key={m.id} className={cn('flex w-48 flex-col items-center text-center', isLead && 'w-56', offset)}>
              <Portrait member={m} round className={cn('ring-4 ring-white shadow-[0_24px_50px_-20px_rgb(6_16_38/0.55)]', isLead ? 'size-48' : 'size-40')} sizes={isLead ? 'text-4xl' : 'text-3xl'} />
              <h3 className="mt-5 text-lg font-bold text-ink-900">{m.name}</h3>
              <p className="mt-1 text-xs font-semibold uppercase tracking-[0.14em] text-electric-700">{m.title}</p>
              <Links member={m} center />
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** The leader's message: words on the left, framed portrait in the middle, name and role on the right. */
function LeaderMessage({ lead }: { lead: TeamMember }) {
  const [first, ...more] = (lead.bio || '').split(/\n\s*\n/)
  return (
    <article className="relative overflow-hidden rounded-[var(--radius-card)] border border-mist-200 bg-gradient-to-br from-white via-mist-50 to-white p-8 sm:p-12">
      <div className="pointer-events-none absolute -left-24 top-0 h-full w-72 -skew-x-12 bg-mist-100/70" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-10 bottom-0 h-2/3 w-56 -skew-x-12 bg-electric-50/70" aria-hidden="true" />
      <div className="relative grid items-center gap-10 lg:grid-cols-[1fr_minmax(0,19rem)_1fr]">
        <div className="min-w-0">
          <p className="eyebrow">Leadership</p>
          <h3 className="mt-3 text-4xl font-extrabold leading-tight text-ink-900 sm:text-5xl">
            Leader
            <br />
            message
          </h3>
          {first ? <p className="mt-6 text-[0.98rem] leading-8 text-slate-600">{first}</p> : null}
        </div>
        <div className="mx-auto w-full max-w-[19rem]">
          <div className="rotate-[-1.5deg] rounded-[1.25rem] bg-white p-3 shadow-[0_30px_60px_-25px_rgb(6_16_38/0.45)] ring-1 ring-mist-200 transition-transform duration-500 hover:rotate-0">
            <Portrait member={lead} className="aspect-[4/5] rounded-[0.9rem]" />
          </div>
        </div>
        <div className="min-w-0 lg:pl-4">
          <p className="text-2xl font-extrabold uppercase tracking-wide text-ink-900">{shortTitle(lead.title)}</p>
          <p className="mt-2 text-lg font-bold text-electric-700">{lead.name}</p>
          <p className="text-sm text-slate-500">{lead.title}</p>
          {more.length ? <p className="mt-5 leading-7 text-slate-600 whitespace-pre-line">{more.join('\n\n')}</p> : null}
          <Links member={lead} />
        </div>
      </div>
    </article>
  )
}

/** "Chief Executive Officer" becomes "CEO"; short titles stay as they are. */
function shortTitle(title: string) {
  const words = title.split(/\s+/).filter(Boolean)
  if (words.length < 3) return title
  return words
    .filter((w) => !/^(of|and|the|&)$/i.test(w))
    .map((w) => w[0])
    .join('')
    .toUpperCase()
}

export function Leadership() {
  const [team, setTeam] = useState<TeamMember[]>(fallback)

  useEffect(() => {
    let active = true
    getTeam().then((rows) => {
      if (active && rows && rows.length) setTeam(rows)
    })
    return () => {
      active = false
    }
  }, [])

  const lead = team[0]

  return (
    <div className="mt-12 space-y-14">
      {team.length > 1 ? <TeamRow team={team} /> : null}
      {lead ? <LeaderMessage lead={lead} /> : null}
      <PhotoBand slot="about-team" contained={false} />
    </div>
  )
}
