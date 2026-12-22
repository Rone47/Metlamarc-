import { useEffect, useState } from 'react'
import { COMPANY } from './company'
import { loadBillingSettings } from './billingSettings'

// Company details printed on invoices, quotes and receipts. Contact details come
// from Admin > Settings > Company; the legal name and KRA PIN from Settings > Invoices.
let cached = null

export function loadCompanyProfile() {
  if (!cached) {
    cached = Promise.all([
      fetch('/api/public/site/')
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({})),
      loadBillingSettings(),
    ]).then(([site, billing]) => {
      const contact = site.contact || {}
      return {
        tradingName: COMPANY.tradingName,
        legalName: billing.legal_name || COMPANY.legalName,
        tagline: COMPANY.tagline,
        email: contact.email || COMPANY.email,
        phone: contact.phones?.[0]?.display || '',
        phones: contact.phones || [],
        address: contact.address || '',
        kraPin: billing.kra_pin || '',
        billing,
      }
    })
  }
  return cached
}

export function useCompanyProfile() {
  const [profile, setProfile] = useState(null)
  useEffect(() => {
    let alive = true
    loadCompanyProfile().then((p) => alive && setProfile(p))
    return () => {
      alive = false
    }
  }, [])
  return profile
}
