import 'server-only'
import { audit } from './audit'
import { newId, verifyPassword, type AuthContext } from './auth'
import { HttpError } from './http'
import { getDb } from './mongo'

// ---------------------------------------------------------------------------
// Clearing data from the admin portal (super admin, password re-entered).
// Every clear first copies the records into "data_backups" (kept 30 days),
// so a mistake can be restored from Settings > Data. Login accounts,
// sessions and receipt counters can never be cleared here.
// Files in Supabase Storage are not touched; only their records are.
// ---------------------------------------------------------------------------

export const DATA_GROUPS: Record<string, { label: string; text: string; collections: string[]; sensitive?: boolean }> = {
  activity: { label: 'Audit log', text: 'Every recorded admin change.', collections: ['audit_log'] },
  monitoring: { label: 'Monitoring history', text: 'Check results and status changes. Monitors stay.', collections: ['monitor_checks', 'monitor_events'] },
  monitors: { label: 'Monitors', text: 'Health checks, agent tokens and their history.', collections: ['monitors', 'monitor_checks', 'monitor_events'] },
  docker: { label: 'Docker containers', text: 'Container records, rules and command history. Containers on servers are not affected.', collections: ['containers', 'container_commands'] },
  leads: { label: 'Leads', text: 'Website enquiries.', collections: ['leads'] },
  sourcing: { label: 'Sourcing requests', text: 'Hardware requests from clients and the website.', collections: ['sourcing_requests'] },
  catalog: { label: 'Hardware catalog', text: 'Products on the public Hardware page.', collections: ['hardware_items'] },
  case_studies: { label: 'Case studies', text: 'Published and private case studies.', collections: ['case_studies'] },
  team: { label: 'Leadership team', text: 'Profiles on the About page.', collections: ['team_members'] },
  media: { label: 'Website photos', text: 'Photo slots. The site falls back to its built-in photos.', collections: ['site_media'] },
  services: { label: 'Service edits', text: 'Your changes to services. Built-in services return to their original text.', collections: ['services'] },
  settings: { label: 'Settings', text: 'Contact details, announcement, invoice defaults and payment methods return to defaults.', collections: ['settings'] },
  quotes: { label: 'Quotes', text: 'All quotes and their line items.', collections: ['quotes', 'quote_items'], sensitive: true },
  support: { label: 'Support tickets', text: 'Tickets and all replies.', collections: ['tickets', 'ticket_messages'], sensitive: true },
  documents: { label: 'Document records', text: 'The list of shared documents. The files stay in storage.', collections: ['documents'], sensitive: true },
  projects: { label: 'Projects', text: 'All client projects.', collections: ['projects'], sensitive: true },
  finance: { label: 'Finance entries', text: 'Expenses and other income recorded on the Finance page. Invoices stay.', collections: ['finance_entries'], sensitive: true },
  invoices: { label: 'Invoices and receipts', text: 'All invoices, line items and payment records.', collections: ['invoices', 'invoice_items'], sensitive: true },
  clients: {
    label: 'Clients and everything linked',
    text: 'Clients with their projects, invoices, tickets and document records. Login accounts stay.',
    collections: ['clients', 'projects', 'invoices', 'invoice_items', 'tickets', 'ticket_messages', 'documents'],
    sensitive: true,
  },
}

const NEVER = new Set(['users', 'sessions', 'auth_tokens', 'rate_limits', 'counters', 'data_backups'])
const CHUNK_BYTES = 6_000_000
const BACKUP_DAYS = 30

async function requireSuperadminPassword(ctx: AuthContext, password: unknown) {
  if (!ctx.isSuperadmin) throw new HttpError(403, 'Only a super admin can clear or restore data.', '42501')
  if (typeof password !== 'string' || !password) throw new HttpError(400, 'Enter your password to confirm.')
  const ok = await verifyPassword(password, ctx.user.passwordHash)
  if (!ok) throw new HttpError(403, 'That password is not correct.', 'invalid_password')
}

export async function dataSummary() {
  const db = await getDb()
  const all = [...new Set(Object.values(DATA_GROUPS).flatMap((g) => g.collections))]
  const counts = Object.fromEntries(await Promise.all(all.map(async (c) => [c, await db.collection(c).estimatedDocumentCount()] as const)))
  const groups = Object.entries(DATA_GROUPS).map(([key, g]) => ({ key, label: g.label, text: g.text, sensitive: Boolean(g.sensitive), count: g.collections.reduce((s, c) => s + (counts[c] || 0), 0) }))
  const backups = await db
    .collection('data_backups')
    .aggregate([
      { $group: { _id: '$batch_id', created_at: { $first: '$created_at' }, by: { $first: '$by' }, groups: { $addToSet: '$group' }, records: { $sum: '$count' }, restored_at: { $max: '$restored_at' } } },
      { $sort: { created_at: -1 } },
      { $limit: 30 },
    ])
    .toArray()
  return {
    groups,
    backups: backups.map((b) => ({ id: b._id, created_at: b.created_at, by: b.by, groups: b.groups, records: b.records, restored_at: b.restored_at ?? null, expires_at: new Date(new Date(b.created_at).getTime() + BACKUP_DAYS * 86400000).toISOString() })),
  }
}

export async function purge(ctx: AuthContext, body: { groups?: unknown; password?: unknown; confirm?: unknown }) {
  await requireSuperadminPassword(ctx, body.password)
  if (body.confirm !== 'DELETE') throw new HttpError(400, 'Type DELETE to confirm.')
  const keys = Array.isArray(body.groups) ? body.groups.filter((k): k is string => typeof k === 'string' && k in DATA_GROUPS) : []
  if (!keys.length) throw new HttpError(400, 'Choose what to clear.')
  const db = await getDb()
  const batch = newId()
  const createdAt = new Date()
  const done = new Set<string>()
  const result: Record<string, number> = {}
  for (const key of keys) {
    for (const coll of DATA_GROUPS[key].collections) {
      if (NEVER.has(coll) || done.has(coll)) continue
      done.add(coll)
      const docs = await db.collection(coll).find({}).toArray()
      // Copy first, in chunks that stay under MongoDB's document size limit.
      let chunk: unknown[] = []
      let size = 0
      const flush = async () => {
        if (!chunk.length) return
        await db.collection('data_backups').insertOne({ _id: newId() as never, batch_id: batch, group: key, collection: coll, count: chunk.length, docs: chunk, created_at: createdAt, by: ctx.user.email })
        chunk = []
        size = 0
      }
      for (const d of docs) {
        const bytes = JSON.stringify(d).length
        if (size + bytes > CHUNK_BYTES) await flush()
        chunk.push(d)
        size += bytes
      }
      await flush()
      const del = await db.collection(coll).deleteMany({ _id: { $in: docs.map((d) => d._id) } })
      result[coll] = del.deletedCount
    }
  }
  await audit(ctx, 'data', 'PURGE', batch, null, { groups: keys, deleted: result })
  return { batch, deleted: result }
}

export async function restore(ctx: AuthContext, body: { batch?: unknown; password?: unknown }) {
  await requireSuperadminPassword(ctx, body.password)
  if (typeof body.batch !== 'string') throw new HttpError(400, 'Choose a backup')
  const db = await getDb()
  const parts = await db.collection('data_backups').find({ batch_id: body.batch }).toArray()
  if (!parts.length) throw new HttpError(404, 'Backup not found or expired')
  const restored: Record<string, number> = {}
  for (const p of parts) {
    const docs = (p.docs as Record<string, unknown>[]) || []
    if (!docs.length || NEVER.has(String(p.collection))) continue
    try {
      const r = await db.collection(String(p.collection)).insertMany(docs as never[], { ordered: false })
      restored[p.collection] = (restored[p.collection] || 0) + r.insertedCount
    } catch (err) {
      // Records that already exist again are skipped; the rest are restored.
      const n = (err as { result?: { insertedCount?: number }; insertedCount?: number }).insertedCount ?? (err as { result?: { insertedCount?: number } }).result?.insertedCount ?? 0
      restored[p.collection] = (restored[p.collection] || 0) + n
    }
  }
  await db.collection('data_backups').updateMany({ batch_id: body.batch }, { $set: { restored_at: new Date() } })
  await audit(ctx, 'data', 'RESTORE', body.batch, null, { restored })
  return { restored }
}

export async function backupDownload(ctx: AuthContext, batch: string | null) {
  if (!ctx.isSuperadmin) throw new HttpError(403, 'Only a super admin can download backups.', '42501')
  if (!batch) throw new HttpError(400, 'Choose a backup')
  const db = await getDb()
  const parts = await db.collection('data_backups').find({ batch_id: batch }).toArray()
  if (!parts.length) throw new HttpError(404, 'Backup not found or expired')
  const out: Record<string, unknown[]> = {}
  for (const p of parts) out[p.collection] = [...(out[p.collection] || []), ...((p.docs as unknown[]) || [])]
  return { batch, created_at: parts[0].created_at, by: parts[0].by, collections: out }
}
