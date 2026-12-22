import 'server-only'

// Domain availability through RDAP, the registries' public lookup service.
// IANA publishes which RDAP server answers for each extension. A 404 from the
// registry means no one has registered the name; a 200 means it is taken.
// Extensions without an RDAP server (and any registry that does not answer in
// time) come back as "unknown", and the page offers to check by hand.

export type Availability = 'available' | 'taken' | 'unknown'

const BOOTSTRAP_URL = 'https://data.iana.org/rdap/dns.json'
const DAY = 24 * 60 * 60 * 1000
let bootstrap: { at: number; map: Map<string, string> } | null = null

async function rdapBases(): Promise<Map<string, string>> {
  if (bootstrap && Date.now() - bootstrap.at < DAY) return bootstrap.map
  try {
    const res = await fetch(BOOTSTRAP_URL, { signal: AbortSignal.timeout(8000), cache: 'no-store' })
    if (!res.ok) throw new Error(`IANA ${res.status}`)
    const data = (await res.json()) as { services: [string[], string[]][] }
    const map = new Map<string, string>()
    for (const [tlds, urls] of data.services) {
      const url = urls.find((u) => u.startsWith('https://')) || urls[0]
      if (url) for (const t of tlds) map.set(t.toLowerCase(), url.endsWith('/') ? url : `${url}/`)
    }
    bootstrap = { at: Date.now(), map }
    return map
  } catch {
    // Keep using an older copy if IANA is unreachable.
    return bootstrap?.map ?? new Map()
  }
}

// Short cache so repeated searches do not hammer the registries.
const recent = new Map<string, { at: number; status: Availability }>()
const RECENT_MS = 10 * 60 * 1000

async function lookup(domain: string, bases: Map<string, string>): Promise<Availability> {
  const hit = recent.get(domain)
  if (hit && Date.now() - hit.at < RECENT_MS) return hit.status
  // Second-level names such as co.ke are answered by the top-level registry (ke).
  const top = domain.slice(domain.lastIndexOf('.') + 1)
  const base = bases.get(top)
  let status: Availability = 'unknown'
  if (base) {
    try {
      const res = await fetch(`${base}domain/${encodeURIComponent(domain)}`, {
        headers: { Accept: 'application/rdap+json, application/json' },
        signal: AbortSignal.timeout(6000),
        cache: 'no-store',
        redirect: 'follow',
      })
      status = res.status === 404 ? 'available' : res.ok ? 'taken' : 'unknown'
    } catch {
      status = 'unknown'
    }
  }
  if (status !== 'unknown') recent.set(domain, { at: Date.now(), status })
  if (recent.size > 5000) recent.clear()
  return status
}

/** Checks one label across several extensions, a few at a time. */
export async function checkAvailability(label: string, tlds: string[]): Promise<Record<string, Availability>> {
  const bases = await rdapBases()
  const out: Record<string, Availability> = {}
  const queue = [...tlds]
  const worker = async () => {
    for (let t = queue.shift(); t; t = queue.shift()) out[t] = await lookup(`${label}.${t}`, bases)
  }
  await Promise.all(Array.from({ length: 10 }, worker))
  return out
}
