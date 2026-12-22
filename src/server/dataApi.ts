import 'server-only'
import { assertTableWrite, readContext } from './access'
import type { ClientSession, Db } from 'mongodb'
import { audit } from './audit'
import { newId, type AuthContext } from './auth'
import { HttpError } from './http'
import { getClient, getDb } from './mongo'
import { TABLES, cleanFilterValue, cleanRow, toOutput, type AnyFilter, type Ctx, type Row, type TableDef } from './tables'

export type DataRequest = {
  op: 'select' | 'insert' | 'update' | 'delete' | 'upsert'
  columns?: string
  filters?: [string, unknown][]
  order?: { column: string; ascending?: boolean }[]
  limit?: number
  values?: Row | Row[]
  single?: 'single' | 'maybe'
}

const MAX_ROWS = 2000

export function getTable(name: string): TableDef {
  const def = Object.prototype.hasOwnProperty.call(TABLES, name) ? TABLES[name] : undefined
  if (!def) throw new HttpError(404, `Unknown table ${name}`, 'PGRST205')
  return def
}

function fieldFor(def: TableDef, column: string) {
  if (column === def.key || column === 'id') return '_id'
  if (!def.columns[column]) throw new HttpError(400, `Unknown column ${column}`)
  return column
}

async function buildFilter(def: TableDef, ctx: Ctx, db: Db, filters: DataRequest['filters']): Promise<AnyFilter | null> {
  const access = await def.read(ctx, db)
  if (access === null) return null
  const parts: AnyFilter[] = [access]
  for (const pair of filters || []) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string') throw new HttpError(400, 'Invalid filter')
    parts.push({ [fieldFor(def, pair[0])]: cleanFilterValue(pair[1]) })
  }
  return parts.length === 1 ? access : { $and: parts }
}

// Foreign keys used for joins like "*, clients(company_name)".
const singular = (table: string) => table.replace(/ies$/, 'y').replace(/s$/, '')

async function attachRelations(db: Db, ctx: Ctx, def: TableDef, columns: string, rows: Row[]) {
  const rels = [...columns.matchAll(/(\w+)\(([^)]*)\)/g)]
  for (const [, relName, relCols] of rels) {
    const rel = getTable(relName)
    const fk = `${singular(relName)}_id`
    if (!def.columns[fk]) throw new HttpError(400, `Cannot join ${relName}`)
    const ids = [...new Set(rows.map((r) => r[fk]).filter(Boolean))]
    const access = await rel.read(ctx, db)
    const found = access === null || !ids.length ? [] : await db.collection(rel.collection).find({ $and: [access, { _id: { $in: ids as never[] } }] }).toArray()
    const byId = new Map(found.map((doc) => [doc._id as unknown as string, toOutput(rel, doc as Row)]))
    const wanted = relCols.split(',').map((c) => c.trim()).filter(Boolean)
    for (const r of rows) {
      const hit = byId.get(r[fk] as string)
      r[relName] = hit ? (wanted.includes('*') || !wanted.length ? hit : Object.fromEntries(wanted.map((c) => [c, hit[c] ?? null]))) : null
    }
  }
}

function project(rows: Row[], columns: string | undefined) {
  if (!columns || columns.includes('*')) return rows
  const wanted = columns.split(',').map((c) => c.trim()).filter((c) => c && !c.includes('('))
  return rows.map((r) => Object.fromEntries(wanted.map((c) => [c, r[c] ?? null])))
}

function finish(rows: Row[], single: DataRequest['single']) {
  if (!single) return rows
  if (rows.length === 1) return rows[0]
  if (single === 'maybe' && rows.length === 0) return null
  throw new HttpError(406, rows.length ? 'More than one row returned' : 'Row not found', 'PGRST116')
}

// Same effect as the ON DELETE rules of the previous database.
const CASCADE: Record<string, { table: string; fk: string; action: 'delete' | 'nullify' }[]> = {
  clients: [
    { table: 'projects', fk: 'client_id', action: 'delete' },
    { table: 'invoices', fk: 'client_id', action: 'delete' },
    { table: 'tickets', fk: 'client_id', action: 'delete' },
    { table: 'documents', fk: 'client_id', action: 'delete' },
    { table: 'quotes', fk: 'client_id', action: 'nullify' },
    { table: 'profiles', fk: 'client_id', action: 'nullify' },
    { table: 'finance_entries', fk: 'client_id', action: 'nullify' },
  ],
  projects: [{ table: 'invoices', fk: 'project_id', action: 'nullify' }],
  invoices: [{ table: 'invoice_items', fk: 'invoice_id', action: 'delete' }],
  quotes: [{ table: 'quote_items', fk: 'quote_id', action: 'delete' }],
  tickets: [{ table: 'ticket_messages', fk: 'ticket_id', action: 'delete' }],
}

async function cascadeDelete(db: Db, table: string, ids: unknown[], ctx: Ctx, session: ClientSession) {
  for (const rule of CASCADE[table] || []) {
    const child = getTable(rule.table)
    const filter = { [rule.fk]: { $in: ids } }
    if (rule.action === 'nullify') {
      await db.collection(child.collection).updateMany(filter, { $set: { [rule.fk]: null } }, { session })
      continue
    }
    const docs = await db.collection(child.collection).find(filter, { projection: { _id: 1 }, session }).toArray()
    const childIds = docs.map((d) => d._id)
    if (!childIds.length) continue
    await cascadeDelete(db, rule.table, childIds, ctx, session)
    await db.collection(child.collection).deleteMany({ _id: { $in: childIds } }, { session })
  }
}

export async function runData(tableName: string, req: DataRequest, ctx: AuthContext | null) {
  const def = getTable(tableName)
  const db = await getDb()
  const coll = db.collection(def.collection)

  // Section access for administrators (super admins and unrestricted admins pass).
  if (req.op !== 'select') assertTableWrite(ctx, tableName)

  if (req.op === 'select') {
    ctx = readContext(ctx, tableName)
    const filter = await buildFilter(def, ctx, db, req.filters)
    if (filter === null) return finish([], req.single)
    const sort: Record<string, 1 | -1> = {}
    for (const o of req.order || []) sort[fieldFor(def, o.column)] = o.ascending === false ? -1 : 1
    const limit = Math.min(Math.max(Number(req.limit) || MAX_ROWS, 1), MAX_ROWS)
    const docs = await coll.find(filter, { sort, limit }).toArray()
    const rows = docs.map((doc) => toOutput(def, doc as Row))
    if (req.columns) await attachRelations(db, ctx, def, req.columns, rows)
    return finish(project(rows, req.columns), req.single)
  }

  if (req.op === 'insert' || req.op === 'upsert') {
    const items = Array.isArray(req.values) ? req.values : [req.values]
    if (!items.length || items.length > 500) throw new HttpError(400, 'Invalid data')
    const allowed = def.insertAllowedFor ? def.insertAllowedFor(ctx) || def.canWrite(ctx) : def.canWrite(ctx)
    if (!allowed) throw new HttpError(403, 'Not authorized', '42501')
    const out: Row[] = []
    for (const raw of items) {
      const keyValue = (raw as Row | undefined)?.[def.key]
      if (req.op === 'upsert' && def.key !== 'id' && typeof keyValue === 'string') {
        const existing = await coll.findOne({ _id: keyValue as never })
        if (existing) {
          let patch = cleanRow(def, raw, { partial: true })
          if (def.beforeUpdate) patch = await def.beforeUpdate(ctx, patch, existing as Row, db)
          await coll.updateOne({ _id: existing._id }, { $set: patch })
          const updated = { ...existing, ...patch }
          await audit(ctx, tableName, 'UPDATE', String(existing._id), existing as Row, updated as Row)
          out.push(toOutput(def, updated as Row))
          continue
        }
      }
      let row = { ...(def.defaults?.() || {}), ...cleanRow(def, raw, { partial: false }) }
      // Tables keyed by a name (slot, slug, key) let the hook see that name.
      if (def.beforeInsert) row = await def.beforeInsert(ctx, def.key !== 'id' ? { ...row, [def.key]: keyValue } : row, db)
      if (def.key !== 'id') delete row[def.key]
      const _id = def.key === 'id' ? newId() : String(keyValue || '')
      if (def.key !== 'id' && !/^[a-z0-9-]{2,60}$/.test(_id)) throw new HttpError(400, `Invalid ${def.key}`)
      const doc = { _id, ...row }
      try {
        await coll.insertOne(doc as never)
      } catch (err) {
        if ((err as { code?: number }).code === 11000) throw new HttpError(409, 'That already exists (duplicate value).', '23505')
        throw err
      }
      if (def.afterInsert) await def.afterInsert(ctx, doc, db)
      await audit(ctx, tableName, 'INSERT', _id, null, doc)
      out.push(toOutput(def, doc))
    }
    return finish(out, req.single)
  }

  if (req.op === 'update') {
    if (!def.canWrite(ctx) && tableName !== 'profiles') throw new HttpError(403, 'Not authorized', '42501')
    if (tableName === 'profiles' && !(ctx?.isAdmin && ctx.session.aal === 'aal2')) throw new HttpError(403, 'Not authorized', '42501')
    if (!req.filters?.length) throw new HttpError(400, 'Updates need a filter')
    const filter = await buildFilter(def, ctx, db, req.filters)
    if (filter === null) return finish([], req.single)
    const docs = await coll.find(filter).limit(MAX_ROWS).toArray()
    const out: Row[] = []
    for (const existing of docs) {
      let patch = cleanRow(def, req.values, { partial: true })
      if (def.beforeUpdate) patch = await def.beforeUpdate(ctx, patch, existing as Row, db)
      if (!Object.keys(patch).length) {
        out.push(toOutput(def, existing as Row))
        continue
      }
      if (tableName === 'profiles') patch.updated_at = new Date().toISOString()
      try {
        await coll.updateOne({ _id: existing._id }, { $set: patch })
      } catch (err) {
        if ((err as { code?: number }).code === 11000) throw new HttpError(409, 'That already exists (duplicate value).', '23505')
        throw err
      }
      const updated = { ...existing, ...patch }
      await audit(ctx, tableName, 'UPDATE', String(existing._id), existing as Row, updated as Row)
      out.push(toOutput(def, updated as Row))
    }
    return finish(out, req.single)
  }

  if (req.op === 'delete') {
    if (!def.canWrite(ctx)) throw new HttpError(403, 'Not authorized', '42501')
    if (!req.filters?.length) throw new HttpError(400, 'Deletes need a filter')
    const filter = await buildFilter(def, ctx, db, req.filters)
    if (filter === null) return []
    const docs = await coll.find(filter).limit(MAX_ROWS).toArray()
    for (const existing of docs) if (def.beforeDelete) await def.beforeDelete(ctx, existing as Row, db)
    const ids = docs.map((d) => d._id)
    if (!ids.length) return []
    const client = await getClient()
    const session = client.startSession()
    try {
      await session.withTransaction(async () => {
        await cascadeDelete(db, tableName, ids, ctx, session)
        await coll.deleteMany({ _id: { $in: ids } }, { session })
      })
    } finally {
      await session.endSession()
    }
    for (const existing of docs) await audit(ctx, tableName, 'DELETE', String(existing._id), existing as Row, null)
    return docs.map((d) => toOutput(def, d as Row))
  }

  throw new HttpError(400, 'Unknown operation')
}
