import { Icon } from '../ui/Icon'
import { Tag } from '../ui/primitives'

export type CaseStudyData = {
  slug: string
  name: string
  client: string
  category: string
  summary?: string | null
  challenge?: string | null
  solution?: string | null
  stack: string[]
  outcomes: string[]
  url?: string | null
}

/** Compact case-study card, shared by static and database-backed projects. Two fit side by side on wide screens. */
export function CaseStudy({ study, flip = false }: { study: CaseStudyData; flip?: boolean }) {
  return (
    <article id={study.slug} className="flex scroll-mt-28 flex-col overflow-hidden rounded-[var(--radius-card)] border border-mist-200 bg-white">
      <div className="surface-dark relative overflow-hidden px-6 pt-6 pb-5">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-60" />
        <div className={`pointer-events-none absolute -top-16 size-56 rounded-full bg-electric-500/25 blur-3xl ${flip ? '-left-10' : '-right-10'}`} />
        <div className="relative">
          <Tag tone="dark">{study.category}</Tag>
          <h2 className="mt-3 text-lg font-extrabold leading-snug sm:text-xl">{study.name}</h2>
          {study.client ? <p className="mt-1 text-xs text-slate-400">{study.client}</p> : null}
          {study.stack.length ? (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {study.stack.map((s) => (
                <span key={s} className="rounded-md bg-white/5 px-2 py-0.5 font-mono text-[0.68rem] text-electric-300 ring-1 ring-white/10">
                  {s}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 p-6 text-sm leading-6">
        {study.challenge ? (
          <div>
            <p className="eyebrow text-[0.65rem]">Challenge</p>
            <p className="mt-1.5">{study.challenge}</p>
          </div>
        ) : null}
        {study.solution ? (
          <div>
            <p className="eyebrow text-[0.65rem]">Solution</p>
            <p className="mt-1.5">{study.solution}</p>
          </div>
        ) : null}
        {!study.challenge && !study.solution && study.summary ? (
          <div>
            <p className="eyebrow text-[0.65rem]">Overview</p>
            <p className="mt-1.5">{study.summary}</p>
          </div>
        ) : null}
        {study.outcomes.length ? (
          <div className="mt-auto border-t border-mist-200 pt-4">
            <p className="eyebrow text-[0.65rem]">Outcomes</p>
            <ul className="mt-2 grid gap-1.5">
              {study.outcomes.map((o) => (
                <li key={o} className="flex gap-2">
                  <Icon name="check" className="mt-1 size-3.5 shrink-0 text-electric-600" />
                  <span>{o}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {study.url ? (
          <a href={study.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-electric-600">
            Visit project <Icon name="external" className="size-4" />
          </a>
        ) : null}
      </div>
    </article>
  )
}
