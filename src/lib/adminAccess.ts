// Section-level access for administrators. Shared by the server (enforcement)
// and the admin portal (what each admin sees).
//
// A super admin always has full access. An administrator with no permissions
// saved also has full access (how accounts worked before this existed); once a
// super admin saves permissions for them, every section not listed is off.

export type AccessLevel = 'none' | 'view' | 'edit'

export const ADMIN_SECTIONS = [
  { key: 'health', label: 'Service Health', group: 'Operations' },
  { key: 'containers', label: 'Containers', group: 'Operations' },
  { key: 'services', label: 'Services', group: 'Operations' },
  { key: 'leads', label: 'Leads', group: 'Sales' },
  { key: 'domains', label: 'Domain Orders', group: 'Sales' },
  { key: 'quotes', label: 'Pricing & Quotes', group: 'Sales' },
  { key: 'hardware', label: 'Hardware & Sourcing', group: 'Sales' },
  { key: 'clients', label: 'Clients', group: 'Clients' },
  { key: 'accounts', label: 'Accounts', group: 'Clients' },
  { key: 'projects', label: 'Projects', group: 'Clients' },
  { key: 'invoices', label: 'Invoices', group: 'Billing' },
  { key: 'finance', label: 'Finance', group: 'Billing' },
  { key: 'support', label: 'Support', group: 'Service' },
  { key: 'documents', label: 'Documents', group: 'Service' },
  { key: 'case-studies', label: 'Case Studies', group: 'Website' },
  { key: 'team', label: 'Leadership Team', group: 'Website' },
  { key: 'media', label: 'Website Photos', group: 'Website' },
  { key: 'learn', label: 'Learning Hub', group: 'Website' },
  { key: 'settings', label: 'Settings', group: 'System' },
  { key: 'audit', label: 'Audit Log', group: 'System' },
] as const

export type SectionKey = (typeof ADMIN_SECTIONS)[number]['key']
export type Permissions = Partial<Record<SectionKey, AccessLevel>>

const KEYS = new Set<string>(ADMIN_SECTIONS.map((s) => s.key))
const LEVELS = new Set<string>(['none', 'view', 'edit'])
const RANK: Record<AccessLevel, number> = { none: 0, view: 1, edit: 2 }

/** Keeps only known sections and levels. Returns null for "no restrictions". */
export function normalizePermissions(input: unknown): Permissions | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const out: Permissions = {}
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (KEYS.has(k) && typeof v === 'string' && LEVELS.has(v) && v !== 'none') out[k as SectionKey] = v as AccessLevel
  }
  return out
}

/** Level for one section. null permissions means full access. */
export function sectionLevel(perms: Permissions | null | undefined, section: string): AccessLevel {
  if (!perms) return 'edit'
  return (perms as Record<string, AccessLevel>)[section] || 'none'
}

export const atLeast = (level: AccessLevel, need: AccessLevel) => RANK[level] >= RANK[need]

/** Highest level across several sections. */
export function bestLevel(perms: Permissions | null | undefined, sections: readonly string[]): AccessLevel {
  let best: AccessLevel = 'none'
  for (const s of sections) {
    const l = sectionLevel(perms, s)
    if (RANK[l] > RANK[best]) best = l
  }
  return best
}

/** Starting points a super admin can apply, then adjust. */
export const ACCESS_PRESETS: { key: string; label: string; description: string; permissions: Permissions }[] = [
  {
    key: 'finance',
    label: 'Finance',
    description: 'Invoices, cash flow and quotes. Can view clients and projects.',
    permissions: { invoices: 'edit', finance: 'edit', quotes: 'view', domains: 'view', clients: 'view', projects: 'view', documents: 'view' },
  },
  {
    key: 'sales',
    label: 'Sales',
    description: 'Leads, domain orders, quotes and hardware sourcing. Can view clients.',
    permissions: { leads: 'edit', domains: 'edit', quotes: 'edit', hardware: 'edit', clients: 'view', projects: 'view' },
  },
  {
    key: 'support',
    label: 'Support',
    description: 'Client tickets and documents. Can view clients, projects and service health.',
    permissions: { support: 'edit', documents: 'edit', clients: 'view', projects: 'view', health: 'view', services: 'view' },
  },
  {
    key: 'operations',
    label: 'Operations',
    description: 'Service health, containers, services and projects.',
    permissions: { health: 'edit', containers: 'edit', services: 'edit', projects: 'edit', clients: 'view', support: 'view' },
  },
  {
    key: 'website',
    label: 'Website editor',
    description: 'Case studies, leadership team, photos, Learning Hub and services shown on the website.',
    permissions: { 'case-studies': 'edit', team: 'edit', media: 'edit', learn: 'edit', services: 'edit' },
  },
]
