import { sanitizeDomains } from './domainPricing'
import { sanitizeHosting } from './hostingPlans'
import { sanitizePricebook } from './pricebook'

/** Company accounts shown in the website footer (Settings > Company & contact). */
export const COMPANY_SOCIALS = ['linkedin', 'facebook', 'x', 'instagram', 'youtube', 'tiktok', 'github', 'whatsapp', 'threads'] as const
export type CompanySocial = (typeof COMPANY_SOCIALS)[number]
// Shapes, defaults and sanitising for admin-editable settings.
// Stored in the "settings" collection: one document per key ("site", "billing").
// Nothing secret belongs here: payment gateway API keys stay in environment variables.

import { site as siteDefaults } from '@/content/site'

export type Phone = { label: string; display: string; tel: string; whatsapp: string }

export type SiteSettings = {
  announcement: { enabled: boolean; text: string; link: string }
  contact: { email: string; phones: Phone[]; address: string; hours: string }
  social: Record<CompanySocial, string>
  status_page: { enabled: boolean }
  /** Shows a maintenance page instead of the public website, now or in a scheduled window. */
  maintenance: { enabled: boolean; message: string; starts_at: string; ends_at: string }
}

export type BillingSettings = {
  default_currency: string
  payment_terms_days: number
  tax_label: string
  tax_rate: number
  invoice_footer: string
  legal_name: string
  kra_pin: string
  receipt_footer: string
  signatory_name: string
  signatory_title: string
  methods: {
    bank: { enabled: boolean; bank_name: string; account_name: string; account_number: string; branch: string; swift: string; currency: string }
    mpesa: { enabled: boolean; paybill: string; account_ref: string; till: string }
    paypal: { enabled: boolean; link: string }
    card: { enabled: boolean; checkout_url: string }
    other: { enabled: boolean; text: string }
  }
}

export const SITE_DEFAULTS: SiteSettings = {
  announcement: { enabled: false, text: '', link: '' },
  contact: {
    email: siteDefaults.email,
    phones: siteDefaults.phones.map((p) => ({ ...p })),
    address: '',
    hours: '',
  },
  social: Object.fromEntries(COMPANY_SOCIALS.map((k) => [k, ''])) as Record<CompanySocial, string>,
  status_page: { enabled: true },
  maintenance: { enabled: false, message: '', starts_at: '', ends_at: '' },
}

export const BILLING_DEFAULTS: BillingSettings = {
  default_currency: 'USD',
  payment_terms_days: 14,
  tax_label: 'VAT',
  tax_rate: 0,
  invoice_footer: '',
  legal_name: 'Metlamarc Investments Limited',
  kra_pin: '',
  receipt_footer: '',
  signatory_name: '',
  signatory_title: 'Finance Department',
  methods: {
    bank: { enabled: false, bank_name: '', account_name: '', account_number: '', branch: '', swift: '', currency: '' },
    mpesa: { enabled: false, paybill: '', account_ref: '', till: '' },
    paypal: { enabled: false, link: '' },
    card: { enabled: false, checkout_url: '' },
    other: { enabled: false, text: '' },
  },
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})
const str = (v: unknown, max = 200, fallback = '') => (typeof v === 'string' ? v.trim().slice(0, max) : fallback)
const bool = (v: unknown, fallback = false) => (typeof v === 'boolean' ? v : fallback)
const num = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback
}
/** Only https links (or site-relative paths) are kept. */
const link = (v: unknown) => {
  const s = str(v, 500)
  return /^https:\/\//i.test(s) || /^\/(?!\/)/.test(s) ? s : ''
}
const isoTime = (v: unknown) => {
  const s = str(v, 40)
  if (!s) return ''
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString()
}

/** Whether the maintenance page should show at this moment. */
export function maintenanceActive(m: SiteSettings['maintenance'] | undefined, now = Date.now()) {
  if (!m?.enabled) return false
  if (m.starts_at && now < new Date(m.starts_at).getTime()) return false
  if (m.ends_at && now >= new Date(m.ends_at).getTime()) return false
  return true
}

const currency = (v: unknown, fallback: string) => {
  const s = str(v, 3).toUpperCase()
  return /^[A-Z]{3}$/.test(s) ? s : fallback
}

export function sanitizeSite(input: unknown): SiteSettings {
  const i = obj(input)
  const a = obj(i.announcement)
  const c = obj(i.contact)
  const s = obj(i.social)
  const phones = Array.isArray(c.phones) ? c.phones : SITE_DEFAULTS.contact.phones
  return {
    announcement: { enabled: bool(a.enabled), text: str(a.text, 180), link: link(a.link) },
    contact: {
      email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(str(c.email)) ? str(c.email) : SITE_DEFAULTS.contact.email,
      phones: phones.slice(0, 4).map((p) => {
        const o = obj(p)
        return {
          label: str(o.label, 40),
          display: str(o.display, 40),
          tel: str(o.tel, 20).replace(/[^+\d]/g, ''),
          whatsapp: str(o.whatsapp, 20).replace(/\D/g, ''),
        }
      }).filter((p) => p.display && p.tel),
      address: str(c.address, 300),
      hours: str(c.hours, 120),
    },
    social: Object.fromEntries(COMPANY_SOCIALS.map((k) => [k, link(s[k])])) as Record<CompanySocial, string>,
    status_page: { enabled: bool(obj(i.status_page).enabled, true) },
    maintenance: {
      enabled: bool(obj(i.maintenance).enabled),
      message: str(obj(i.maintenance).message, 300),
      starts_at: isoTime(obj(i.maintenance).starts_at),
      ends_at: isoTime(obj(i.maintenance).ends_at),
    },
  }
}

export function sanitizeBilling(input: unknown): BillingSettings {
  const i = obj(input)
  const m = obj(i.methods)
  const bank = obj(m.bank)
  const mpesa = obj(m.mpesa)
  const paypal = obj(m.paypal)
  const card = obj(m.card)
  const other = obj(m.other)
  return {
    default_currency: currency(i.default_currency, 'USD'),
    payment_terms_days: Math.round(num(i.payment_terms_days, 0, 120, 14)),
    tax_label: str(i.tax_label, 20, 'VAT'),
    tax_rate: num(i.tax_rate, 0, 50, 0),
    invoice_footer: str(i.invoice_footer, 600),
    legal_name: str(i.legal_name, 160, BILLING_DEFAULTS.legal_name) || BILLING_DEFAULTS.legal_name,
    kra_pin: str(i.kra_pin, 20).toUpperCase().replace(/[^A-Z0-9]/g, ''),
    receipt_footer: str(i.receipt_footer, 300),
    signatory_name: str(i.signatory_name, 120),
    signatory_title: str(i.signatory_title, 120, BILLING_DEFAULTS.signatory_title),
    methods: {
      bank: {
        enabled: bool(bank.enabled),
        bank_name: str(bank.bank_name, 120),
        account_name: str(bank.account_name, 120),
        account_number: str(bank.account_number, 60),
        branch: str(bank.branch, 120),
        swift: str(bank.swift, 20),
        currency: str(bank.currency, 3).toUpperCase(),
      },
      mpesa: { enabled: bool(mpesa.enabled), paybill: str(mpesa.paybill, 20), account_ref: str(mpesa.account_ref, 60), till: str(mpesa.till, 20) },
      paypal: { enabled: bool(paypal.enabled), link: link(paypal.link) },
      card: { enabled: bool(card.enabled), checkout_url: link(card.checkout_url) },
      other: { enabled: bool(other.enabled), text: str(other.text, 600) },
    },
  }
}

export const SETTINGS_KEYS = ['site', 'billing', 'domains', 'hosting', 'pricebook'] as const
export function sanitizeSettings(key: string, data: unknown) {
  if (key === 'site') return sanitizeSite(data)
  if (key === 'billing') return sanitizeBilling(data)
  if (key === 'domains') return sanitizeDomains(data)
  if (key === 'hosting') return sanitizeHosting(data)
  if (key === 'pricebook') return sanitizePricebook(data)
  throw new Error('Unknown settings key')
}
