'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Icon } from '@/components/ui/Icon'
import { cn } from '@/components/ui/primitives'
import { cart, useCart } from './cart'

export type Status = 'available' | 'taken' | 'unknown'
export type Result = {
  domain: string
  label: string
  tld: string
  status: Status
  featured: boolean
  premium: 'listed' | 'possible' | null
  register: number | null
  renew: number | null
  transfer: number | null
}
export type SearchResponse = {
  label: string
  requested: string | null
  currency: string
  show_prices: boolean
  orders_enabled: boolean
  note: string
  default_addons: string[]
  premium_short_length: number
  results: Result[]
}

export const money = (v: number, currency: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2 }).format(v)

/** Search box. Sends the visitor to the search results page. */
export function DomainSearchBox({ compact = false, initial = '', tone = 'dark' }: { compact?: boolean; initial?: string; tone?: 'dark' | 'light' }) {
  const router = useRouter()
  const [value, setValue] = useState(initial)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const q = value.trim()
    if (q) router.push(`/domains/search/?q=${encodeURIComponent(q)}`)
  }
  const id = compact ? 'domain-q-compact' : 'domain-q'
  return (
    <form
      onSubmit={submit}
      role="search"
      className={cn('flex overflow-hidden rounded-full bg-white p-1.5', tone === 'dark' ? 'shadow-[0_20px_50px_-20px_rgb(3_8_23/0.6)]' : 'border border-mist-200 shadow-sm', compact ? '' : 'sm:p-2')}
    >
      <label htmlFor={id} className="sr-only">
        Domain name
      </label>
      <span className="grid place-items-center pl-3 text-slate-400">
        <Icon name="globe" className="size-5" />
      </span>
      <input
        id={id}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        required
        autoComplete="off"
        spellCheck={false}
        placeholder="yourbusiness.co.ke"
        className={cn('min-w-0 flex-1 bg-transparent px-3 text-ink-900 outline-none placeholder:text-slate-400', compact ? 'py-2' : 'py-3 text-lg')}
      />
      <button type="submit" className={cn('inline-flex items-center gap-2 rounded-full bg-electric-600 font-semibold text-white transition-colors hover:bg-electric-700', compact ? 'px-5 py-2.5 text-sm' : 'px-6 py-3')}>
        <Icon name="search" className="size-4" />
        Search
      </button>
    </form>
  )
}

/** The search box, filled with what was searched (?q=). */
export function DomainSearchFromUrl({ compact, tone }: { compact?: boolean; tone?: 'dark' | 'light' }) {
  const q = useSearchParams().get('q') || ''
  return <DomainSearchBox key={q} initial={q} compact={compact} tone={tone} />
}

/** Older links used /domains/?q=; send them to the results page. */
export function LegacyQueryRedirect() {
  const q = useSearchParams().get('q')
  const router = useRouter()
  useEffect(() => {
    if (q) router.replace(`/domains/search/?q=${encodeURIComponent(q)}`)
  }, [q, router])
  return null
}

type Filter = 'all' | 'available' | 'taken' | 'unknown'
type Sort = 'recommended' | 'price-asc' | 'price-desc' | 'name'
const PAGE = 20

/** Results page: every extension, with filters, suggestions and add to cart. */
export function DomainResults() {
  const params = useSearchParams()
  const q = params.get('q')?.trim() || ''
  const [state, setState] = useState<{ q: string; data?: SearchResponse; error?: string } | null>(null)
  const [suggest, setSuggest] = useState<{ q: string; results: Result[] } | null>(null)
  const [requesting, setRequesting] = useState<{ r: Result; action: 'register' | 'transfer' } | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<Sort>('recommended')
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    if (!q) return
    let live = true
    fetch(`/api/domains/check/?q=${encodeURIComponent(q)}`)
      .then(async (res) => {
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(body.error?.message || 'Search is not available right now.')
        if (!live) return
        setState({ q, data: body as SearchResponse })
        setFilter('all')
        setShowAll(false)
        // Name ideas load after the main results.
        fetch(`/api/domains/check/?q=${encodeURIComponent((body as SearchResponse).label)}&suggest=1`)
          .then((r) => (r.ok ? r.json() : { results: [] }))
          .then((s) => live && setSuggest({ q, results: s.results || [] }))
          .catch(() => live && setSuggest({ q, results: [] }))
      })
      .catch((err: Error) => live && setState({ q, error: err.message }))
    return () => {
      live = false
    }
  }, [q])

  const data = state?.q === q ? state.data : undefined
  const exact = data?.results.find((r) => r.tld === data.requested) || null
  const others = useMemo(() => (data ? data.results.filter((r) => r !== exact) : []), [data, exact])
  const counts = {
    all: others.length,
    available: others.filter((r) => r.status === 'available').length,
    taken: others.filter((r) => r.status === 'taken').length,
    unknown: others.filter((r) => r.status === 'unknown').length,
  }
  const list = useMemo(() => {
    const shown = others.filter((r) => filter === 'all' || r.status === filter)
    const price = (r: Result) => r.register ?? Number.POSITIVE_INFINITY
    return [...shown].sort((a, b) => {
      if (sort === 'price-asc') return price(a) - price(b)
      if (sort === 'price-desc') return (b.register ?? -1) - (a.register ?? -1)
      if (sort === 'name') return a.domain.localeCompare(b.domain)
      return rank(a) - rank(b)
    })
  }, [others, filter, sort])

  if (!q) return <p className="rounded-2xl border border-mist-200 bg-white p-6 text-slate-600">Type a name above to search.</p>
  if (!state || state.q !== q)
    return (
      <div className="grid gap-3" aria-busy="true" aria-label="Checking names">
        <div className="h-[132px] animate-pulse rounded-3xl border border-mist-200 bg-white" />
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-[68px] animate-pulse rounded-2xl border border-mist-200 bg-white" />
        ))}
        <p className="text-center text-sm text-slate-500">Checking the registries for {q}…</p>
      </div>
    )
  if (state.error) return <p className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800">{state.error}</p>

  const d = data as SearchResponse
  const visible = showAll ? list : list.slice(0, PAGE)
  const ask = (r: Result, action: 'register' | 'transfer' = 'register') => setRequesting({ r, action })
  const ideas = suggest?.q === q ? suggest.results : null

  return (
    <div className="grid gap-8">
      {exact ? <ExactMatch r={exact} data={d} onAsk={ask} /> : null}

      <div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold">{exact ? 'More extensions' : `Results for “${d.label}”`}</h2>
            <p className="mt-1 text-sm text-slate-500">
              {counts.available} available, {counts.taken} taken{counts.unknown ? `, ${counts.unknown} to confirm` : ''} across {others.length} extensions
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-full border border-mist-200 bg-white p-1 text-sm" role="tablist" aria-label="Filter results">
              {(
                [
                  ['all', 'All'],
                  ['available', 'Available'],
                  ['taken', 'Taken'],
                  ['unknown', 'To confirm'],
                ] as const
              ).map(([key, text]) =>
                key === 'unknown' && !counts.unknown ? null : (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={filter === key}
                    onClick={() => setFilter(key)}
                    className={cn('rounded-full px-3 py-1.5 font-medium transition-colors', filter === key ? 'bg-ink-900 text-white' : 'text-slate-600 hover:text-ink-900')}
                  >
                    {text} <span className={cn('tabular-nums', filter === key ? 'text-slate-300' : 'text-slate-400')}>{counts[key]}</span>
                  </button>
                ),
              )}
            </div>
            <label className="sr-only" htmlFor="domain-sort">
              Sort
            </label>
            <select id="domain-sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="rounded-full border border-mist-200 bg-white px-3 py-2 text-sm text-ink-900">
              <option value="recommended">Recommended</option>
              <option value="price-asc">Price: low to high</option>
              <option value="price-desc">Price: high to low</option>
              <option value="name">Name A to Z</option>
            </select>
          </div>
        </div>

        {list.length ? (
          <ul className="mt-4 divide-y divide-mist-200 overflow-hidden rounded-2xl border border-mist-200 bg-white">
            {visible.map((r) => (
              <ResultRow key={r.domain} r={r} data={d} onAsk={ask} />
            ))}
          </ul>
        ) : (
          <p className="mt-4 rounded-2xl border border-mist-200 bg-white p-6 text-center text-slate-500">Nothing in this view.</p>
        )}
        {list.length > PAGE ? (
          <div className="mt-4 text-center">
            <button type="button" onClick={() => setShowAll((v) => !v)} className="rounded-full border border-mist-200 bg-white px-5 py-2.5 text-sm font-semibold text-ink-900 hover:border-slate-300">
              {showAll ? 'Show fewer' : `Show all ${list.length} extensions`}
            </button>
          </div>
        ) : null}
      </div>

      {ideas === null ? (
        <div className="h-24 animate-pulse rounded-2xl border border-mist-200 bg-white" aria-label="Loading suggestions" />
      ) : ideas.length ? (
        <div>
          <h2 className="text-xl font-bold">Suggestions</h2>
          <p className="mt-1 text-sm text-slate-500">Available names close to “{d.label}”.</p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {ideas.map((r) => (
              <SuggestionCard key={r.domain} r={r} data={d} onAsk={ask} />
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid gap-4 rounded-2xl border border-mist-200 bg-white p-5 text-sm text-slate-600 sm:grid-cols-3">
        <p className="flex gap-2">
          <Icon name="info" className="mt-0.5 size-4 shrink-0 text-electric-600" />
          Availability comes live from each registry. Extensions marked “To confirm” have no public lookup, so our team checks them by hand.
        </p>
        <p className="flex gap-2">
          <Icon name="crown" className="mt-0.5 size-4 shrink-0 text-amber-600" />
          Registries charge more for some names, often very short ones. We confirm any premium price with you before you pay.
        </p>
        <p className="flex gap-2">
          <Icon name="shield" className="mt-0.5 size-4 shrink-0 text-emerald-600" />
          {d.note}
        </p>
      </div>

      {requesting ? <RequestDialog r={requesting.r} action={requesting.action} data={d} onClose={() => setRequesting(null)} /> : null}
    </div>
  )
}

const rank = (r: Result) => (r.status === 'available' ? (r.featured ? 0 : 1) : r.status === 'unknown' ? 2 : 3)

export function PremiumBadge({ kind }: { kind: Result['premium'] }) {
  if (!kind) return null
  return (
    <span
      className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset', kind === 'listed' ? 'bg-amber-50 text-amber-800 ring-amber-600/25' : 'bg-white text-amber-700 ring-amber-500/30')}
      title={kind === 'listed' ? 'The registry sells this name at a premium price.' : 'Short names are often premium. We confirm the price before you pay.'}
    >
      <Icon name="crown" className="size-3" />
      {kind === 'listed' ? 'Premium' : 'Premium price possible'}
    </span>
  )
}

function Price({ r, data, big, mode = 'register' }: { r: Result; data: SearchResponse; big?: boolean; mode?: 'register' | 'transfer' }) {
  if (!data.show_prices) return null
  const first = mode === 'transfer' ? r.transfer : r.register
  if (first === null) return <span className="text-sm text-slate-500">Price on request</span>
  return (
    <span className="text-right">
      <span className={cn('block font-bold tabular-nums text-ink-900', big ? 'text-2xl' : 'text-lg')}>
        {money(first, data.currency)}
        <span className="text-sm font-medium text-slate-500">{mode === 'transfer' ? ' transfer' : '/yr'}</span>
      </span>
      {mode === 'register' && r.renew !== null && r.renew !== r.register ? <span className="block text-xs text-slate-500">Renews at {money(r.renew, data.currency)}/yr</span> : null}
      {mode === 'transfer' ? <span className="block text-xs text-slate-500">Includes one extra year</span> : null}
    </span>
  )
}

function StatusBadge({ status }: { status: Status }) {
  const map = {
    available: { text: 'Available', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20', icon: 'check' as const },
    taken: { text: 'Taken', cls: 'bg-slate-100 text-slate-600 ring-slate-500/20', icon: 'close' as const },
    unknown: { text: 'To confirm', cls: 'bg-amber-50 text-amber-800 ring-amber-600/20', icon: 'search' as const },
  }[status]
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset', map.cls)}>
      <Icon name={map.icon} className="size-3.5" />
      {map.text}
    </span>
  )
}

type OnAsk = (r: Result, action?: 'register' | 'transfer') => void

/** Add to cart / in cart toggle. Falls back to a request when online orders are paused. */
function CartButton({ r, data, action = 'register', onAsk, size = 'md' }: { r: Result; data: SearchResponse; action?: 'register' | 'transfer'; onAsk: OnAsk; size?: 'md' | 'lg' }) {
  const { items } = useCart()
  const inCart = items.find((i) => i.domain === r.domain)
  const pad = size === 'lg' ? 'px-6 py-3 text-base' : 'px-4 py-2 text-sm'
  if (!data.orders_enabled)
    return (
      <button type="button" onClick={() => onAsk(r, action)} className={cn('inline-flex min-w-[8.75rem] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-electric-600 font-semibold text-white hover:bg-electric-700', pad)}>
        {action === 'transfer' ? 'Request transfer' : 'Request it'} <Icon name="arrow" className="size-3.5" />
      </button>
    )
  if (inCart)
    return (
      <button
        type="button"
        onClick={() => cart.remove(r.domain)}
        className={cn('group inline-flex min-w-[8.75rem] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-600/30 bg-emerald-50 font-semibold text-emerald-700 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700', pad)}
        aria-label={`Remove ${r.domain} from cart`}
      >
        <Icon name="check" className="size-4 group-hover:hidden" />
        <Icon name="trash" className="hidden size-4 group-hover:block" />
        <span className="group-hover:hidden">In cart</span>
        <span className="hidden group-hover:inline">Remove</span>
      </button>
    )
  const primary = action === 'register' && r.status === 'available'
  return (
    <button
      type="button"
      onClick={() => cart.add(r.domain, action, data.default_addons)}
      className={cn(
        'inline-flex min-w-[8.75rem] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors',
        pad,
        primary ? 'bg-electric-600 text-white hover:bg-electric-700' : 'border border-electric-600 text-electric-700 hover:bg-electric-50',
      )}
    >
      <Icon name={action === 'transfer' ? 'transfer' : 'cart'} className="size-4" />
      {action === 'transfer' ? 'Transfer' : 'Add to cart'}
    </button>
  )
}

function ExactMatch({ r, data, onAsk }: { r: Result; data: SearchResponse; onAsk: OnAsk }) {
  const good = r.status === 'available'
  const taken = r.status === 'taken'
  return (
    <div className={cn('rounded-3xl border p-6 sm:p-8', good ? 'border-emerald-200 bg-gradient-to-br from-emerald-50 to-white' : 'border-mist-200 bg-white')}>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={r.status} />
            <PremiumBadge kind={taken ? null : r.premium} />
          </div>
          <p className="mt-3 break-all text-2xl font-bold text-ink-900 sm:text-3xl">{r.domain}</p>
          <p className="mt-1.5 text-slate-600">
            {good
              ? r.premium === 'possible'
                ? 'This name looks free. Short names are often premium, so we confirm the final price before you pay.'
                : 'Good news, this name is free to register.'
              : taken
                ? 'Someone already owns this name. If it is yours, transfer it to us, or pick another option below.'
                : 'This registry has no public lookup. Add it to your cart and our team confirms it before anything is charged.'}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-4 sm:flex-nowrap">
          <Price r={r} data={data} big mode={taken ? 'transfer' : 'register'} />
          <CartButton r={r} data={data} action={taken ? 'transfer' : 'register'} onAsk={onAsk} size="lg" />
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-black/5 pt-4 text-sm">
        <button type="button" onClick={() => onAsk(r, taken ? 'transfer' : 'register')} className="inline-flex items-center gap-1.5 font-semibold text-electric-700 hover:underline">
          <Icon name="message" className="size-4" /> Ask us about this name
        </button>
        {taken ? (
          <a href={`https://${r.domain}`} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:underline">
            Visit {r.domain} <Icon name="external" className="size-3.5" />
          </a>
        ) : null}
      </div>
    </div>
  )
}

function ResultRow({ r, data, onAsk }: { r: Result; data: SearchResponse; onAsk: OnAsk }) {
  const taken = r.status === 'taken'
  return (
    <li className={cn('flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4 sm:flex-nowrap', taken && 'bg-slate-50/60')}>
      <div className="min-w-0 flex-1">
        <p className={cn('break-all font-semibold', taken ? 'text-slate-500' : 'text-ink-900')}>
          {r.label}
          <span className={taken ? 'text-slate-400' : 'text-electric-600'}>.{r.tld}</span>
        </p>
        {(r.featured && !taken) || (!taken && r.premium) ? (
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {r.featured && !taken ? <span className="rounded bg-electric-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-electric-700">Popular</span> : null}
            <PremiumBadge kind={taken ? null : r.premium} />
          </div>
        ) : null}
      </div>
      <StatusBadge status={r.status} />
      <div className="w-40 text-right">{taken ? <span className="text-sm text-slate-400">Own it? Transfer it</span> : <Price r={r} data={data} />}</div>
      <div className="flex items-center gap-2">
        {taken ? (
          <a href={`https://${r.domain}`} target="_blank" rel="noreferrer noopener" aria-label={`Visit ${r.domain}`} className="grid size-9 place-items-center rounded-full border border-mist-200 text-slate-500 hover:border-slate-300 hover:text-ink-900">
            <Icon name="external" className="size-4" />
          </a>
        ) : null}
        <CartButton r={r} data={data} action={taken ? 'transfer' : 'register'} onAsk={onAsk} />
      </div>
    </li>
  )
}

function SuggestionCard({ r, data, onAsk }: { r: Result; data: SearchResponse; onAsk: OnAsk }) {
  return (
    <li className="flex items-center justify-between gap-4 rounded-2xl border border-mist-200 bg-white px-5 py-4">
      <div className="min-w-0">
        <p className="break-all font-semibold text-ink-900">
          {r.label}
          <span className="text-electric-600">.{r.tld}</span>
        </p>
        <p className="text-sm text-slate-500">{data.show_prices && r.register !== null ? `${money(r.register, data.currency)}/yr` : 'Price on request'}</p>
      </div>
      <CartButton r={r} data={data} onAsk={onAsk} />
    </li>
  )
}

/** Bottom bar shown while the cart has domains in it. */
export function CartBar() {
  const { items } = useCart()
  if (!items.length) return null
  const shown = items.slice(0, 3).map((i) => i.domain)
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] p-3 sm:p-4">
      <div className="pointer-events-auto mx-auto flex max-w-4xl items-center gap-4 rounded-2xl bg-ink-950 px-5 py-3.5 text-white shadow-[0_20px_60px_-15px_rgb(3_8_23/0.8)] ring-1 ring-white/10">
        <span className="relative grid size-10 shrink-0 place-items-center rounded-full bg-white/10">
          <Icon name="cart" className="size-5" />
          <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-electric-500 text-[11px] font-bold">{items.length}</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {items.length} {items.length === 1 ? 'domain' : 'domains'} in your cart
          </p>
          <p className="truncate text-sm text-slate-400">
            {shown.join(', ')}
            {items.length > 3 ? ` and ${items.length - 3} more` : ''}
          </p>
        </div>
        <Link href="/domains/cart/" className="inline-flex shrink-0 items-center gap-2 rounded-full bg-electric-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-electric-600">
          Review cart <Icon name="arrow" className="size-4" />
        </Link>
      </div>
    </div>
  )
}

/** "Ask us": sends a request straight to Metlamarc (Admin > Leads). */
export function RequestDialog({
  r,
  action = 'register',
  data,
  onClose,
}: {
  r: Pick<Result, 'domain' | 'register' | 'renew' | 'transfer'>
  action?: 'register' | 'transfer'
  data: Pick<SearchResponse, 'show_prices' | 'currency'>
  onClose: () => void
}) {
  const [status, setStatus] = useState<{ kind: 'idle' | 'sending' | 'sent' } | { kind: 'error'; message: string }>({ kind: 'idle' })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setStatus({ kind: 'sending' })
    try {
      const res = await fetch('/api/domains/request/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...Object.fromEntries(['name', 'email', 'phone', 'company', 'years', 'note', 'website', 'contact_by'].map((k) => [k, String(f.get(k) ?? '')])),
          domain: r.domain,
          action,
        }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error?.message || 'Could not send your request. Please try again.')
      setStatus({ kind: 'sent' })
    } catch (err) {
      setStatus({ kind: 'error', message: (err as Error).message })
    }
  }

  const first = action === 'transfer' ? r.transfer : r.register
  const field = 'mt-1.5 block w-full rounded-xl border border-mist-200 bg-white px-3.5 py-2.5 text-ink-900 outline-none transition placeholder:text-slate-400 focus:border-electric-500 focus:ring-4 focus:ring-electric-500/10'
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-ink-950/60 p-4 backdrop-blur-sm" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="domain-req-title" className="max-h-[calc(100vh-32px)] w-full max-w-lg overflow-y-auto rounded-3xl bg-white shadow-[0_40px_80px_-30px_rgb(3_8_23/0.7)]">
        <div className="surface-dark relative overflow-hidden rounded-t-3xl px-7 py-6">
          <div className="bg-grid absolute inset-0 opacity-50" aria-hidden="true" />
          <div className="relative flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-electric-300">{action === 'transfer' ? 'Transfer request' : 'Domain request'}</p>
              <h2 id="domain-req-title" className="mt-2 break-all text-2xl font-bold text-white">
                {r.domain}
              </h2>
              {data.show_prices && first !== null ? (
                <p className="mt-1 text-sm text-slate-300">
                  {action === 'transfer'
                    ? `${money(first, data.currency)} including one extra year`
                    : r.renew !== null && r.renew !== r.register
                      ? `${money(first, data.currency)} first year, then ${money(r.renew, data.currency)} per year`
                      : `${money(first, data.currency)} per year`}
                </p>
              ) : (
                <p className="mt-1 text-sm text-slate-300">We will confirm the price with you.</p>
              )}
            </div>
            <button type="button" onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Close">
              <Icon name="close" className="size-4" />
            </button>
          </div>
        </div>

        {status.kind === 'sent' ? (
          <div className="px-7 py-10 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-emerald-50 text-emerald-600">
              <Icon name="check" className="size-7" />
            </span>
            <h3 className="mt-5 text-xl font-bold">Request received</h3>
            <p className="mt-2 text-slate-600">Our team has your request for {r.domain} and will contact you shortly.</p>
            <button type="button" onClick={onClose} className="mt-7 rounded-full bg-electric-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-electric-700">
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-4 px-7 py-6">
            <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-ink-900">
                Your name *
                <input name="name" required maxLength={120} autoComplete="name" className={field} />
              </label>
              <label className="text-sm font-semibold text-ink-900">
                Company
                <input name="company" maxLength={160} autoComplete="organization" className={field} />
              </label>
              <label className="text-sm font-semibold text-ink-900">
                Email *
                <input name="email" type="email" required maxLength={200} autoComplete="email" className={field} />
              </label>
              <label className="text-sm font-semibold text-ink-900">
                Phone or WhatsApp
                <input name="phone" type="tel" maxLength={40} autoComplete="tel" placeholder="+254…" className={field} />
              </label>
              <label className="text-sm font-semibold text-ink-900">
                {action === 'transfer' ? 'Extend by' : 'Register for'}
                <select name="years" defaultValue="1" className={field}>
                  {[1, 2, 3, 5, 10].map((y) => (
                    <option key={y} value={y}>
                      {y} {y === 1 ? 'year' : 'years'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold text-ink-900">
                Contact me by
                <select name="contact_by" defaultValue="email" className={field}>
                  <option value="email">Email</option>
                  <option value="phone">Phone call</option>
                  <option value="whatsapp">WhatsApp</option>
                </select>
              </label>
            </div>
            <label className="text-sm font-semibold text-ink-900">
              Anything else?
              <textarea name="note" rows={3} maxLength={1500} placeholder="For example: I also need hosting and business email." className={field} />
            </label>
            {status.kind === 'error' ? <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{status.message}</p> : null}
            <button type="submit" disabled={status.kind === 'sending'} className="mt-1 inline-flex items-center justify-center gap-2 rounded-full bg-electric-600 px-6 py-3 font-semibold text-white transition hover:bg-electric-700 disabled:opacity-60">
              {status.kind === 'sending' ? 'Sending…' : 'Send request'} <Icon name="arrow" className="size-4" />
            </button>
            <p className="text-center text-xs text-slate-500">No payment now. We confirm availability and price before anything is registered.</p>
          </form>
        )}
      </div>
    </div>
  )
}
