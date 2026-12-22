// Copies the portal's data from the Supabase Postgres database into MongoDB.
//
//   npm run migrate:mongo -- --dry-run     show what would be copied
//   npm run migrate:mongo                  copy (adds missing records only)
//
// SAFE BY DESIGN
// - Postgres is opened READ ONLY. Nothing in Supabase is changed or deleted.
// - MongoDB records are only ADDED. A record that already exists in MongoDB
//   (same id) is left untouched, so re-running never overwrites changes made
//   since the first run. Use --overwrite only if you deliberately want to
//   replace MongoDB records with the Supabase copies.
// - Passwords: Supabase stores bcrypt hashes; they are copied as-is, so users
//   keep their current passwords. Plain passwords are never seen.
//
// Needs in .env.local: SUPABASE_DB_URL (Supabase > Connect > Session pooler
// connection string, with your database password) and MONGODB_URI.
import pg from 'pg'
import { connectMongo, loadEnv } from './_env.mjs'

const args = new Set(process.argv.slice(2))
const DRY = args.has('--dry-run')
const OVERWRITE = args.has('--overwrite')
const env = loadEnv()

if (!env.SUPABASE_DB_URL) {
  console.error('✗ SUPABASE_DB_URL is missing from .env.local (Supabase > Connect > Session pooler URI).')
  process.exit(1)
}

// Return values the way the portal used to receive them.
pg.types.setTypeParser(1082, (v) => v) // date -> 'YYYY-MM-DD'
pg.types.setTypeParser(1184, (v) => new Date(v).toISOString()) // timestamptz -> ISO
pg.types.setTypeParser(1114, (v) => new Date(`${v}Z`).toISOString()) // timestamp
pg.types.setTypeParser(1700, (v) => Number(v)) // numeric -> number
pg.types.setTypeParser(20, (v) => Number(v)) // bigint -> number

const TABLES = [
  'clients',
  'projects',
  'invoices',
  'invoice_items',
  'quotes',
  'quote_items',
  'leads',
  'case_studies',
  'tickets',
  'ticket_messages',
  'team_members',
  'site_media',
  'audit_log',
]

const pgClient = new pg.Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } })

async function tableExists(name) {
  const { rows } = await pgClient.query('select to_regclass($1) as t', [`public.${name}`])
  return Boolean(rows[0].t)
}

function toDoc(table, row) {
  const key = table === 'site_media' ? 'slot' : 'id'
  const { [key]: id, ...rest } = row
  return { _id: String(id), ...rest }
}

async function readUsers() {
  const hasMfa = (await pgClient.query("select to_regclass('auth.mfa_factors') as t")).rows[0].t
  const { rows } = await pgClient.query(`
    select u.id, u.email, u.encrypted_password, u.email_confirmed_at, u.created_at, u.last_sign_in_at,
           u.banned_until, u.raw_user_meta_data, p.full_name, p.role, p.client_id
    from auth.users u
    left join public.profiles p on p.id = u.id
    where u.email is not null and u.deleted_at is null`)
  const factors = hasMfa
    ? (await pgClient.query(`select id, user_id, friendly_name, status, secret, created_at
                               from auth.mfa_factors where factor_type = 'totp' and secret is not null`)).rows
    : []
  return rows.map((u) => ({
    _id: String(u.id),
    email: u.email,
    emailLower: u.email.toLowerCase(),
    passwordHash: u.encrypted_password && u.encrypted_password.startsWith('$2') ? u.encrypted_password : null,
    emailVerified: Boolean(u.email_confirmed_at),
    full_name: u.full_name ?? u.raw_user_meta_data?.full_name ?? null,
    role: u.role === 'admin' ? 'admin' : 'client',
    superadmin: false,
    client_id: u.client_id ? String(u.client_id) : null,
    disabled: Boolean(u.banned_until && new Date(u.banned_until) > new Date()),
    mfa: factors
      .filter((f) => String(f.user_id) === String(u.id) && f.status === 'verified')
      .map((f) => ({ id: String(f.id), friendly_name: f.friendly_name, secret: f.secret, status: 'verified', created_at: f.created_at })),
    created_at: u.created_at,
    last_sign_in_at: u.last_sign_in_at,
    migrated_from: 'supabase',
  }))
}

async function copy(db, collection, docs) {
  if (!docs.length) return { source: 0, added: 0, kept: 0 }
  const coll = db.collection(collection)
  const existing = new Set((await coll.find({ _id: { $in: docs.map((d) => d._id) } }, { projection: { _id: 1 } }).toArray()).map((d) => d._id))
  const toAdd = OVERWRITE ? docs : docs.filter((d) => !existing.has(d._id))
  if (!DRY && toAdd.length) {
    await coll.bulkWrite(
      toAdd.map((d) => (OVERWRITE ? { replaceOne: { filter: { _id: d._id }, replacement: d, upsert: true } } : { insertOne: { document: d } })),
      { ordered: false },
    )
  }
  return { source: docs.length, added: toAdd.length, kept: OVERWRITE ? 0 : existing.size }
}

async function main() {
  await pgClient.connect()
  await pgClient.query('begin transaction read only')
  const { client, db } = await connectMongo(env)
  console.log(`${DRY ? 'DRY RUN: nothing will be written.\n' : ''}Supabase (read only) → MongoDB database "${db.databaseName}"${OVERWRITE ? ' [OVERWRITE]' : ''}\n`)

  const report = []
  const allUsers = await readUsers()
  // Accounts already created directly in MongoDB (same email) are kept as they are.
  const existingEmails = new Set((await db.collection('users').find({}, { projection: { emailLower: 1 } }).toArray()).map((u) => u.emailLower))
  const users = allUsers.filter((u) => !existingEmails.has(u.emailLower) || OVERWRITE)
  const skippedEmails = allUsers.length - users.length
  report.push(['users (logins)', await copy(db, 'users', users)])
  if (skippedEmails) report.push(['users (logins)', `${skippedEmails} already in MongoDB by email, kept unchanged`])
  const noPassword = users.filter((u) => !u.passwordHash).length

  for (const table of TABLES) {
    if (!(await tableExists(table))) {
      report.push([table, 'not in Supabase, skipped'])
      continue
    }
    const { rows } = await pgClient.query(`select * from public.${table}`)
    report.push([table, await copy(db, table, rows.map((r) => toDoc(table, r)))])
  }

  if (!DRY) await db.collection('users').createIndex({ emailLower: 1 }, { unique: true })
  await pgClient.query('rollback')
  await pgClient.end()
  await client.close()

  for (const [name, r] of report) {
    console.log(typeof r === 'string' ? `  ·  ${name}: ${r}` : `  ✓ ${name.padEnd(16)} ${String(r.source).padStart(5)} in Supabase   ${String(r.added).padStart(5)} ${DRY ? 'to add' : 'added'}   ${String(r.kept).padStart(5)} already in MongoDB`)
  }
  if (noPassword) console.log(`\n  ! ${noPassword} login(s) have no password hash (for example invited users). Set one with: npm run admin:user -- set-password <email>`)
  console.log(DRY ? '\nRun again without --dry-run to copy.' : '\nDone. Supabase was not modified. Next: npm run admin:user -- make-superadmin <your email>')
}

main().catch(async (err) => {
  console.error('\n✗ Migration stopped:', err.message)
  try {
    await pgClient.end()
  } catch {
    /* ignore */
  }
  process.exit(1)
})
