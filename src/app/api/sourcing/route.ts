import { newId } from '@/server/auth'
import { HttpError, assertSameOrigin, clientIp, handle, json, nowIso, rateLimit, readJson } from '@/server/http'
import { getDb } from '@/server/mongo'
import { TABLES, cleanRow } from '@/server/tables'

// Hardware sourcing requests from the public website.
const PUBLIC_FIELDS = ['name', 'email', 'phone', 'company', 'items', 'category', 'quantity', 'budget', 'needed_by', 'delivery_location'] as const

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req)
  const body = await readJson(req, 20_000)
  if (typeof body.website === 'string' && body.website.trim()) return json({ ok: true })
  await rateLimit(`sourcing-ip:${clientIp(req)}`, 5, 600)
  const picked: Record<string, unknown> = {}
  for (const k of PUBLIC_FIELDS) if (body[k] !== undefined && body[k] !== '') picked[k] = body[k]
  const row = cleanRow(TABLES.sourcing_requests, picked, { partial: false })
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(row.email))) throw new HttpError(400, 'Enter a valid email address.')
  const db = await getDb()
  await db.collection('sourcing_requests').insertOne({
    _id: newId(),
    ...row,
    status: 'new',
    source: 'website',
    currency: 'USD',
    created_at: nowIso(),
    updated_at: nowIso(),
  } as never)
  return json({ ok: true })
})
