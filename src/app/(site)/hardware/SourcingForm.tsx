'use client'

import { useState, type FormEvent } from 'react'
import { Icon } from '@/components/ui/Icon'
import { hardwareCategories } from '@/content/hardware'

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'error'; message: string }

const field =
  'mt-2 block w-full rounded-xl border border-mist-200 bg-white px-4 py-3 text-ink-900 outline-none transition-colors placeholder:text-slate-400 focus:border-electric-500 focus:ring-4 focus:ring-electric-500/10'

export function SourcingForm({ email }: { email: string }) {
  const [status, setStatus] = useState<Status>({ kind: 'idle' })

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const get = (k: string) => String(form.get(k) ?? '').trim()
    const body = {
      name: get('name'),
      company: get('company'),
      email: get('email'),
      phone: get('phone'),
      category: get('category') || undefined,
      items: get('items'),
      quantity: get('quantity') ? Number(get('quantity')) : undefined,
      budget: get('budget'),
      needed_by: get('needed_by') || undefined,
      delivery_location: get('delivery_location'),
      website: get('website'),
    }
    if (!body.name || !body.email || !body.items) {
      setStatus({ kind: 'error', message: 'Please add your name, email and what you need.' })
      return
    }
    setStatus({ kind: 'sending' })
    try {
      const res = await fetch('/api/sourcing/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (!res.ok) {
        const j = await res.json().catch(() => null)
        throw new Error(j?.error?.message || 'We could not send your request.')
      }
      setStatus({ kind: 'sent' })
    } catch (err) {
      setStatus({ kind: 'error', message: `${(err as Error).message} You can also email ${email}.` })
    }
  }

  if (status.kind === 'sent') {
    return (
      <div className="rounded-[var(--radius-card)] border border-mist-200 bg-white p-10 text-center">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-ok-400/15 text-emerald-600">
          <Icon name="check" className="size-7" />
        </span>
        <h3 className="mt-5 text-2xl font-bold">Request received.</h3>
        <p className="mt-3 leading-7">Our sourcing team will confirm availability, pricing and delivery time by email.</p>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} noValidate className="relative rounded-[var(--radius-card)] border border-mist-200 bg-white p-7 shadow-[0_20px_60px_-30px_rgb(6_16_38/0.25)] sm:p-10">
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="text-sm font-semibold text-ink-900">
          Full name *
          <input name="name" required maxLength={160} autoComplete="name" className={field} />
        </label>
        <label className="text-sm font-semibold text-ink-900">
          Organisation
          <input name="company" maxLength={200} autoComplete="organization" className={field} />
        </label>
        <label className="text-sm font-semibold text-ink-900">
          Email *
          <input name="email" type="email" required maxLength={200} autoComplete="email" className={field} />
        </label>
        <label className="text-sm font-semibold text-ink-900">
          Phone
          <input name="phone" type="tel" maxLength={40} autoComplete="tel" className={field} />
        </label>
        <label className="text-sm font-semibold text-ink-900">
          Category
          <select name="category" defaultValue="" className={field}>
            <option value="">Choose a category</option>
            {hardwareCategories.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold text-ink-900">
          Quantity
          <input name="quantity" type="number" min={1} max={100000} className={field} />
        </label>
        <label className="text-sm font-semibold text-ink-900 sm:col-span-2">
          What do you need? *
          <textarea name="items" required maxLength={3000} rows={5} className={field} placeholder="Models or specifications, for example: 10 business laptops, 16 GB RAM, 512 GB SSD, Windows 11 Pro." />
        </label>
        <label className="text-sm font-semibold text-ink-900">
          Budget (optional)
          <input name="budget" maxLength={120} className={field} placeholder="e.g. KES 1,200,000 total" />
        </label>
        <label className="text-sm font-semibold text-ink-900">
          Needed by
          <input name="needed_by" type="date" className={field} />
        </label>
        <label className="text-sm font-semibold text-ink-900 sm:col-span-2">
          Delivery location
          <input name="delivery_location" maxLength={200} className={field} placeholder="City and country" />
        </label>
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
          <label>
            Website
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
      </div>
      {status.kind === 'error' ? <p className="mt-5 text-sm font-medium text-red-600">{status.message}</p> : null}
      <div className="mt-7 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-slate-500">We use your details only to respond to this request.</p>
        <button type="submit" disabled={status.kind === 'sending'} className="inline-flex items-center justify-center gap-2 rounded-full bg-electric-600 px-7 py-3 text-sm font-semibold text-white transition-colors hover:bg-electric-700 disabled:opacity-60">
          {status.kind === 'sending' ? 'Sending…' : 'Request a Quote'}
          <Icon name="arrow" className="size-4" />
        </button>
      </div>
    </form>
  )
}
