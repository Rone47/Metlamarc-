'use client'

import { useSearchParams } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { Icon } from '@/components/ui/Icon'
import { site } from '@/content/site'

export const topics = [
  { value: 'general', label: 'General enquiry' },
  { value: 'soc-assessment', label: 'SOC Labs / security assessment' },
  { value: 'managed-infrastructure', label: 'Managed infrastructure' },
  { value: 'software-engineering', label: 'Software engineering' },
  { value: 'cloud-devops', label: 'Cloud & DevOps' },
  { value: 'hosting', label: 'Hosting' },
  { value: 'domains', label: 'Domains & SSL' },
  { value: 'it-consulting', label: 'IT consulting' },
  { value: 'ai-automation', label: 'AI & automation' },
  { value: 'partnership', label: 'Partnership' },
  { value: 'investor', label: 'Investor enquiry' },
  { value: 'references', label: 'Client references' },
] as const

type Status = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'fallback'; mailto: string } | { kind: 'error'; message: string }

const field =
  'mt-2 block w-full rounded-xl border border-mist-200 bg-white px-4 py-3 text-ink-900 outline-none transition-colors placeholder:text-slate-400 focus:border-electric-500 focus:ring-4 focus:ring-electric-500/10'

export function ContactForm({ email = site.email }: { email?: string }) {
  const params = useSearchParams()
  const initialTopic = topics.some((t) => t.value === params.get('topic')) ? (params.get('topic') as string) : 'general'
  const prefill = [params.get('plan') && `${params.get('intent') === 'order' ? 'I would like to order' : 'Interested in'}: ${params.get('plan')}`, params.get('domain') && `Domain: ${params.get('domain')}`]
    .filter(Boolean)
    .join('\n')

  const [status, setStatus] = useState<Status>({ kind: 'idle' })

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    // Honeypot: real users never see or fill this field.
    if (form.get('website')) {
      setStatus({ kind: 'sent' })
      return
    }

    const lead = {
      name: String(form.get('name') ?? '').trim(),
      company: String(form.get('company') ?? '').trim() || null,
      email: String(form.get('email') ?? '').trim(),
      phone: String(form.get('phone') ?? '').trim() || null,
      topic: String(form.get('topic') ?? 'general'),
      message: String(form.get('message') ?? '').trim(),
      source_page: typeof window !== 'undefined' ? window.location.pathname + window.location.search : null,
    }

    if (!lead.name || !lead.email || !lead.message) {
      setStatus({ kind: 'error', message: 'Please add your name, email and a short message.' })
      return
    }

    setStatus({ kind: 'sending' })

    const topicLabel = topics.find((t) => t.value === lead.topic)?.label ?? lead.topic
    const mailto = `mailto:${email}?subject=${encodeURIComponent(`Enquiry: ${topicLabel}${lead.company ? `, ${lead.company}` : ''}`)}&body=${encodeURIComponent(
      `Name: ${lead.name}\nOrganisation: ${lead.company ?? '-'}\nEmail: ${lead.email}\nPhone: ${lead.phone ?? '-'}\nTopic: ${topicLabel}\n\n${lead.message}`,
    )}`

    try {
      const res = await fetch('/api/leads/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lead) })
      if (res.status === 400) {
        const body = await res.json().catch(() => null)
        setStatus({ kind: 'error', message: body?.error?.message ?? 'Please check the form and try again.' })
        return
      }
      if (!res.ok) throw new Error(String(res.status))
      setStatus({ kind: 'sent' })
    } catch {
      // Server unavailable: fall back to email so the enquiry is not lost.
      setStatus({ kind: 'fallback', mailto })
      window.location.href = mailto
    }
  }

  if (status.kind === 'sent') {
    return (
      <div className="rounded-[var(--radius-card)] border border-ok-400/40 bg-ok-400/5 p-10 text-center">
        <span className="mx-auto inline-flex size-14 items-center justify-center rounded-full bg-ok-400/15 text-emerald-600">
          <Icon name="check" className="size-7" strokeWidth={2.5} />
        </span>
        <h2 className="mt-5 text-2xl font-bold">Thank you. We’ve received your enquiry.</h2>
        <p className="mt-3 leading-7">A member of our team will get back to you by email. For anything urgent, call or WhatsApp us directly.</p>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="relative rounded-[var(--radius-card)] border border-mist-200 bg-white p-7 shadow-[0_20px_60px_-30px_rgb(6_16_38/0.25)] sm:p-10" noValidate>
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="text-sm font-semibold text-ink-900">
          Full name *
          <input name="name" required maxLength={120} autoComplete="name" className={field} placeholder="Your name" />
        </label>
        <label className="text-sm font-semibold text-ink-900">
          Organisation
          <input name="company" maxLength={160} autoComplete="organization" className={field} placeholder="Company or institution" />
        </label>
        <label className="text-sm font-semibold text-ink-900">
          Email *
          <input name="email" type="email" required maxLength={200} autoComplete="email" className={field} placeholder="you@company.com" />
        </label>
        <label className="text-sm font-semibold text-ink-900">
          Phone
          <input name="phone" type="tel" maxLength={40} autoComplete="tel" className={field} placeholder="+254 …" />
        </label>
        <label className="text-sm font-semibold text-ink-900 sm:col-span-2">
          What can we help with?
          <select name="topic" defaultValue={initialTopic} className={field}>
            {topics.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold text-ink-900 sm:col-span-2">
          Message *
          <textarea
            name="message"
            required
            maxLength={5000}
            rows={6}
            defaultValue={prefill}
            className={field}
            placeholder="Tell us about your organisation, the systems involved and the outcome you need."
          />
        </label>
        {/* honeypot */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
          <label>
            Website
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
      </div>

      {status.kind === 'error' ? <p className="mt-5 text-sm font-medium text-red-600">{status.message}</p> : null}
      {status.kind === 'fallback' ? (
        <p className="mt-5 text-sm">
          Your email app should open with your message. If it didn’t,{' '}
          <a href={status.mailto} className="font-semibold text-electric-600">
            click here
          </a>{' '}
          or email <span className="font-semibold">{email}</span>.
        </p>
      ) : null}

      <div className="mt-7 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-slate-500">We use your details only to respond to this enquiry. See our privacy policy.</p>
        <button
          type="submit"
          disabled={status.kind === 'sending'}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-electric-600 px-7 py-3 text-sm font-semibold text-white transition-colors hover:bg-electric-700 disabled:opacity-60"
        >
          {status.kind === 'sending' ? 'Sending…' : 'Send Enquiry'}
          <Icon name="arrow" className="size-4" />
        </button>
      </div>
    </form>
  )
}
