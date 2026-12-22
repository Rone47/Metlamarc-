import 'server-only'
import { audit } from './audit'
import { newId, type AuthContext } from './auth'
import { HttpError, nowIso, todayDate } from './http'
import { getClient, getDb } from './mongo'
import { TABLES, cleanRow, type Row } from './tables'

// Transactional invoice/quote operations (previously database functions).

type Item = { category?: unknown; label?: unknown; amount?: unknown; position?: unknown; quantity?: unknown; unit_price?: unknown }

function cleanItems(items: unknown, parentKey: 'invoice_id' | 'quote_id', parentId: string) {
  if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, 'At least one line item is required', 'P0001')
  if (items.length > 200) throw new HttpError(400, 'Too many line items')
  const def = TABLES[parentKey === 'invoice_id' ? 'invoice_items' : 'quote_items']
  return (items as Item[]).map((it, i): Row => {
    const row = cleanRow(def, { ...it, [parentKey]: parentId, position: it.position ?? i, created_at: nowIso() }, { partial: false })
    // With a quantity and unit price, the line amount is always their product.
    if (typeof row.quantity === 'number' && typeof row.unit_price === 'number') row.amount = Math.round(row.quantity * row.unit_price * 100) / 100
    // A section heading only groups the lines under it.
    if (row.kind === 'section') Object.assign(row, { quantity: null, unit_price: null, amount: 0, optional: false, billing: null })
    return { _id: newId(), ...row }
  })
}

const sum = (rows: { amount?: unknown }[]) => Math.round(rows.reduce((s, r) => s + (Number(r.amount) || 0), 0) * 100) / 100

async function inTransaction<T>(fn: (session: import('mongodb').ClientSession) => Promise<T>): Promise<T> {
  const client = await getClient()
  const session = client.startSession()
  try {
    let result: T | undefined
    await session.withTransaction(async () => {
      result = await fn(session)
    })
    return result as T
  } finally {
    await session.endSession()
  }
}

export async function saveInvoice(ctx: AuthContext, args: Row) {
  const db = await getDb()
  const existingId = (args.p_invoice_id as string | null) || null
  const input = cleanRow(TABLES.invoices, args.p_invoice, { partial: Boolean(existingId) })
  if (!input.client_id) throw new HttpError(400, 'Choose a client', 'P0001')
  if (!input.due_date) throw new HttpError(400, 'Choose a due date', 'P0001')
  const fields = {
    client_id: input.client_id,
    project_id: input.project_id ?? null,
    invoice_number: input.invoice_number || null,
    description: input.description ?? null,
    signed_by_name: input.signed_by_name ?? null,
    signed_by_title: input.signed_by_title ?? null,
    billing_type: input.billing_type || 'one_time',
    currency: input.currency || 'USD',
    issue_date: input.issue_date || todayDate(),
    due_date: input.due_date,
  }
  return inTransaction(async (session) => {
    const invoices = db.collection('invoices')
    let id = existingId
    let before: Row | null = null
    if (id) {
      before = (await invoices.findOne({ _id: id as never }, { session })) as Row | null
      if (!before) throw new HttpError(404, 'Invoice not found', 'P0001')
      await db.collection('invoice_items').deleteMany({ invoice_id: id }, { session })
    } else {
      id = newId()
    }
    const items = cleanItems(args.p_items, 'invoice_id', id)
    await db.collection('invoice_items').insertMany(items as never[], { session })
    const amount = sum(items)
    if (before) {
      await invoices.updateOne({ _id: id as never }, { $set: { ...fields, amount } }, { session })
    } else {
      await invoices.insertOne({ _id: id, ...fields, amount, status: 'unpaid', paid_at: null, created_at: nowIso() } as never, { session })
    }
    await audit(ctx, 'invoices', before ? 'UPDATE' : 'INSERT', id, before, { _id: id, ...fields, amount }, session)
    return id
  })
}

export async function saveQuote(ctx: AuthContext, args: Row) {
  const db = await getDb()
  const existingId = (args.p_quote_id as string | null) || null
  const input = cleanRow(TABLES.quotes, args.p_quote, { partial: true })
  const fields = {
    client_id: input.client_id ?? null,
    prospect_name: input.prospect_name ?? null,
    prospect_company: input.prospect_company ?? null,
    prospect_email: input.prospect_email ?? null,
    prospect_phone: input.prospect_phone ?? null,
    quote_number: input.quote_number || null,
    status: input.status || 'draft',
    issue_date: input.issue_date || todayDate(),
    valid_until: input.valid_until ?? null,
    notes: input.notes ?? null,
    discount_type: input.discount_type || null,
    discount_value: input.discount_value ?? 0,
    currency: input.currency || 'USD',
    title: input.title ?? null,
    kind: input.kind ?? null,
    intro: input.intro ?? null,
    payment_terms: input.payment_terms ?? null,
    deposit_percent: typeof input.deposit_percent === 'number' ? Math.min(Math.max(input.deposit_percent, 0), 100) : null,
    delivery_time: input.delivery_time ?? null,
  }
  return inTransaction(async (session) => {
    const quotes = db.collection('quotes')
    let id = existingId
    let before: Row | null = null
    if (id) {
      before = (await quotes.findOne({ _id: id as never }, { session })) as Row | null
      if (!before) throw new HttpError(404, 'Quote not found', 'P0001')
      await db.collection('quote_items').deleteMany({ quote_id: id }, { session })
      await quotes.updateOne({ _id: id as never }, { $set: fields }, { session })
    } else {
      id = newId()
      await quotes.insertOne({ _id: id, ...fields, created_at: nowIso() } as never, { session })
    }
    await db.collection('quote_items').insertMany(cleanItems(args.p_items, 'quote_id', id) as never[], { session })
    await audit(ctx, 'quotes', before ? 'UPDATE' : 'INSERT', id, before, { _id: id, ...fields }, session)
    return id
  })
}

export async function convertQuoteToInvoice(ctx: AuthContext, args: Row) {
  const db = await getDb()
  const quoteId = args.p_quote_id as string
  const dueDays = Math.min(Math.max(Number(args.p_due_days ?? 14) || 14, 0), 365)
  return inTransaction(async (session) => {
    const q = (await db.collection('quotes').findOne({ _id: quoteId as never }, { session })) as Row | null
    if (!q) throw new HttpError(404, 'Quote not found', 'P0001')
    if (!q.client_id) throw new HttpError(400, 'Link this quote to an existing client before converting it', 'P0001')
    // Section headings and optional extras the client did not take are not invoiced.
    const qItems = ((await db.collection('quote_items').find({ quote_id: quoteId }, { session, sort: { position: 1 } }).toArray()) as Row[]).filter((it) => it.kind !== 'section' && !it.optional)
    if (!qItems.length) throw new HttpError(400, 'This quote has no billable lines', 'P0001')
    const subtotal = sum(qItems)
    const value = Math.max(Number(q.discount_value) || 0, 0)
    let discount = 0
    if (q.discount_type === 'percent') discount = (subtotal * Math.min(value, 100)) / 100
    else if (q.discount_type === 'fixed') discount = Math.min(value, subtotal)
    discount = Math.round(discount * 100) / 100

    const invoiceId = newId()
    const items: Row[] = qItems.map((it, i) => ({ _id: newId(), invoice_id: invoiceId, category: it.category, label: [it.label, it.billing === 'month' ? '(monthly)' : it.billing === 'year' ? '(yearly)' : ''].filter(Boolean).join(' ') || null, quantity: it.quantity ?? null, unit_price: it.unit_price ?? null, amount: Number(it.amount) || 0, position: i, created_at: nowIso() }))
    if (discount > 0) items.push({ _id: newId(), invoice_id: invoiceId, category: 'Other', label: 'Discount applied from quote', amount: -discount, position: items.length, created_at: nowIso() })
    const due = new Date(Date.now() + dueDays * 86400_000).toISOString().slice(0, 10)
    const invoice = {
      _id: invoiceId,
      client_id: q.client_id,
      project_id: null,
      invoice_number: null,
      description: `Converted from quote ${q.quote_number || String(q._id).slice(0, 8)}`,
      billing_type: 'one_time',
      currency: q.currency || 'USD',
      amount: sum(items),
      issue_date: todayDate(),
      due_date: due,
      status: 'unpaid',
      paid_at: null,
      created_at: nowIso(),
    }
    await db.collection('invoices').insertOne(invoice as never, { session })
    if (items.length) await db.collection('invoice_items').insertMany(items as never[], { session })
    await audit(ctx, 'invoices', 'INSERT', invoiceId, null, invoice, session)
    return invoiceId
  })
}

export const RPC: Record<string, (ctx: AuthContext, args: Row) => Promise<string>> = {
  save_invoice: saveInvoice,
  save_quote: saveQuote,
  convert_quote_to_invoice: convertQuoteToInvoice,
}
