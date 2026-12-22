import { requireAdmin, type UserDoc } from '@/server/auth'
import { audit } from '@/server/audit'
import { HttpError, assertSameOrigin, handle, json, nowIso, rateLimit, readJson } from '@/server/http'
import { getDb } from '@/server/mongo'
import { requireSection } from '@/server/access'
import { normalizePermissions } from '@/lib/adminAccess'

// Account recovery from Admin > Accounts.
//   POST reset-2fa     { id }          removes the user's authenticators, recovery codes and email codes, and signs them out
//   POST change-email  { id, email }   changes the email they sign in with
//   POST set-access    { id, permissions | null }  super admin: which admin sections another administrator can see and change
//
// Only a super admin can change another administrator's account. Nobody can
// reset their own two-step here (that is done from their own Security page).

const EMAIL_RE = /^[^@\s]{1,100}@[^@\s]{1,100}\.[^@\s]{2,}$/

export const POST = handle(async (req: Request, ctx: { params: Promise<{ action: string }> }) => {
  const { action } = await ctx.params
  assertSameOrigin(req)
  const admin = await requireAdmin()
  requireSection(admin, 'accounts')
  await rateLimit(`acct-admin:${admin.user._id}`, 30, 900)
  const body = await readJson<{ id?: unknown; email?: unknown; permissions?: unknown }>(req, 10_000)
  if (typeof body.id !== 'string') throw new HttpError(400, 'Choose an account')
  const db = await getDb()
  const users = db.collection<UserDoc>('users')
  const target = await users.findOne({ _id: body.id })
  if (!target) throw new HttpError(404, 'Account not found')
  if (target.role === 'admin' && !admin.isSuperadmin) throw new HttpError(403, 'Only a super admin can change an administrator account.', '42501')

  if (action === 'set-access') {
    if (!admin.isSuperadmin) throw new HttpError(403, 'Only a super admin can change administrator access.', '42501')
    if (target.role !== 'admin') throw new HttpError(400, 'Access applies to administrators only.')
    if (target.superadmin) throw new HttpError(400, 'Super admins always have full access.')
    // null = full access; an object = only the sections listed.
    const permissions = body.permissions === null ? null : normalizePermissions(body.permissions)
    if (body.permissions !== null && permissions === null) throw new HttpError(400, 'Invalid access settings')
    await users.updateOne({ _id: target._id }, { $set: { permissions, updated_at: nowIso() } })
    await audit(admin, 'profiles', 'UPDATE', target._id, { email: target.email, permissions: target.permissions ?? 'full' }, { email: target.email, permissions: permissions ?? 'full' })
    return json({ ok: true, permissions })
  }

  if (action === 'reset-2fa') {
    if (target._id === admin.user._id) throw new HttpError(400, 'Manage your own two-step verification from your Security page.')
    await users.updateOne({ _id: target._id }, { $set: { mfa: [], recovery: [], mfa_email: false, updated_at: nowIso() } })
    await db.collection('sessions').deleteMany({ userId: target._id })
    await audit(admin, 'profiles', 'UPDATE', target._id, { email: target.email, two_factor: true }, { email: target.email, two_factor_reset: true })
    return json({ ok: true, admin: target.role === 'admin' })
  }

  if (action === 'change-email') {
    const email = typeof body.email === 'string' ? body.email.trim() : ''
    if (!EMAIL_RE.test(email) || email.length > 200) throw new HttpError(400, 'Enter a valid email address.')
    const lower = email.toLowerCase()
    if (lower === target.emailLower) return json({ ok: true })
    if (await users.findOne({ emailLower: lower, _id: { $ne: target._id } })) throw new HttpError(409, 'Another account already uses that email.')
    await users.updateOne({ _id: target._id }, { $set: { email, emailLower: lower, emailVerified: true, updated_at: nowIso() } })
    await audit(admin, 'profiles', 'UPDATE', target._id, { email: target.email }, { email })
    return json({ ok: true })
  }

  throw new HttpError(404, 'Not found')
})
