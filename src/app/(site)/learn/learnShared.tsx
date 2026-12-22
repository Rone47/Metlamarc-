import Link from 'next/link'
import { Icon, type IconName } from '@/components/ui/Icon'
import { cn } from '@/components/ui/primitives'
import { LEARN_CATEGORIES, LEARN_LEVELS, type LearnCategory, type LearnResource } from '@/content/learn'

// Shared by the Learning Hub server pages and the client-side browser.

export const CATEGORY_ICON: Record<LearnCategory, IconName> = { guide: 'book', integration: 'code', checklist: 'checklist', template: 'template', whitepaper: 'file' }
export const categoryLabel = (c: string) => LEARN_CATEGORIES.find((x) => x.value === c)?.label || c
export const levelLabel = (l: string) => LEARN_LEVELS.find((x) => x.value === l)?.label || l

export type LearnCardData = Omit<LearnResource, 'body'>

/** Card fields only; article bodies stay on the server. */
export const toCard = (r: LearnResource): LearnCardData => {
  const card: Partial<LearnResource> = { ...r }
  delete card.body
  return card as LearnCardData
}

export function ResourceCard({ r, big = false }: { r: LearnCardData; big?: boolean }) {
  return (
    <Link
      href={`/learn/${r.slug}/`}
      className={cn('group flex h-full flex-col rounded-[var(--radius-card)] border border-mist-200 bg-white p-6 transition hover:-translate-y-0.5 hover:border-electric-400 hover:shadow-[0_20px_40px_-24px_rgb(3_8_23/0.35)]', big && 'sm:p-8')}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-electric-600">
          <span className="grid size-8 place-items-center rounded-lg bg-electric-50">
            <Icon name={CATEGORY_ICON[r.category] || 'book'} className="size-4" />
          </span>
          {categoryLabel(r.category)}
        </span>
        <span className="rounded-full bg-mist-100 px-2.5 py-1 text-xs font-medium text-slate-600">{levelLabel(r.level)}</span>
      </div>
      <h3 className={cn('mt-5 font-bold leading-snug text-ink-900 group-hover:text-electric-700', big ? 'text-2xl' : 'text-lg')}>{r.title}</h3>
      <p className="mt-3 line-clamp-3 flex-1 leading-7 text-slate-600">{r.summary}</p>
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <Icon name="clock" className="size-4" /> {r.read_minutes} min
        </span>
        {r.file_url ? (
          <span className="inline-flex items-center gap-1.5">
            <Icon name="download" className="size-4" /> File included
          </span>
        ) : null}
        <span className="ml-auto inline-flex items-center gap-1 font-semibold text-electric-600">
          Read <Icon name="arrow" className="size-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  )
}
