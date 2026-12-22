import { newId } from '@/server/auth'
import { HttpError, assertSameOrigin, clientIp, handle, json, nowIso, rateLimit, readJson } from '@/server/http'
import { getDb } from '@/server/mongo'
import { TABLES, cleanRow } from '@/server/tables'

// Contact form submissions from the public website.
export const POST = handle(async (req: Request) => {
  assertSameOrigin(req)
  const body = await readJson(req, 20_000)
  // Honeypot: real visitors never fill this hidden field.
  if (typeof body.website === 'string' && body.website.trim()) return json({ ok: true })
  await rateLimit(`lead-ip:${clientIp(req)}`, 5, 600)
  const row = cleanRow(TABLES.leads, { ...body, status: 'new', notes: null }, { partial: false })
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(row.email))) throw new HttpError(400, 'Enter a valid email address.')
  const db = await getDb()
  await db.collection('leads').insertOne({ _id: newId(), ...row, status: 'new', notes: null, created_at: nowIso() } as never)
  return json({ ok: true })
})
