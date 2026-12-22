'use client'

import { useSyncExternalStore } from 'react'

// The domain cart lives in the browser (localStorage) until the order is placed.
// Only choices are stored here; prices always come from the server.

export type CartItem = {
  domain: string
  action: 'register' | 'transfer'
  years: number
  addons: string[]
  auto_renew: boolean
}
export type Cart = { items: CartItem[]; order_addons: string[] }

const KEY = 'mm-domain-cart'
const EVENT = 'mm-domain-cart'
const EMPTY: Cart = { items: [], order_addons: [] }
let cache: { raw: string | null; value: Cart } = { raw: null, value: EMPTY }

function read(): Cart {
  if (typeof window === 'undefined') return EMPTY
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    return EMPTY
  }
  if (raw === cache.raw) return cache.value
  let value = EMPTY
  try {
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && Array.isArray(parsed.items)) {
      value = {
        items: parsed.items
          .filter((i: Partial<CartItem>) => i && typeof i.domain === 'string')
          .slice(0, 20)
          .map((i: Partial<CartItem>) => ({
            domain: String(i.domain),
            action: i.action === 'transfer' ? 'transfer' : 'register',
            years: Number(i.years) || 1,
            addons: Array.isArray(i.addons) ? i.addons.map(String) : [],
            auto_renew: i.auto_renew !== false,
          })),
        order_addons: Array.isArray(parsed.order_addons) ? parsed.order_addons.map(String) : [],
      }
    }
  } catch {
    value = EMPTY
  }
  cache = { raw, value }
  return value
}

function write(next: Cart) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Private mode: the cart still works until the page is closed.
    cache = { raw: JSON.stringify(next), value: next }
  }
  window.dispatchEvent(new Event(EVENT))
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => e.key === KEY && cb()
  window.addEventListener(EVENT, cb)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(EVENT, cb)
    window.removeEventListener('storage', onStorage)
  }
}

export function useCart(): Cart {
  return useSyncExternalStore(subscribe, read, () => EMPTY)
}

export const cart = {
  add(domain: string, action: CartItem['action'], defaultAddons: string[]) {
    const c = read()
    if (c.items.some((i) => i.domain === domain)) return
    if (c.items.length >= 20) return
    write({ ...c, items: [...c.items, { domain, action, years: 1, addons: defaultAddons, auto_renew: true }] })
  },
  remove(domain: string) {
    const c = read()
    write({ ...c, items: c.items.filter((i) => i.domain !== domain) })
  },
  update(domain: string, patch: Partial<CartItem>) {
    const c = read()
    write({ ...c, items: c.items.map((i) => (i.domain === domain ? { ...i, ...patch } : i)) })
  },
  toggleOrderAddon(key: string) {
    const c = read()
    write({ ...c, order_addons: c.order_addons.includes(key) ? c.order_addons.filter((k) => k !== key) : [...c.order_addons, key] })
  },
  clear() {
    write(EMPTY)
  },
}
