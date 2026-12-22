import 'server-only'
import { atLeast, bestLevel, type AccessLevel } from '@/lib/adminAccess'
import type { AuthContext } from './auth'
import { HttpError } from './http'

// Which admin sections may read and change each table. Reading is allowed when
// the admin can at least view one of the read sections; changing needs full
// access to one of the write sections. Tables used across pages (clients,
// settings) are readable from every section that shows them.
const TABLE_SECTIONS: Record<string, { read: readonly string[]; write: readonly string[] }> = {
  clients: {
    read: ['clients', 'accounts', 'projects', 'invoices', 'finance', 'quotes', 'support', 'documents', 'containers', 'hardware', 'leads', 'domains'],
    write: ['clients', 'leads', 'domains'],
  },
  projects: { read: ['projects', 'clients', 'containers', 'invoices', 'finance'], write: ['projects'] },
  invoices: { read: ['invoices', 'finance', 'clients', 'projects', 'containers', 'domains'], write: ['invoices'] },
  invoice_items: { read: ['invoices', 'finance'], write: ['invoices'] },
  quotes: { read: ['quotes', 'clients', 'leads'], write: ['quotes'] },
  quote_items: { read: ['quotes'], write: ['quotes'] },
  profiles: { read: ['accounts'], write: ['accounts'] },
  leads: { read: ['leads'], write: ['leads'] },
  audit_log: { read: ['audit'], write: [] },
  case_studies: { read: ['case-studies'], write: ['case-studies'] },
  tickets: { read: ['support', 'clients'], write: ['support'] },
  ticket_messages: { read: ['support'], write: ['support'] },
  team_members: { read: ['team'], write: ['team'] },
  site_media: { read: ['media'], write: ['media'] },
  services: { read: ['services', 'health'], write: ['services'] },
  // Which settings keys each section may change is checked per key in tables.ts (settingsRules).
  settings: { read: ['settings', 'invoices', 'quotes', 'finance', 'clients', 'domains'], write: ['settings', 'quotes'] },
  hardware_items: { read: ['hardware', 'quotes'], write: ['hardware', 'quotes'] },
  sourcing_requests: { read: ['hardware'], write: ['hardware'] },
  monitors: { read: ['health', 'services', 'containers'], write: ['health'] },
  containers: { read: ['containers'], write: ['containers'] },
  container_commands: { read: ['containers'], write: ['containers'] },
  documents: { read: ['documents'], write: ['documents'] },
  finance_entries: { read: ['finance'], write: ['finance'] },
  domain_orders: { read: ['domains', 'invoices'], write: ['domains'] },
  learn_resources: { read: ['learn'], write: ['learn'] },
  learn_stats: { read: ['learn'], write: [] },
}

const isVerifiedAdmin = (ctx: AuthContext | null): ctx is AuthContext => Boolean(ctx?.isAdmin && ctx.session.aal === 'aal2')

/** The caller's level for a table. Non-admins get 'none' (their own rules apply instead). */
export function tableLevel(ctx: AuthContext | null, table: string, mode: 'read' | 'write'): AccessLevel {
  if (!isVerifiedAdmin(ctx)) return 'none'
  if (ctx.isSuperadmin || !ctx.permissions) return 'edit'
  const map = TABLE_SECTIONS[table]
  if (!map) return 'none'
  return bestLevel(ctx.permissions, mode === 'read' ? map.read : map.write)
}

export const canReadTable = (ctx: AuthContext | null, table: string) => atLeast(tableLevel(ctx, table, 'read'), 'view')
export const canWriteTable = (ctx: AuthContext | null, table: string) => tableLevel(ctx, table, 'write') === 'edit'

/** An admin without access to a table reads it like a signed-in non-admin (own profile, published content). */
export function readContext(ctx: AuthContext | null, table: string): AuthContext | null {
  if (!isVerifiedAdmin(ctx) || canReadTable(ctx, table)) return ctx
  return { ...ctx, isAdmin: false, isSuperadmin: false, clientId: null, permissions: null }
}

export function assertTableWrite(ctx: AuthContext | null, table: string) {
  if (isVerifiedAdmin(ctx) && !canWriteTable(ctx, table)) throw new HttpError(403, 'Your administrator access does not include changing this. Ask a super admin.', '42501')
}

/** For admin routes outside the data API: needs this level in at least one of the sections. */
export function requireSection(ctx: AuthContext, sections: string | readonly string[], need: AccessLevel = 'edit') {
  if (ctx.isSuperadmin || !ctx.permissions) return
  const list = typeof sections === 'string' ? [sections] : sections
  if (!atLeast(bestLevel(ctx.permissions, list), need)) throw new HttpError(403, 'Your administrator access does not include this. Ask a super admin.', '42501')
}
