import 'server-only'
import type { Db, Filter } from 'mongodb'
import { HttpError, nowIso, todayDate } from './http'
import type { AuthContext } from './auth'
import { SETTINGS_KEYS, sanitizeSettings } from '@/lib/settingsSchema'
import { sanitizeSocialLinks } from '@/lib/socials'
import { QUOTE_KINDS } from '@/lib/pricebook'
import { requireSection } from './access'
import { normalizePermissions } from '@/lib/adminAccess'

// ---------------------------------------------------------------------------
// Table definitions and access rules for the portal's data API.
// These mirror the row-level security rules the portal had on Supabase:
// admins (with a two-factor verified session) manage everything; clients see
// only their own company's records; the public sees only published content.
// ---------------------------------------------------------------------------

type ColType = 'text' | 'number' | 'int' | 'bool' | 'date' | 'timestamp' | 'text[]' | 'json' | 'id'
type Col = { type: ColType; enum?: readonly string[]; max?: number; required?: boolean; nullable?: boolean }

// Records use string ids (carried over from Supabase), so filters are typed loosely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyFilter = Filter<any>
export type Ctx = AuthContext | null
export type Row = Record<string, unknown>

export type TableDef = {
  collection: string
  /** Column stored as MongoDB _id (default "id"). */
  key: string
  columns: Record<string, Col>
  defaults?: () => Row
  /** Mongo filter limiting what this caller may read; null means no access. */
  read: (ctx: Ctx, db: Db) => Promise<AnyFilter | null>
  canWrite: (ctx: Ctx) => boolean
  /** Extra checks/transforms. Throw HttpError to refuse. */
  beforeInsert?: (ctx: Ctx, row: Row, db: Db) => Promise<Row> | Row
  beforeUpdate?: (ctx: Ctx, patch: Row, existing: Row, db: Db) => Promise<Row> | Row
  beforeDelete?: (ctx: Ctx, existing: Row, db: Db) => Promise<void> | void
  afterInsert?: (ctx: Ctx, row: Row, db: Db) => Promise<void>
  /** Shape returned to the browser (defaults to the stored document). */
  output?: (doc: Row) => Row
  insertAllowedFor?: (ctx: Ctx) => boolean
}

export const isAdmin = (ctx: Ctx) => Boolean(ctx?.isAdmin && ctx.session.aal === 'aal2')
const adminOnly = (ctx: Ctx) => isAdmin(ctx)
const NONE = null

export const FINANCE_EXPENSE_CATEGORIES = ['salaries', 'contractors', 'hosting', 'software', 'hardware', 'rent', 'internet', 'marketing', 'transport', 'taxes', 'bank_fees', 'other'] as const
export const FINANCE_INCOME_CATEGORIES = ['sales', 'investment', 'loan', 'refund', 'interest', 'other'] as const
export const PAYMENT_METHODS = ['bank', 'mpesa', 'paypal', 'card', 'cash', 'cheque', 'other'] as const
export const CONTAINER_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/

export const HARDWARE_CATEGORIES = ["laptops", "desktops", "servers", "networking", "storage", "security", "power", "peripherals", "software", "other"] as const

const ownClient = async (ctx: Ctx): Promise<AnyFilter | null> => {
  if (isAdmin(ctx)) return {}
  if (!ctx?.clientId) return NONE
  return { client_id: ctx.clientId }
}

const t = (extra: Partial<Col> = {}): Col => ({ type: 'text', nullable: true, ...extra })
const n = (extra: Partial<Col> = {}): Col => ({ type: 'number', ...extra })
const d = (extra: Partial<Col> = {}): Col => ({ type: 'date', nullable: true, ...extra })
const ts = (): Col => ({ type: 'timestamp', nullable: true })
const id = (extra: Partial<Col> = {}): Col => ({ type: 'id', nullable: true, ...extra })
const b = (): Col => ({ type: 'bool' })

const base = (def: Omit<TableDef, 'key' | 'canWrite'> & Partial<Pick<TableDef, 'key' | 'canWrite'>>): TableDef => ({
  key: 'id',
  canWrite: adminOnly,
  ...def,
})

async function idsVisible(db: Db, collection: string, filter: AnyFilter | null) {
  if (!filter) return []
  return (await db.collection(collection).find(filter, { projection: { _id: 1 } }).toArray()).map((r) => r._id)
}

export const TABLES: Record<string, TableDef> = {
  clients: base({
    collection: 'clients',
    columns: {
      company_name: t({ required: true, nullable: false, max: 200 }),
      contact_name: t({ max: 200 }),
      contact_email: t({ max: 200 }),
      contact_phone: t({ max: 60 }),
      site_url: t({ max: 500 }),
      status: t({ enum: ['active', 'suspended'], nullable: false }),
      suspension_override: t({ enum: ['force_active', 'force_suspended'] }),
      notes: t({ max: 5000 }),
      created_at: ts(),
    },
    defaults: () => ({ status: 'active', created_at: nowIso() }),
    read: async (ctx) => (isAdmin(ctx) ? {} : ctx?.clientId ? { _id: ctx.clientId } : NONE),
  }),

  projects: base({
    collection: 'projects',
    columns: {
      client_id: id({ required: true, nullable: false }),
      title: t({ required: true, nullable: false, max: 200 }),
      service_type: t({ max: 120 }),
      description: t({ max: 5000 }),
      status: t({ enum: ['planning', 'in_development', 'integrations', 'live', 'on_hold'], nullable: false }),
      start_date: d(),
      delivered_date: d(),
      live_url: t({ max: 500 }),
      subdomain_url: t({ max: 500 }),
      // Shown on the public Projects page only when an admin switches it on.
      show_on_website: b(),
      show_client_name: b(),
      public_summary: t({ max: 600 }),
      created_at: ts(),
    },
    defaults: () => ({ status: 'planning', show_on_website: false, show_client_name: false, created_at: nowIso() }),
    read: ownClient,
  }),

  invoices: base({
    collection: 'invoices',
    columns: {
      client_id: id({ required: true, nullable: false }),
      project_id: id(),
      invoice_number: t({ max: 60 }),
      description: t({ max: 2000 }),
      // Who signs the invoice (defaults to the Finance signatory in Settings).
      signed_by_name: t({ max: 120 }),
      signed_by_title: t({ max: 120 }),
      amount: n(),
      currency: t({ max: 8, nullable: false }),
      billing_type: t({ enum: ['one_time', 'recurring'], nullable: false }),
      issue_date: d({ nullable: false }),
      due_date: d({ required: true, nullable: false }),
      status: t({ enum: ['unpaid', 'paid', 'void'], nullable: false }),
      paid_at: ts(),
      // Payment details recorded by an admin when the invoice is paid.
      payment_method: t({ enum: PAYMENT_METHODS }),
      payment_reference: t({ max: 120 }),
      amount_paid: n({ nullable: true }),
      // Control unit invoice number from the company's KRA ETR / eTIMS device, typed in by an admin. Never generated here.
      etr_cu_number: t({ max: 80 }),
      reminder_sent_at: ts(),
      void_reason: t({ max: 300 }),
      created_at: ts(),
    },
    defaults: () => ({ amount: 0, currency: 'USD', billing_type: 'one_time', issue_date: todayDate(), status: 'unpaid', created_at: nowIso() }),
    read: ownClient,
    beforeUpdate: (_ctx, patch, existing, db) => invoicePaymentRules(patch, existing, db),
  }),

  invoice_items: base({
    collection: 'invoice_items',
    columns: {
      invoice_id: id({ required: true, nullable: false }),
      category: t({ required: true, nullable: false, max: 120 }),
      label: t({ max: 500 }),
      quantity: n({ nullable: true }),
      unit_price: n({ nullable: true }),
      amount: n(),
      position: { type: 'int' },
      created_at: ts(),
    },
    defaults: () => ({ amount: 0, position: 0, created_at: nowIso() }),
    read: async (ctx, db) => {
      if (isAdmin(ctx)) return {}
      const ids = await idsVisible(db, 'invoices', await ownClient(ctx))
      return ids.length ? { invoice_id: { $in: ids } } : NONE
    },
  }),

  quotes: base({
    collection: 'quotes',
    columns: {
      client_id: id(),
      prospect_name: t({ max: 200 }),
      prospect_company: t({ max: 200 }),
      prospect_email: t({ max: 200 }),
      prospect_phone: t({ max: 60 }),
      quote_number: t({ max: 60 }),
      status: t({ enum: ['draft', 'sent', 'accepted', 'declined', 'expired'], nullable: false }),
      discount_type: t({ enum: ['percent', 'fixed'] }),
      discount_value: n(),
      currency: t({ max: 8, nullable: false }),
      issue_date: d({ nullable: false }),
      valid_until: d(),
      notes: t({ max: 5000 }),
      // Flexible quoting: any kind of work, product or third-party item.
      title: t({ max: 200 }),
      kind: t({ enum: [...QUOTE_KINDS] }),
      intro: t({ max: 5000 }),
      payment_terms: t({ max: 1000 }),
      deposit_percent: n(),
      delivery_time: t({ max: 200 }),
      created_at: ts(),
    },
    defaults: () => ({ status: 'draft', discount_value: 0, currency: 'USD', issue_date: todayDate(), created_at: nowIso() }),
    // Clients only ever see quotes that have been sent (never drafts).
    read: async (ctx) => (isAdmin(ctx) ? {} : ctx?.clientId ? { client_id: ctx.clientId, status: { $ne: 'draft' } } : NONE),
  }),

  quote_items: base({
    collection: 'quote_items',
    columns: {
      quote_id: id({ required: true, nullable: false }),
      category: t({ required: true, nullable: false, max: 120 }),
      label: t({ max: 500 }),
      quantity: n({ nullable: true }),
      unit_price: n({ nullable: true }),
      amount: n(),
      // Unit (hour, month, licence…), one-off or recurring, optional extra, or a section heading.
      unit: t({ max: 40 }),
      billing: t({ enum: ['once', 'month', 'year'] }),
      optional: b(),
      kind: t({ enum: ['item', 'section'] }),
      position: { type: 'int' },
      created_at: ts(),
    },
    defaults: () => ({ amount: 0, position: 0, created_at: nowIso() }),
    read: async (ctx, db) => {
      if (isAdmin(ctx)) return {}
      if (!ctx?.clientId) return NONE
      const ids = await idsVisible(db, 'quotes', { client_id: ctx.clientId, status: { $ne: 'draft' } })
      return ids.length ? { quote_id: { $in: ids } } : NONE
    },
  }),

  // Portal accounts. Stored in "users"; passwords and 2FA secrets never leave the server.
  profiles: base({
    collection: 'users',
    columns: {
      email: t(),
      full_name: t({ max: 200 }),
      role: t({ enum: ['admin', 'client'], nullable: false }),
      superadmin: b(),
      client_id: id(),
      disabled: b(),
      created_at: ts(),
    },
    read: async (ctx) => (isAdmin(ctx) ? {} : ctx ? { _id: ctx.user._id } : NONE),
    output: (doc) => ({
      id: doc._id,
      email: doc.email,
      full_name: doc.full_name ?? null,
      role: doc.role,
      superadmin: Boolean(doc.superadmin),
      permissions: doc.role === 'admin' && !doc.superadmin ? normalizePermissions(doc.permissions) : null,
      client_id: doc.client_id ?? null,
      email_verified: Boolean(doc.emailVerified),
      two_factor: (Array.isArray(doc.mfa) && doc.mfa.some((f: { status: string }) => f.status === 'verified')) || Boolean(doc.mfa_email),
      two_factor_app: Array.isArray(doc.mfa) && doc.mfa.some((f: { status: string }) => f.status === 'verified'),
      two_factor_email: Boolean(doc.mfa_email),
      recovery_left: Array.isArray(doc.recovery) ? doc.recovery.length : 0,
      disabled: Boolean(doc.disabled),
      last_sign_in_at: doc.last_sign_in_at ?? null,
      created_at: doc.created_at,
    }),
    insertAllowedFor: () => false,
    beforeUpdate: async (ctx, patch, existing, db) => {
      const allowed: Row = {}
      for (const k of ['full_name', 'role', 'client_id', 'superadmin', 'disabled']) if (k in patch) allowed[k] = patch[k]
      if ('disabled' in allowed) {
        if (!ctx?.isSuperadmin) throw new HttpError(403, 'Only a super admin can turn a login off or on.', '42501')
        if (existing._id === ctx.user._id) throw new HttpError(400, 'You cannot turn off your own login.')
        // Turning a login off signs it out everywhere at once.
        if (allowed.disabled) await db.collection('sessions').deleteMany({ userId: existing._id })
      }
      const touchesPower = 'role' in allowed || 'superadmin' in allowed
      if (existing.superadmin && !ctx?.isSuperadmin) throw new HttpError(403, 'Only a super admin can change a super admin account.', '42501')
      if (touchesPower && !ctx?.isSuperadmin && (allowed.role === 'admin' || existing.role === 'admin' || allowed.superadmin))
        throw new HttpError(403, 'Only a super admin can grant or remove administrator access.', '42501')
      if (existing._id === ctx?.user._id && (allowed.role === 'client' || allowed.superadmin === false))
        throw new HttpError(400, 'You cannot remove your own administrator access.')
      if (allowed.role === 'client') allowed.superadmin = false
      if (allowed.superadmin) allowed.role = 'admin'
      if (allowed.role === 'admin' || allowed.superadmin) allowed.client_id = null
      return allowed
    },
    beforeDelete: () => {
      throw new HttpError(403, 'Accounts cannot be deleted here.')
    },
  }),

  leads: base({
    collection: 'leads',
    columns: {
      created_at: ts(),
      name: t({ required: true, nullable: false, max: 120 }),
      company: t({ max: 160 }),
      email: t({ required: true, nullable: false, max: 200 }),
      phone: t({ max: 40 }),
      topic: t({ max: 80 }),
      message: t({ required: true, nullable: false, max: 5000 }),
      source_page: t({ max: 300 }),
      status: t({ enum: ['new', 'contacted', 'qualified', 'won', 'lost', 'spam'], nullable: false }),
      notes: t({ max: 5000 }),
      // Structured fields for website requests (for example the domain asked for).
      details: { type: 'json', nullable: true },
    },
    defaults: () => ({ status: 'new', created_at: nowIso() }),
    read: async (ctx) => (isAdmin(ctx) ? {} : NONE),
  }),

  audit_log: base({
    collection: 'audit_log',
    columns: {
      occurred_at: ts(),
      actor_id: id(),
      actor_email: t(),
      table_name: t(),
      record_id: t(),
      action: t(),
      old_data: { type: 'json', nullable: true },
      new_data: { type: 'json', nullable: true },
    },
    read: async (ctx) => (isAdmin(ctx) ? {} : NONE),
    canWrite: () => false,
  }),

  case_studies: base({
    collection: 'case_studies',
    columns: {
      slug: t({ required: true, nullable: false, max: 120 }),
      name: t({ required: true, nullable: false, max: 160 }),
      client_name: t({ required: true, nullable: false, max: 160 }),
      category: t({ max: 60 }),
      summary: t({ max: 600 }),
      challenge: t({ max: 3000 }),
      solution: t({ max: 3000 }),
      stack: { type: 'text[]' },
      outcomes: { type: 'text[]' },
      url: t({ max: 500 }),
      published: b(),
      client_approved: b(),
      published_at: ts(),
      sort_order: { type: 'int' },
      created_at: ts(),
      updated_at: ts(),
    },
    defaults: () => ({ stack: [], outcomes: [], published: false, client_approved: false, sort_order: 100, created_at: nowIso(), updated_at: nowIso() }),
    read: async (ctx) => (isAdmin(ctx) ? {} : { published: true }),
    beforeInsert: (_ctx, row) => caseStudyRules(row, {}),
    beforeUpdate: (_ctx, patch, existing) => caseStudyRules(patch, existing),
  }),

  tickets: base({
    collection: 'tickets',
    columns: {
      client_id: id({ required: true, nullable: false }),
      created_by: id(),
      subject: t({ required: true, nullable: false, max: 200 }),
      category: t({ enum: ['technical', 'billing', 'hosting', 'security', 'project', 'other'], nullable: false }),
      priority: t({ enum: ['low', 'normal', 'high', 'urgent'], nullable: false }),
      status: t({ enum: ['open', 'in_progress', 'waiting_client', 'resolved', 'closed'], nullable: false }),
      created_at: ts(),
      updated_at: ts(),
      last_message_at: ts(),
    },
    defaults: () => ({ category: 'technical', priority: 'normal', status: 'open', created_at: nowIso(), updated_at: nowIso(), last_message_at: nowIso() }),
    read: ownClient,
    insertAllowedFor: (ctx) => Boolean(ctx),
    beforeInsert: (ctx, row) => {
      if (isAdmin(ctx)) return row
      if (!ctx?.clientId || row.client_id !== ctx.clientId) throw new HttpError(403, 'Not authorized', '42501')
      return { ...row, created_by: ctx.user._id, status: 'open' }
    },
    beforeUpdate: (_ctx, patch) => ({ ...patch, updated_at: nowIso() }),
  }),

  ticket_messages: base({
    collection: 'ticket_messages',
    columns: {
      ticket_id: id({ required: true, nullable: false }),
      author_id: id(),
      author_role: t({ enum: ['client', 'admin'], nullable: false, required: true }),
      body: t({ required: true, nullable: false, max: 10000 }),
      internal: b(),
      created_at: ts(),
    },
    defaults: () => ({ internal: false, created_at: nowIso() }),
    read: async (ctx, db) => {
      if (isAdmin(ctx)) return {}
      const ids = await idsVisible(db, 'tickets', await ownClient(ctx))
      return ids.length ? { ticket_id: { $in: ids }, internal: { $ne: true } } : NONE
    },
    insertAllowedFor: (ctx) => Boolean(ctx),
    canWrite: () => false, // no edits or deletes of messages
    beforeInsert: async (ctx, row, db) => {
      if (!ctx) throw new HttpError(401, 'Please sign in again.')
      if (isAdmin(ctx)) return { ...row, author_role: 'admin', author_id: ctx.user._id }
      const ticket = await db.collection('tickets').findOne({ _id: row.ticket_id as never })
      if (!ticket || ticket.client_id !== ctx.clientId || ticket.status === 'closed') throw new HttpError(403, 'Not authorized', '42501')
      return { ...row, author_role: 'client', author_id: ctx.user._id, internal: false }
    },
    // Same behaviour as the old database trigger: keep ticket status in step.
    afterInsert: async (_ctx, row, db) => {
      const ticket = await db.collection('tickets').findOne({ _id: row.ticket_id as never })
      if (!ticket) return
      let status = ticket.status
      if (!row.internal) {
        if (row.author_role === 'client' && ['waiting_client', 'resolved'].includes(status)) status = 'open'
        if (row.author_role === 'admin' && ['open', 'in_progress'].includes(status)) status = 'waiting_client'
      }
      await db.collection('tickets').updateOne({ _id: ticket._id }, { $set: { status, last_message_at: row.created_at, updated_at: nowIso() } })
    },
  }),

  team_members: base({
    collection: 'team_members',
    columns: {
      name: t({ required: true, nullable: false, max: 120 }),
      title: t({ required: true, nullable: false, max: 120 }),
      bio: t({ max: 1200 }),
      photo_url: t({ max: 1000 }),
      linkedin_url: t({ max: 500 }),
      email: t({ max: 200 }),
      // Extra profile links: [{ type: 'website' | 'x' | 'facebook' | …, url: 'https://…' }]
      links: { type: 'json', nullable: true },
      sort_order: { type: 'int' },
      published: b(),
      created_at: ts(),
      updated_at: ts(),
    },
    defaults: () => ({ sort_order: 100, published: false, created_at: nowIso(), updated_at: nowIso() }),
    read: async (ctx) => (isAdmin(ctx) ? {} : { published: true }),
    beforeInsert: (_ctx, row) => teamLinks(httpsOnly(row, 'linkedin_url')),
    beforeUpdate: (_ctx, patch) => ({ ...teamLinks(httpsOnly(patch, 'linkedin_url')), updated_at: nowIso() }),
  }),

  site_media: base({
    collection: 'site_media',
    key: 'slot',
    columns: {
      image_url: t({ required: true, nullable: false, max: 1000 }),
      alt: t({ max: 160 }),
      updated_at: ts(),
    },
    defaults: () => ({ alt: '', updated_at: nowIso() }),
    read: async () => ({}),
    beforeInsert: (_ctx, row) => ({ ...row, updated_at: nowIso() }),
    beforeUpdate: (_ctx, patch) => ({ ...patch, updated_at: nowIso() }),
  }),

  // Services shown on the public website. Built-in services come from
  // src/content/services.ts; a row here overrides one (same slug) or adds a new one.
  services: base({
    collection: 'services',
    key: 'slug',
    columns: {
      name: t({ required: true, nullable: false, max: 120 }),
      short: t({ max: 300 }),
      nav_description: t({ max: 120 }),
      icon: t({ max: 40 }),
      href: t({ max: 200 }),
      headline: t({ max: 200 }),
      intro: t({ max: 1200 }),
      problem_points: { type: 'text[]' },
      deliverables: { type: 'text[]' },
      audience: { type: 'text[]' },
      availability: t({ enum: ['available', 'limited', 'paused'], nullable: false }),
      published: b(),
      sort_order: { type: 'int' },
      updated_at: ts(),
    },
    defaults: () => ({ availability: 'available', published: true, sort_order: 100, updated_at: nowIso() }),
    read: async (ctx) => (isAdmin(ctx) ? {} : NONE),
    beforeInsert: (_ctx, row) => serviceRules(row),
    beforeUpdate: (_ctx, patch) => ({ ...serviceRules(patch), updated_at: nowIso() }),
  }),

  settings: base({
    collection: 'settings',
    key: 'key',
    columns: {
      data: { type: 'json', nullable: false, required: true },
      updated_at: ts(),
    },
    defaults: () => ({ updated_at: nowIso() }),
    // Billing settings hold the payment instructions printed on invoices, so signed-in clients may read them.
    read: async (ctx) => (isAdmin(ctx) ? {} : ctx ? { _id: 'billing' } : NONE),
    beforeInsert: (ctx, row) => settingsRules(row, ctx),
    beforeUpdate: (ctx, patch, existing) => settingsRules({ ...patch, key: existing._id }, ctx),
  }),

  hardware_items: base({
    collection: 'hardware_items',
    columns: {
      name: t({ required: true, nullable: false, max: 160 }),
      category: t({ enum: HARDWARE_CATEGORIES, nullable: false }),
      brand: t({ max: 80 }),
      model: t({ max: 120 }),
      description: t({ max: 1200 }),
      image_url: t({ max: 1000 }),
      price: n({ nullable: true }),
      currency: t({ max: 3 }),
      show_price: b(),
      availability: t({ enum: ['in_stock', 'on_order', 'discontinued'], nullable: false }),
      lead_time: t({ max: 80 }),
      published: b(),
      sort_order: { type: 'int' },
      created_at: ts(),
      updated_at: ts(),
    },
    defaults: () => ({ category: 'other', availability: 'on_order', show_price: false, published: false, sort_order: 100, currency: 'USD', created_at: nowIso(), updated_at: nowIso() }),
    read: async (ctx) => (isAdmin(ctx) ? {} : NONE),
    beforeInsert: (_ctx, row) => httpsOnly(row, 'image_url'),
    beforeUpdate: (_ctx, patch) => ({ ...httpsOnly(patch, 'image_url'), updated_at: nowIso() }),
  }),

  sourcing_requests: base({
    collection: 'sourcing_requests',
    columns: {
      name: t({ required: true, nullable: false, max: 160 }),
      email: t({ required: true, nullable: false, max: 200 }),
      phone: t({ max: 40 }),
      company: t({ max: 200 }),
      client_id: id(),
      items: t({ required: true, nullable: false, max: 3000 }),
      category: t({ enum: HARDWARE_CATEGORIES, nullable: true }),
      quantity: { type: 'int', nullable: true },
      budget: t({ max: 120 }),
      needed_by: d(),
      delivery_location: t({ max: 200 }),
      status: t({ enum: ['new', 'sourcing', 'quoted', 'ordered', 'delivered', 'closed', 'cancelled'], nullable: false }),
      supplier: t({ max: 200 }),
      supplier_cost: n({ nullable: true }),
      quoted_price: n({ nullable: true }),
      currency: t({ max: 3 }),
      internal_notes: t({ max: 3000 }),
      source: t({ enum: ['website', 'admin'], nullable: false }),
      created_at: ts(),
      updated_at: ts(),
    },
    defaults: () => ({ status: 'new', source: 'admin', currency: 'USD', created_at: nowIso(), updated_at: nowIso() }),
    read: async (ctx) => (isAdmin(ctx) ? {} : NONE),
    beforeUpdate: (_ctx, patch) => ({ ...patch, updated_at: nowIso() }),
  }),

  // Uptime checks and server heartbeats (see src/server/monitor.ts).
  monitors: base({
    collection: 'monitors',
    columns: {
      name: t({ required: true, nullable: false, max: 120 }),
      service: t({ max: 60 }),
      type: t({ enum: ['http', 'tcp', 'heartbeat'], nullable: false }),
      target: t({ max: 500 }),
      expected_status: { type: 'int', nullable: true },
      keyword: t({ max: 120 }),
      timeout_ms: { type: 'int', nullable: true },
      heartbeat_interval_s: { type: 'int', nullable: true },
      public: b(),
      public_name: t({ max: 120 }),
      enabled: b(),
      created_at: ts(),
      updated_at: ts(),
    },
    defaults: () => ({ type: 'http', expected_status: 200, timeout_ms: 8000, heartbeat_interval_s: 300, public: false, enabled: true, last_status: 'unknown', created_at: nowIso(), updated_at: nowIso() }),
    read: async (ctx) => (isAdmin(ctx) ? {} : NONE),
    beforeInsert: (_ctx, row) => monitorRules(row, {}),
    beforeUpdate: (_ctx, patch, existing) => ({ ...monitorRules(patch, existing), updated_at: nowIso() }),
    output: (doc) => {
      const { _id, heartbeat_token_hash, ...rest } = doc
      return { id: _id, ...rest, has_token: Boolean(heartbeat_token_hash) }
    },
  }),

  // Docker containers reported by the server agent (src/server/docker.ts).
  // The agent writes state; admins edit only the labels, links and rules below.
  containers: base({
    collection: 'containers',
    columns: {
      label: t({ max: 120 }),
      client_id: id(),
      project_id: id(),
      controllable: b(),
      auto_suspend: b(),
      auto_suspend_days: { type: 'int', nullable: true },
      auto_restart: b(),
      expected_state: t({ enum: ['running', 'stopped'] }),
      notes: t({ max: 1000 }),
      // Reported by the agent: readable, sortable and filterable, never written here (see beforeUpdate).
      name: t(),
      monitor_id: id(),
      server: t(),
      state: t(),
      health: t(),
      last_seen_at: ts(),
    },
    read: async (ctx) => (isAdmin(ctx) ? {} : NONE),
    insertAllowedFor: () => false,
    beforeUpdate: (_ctx, input, existing) => {
      const patch: Row = {}
      for (const k of ['label', 'client_id', 'project_id', 'controllable', 'auto_suspend', 'auto_suspend_days', 'auto_restart', 'expected_state', 'notes']) if (k in input) patch[k] = input[k]
      if (typeof patch.auto_suspend_days === 'number') patch.auto_suspend_days = Math.min(Math.max(patch.auto_suspend_days, 0), 365)
      const controllable = 'controllable' in patch ? patch.controllable === true : existing.controllable === true
      if ((patch.auto_suspend || patch.auto_restart) && !controllable) throw new HttpError(400, 'Automatic rules need "Allow control" to be switched on.')
      // Turning control off also turns the automatic rules off.
      if (!controllable) Object.assign(patch, { auto_suspend: false, auto_restart: false })
      return { ...patch, updated_at: nowIso() }
    },
  }),

  // Start, stop and restart requests waiting for (or answered by) the agent. Created only through /api/docker/.
  container_commands: base({
    collection: 'container_commands',
    columns: {
      container_id: id(),
      monitor_id: id(),
      name: t(),
      action: t(),
      status: t(),
      reason: t(),
      created_at: ts(),
    },
    read: async (ctx) => (isAdmin(ctx) ? {} : NONE),
    canWrite: () => false,
  }),

  // Files (PDF, Word) stored in Supabase Storage; metadata here.
  documents: base({
    collection: 'documents',
    columns: {
      client_id: id({ required: true, nullable: false }),
      title: t({ required: true, nullable: false, max: 200 }),
      category: t({ enum: ['contract', 'proposal', 'invoice', 'report', 'other'], nullable: false }),
      file_name: t({ max: 300 }),
      storage_path: t({ max: 500 }),
      mime_type: t({ max: 120 }),
      size_bytes: { type: 'int' },
      visible_to_client: b(),
      uploaded_by: id(),
      created_at: ts(),
    },
    defaults: () => ({ category: 'other', visible_to_client: true, created_at: nowIso() }),
    read: async (ctx) => (isAdmin(ctx) ? {} : ctx?.clientId ? { client_id: ctx.clientId, visible_to_client: true } : NONE),
    // Created through /api/storage/documents (which uploads the file first).
    insertAllowedFor: () => false,
  }),

  // Money in and out that is not an invoice payment: expenses, investment, other income.
  // Invoice payments are counted from the invoices themselves, never copied here.
  finance_entries: base({
    collection: 'finance_entries',
    columns: {
      kind: t({ enum: ['income', 'expense'], nullable: false }),
      entry_date: d({ required: true, nullable: false }),
      amount: n({ required: true }),
      currency: t({ max: 8, nullable: false }),
      category: t({ enum: [...new Set([...FINANCE_EXPENSE_CATEGORIES, ...FINANCE_INCOME_CATEGORIES])], nullable: false }),
      description: t({ required: true, nullable: false, max: 300 }),
      counterparty: t({ max: 200 }),
      payment_method: t({ enum: PAYMENT_METHODS }),
      reference: t({ max: 120 }),
      client_id: id(),
      notes: t({ max: 2000 }),
      created_by: id(),
      created_at: ts(),
    },
    defaults: () => ({ kind: 'expense', currency: 'USD', category: 'other', entry_date: todayDate(), created_at: nowIso() }),
    read: async (ctx) => (isAdmin(ctx) ? {} : NONE),
    beforeInsert: (ctx, row) => financeRules({ ...row, created_by: ctx?.user._id ?? null }),
    beforeUpdate: (_ctx, patch, existing) => {
      financeRules({ ...existing, ...patch })
      delete patch.created_by
      return patch
    },
  }),
}

export const DOMAIN_ORDER_STATUSES = ['new', 'contacted', 'awaiting_payment', 'paid', 'registered', 'cancelled'] as const
export const LEARN_CATEGORIES = ['guide', 'integration', 'checklist', 'template', 'whitepaper'] as const
export const LEARN_LEVELS = ['beginner', 'intermediate', 'advanced'] as const

Object.assign(TABLES, {
  // Orders from the public domain cart. Created only by /api/domains/order.
  domain_orders: base({
    collection: 'domain_orders',
    columns: {
      order_number: t({ nullable: false, max: 40 }),
      status: t({ enum: DOMAIN_ORDER_STATUSES, nullable: false }),
      customer: { type: 'json', nullable: true },
      registrant: { type: 'json', nullable: true },
      items: { type: 'json', nullable: true },
      order_addons: { type: 'json', nullable: true },
      currency: t({ max: 8 }),
      upfront: n(),
      monthly: n(),
      has_unpriced: b(),
      payment_preference: t({ max: 20 }),
      customer_note: t({ max: 2000 }),
      admin_notes: t({ max: 5000 }),
      client_id: id(),
      invoice_id: id(),
      history: { type: 'json', nullable: true },
      created_at: ts(),
      updated_at: ts(),
    },
    read: async (ctx) => (isAdmin(ctx) ? {} : NONE),
    insertAllowedFor: () => false,
    beforeInsert: () => {
      throw new HttpError(403, 'Domain orders come from the website cart only.')
    },
    beforeUpdate: (ctx, patch, existing) => {
      // Order number, customer and prices are what the customer agreed to; keep them.
      for (const k of ['order_number', 'customer', 'currency', 'upfront', 'monthly', 'has_unpriced', 'created_at']) delete patch[k]
      const history = Array.isArray(existing.history) ? [...(existing.history as Row[])] : []
      const by = ctx?.user.email ?? 'Admin'
      if (patch.status && patch.status !== existing.status) history.push({ at: nowIso(), by, text: `Status changed to ${String(patch.status).replace('_', ' ')}` })
      if (patch.invoice_id && patch.invoice_id !== existing.invoice_id) history.push({ at: nowIso(), by, text: 'Invoice created' })
      if (patch.client_id && patch.client_id !== existing.client_id) history.push({ at: nowIso(), by, text: 'Linked to a client' })
      if (Array.isArray(patch.history)) history.push(...(patch.history as Row[]).slice(-1).map((h) => ({ at: nowIso(), by, text: String(h?.text ?? '').slice(0, 300) })))
      return { ...patch, history: history.slice(-100), updated_at: nowIso() }
    },
  }),

  // Learning Hub: guides, integration notes, checklists and templates.
  // Built-in guides live in src/content/learn.ts; a row with the same slug replaces or hides one.
  learn_resources: base({
    collection: 'learn_resources',
    columns: {
      slug: t({ required: true, nullable: false, max: 120 }),
      title: t({ required: true, nullable: false, max: 200 }),
      category: t({ enum: LEARN_CATEGORIES, nullable: false }),
      level: t({ enum: LEARN_LEVELS, nullable: false }),
      summary: t({ max: 600 }),
      body: t({ max: 120000 }),
      file_url: t({ max: 1000 }),
      file_name: t({ max: 200 }),
      external_url: t({ max: 1000 }),
      tags: { type: 'text[]' },
      read_minutes: { type: 'int' },
      author: t({ max: 120 }),
      published: b(),
      featured: b(),
      downloads: { type: 'int' },
      created_at: ts(),
      updated_at: ts(),
    },
    defaults: () => ({ category: 'guide', level: 'beginner', published: false, featured: false, downloads: 0, tags: [], created_at: nowIso(), updated_at: nowIso() }),
    read: async (ctx) => (isAdmin(ctx) ? {} : { published: true }),
    beforeInsert: async (_ctx, row, db) => learnRules(row, {}, db),
    beforeUpdate: async (_ctx, patch, existing, db) => learnRules(patch, existing, db),
  }),
  // Download counts per Learning Hub slug, written by /api/learn/download.
  learn_stats: base({
    collection: 'learn_stats',
    key: 'slug',
    columns: { downloads: { type: 'int' }, last_at: ts() },
    read: async (ctx) => (isAdmin(ctx) ? {} : NONE),
    canWrite: () => false,
  }),
} satisfies Record<string, TableDef>)

async function learnRules(patch: Row, existing: Row, db: Db) {
  const merged = { ...existing, ...patch }
  const slug = String(merged.slug ?? '')
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new HttpError(400, 'The web address slug may use lowercase letters, numbers and dashes only.')
  if (patch.slug !== undefined && patch.slug !== existing.slug) {
    const clash = await db.collection('learn_resources').findOne({ slug, _id: { $ne: existing._id ?? null } } as never)
    if (clash) throw new HttpError(409, 'Another resource already uses this web address.')
  }
  httpsOnly(patch, 'file_url')
  httpsOnly(patch, 'external_url')
  if (typeof patch.read_minutes === 'number') patch.read_minutes = Math.min(Math.max(patch.read_minutes, 1), 240)
  delete patch.downloads
  return { ...patch, updated_at: nowIso() }
}

function financeRules(row: Row) {
  const amount = Number(row.amount)
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12) throw new HttpError(400, 'Enter an amount greater than zero.')
  const cats = (row.kind === 'income' ? FINANCE_INCOME_CATEGORIES : FINANCE_EXPENSE_CATEGORIES) as readonly string[]
  if (!cats.includes(String(row.category))) throw new HttpError(400, 'Choose a category for this kind of entry.')
  if (typeof row.currency === 'string') row.currency = row.currency.toUpperCase()
  return row
}

function serviceRules(row: Row) {
  if (typeof row.href === "string" && row.href && !/^\/[a-z0-9\-/#]*$/i.test(row.href)) throw new HttpError(400, "The page link must be a site path such as /soc-labs/")
  return row
}

/** Price catalogues (hosting, domains, price list) belong to Pricing & Quotes; company settings to Settings. */
const SETTINGS_KEY_SECTIONS: Record<string, readonly string[]> = { site: ['settings'], billing: ['settings'], hosting: ['quotes', 'settings'], domains: ['quotes', 'settings'], pricebook: ['quotes', 'settings'] }

function settingsRules(row: Row, ctx?: AuthContext | null) {
  const key = String(row.key ?? "")
  if (!(SETTINGS_KEYS as readonly string[]).includes(key)) throw new HttpError(400, "Unknown settings section")
  if (ctx?.isAdmin) requireSection(ctx, SETTINGS_KEY_SECTIONS[key] ?? ['settings'])
  const out: Row = { ...row, updated_at: nowIso() }
  delete out.key
  if (row.data !== undefined) out.data = sanitizeSettings(key, row.data)
  return out
}

function monitorRules(patch: Row, existing: Row) {
  const merged = { ...existing, ...patch }
  const target = typeof merged.target === "string" ? merged.target.trim() : ""
  if (merged.type === "http" && !/^https?:\/\/[^\s]+$/i.test(target)) throw new HttpError(400, "Website checks need a full address starting with https://")
  if (merged.type === "tcp" && !/^[a-z0-9.-]+:\d{1,5}$/i.test(target)) throw new HttpError(400, "Port checks need host:port, for example mail.example.com:587")
  if (typeof patch.timeout_ms === "number") patch.timeout_ms = Math.min(Math.max(patch.timeout_ms, 1000), 20000)
  if (typeof patch.heartbeat_interval_s === "number") patch.heartbeat_interval_s = Math.min(Math.max(patch.heartbeat_interval_s, 60), 86400)
  return patch
}

/** Marking an invoice paid stamps the payment date and amount and gives it a receipt number (server side only). */
async function invoicePaymentRules(patch: Row, existing: Row, db: Db) {
  delete patch.receipt_number
  const becomesPaid = patch.status === 'paid' && existing.status !== 'paid'
  if (becomesPaid) {
    patch.paid_at = patch.paid_at || nowIso()
    if (patch.amount_paid === undefined || patch.amount_paid === null) patch.amount_paid = existing.amount ?? 0
    if (!existing.receipt_number) {
      const year = new Date(String(patch.paid_at)).getUTCFullYear()
      const counter = await db.collection<{ _id: string; seq: number }>('counters').findOneAndUpdate({ _id: `receipt-${year}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' })
      patch.receipt_number = `RCT-${year}-${String(counter?.seq ?? 1).padStart(5, '0')}`
    }
  }
  if (patch.status === 'unpaid' && existing.status === 'paid') patch.paid_at = null
  if (patch.status && patch.status !== 'void') patch.void_reason = patch.void_reason ?? null
  return patch
}

function teamLinks(row: Row) {
  if (row.links !== undefined) row.links = sanitizeSocialLinks(row.links)
  return row
}

function httpsOnly(row: Row, col: string) {
  const v = row[col]
  if (typeof v === 'string' && v && !/^https:\/\//i.test(v)) throw new HttpError(400, 'Links must start with https://')
  return row
}

function caseStudyRules(patch: Row, existing: Row) {
  const merged = { ...existing, ...patch }
  if (typeof merged.slug === 'string' && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(merged.slug)) throw new HttpError(400, 'The web address slug may use lowercase letters, numbers and dashes only.')
  if (merged.published && !merged.client_approved) throw new HttpError(400, 'Record the client’s approval before publishing.', '23514')
  if (typeof merged.url === 'string' && merged.url && !/^https?:\/\//i.test(merged.url)) throw new HttpError(400, 'Links must start with https://')
  const out: Row = { ...patch, updated_at: nowIso() }
  if (patch.published === true && !existing.published) out.published_at = nowIso()
  if (patch.published === false) out.published_at = null
  return out
}

// ---------------------------------------------------------------------------
// Value validation
// ---------------------------------------------------------------------------
export function cleanRow(def: TableDef, input: unknown, { partial }: { partial: boolean }): Row {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'Invalid data')
  const out: Row = {}
  for (const [k, raw] of Object.entries(input as Row)) {
    if (k === def.key || k === 'id') continue
    const col = def.columns[k]
    if (!col) continue // unknown fields are ignored
    out[k] = coerce(k, col, raw)
  }
  if (!partial) {
    for (const [k, col] of Object.entries(def.columns)) {
      if (col.required && (out[k] === undefined || out[k] === null || out[k] === '')) throw new HttpError(400, `${k.replace(/_/g, ' ')} is required`, '23502')
    }
  }
  return out
}

function coerce(name: string, col: Col, raw: unknown): unknown {
  if (raw === null || raw === undefined || (raw === '' && col.type !== 'text')) {
    if (col.nullable === false && col.type !== 'bool') throw new HttpError(400, `${name.replace(/_/g, ' ')} is required`, '23502')
    return null
  }
  const bad = () => new HttpError(400, `Invalid value for ${name.replace(/_/g, ' ')}`, '22P02')
  switch (col.type) {
    case 'text':
    case 'id': {
      if (typeof raw !== 'string' && typeof raw !== 'number') throw bad()
      const s = String(raw)
      if (col.max && s.length > col.max) throw new HttpError(400, `${name.replace(/_/g, ' ')} is too long`, '22001')
      if (col.enum && !col.enum.includes(s)) throw bad()
      return s
    }
    case 'number': {
      const v = typeof raw === 'number' ? raw : Number(raw)
      if (!Number.isFinite(v)) throw bad()
      return Math.round(v * 100) / 100
    }
    case 'int': {
      const v = typeof raw === 'number' ? raw : Number(raw)
      if (!Number.isFinite(v)) throw bad()
      return Math.trunc(v)
    }
    case 'bool':
      return raw === true || raw === 'true'
    case 'date': {
      const s = String(raw)
      if (!/^\d{4}-\d{2}-\d{2}/.test(s)) throw bad()
      return s.slice(0, 10)
    }
    case 'timestamp': {
      const dt = new Date(String(raw))
      if (Number.isNaN(dt.getTime())) throw bad()
      return dt.toISOString()
    }
    case 'text[]':
      if (!Array.isArray(raw)) throw bad()
      return raw.filter((x) => typeof x === 'string').map((x) => x.slice(0, 300)).slice(0, 50)
    case 'json':
      return raw
  }
}

/** Filter values must be plain values, never MongoDB operators. */
export function cleanFilterValue(v: unknown) {
  if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) return v
  throw new HttpError(400, 'Invalid filter')
}

export function toOutput(def: TableDef, doc: Row): Row {
  if (def.output) return def.output(doc)
  const { _id, ...rest } = doc
  return { [def.key]: _id, ...rest }
}
