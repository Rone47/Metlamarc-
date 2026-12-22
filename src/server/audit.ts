import 'server-only'
import type { ClientSession } from 'mongodb'
import { getDb } from './mongo'
import { newId, type AuthContext } from './auth'

const AUDITED = new Set(['clients', 'invoices', 'quotes', 'profiles', 'case_studies', 'tickets', 'team_members', 'documents', 'services', 'settings', 'hardware_items', 'sourcing_requests', 'monitors', 'containers', 'finance_entries', 'domain_orders', 'learn_resources', 'data'])

function scrub(doc: Record<string, unknown> | null | undefined) {
  if (!doc) return null
  const { _id, ...rest } = doc as Record<string, unknown>
  delete rest.passwordHash
  delete rest.mfa
  delete rest.heartbeat_token_hash
  return { id: _id, ...rest }
}

export async function audit(
  ctx: AuthContext | null,
  table: string,
  action: 'INSERT' | 'UPDATE' | 'DELETE' | 'PURGE' | 'RESTORE',
  recordId: string | null,
  oldDoc: Record<string, unknown> | null,
  newDoc: Record<string, unknown> | null,
  session?: ClientSession,
) {
  if (!AUDITED.has(table)) return
  const db = await getDb()
  await db.collection('audit_log').insertOne(
    {
      _id: newId() as never,
      occurred_at: new Date().toISOString(),
      actor_id: ctx?.user._id ?? null,
      actor_email: ctx?.user.email ?? null,
      table_name: table,
      record_id: recordId,
      action,
      old_data: scrub(oldDoc),
      new_data: scrub(newDoc),
    },
    { session },
  )
}
