import { useEffect, useState } from 'react'
import { api } from './apiClient'
import { BILLING_DEFAULTS } from '@/lib/settingsSchema'

// Billing settings (invoice defaults and payment methods), loaded once per page view.
let cached = null
let defaultCurrency = BILLING_DEFAULTS.default_currency

/** The default currency from Settings, for showing a zero amount. */
export const fallbackCurrency = () => defaultCurrency

function merge(defaults, saved) {
  const out = structuredClone(defaults)
  if (!saved || typeof saved !== 'object') return out
  for (const [k, v] of Object.entries(saved)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object') out[k] = merge(out[k], v)
    else out[k] = v
  }
  return out
}

/** Forget the cached copy (after the settings are saved). */
export function clearBillingSettingsCache() {
  cached = null
}

export async function loadBillingSettings() {
  if (!cached) {
    cached = api
      .from('settings')
      .select('*')
      .eq('key', 'billing')
      .maybeSingle()
      .then(({ data }) => {
        const s = merge(BILLING_DEFAULTS, data?.data)
        defaultCurrency = s.default_currency || defaultCurrency
        return s
      })
      .catch(() => structuredClone(BILLING_DEFAULTS))
  }
  return cached
}

export function useBillingSettings() {
  const [settings, setSettings] = useState(null)
  useEffect(() => {
    let alive = true
    loadBillingSettings().then((s) => alive && setSettings(s))
    return () => {
      alive = false
    }
  }, [])
  return settings
}
