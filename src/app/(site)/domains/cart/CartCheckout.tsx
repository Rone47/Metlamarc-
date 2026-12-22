'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'
import { Icon, type IconName } from '@/components/ui/Icon'
import { cn } from '@/components/ui/primitives'
import type { DomainAddon, PricedAddon, PricedItem } from '@/lib/domainPricing'
import { cart, useCart, type CartItem } from '../cart'
import { PremiumBadge, money } from '../DomainSearch'

type Quote = {
  currency: string
  items: PricedItem[]
  order_addons: PricedAddon[]
  upfront: number
  monthly: number
  has_unpriced: boolean
  addons: DomainAddon[]
  orders_enabled: boolean
  terms: string
  show_prices: boolean
}
type Step = 'cart' | 'details' | 'review'
type Details = {
  name: string
  email: string
  phone: string
  company: string
  same_as_contact: boolean
  reg_name: string
  organisation: string
  reg_email: string
  reg_phone: string
  address: string
  city: string
  region: string
  postal_code: string
  country: string
  payment_preference: string
  note: string
}

const noop = () => () => {}
const YEARS = [1, 2, 3, 5, 10]
const PERIOD: Record<DomainAddon['period'], string> = { year: '/yr', month: '/mo', once: ' one time' }
const PAYMENTS: { value: string; label: string; text: string; icon: IconName }[] = [
  { value: 'mpesa', label: 'M-Pesa', text: 'Paybill details on your invoice', icon: 'phone' },
  { value: 'bank', label: 'Bank transfer', text: 'Account details on your invoice', icon: 'landmark' },
  { value: 'card', label: 'Card', text: 'We send a secure payment link', icon: 'lock' },
  { value: 'paypal', label: 'PayPal', text: 'For payments from abroad', icon: 'globe' },
]
// ISO 3166 country codes; names come from the browser in English.
const COUNTRY_CODES =
  'KE UG TZ RW BI SS ET SO DJ ER CD NG GH ZA ZM ZW MW MZ BW NA AO CM CI SN EG MA TN DZ LY SD MU SC MG GB US CA IE DE FR NL BE LU CH AT IT ES PT SE NO DK FI IS PL CZ SK HU RO BG GR CY MT HR SI EE LV LT UA TR IL AE SA QA KW BH OM JO LB IN PK BD LK NP CN HK TW JP KR SG MY TH VN PH ID AU NZ BR AR CL CO PE MX'.split(' ')
const blank: Details = {
  name: '',
  email: '',
  phone: '',
  company: '',
  same_as_contact: true,
  reg_name: '',
  organisation: '',
  reg_email: '',
  reg_phone: '',
  address: '',
  city: '',
  region: '',
  postal_code: '',
  country: 'KE',
  payment_preference: 'mpesa',
  note: '',
}

export default function CartCheckout() {
  const c = useCart()
  // The cart lives in the browser, so render it only after hydration.
  const hydrated = useSyncExternalStore(noop, () => true, () => false)
  const [quote, setQuote] = useState<{ key: string; data?: Quote; error?: string } | null>(null)
  const [step, setStep] = useState<Step>('cart')
  const [details, setDetails] = useState<Details>(blank)
  const [accept, setAccept] = useState(false)
  const [placing, setPlacing] = useState<{ busy: boolean; error?: string }>({ busy: false })
  const [done, setDone] = useState<{ order_number: string; email: string } | null>(null)

  const key = JSON.stringify(c)
  useEffect(() => {
    if (!c.items.length) return
    let live = true
    const t = setTimeout(() => {
      fetch('/api/domains/quote/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: key })
        .then(async (res) => {
          const body = await res.json().catch(() => ({}))
          if (!res.ok) throw new Error(body.error?.message || 'Could not price your cart.')
          if (live) setQuote({ key, data: body as Quote })
        })
        .catch((err: Error) => live && setQuote({ key, error: err.message }))
    }, 150)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [key, c.items.length])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [step])

  const q = quote?.data
  const priced = useMemo(() => new Map((q?.items || []).map((i) => [i.domain, i])), [q])

  if (done) return <Confirmation order={done} />
  if (!hydrated) return <div className="h-64 animate-pulse rounded-3xl border border-mist-200 bg-white" />
  if (!c.items.length)
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-mist-200 bg-white px-8 py-14 text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-electric-50 text-electric-600">
          <Icon name="cart" className="size-7" />
        </span>
        <h2 className="mt-5 text-2xl font-bold">Your cart is empty</h2>
        <p className="mt-2 text-slate-600">Search for a name and add it to your cart to get started.</p>
        <Link href="/domains/" className="mt-7 inline-flex items-center gap-2 rounded-full bg-electric-600 px-6 py-3 font-semibold text-white hover:bg-electric-700">
          <Icon name="search" className="size-4" /> Search domains
        </Link>
      </div>
    )

  const stale = quote?.key !== key
  const domainAddons = (q?.addons || []).filter((a) => a.per === 'domain')
  const orderAddons = (q?.addons || []).filter((a) => a.per === 'order')
  const set = (patch: Partial<Details>) => setDetails((d) => ({ ...d, ...patch }))

  const placeOrder = async () => {
    setPlacing({ busy: true })
    try {
      const res = await fetch('/api/domains/order/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: c.items,
          order_addons: c.order_addons,
          customer: { name: details.name, email: details.email, phone: details.phone, company: details.company },
          registrant: {
            same_as_contact: details.same_as_contact,
            name: details.reg_name,
            organisation: details.organisation,
            email: details.reg_email,
            phone: details.reg_phone,
            address: details.address,
            city: details.city,
            region: details.region,
            postal_code: details.postal_code,
            country: details.country,
          },
          payment_preference: details.payment_preference,
          note: details.note,
          accept_terms: accept,
          website: '',
        }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error?.message || 'Could not place your order. Please try again.')
      cart.clear()
      setDone({ order_number: body.order_number, email: body.email })
    } catch (err) {
      setPlacing({ busy: false, error: (err as Error).message })
    }
  }

  return (
    <div>
      <Stepper step={step} onGo={setStep} />
      {q && !q.orders_enabled ? (
        <p className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900">Online orders are paused right now. Use “Ask us” on the search page and our team will help you directly.</p>
      ) : null}
      {quote?.error ? <p className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-800">{quote.error} Remove the item and try again.</p> : null}

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0">
          {step === 'cart' ? (
            <div className="grid gap-4">
              {c.items.map((item) => (
                <ItemCard key={item.domain} item={item} p={priced.get(item.domain)} addons={domainAddons} quote={q} />
              ))}
              {orderAddons.length ? (
                <div className="rounded-3xl border border-mist-200 bg-white p-6">
                  <h3 className="text-lg font-bold">Add to your order</h3>
                  <p className="mt-1 text-sm text-slate-500">Services that cover your whole order, not one domain.</p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {orderAddons.map((a) => (
                      <AddonToggle key={a.key} addon={a} on={c.order_addons.includes(a.key)} onToggle={() => cart.toggleOrderAddon(a.key)} currency={q?.currency || 'USD'} showPrices={q?.show_prices !== false} />
                    ))}
                  </div>
                </div>
              ) : null}
              <Link href="/domains/" className="inline-flex items-center gap-2 self-start text-sm font-semibold text-electric-700 hover:underline">
                <Icon name="search" className="size-4" /> Search for more names
              </Link>
            </div>
          ) : step === 'details' ? (
            <DetailsForm details={details} set={set} onNext={() => setStep('review')} />
          ) : (
            <Review details={details} quote={q} accept={accept} setAccept={setAccept} placing={placing} onPlace={placeOrder} onEdit={setStep} />
          )}
        </div>

        <Summary quote={q} loading={!q || stale} step={step} onNext={() => setStep(step === 'cart' ? 'details' : 'review')} canContinue={Boolean(q && !stale && !quote?.error && q.orders_enabled)} />
      </div>
    </div>
  )
}

function Stepper({ step, onGo }: { step: Step; onGo: (s: Step) => void }) {
  const steps: { key: Step; label: string }[] = [
    { key: 'cart', label: 'Cart' },
    { key: 'details', label: 'Your details' },
    { key: 'review', label: 'Review and order' },
  ]
  const at = steps.findIndex((s) => s.key === step)
  return (
    <ol className="flex flex-wrap items-center gap-2 text-sm" aria-label="Checkout steps">
      {steps.map((s, i) => (
        <li key={s.key} className="flex items-center gap-2">
          <button
            type="button"
            disabled={i > at}
            onClick={() => onGo(s.key)}
            aria-current={i === at ? 'step' : undefined}
            className={cn('inline-flex items-center gap-2 rounded-full px-3.5 py-2 font-semibold transition-colors', i === at ? 'bg-ink-900 text-white' : i < at ? 'bg-white text-ink-900 ring-1 ring-mist-200 hover:ring-slate-300' : 'text-slate-400')}
          >
            <span className={cn('grid size-5 place-items-center rounded-full text-[11px]', i < at ? 'bg-emerald-500 text-white' : i === at ? 'bg-white/20' : 'bg-mist-200 text-slate-500')}>{i < at ? <Icon name="check" className="size-3" /> : i + 1}</span>
            {s.label}
          </button>
          {i < steps.length - 1 ? <span className="h-px w-6 bg-mist-200" aria-hidden="true" /> : null}
        </li>
      ))}
    </ol>
  )
}

const fmt = (v: number | null, q: Quote | undefined) => (!q || !q.show_prices || v === null ? 'To be confirmed' : money(v, q.currency))

function ItemCard({ item, p, addons, quote }: { item: CartItem; p: PricedItem | undefined; addons: DomainAddon[]; quote: Quote | undefined }) {
  const toggle = (k: string) => cart.update(item.domain, { addons: item.addons.includes(k) ? item.addons.filter((x) => x !== k) : [...item.addons, k] })
  const lineTotal = p ? [p.domain_total, ...p.addons.filter((a) => a.period !== 'month').map((a) => a.total)] : []
  const total = lineTotal.some((v) => v === null) ? null : lineTotal.reduce<number>((s, v) => s + (v ?? 0), 0)
  return (
    <div className="rounded-3xl border border-mist-200 bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', item.action === 'transfer' ? 'bg-violet-50 text-violet-700' : 'bg-electric-50 text-electric-700')}>
              <Icon name={item.action === 'transfer' ? 'transfer' : 'globe'} className="size-3.5" />
              {item.action === 'transfer' ? 'Transfer in' : 'New registration'}
            </span>
            <PremiumBadge kind={p?.premium ?? null} />
          </div>
          <p className="mt-2 break-all text-xl font-bold text-ink-900">{item.domain}</p>
          {p && quote?.show_prices ? (
            <p className="mt-1 text-sm text-slate-500">
              {p.register === null
                ? 'Price confirmed by our team before you pay'
                : item.action === 'transfer'
                  ? `Transfer ${fmt(p.register, quote)} (adds one year)`
                  : `First year ${fmt(p.register, quote)}`}
              {p.register !== null && p.renew !== null ? `, renews at ${fmt(p.renew, quote)}/yr` : ''}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          <label className="text-sm text-slate-600">
            <span className="sr-only">Years for {item.domain}</span>
            <select value={item.years} onChange={(e) => cart.update(item.domain, { years: Number(e.target.value) })} className="rounded-xl border border-mist-200 bg-white px-3 py-2 font-semibold text-ink-900">
              {YEARS.map((y) => (
                <option key={y} value={y}>
                  {y} {y === 1 ? 'year' : 'years'}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => cart.remove(item.domain)} className="grid size-10 place-items-center rounded-full border border-mist-200 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600" aria-label={`Remove ${item.domain}`}>
            <Icon name="trash" className="size-4" />
          </button>
        </div>
      </div>

      {addons.length ? (
        <div className="mt-5 grid gap-2.5 border-t border-mist-100 pt-5 sm:grid-cols-2">
          {addons.map((a) => (
            <AddonToggle key={a.key} addon={a} on={item.addons.includes(a.key)} onToggle={() => toggle(a.key)} currency={quote?.currency || 'USD'} showPrices={quote?.show_prices !== false} compact />
          ))}
        </div>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-mist-100 pt-4">
        <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm text-slate-600">
          <input type="checkbox" checked={item.auto_renew} onChange={(e) => cart.update(item.domain, { auto_renew: e.target.checked })} className="size-4 accent-electric-600" />
          Renew automatically before it expires
        </label>
        <p className="text-sm">
          <span className="text-slate-500">Item total </span>
          <b className="tabular-nums text-ink-900">{p ? fmt(total, quote) : '…'}</b>
        </p>
      </div>
      {p?.premium === 'possible' ? <p className="mt-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">Short names are often premium at the registry. We confirm the final price before you pay.</p> : null}
      {item.action === 'transfer' ? <p className="mt-3 rounded-xl bg-violet-50 px-3.5 py-2.5 text-sm text-violet-900">After you order, we contact you to collect the authorisation (EPP) code securely. Do not paste it anywhere on this site.</p> : null}
    </div>
  )
}

function AddonToggle({ addon, on, onToggle, currency, showPrices, compact }: { addon: DomainAddon; on: boolean; onToggle: () => void; currency: string; showPrices: boolean; compact?: boolean }) {
  const price = !showPrices || addon.price === null ? 'Quoted for you' : addon.price === 0 ? 'Included' : `${money(addon.price, currency)}${PERIOD[addon.period]}`
  return (
    <label className={cn('flex cursor-pointer gap-3 rounded-2xl border p-3.5 transition-colors', on ? 'border-electric-500 bg-electric-50/60' : 'border-mist-200 hover:border-slate-300')}>
      <input type="checkbox" checked={on} onChange={onToggle} className="mt-0.5 size-4 shrink-0 accent-electric-600" />
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className="font-semibold text-ink-900">{addon.name}</span>
          <span className={cn('shrink-0 text-sm', addon.price === 0 ? 'font-semibold text-emerald-700' : 'text-slate-600')}>{price}</span>
        </span>
        {compact ? null : <span className="mt-0.5 block text-sm text-slate-500">{addon.description}</span>}
      </span>
    </label>
  )
}

function Summary({ quote, loading, step, onNext, canContinue }: { quote: Quote | undefined; loading: boolean; step: Step; onNext: () => void; canContinue: boolean }) {
  return (
    <aside className="rounded-3xl border border-mist-200 bg-white p-6 lg:sticky lg:top-28">
      <h2 className="text-lg font-bold">Order summary</h2>
      {!quote ? (
        <div className="mt-5 grid gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-5 animate-pulse rounded bg-mist-100" />
          ))}
        </div>
      ) : (
        <div className={cn('mt-5 transition-opacity', loading && 'opacity-50')}>
          <ul className="grid gap-3 text-sm">
            {quote.items.map((i) => (
              <li key={i.domain}>
                <div className="flex justify-between gap-3">
                  <span className="min-w-0 break-all font-medium text-ink-900">
                    {i.domain}
                    <span className="block text-xs font-normal text-slate-500">
                      {i.action === 'transfer' ? 'Transfer' : 'Registration'}, {i.years} {i.years === 1 ? 'year' : 'years'}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">{fmt(i.domain_total, quote)}</span>
                </div>
                {i.addons.map((a) => (
                  <div key={a.key} className="mt-1 flex justify-between gap-3 pl-3 text-slate-500">
                    <span>{a.name}</span>
                    <span className="shrink-0 tabular-nums">{a.total === 0 ? 'Included' : `${fmt(a.total, quote)}${a.period === 'month' && a.total !== null ? '/mo' : ''}`}</span>
                  </div>
                ))}
              </li>
            ))}
            {quote.order_addons.map((a) => (
              <li key={a.key} className="flex justify-between gap-3">
                <span className="font-medium text-ink-900">{a.name}</span>
                <span className="shrink-0 tabular-nums">{`${fmt(a.total, quote)}${a.period === 'month' && a.total !== null ? '/mo' : ''}`}</span>
              </li>
            ))}
          </ul>
          <div className="mt-5 border-t border-mist-200 pt-4">
            <div className="flex items-baseline justify-between">
              <span className="font-semibold">Due when you pay</span>
              <span className="text-2xl font-bold tabular-nums">{quote.show_prices ? money(quote.upfront, quote.currency) : 'Quoted'}</span>
            </div>
            {quote.monthly > 0 ? <p className="mt-1 text-right text-sm text-slate-500">plus {money(quote.monthly, quote.currency)} per month for monthly services</p> : null}
            {quote.has_unpriced ? <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">Some items are priced by our team. Your invoice will show the confirmed total.</p> : null}
          </div>
        </div>
      )}
      {step !== 'review' ? (
        <button
          type={step === 'details' ? 'submit' : 'button'}
          form={step === 'details' ? 'checkout-details' : undefined}
          onClick={step === 'details' ? undefined : onNext}
          disabled={!canContinue}
          className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-electric-600 px-6 py-3 font-semibold text-white transition hover:bg-electric-700 disabled:opacity-50"
        >
          {step === 'cart' ? 'Continue to details' : 'Review order'} <Icon name="arrow" className="size-4" />
        </button>
      ) : null}
      <ul className="mt-5 grid gap-2 text-xs text-slate-500">
        <li className="flex gap-2">
          <Icon name="lock" className="size-3.5 shrink-0" /> Nothing is charged when you order
        </li>
        <li className="flex gap-2">
          <Icon name="shield" className="size-3.5 shrink-0" /> Registered in your name, you own it
        </li>
        <li className="flex gap-2">
          <Icon name="phone" className="size-3.5 shrink-0" /> Pay by M-Pesa, bank transfer or card
        </li>
      </ul>
    </aside>
  )
}

const input = 'mt-1.5 block w-full rounded-xl border border-mist-200 bg-white px-3.5 py-2.5 text-ink-900 outline-none transition placeholder:text-slate-400 focus:border-electric-500 focus:ring-4 focus:ring-electric-500/10'

function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn('text-sm font-semibold text-ink-900', className)}>
      {label}
      {children}
    </label>
  )
}

function Card({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-3xl border border-mist-200 bg-white p-6">
      <legend className="sr-only">{title}</legend>
      <h3 className="text-lg font-bold">{title}</h3>
      {text ? <p className="mt-1 text-sm text-slate-500">{text}</p> : null}
      <div className="mt-5 grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  )
}

function DetailsForm({ details: d, set, onNext }: { details: Details; set: (p: Partial<Details>) => void; onNext: () => void }) {
  const countries = useMemo(() => {
    let names: Intl.DisplayNames | null = null
    try {
      names = new Intl.DisplayNames(['en'], { type: 'region' })
    } catch {
      names = null
    }
    return COUNTRY_CODES.map((code) => ({ code, name: names?.of(code) || code }))
  }, [])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onNext()
  }
  return (
    <form id="checkout-details" onSubmit={submit} className="grid gap-5">
      <Card title="Contact" text="Who we talk to about this order.">
        <Field label="Full name *">
          <input required maxLength={120} autoComplete="name" value={d.name} onChange={(e) => set({ name: e.target.value })} className={input} />
        </Field>
        <Field label="Company">
          <input maxLength={160} autoComplete="organization" value={d.company} onChange={(e) => set({ company: e.target.value })} className={input} />
        </Field>
        <Field label="Email *">
          <input required type="email" maxLength={200} autoComplete="email" value={d.email} onChange={(e) => set({ email: e.target.value })} className={input} />
        </Field>
        <Field label="Phone or WhatsApp *">
          <input required type="tel" maxLength={40} pattern="[+0-9 ()-]{7,40}" autoComplete="tel" placeholder="+254 7…" value={d.phone} onChange={(e) => set({ phone: e.target.value })} className={input} />
        </Field>
      </Card>

      <Card title="Registrant" text="The legal owner of the domain. Registries publish or verify these details, so use real ones.">
        <label className="flex items-center gap-2.5 text-sm text-slate-700 sm:col-span-2">
          <input type="checkbox" checked={d.same_as_contact} onChange={(e) => set({ same_as_contact: e.target.checked })} className="size-4 accent-electric-600" />
          The registrant is the contact above
        </label>
        {!d.same_as_contact ? (
          <>
            <Field label="Registrant name *">
              <input required maxLength={120} value={d.reg_name} onChange={(e) => set({ reg_name: e.target.value })} className={input} />
            </Field>
            <Field label="Registrant email *">
              <input required type="email" maxLength={200} value={d.reg_email} onChange={(e) => set({ reg_email: e.target.value })} className={input} />
            </Field>
            <Field label="Registrant phone *">
              <input required type="tel" maxLength={40} pattern="[+0-9 ()-]{7,40}" value={d.reg_phone} onChange={(e) => set({ reg_phone: e.target.value })} className={input} />
            </Field>
          </>
        ) : null}
        <Field label="Organisation (if a company owns it)">
          <input maxLength={160} value={d.organisation} placeholder={d.same_as_contact ? d.company : ''} onChange={(e) => set({ organisation: e.target.value })} className={input} />
        </Field>
        <Field label="Street address *" className="sm:col-span-2">
          <input required maxLength={200} autoComplete="street-address" value={d.address} onChange={(e) => set({ address: e.target.value })} className={input} />
        </Field>
        <Field label="City or town *">
          <input required maxLength={80} autoComplete="address-level2" value={d.city} onChange={(e) => set({ city: e.target.value })} className={input} />
        </Field>
        <Field label="County, state or region">
          <input maxLength={80} autoComplete="address-level1" value={d.region} onChange={(e) => set({ region: e.target.value })} className={input} />
        </Field>
        <Field label="Postal code">
          <input maxLength={20} autoComplete="postal-code" value={d.postal_code} onChange={(e) => set({ postal_code: e.target.value })} className={input} />
        </Field>
        <Field label="Country *">
          <select required value={d.country} onChange={(e) => set({ country: e.target.value })} className={input}>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      </Card>

      <fieldset className="rounded-3xl border border-mist-200 bg-white p-6">
        <legend className="sr-only">Payment</legend>
        <h3 className="text-lg font-bold">How would you like to pay?</h3>
        <p className="mt-1 text-sm text-slate-500">You pay after we confirm the order. We put the details on your invoice.</p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {PAYMENTS.map((p) => (
            <label key={p.value} className={cn('flex cursor-pointer items-center gap-3 rounded-2xl border p-4 transition-colors', d.payment_preference === p.value ? 'border-electric-500 bg-electric-50/60' : 'border-mist-200 hover:border-slate-300')}>
              <input type="radio" name="payment" value={p.value} checked={d.payment_preference === p.value} onChange={() => set({ payment_preference: p.value })} className="sr-only" />
              <span className={cn('grid size-10 place-items-center rounded-xl', d.payment_preference === p.value ? 'bg-electric-600 text-white' : 'bg-mist-100 text-slate-600')}>
                <Icon name={p.icon} className="size-5" />
              </span>
              <span>
                <span className="block font-semibold text-ink-900">{p.label}</span>
                <span className="block text-sm text-slate-500">{p.text}</span>
              </span>
            </label>
          ))}
        </div>
        <Field label="Notes for our team" className="mt-5 block">
          <textarea rows={3} maxLength={2000} value={d.note} onChange={(e) => set({ note: e.target.value })} placeholder="For example: connect it to our existing website, or call me after 2pm." className={input} />
        </Field>
      </fieldset>
    </form>
  )
}

function Block({ title, step, onEdit, children }: { title: string; step: Step; onEdit: (s: Step) => void; children: ReactNode }) {
  return (
    <div className="rounded-3xl border border-mist-200 bg-white p-6">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-bold">{title}</h3>
        <button type="button" onClick={() => onEdit(step)} className="text-sm font-semibold text-electric-700 hover:underline">
          Edit
        </button>
      </div>
      <div className="mt-3 text-slate-700">{children}</div>
    </div>
  )
}

function Review({
  details: d,
  quote,
  accept,
  setAccept,
  placing,
  onPlace,
  onEdit,
}: {
  details: Details
  quote: Quote | undefined
  accept: boolean
  setAccept: (v: boolean) => void
  placing: { busy: boolean; error?: string }
  onPlace: () => void
  onEdit: (s: Step) => void
}) {
  const country = (() => {
    try {
      return new Intl.DisplayNames(['en'], { type: 'region' }).of(d.country) || d.country
    } catch {
      return d.country
    }
  })()
  return (
    <div className="grid gap-5">
      <Block title="Domains" step="cart" onEdit={onEdit}>
        <ul className="grid gap-1.5">
          {quote?.items.map((i) => (
            <li key={i.domain} className="flex flex-wrap justify-between gap-2">
              <span className="font-semibold text-ink-900">{i.domain}</span>
              <span className="text-sm text-slate-500">
                {i.action === 'transfer' ? 'Transfer' : 'Registration'}, {i.years} {i.years === 1 ? 'year' : 'years'}
                {i.addons.length ? `, ${i.addons.map((a) => a.name).join(', ')}` : ''}
                {i.auto_renew ? ', auto renew' : ''}
              </span>
            </li>
          ))}
        </ul>
      </Block>
      <div className="grid gap-5 sm:grid-cols-2">
        <Block title="Contact" step="details" onEdit={onEdit}>
          <p className="font-semibold text-ink-900">{d.name}</p>
          {d.company ? <p>{d.company}</p> : null}
          <p>{d.email}</p>
          <p>{d.phone}</p>
        </Block>
        <Block title="Registrant" step="details" onEdit={onEdit}>
          <p className="font-semibold text-ink-900">{d.same_as_contact ? d.name : d.reg_name}</p>
          {d.organisation || (d.same_as_contact && d.company) ? <p>{d.organisation || d.company}</p> : null}
          <p>{[d.address, d.city, d.region, d.postal_code].filter(Boolean).join(', ')}</p>
          <p>{country}</p>
        </Block>
      </div>
      <Block title="Payment" step="details" onEdit={onEdit}>
        <p>{PAYMENTS.find((p) => p.value === d.payment_preference)?.label}</p>
        {d.note ? <p className="mt-2 whitespace-pre-line text-sm text-slate-500">“{d.note}”</p> : null}
      </Block>
      <div className="rounded-3xl border border-mist-200 bg-white p-6">
        <h3 className="text-lg font-bold">Order terms</h3>
        <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600">{quote?.terms}</p>
        <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm text-ink-900">
          <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-0.5 size-4 accent-electric-600" />
          <span>
            I confirm the registrant details are accurate and I accept these terms and the{' '}
            <Link href="/legal/terms/" className="font-semibold text-electric-700 hover:underline">
              terms of service
            </Link>
            .
          </span>
        </label>
        {placing.error ? <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{placing.error}</p> : null}
        <button type="button" onClick={onPlace} disabled={!accept || placing.busy || !quote} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-electric-600 px-6 py-3.5 font-semibold text-white transition hover:bg-electric-700 disabled:opacity-50 sm:w-auto">
          {placing.busy ? 'Placing order…' : 'Place order'} <Icon name="arrow" className="size-4" />
        </button>
        <p className="mt-3 text-xs text-slate-500">No payment is taken now. We confirm and send your invoice.</p>
      </div>
    </div>
  )
}

function Confirmation({ order }: { order: { order_number: string; email: string } }) {
  return (
    <div className="mx-auto max-w-2xl overflow-hidden rounded-3xl border border-mist-200 bg-white">
      <div className="bg-gradient-to-br from-emerald-50 to-white px-8 py-10 text-center">
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-500 text-white">
          <Icon name="check" className="size-8" />
        </span>
        <h2 className="mt-5 text-3xl font-bold">Order received</h2>
        <p className="mt-2 text-slate-600">
          Your order number is <b className="font-mono text-ink-900">{order.order_number}</b>
        </p>
      </div>
      <ol className="grid gap-4 px-8 py-8">
        {[
          ['We check and confirm', 'Our team confirms availability and any premium or quoted prices, usually within one business day.'],
          ['You get an invoice', `We send it to ${order.email} with M-Pesa, bank and card payment details.`],
          ['We register and set up', 'Once paid, the domain is registered in your name and we set up DNS and any add-ons you chose.'],
        ].map(([title, text], i) => (
          <li key={title} className="flex gap-4">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-electric-50 font-mono text-sm font-semibold text-electric-700">{i + 1}</span>
            <div>
              <p className="font-semibold text-ink-900">{title}</p>
              <p className="text-slate-600">{text}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap justify-center gap-3 border-t border-mist-100 px-8 py-6">
        <Link href="/domains/" className="inline-flex items-center gap-2 rounded-full bg-electric-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-electric-700">
          Search more domains
        </Link>
        <Link href="/contact/" className="inline-flex items-center gap-2 rounded-full border border-mist-200 px-5 py-2.5 text-sm font-semibold text-ink-900 hover:border-slate-300">
          Contact us
        </Link>
      </div>
      <p className="px-8 pb-6 text-center text-xs text-slate-500">Keep your order number for reference.</p>
    </div>
  )
}
