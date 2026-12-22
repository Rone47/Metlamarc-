'use client'

import { useMemo, useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { cn } from '@/components/ui/primitives'
import { LEARN_CATEGORIES, LEARN_LEVELS, type LearnCategory } from '@/content/learn'
import { ResourceCard, type LearnCardData } from './learnShared'

export function LearnBrowser({ items }: { items: LearnCardData[] }) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<'all' | LearnCategory>('all')
  const [level, setLevel] = useState<'all' | string>('all')
  const [tag, setTag] = useState<string | null>(null)

  const tags = useMemo(() => {
    const count = new Map<string, number>()
    for (const r of items) for (const t of r.tags) count.set(t, (count.get(t) || 0) + 1)
    return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 14).map(([t]) => t)
  }, [items])

  const shown = items.filter((r) => {
    if (cat !== 'all' && r.category !== cat) return false
    if (level !== 'all' && r.level !== level) return false
    if (tag && !r.tags.includes(tag)) return false
    const term = q.trim().toLowerCase()
    return !term || [r.title, r.summary, ...r.tags].some((v) => v.toLowerCase().includes(term))
  })
  const counts = (c: LearnCategory) => items.filter((r) => r.category === c).length

  return (
    <div>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Category">
          {[{ value: 'all' as const, plural: 'All resources', n: items.length }, ...LEARN_CATEGORIES.map((c) => ({ value: c.value, plural: c.plural, n: counts(c.value) }))]
            .filter((c) => c.value === 'all' || c.n > 0)
            .map((c) => (
              <button
                key={c.value}
                type="button"
                role="tab"
                aria-selected={cat === c.value}
                onClick={() => setCat(c.value)}
                className={cn('rounded-full px-4 py-2 text-sm font-semibold transition-colors', cat === c.value ? 'bg-ink-900 text-white' : 'border border-mist-200 bg-white text-slate-600 hover:text-ink-900')}
              >
                {c.plural} <span className={cat === c.value ? 'text-slate-400' : 'text-slate-400'}>{c.n}</span>
              </button>
            ))}
        </div>
        <div className="flex gap-2">
          <label className="relative block min-w-0 flex-1 sm:w-72">
            <span className="sr-only">Search the library</span>
            <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search guides and docs" className="w-full rounded-full border border-mist-200 bg-white py-2.5 pl-10 pr-4 text-sm text-ink-900 outline-none focus:border-electric-500 focus:ring-4 focus:ring-electric-500/10" />
          </label>
          <label className="sr-only" htmlFor="learn-level">
            Level
          </label>
          <select id="learn-level" value={level} onChange={(e) => setLevel(e.target.value)} className="rounded-full border border-mist-200 bg-white px-3 py-2 text-sm text-ink-900">
            <option value="all">All levels</option>
            {LEARN_LEVELS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {tags.length ? (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-500">Topics:</span>
          {tags.map((t) => (
            <button key={t} type="button" onClick={() => setTag(tag === t ? null : t)} className={cn('rounded-full px-3 py-1 text-sm transition-colors', tag === t ? 'bg-electric-600 text-white' : 'bg-white text-slate-600 ring-1 ring-mist-200 hover:text-ink-900')}>
              {t}
            </button>
          ))}
        </div>
      ) : null}

      {shown.length ? (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((r) => (
            <ResourceCard key={r.slug} r={r} />
          ))}
        </div>
      ) : (
        <div className="mt-8 rounded-3xl border border-mist-200 bg-white p-10 text-center">
          <p className="font-semibold text-ink-900">Nothing matches that search.</p>
          <button
            type="button"
            onClick={() => {
              setQ('')
              setCat('all')
              setLevel('all')
              setTag(null)
            }}
            className="mt-3 text-sm font-semibold text-electric-600 hover:underline"
          >
            Clear filters
          </button>
        </div>
      )}
    </div>
  )
}
