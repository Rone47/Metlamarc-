// Read-only health check of the portal's MongoDB database.
//   npm run verify:db
import { connectMongo, loadEnv } from './_env.mjs'

const COLLECTIONS = ['users', 'clients', 'projects', 'invoices', 'invoice_items', 'quotes', 'quote_items', 'leads', 'tickets', 'ticket_messages', 'case_studies', 'team_members', 'site_media', 'documents', 'audit_log']

let failed = false
const pass = (m) => console.log(`  ✓ ${m}`)
const warn = (m) => console.log(`  ! ${m}`)
const fail = (m) => {
  failed = true
  console.log(`  ✗ ${m}`)
}

try {
  const env = loadEnv()
  const { client, db } = await connectMongo(env)
  pass(`Connected to MongoDB database "${db.databaseName}"`)

  console.log('\nCollections:')
  for (const name of COLLECTIONS) pass(`${name.padEnd(16)} ${await db.collection(name).countDocuments()}`)

  console.log('\nAccounts:')
  const users = db.collection('users')
  const admins = await users.find({ role: 'admin' }).toArray()
  const supers = admins.filter((u) => u.superadmin)
  if (!admins.length) fail('No administrator accounts yet')
  else pass(`${admins.length} administrator(s), ${supers.length} super admin(s)`)
  if (!supers.length) warn('No super admin yet: npm run admin:user -- make-superadmin <email>')
  const noPw = await users.countDocuments({ $or: [{ passwordHash: null }, { passwordHash: { $exists: false } }] })
  if (noPw) warn(`${noPw} account(s) without a password (cannot sign in until one is set)`)
  const adminsNo2fa = admins.filter((u) => !(u.mfa || []).some((f) => f.status === 'verified')).length
  if (adminsNo2fa) warn(`${adminsNo2fa} administrator(s) have not set up two-step verification yet (asked at next sign in)`)

  console.log('\nIntegrity:')
  const clientIds = new Set((await db.collection('clients').find({}, { projection: { _id: 1 } }).toArray()).map((c) => c._id))
  for (const coll of ['projects', 'invoices', 'tickets']) {
    const orphans = await db.collection(coll).countDocuments({ client_id: { $nin: [...clientIds] } })
    orphans ? fail(`${coll}: ${orphans} record(s) point to a missing client`) : pass(`${coll}: all linked to existing clients`)
  }
  const idx = (await users.indexes()).some((i) => i.key?.emailLower === 1 && i.unique)
  idx ? pass('users: unique email index present') : fail('users: unique email index missing (start the app once, or re-run the migration)')

  await client.close()
  console.log(failed ? '\n✗ Some checks failed.' : '\n✓ All checks passed.')
  process.exit(failed ? 1 : 0)
} catch (err) {
  console.error(`✗ ${err.message}`)
  process.exit(1)
}
