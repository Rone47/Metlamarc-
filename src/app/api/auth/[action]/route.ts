import crypto from 'node:crypto'
import QRCode from 'qrcode'
import {
  checkPasswordStrength,
  checkTotp,
  createSession,
  destroyOtherSessions,
  destroySession,
  getAuth,
  hasSecondStep,
  hashPassword,
  hashToken,
  newId,
  newRecoveryCodes,
  newTotpSecret,
  newToken,
  normalizeRecovery,
  requireAuth,
  sessionPayload,
  setSessionAal,
  totpFor,
  verifiedFactors,
  verifyPassword,
  type MfaFactor,
  type UserDoc,
} from '@/server/auth'
import { emailConfigured, sendEmail } from '@/server/email'
import { HttpError, assertSameOrigin, clientIp, handle, json, nowIso, rateLimit, readJson, siteUrl } from '@/server/http'
import { getDb } from '@/server/mongo'

// Portal authentication (accounts live in MongoDB).

type TokenDoc = { _id: string; userId: string; type: 'reset' | 'verify' | 'email_otp'; expiresAt: Date; codeHash?: string; attempts?: number }

const EMAIL_RE = /^[^@\s]{1,100}@[^@\s]{1,100}\.[^@\s]{2,}$/
const normEmail = (v: unknown) => {
  if (typeof v !== 'string' || !EMAIL_RE.test(v.trim()) || v.length > 200) throw new HttpError(400, 'Enter a valid email address.')
  return v.trim()
}
const factorView = (f: MfaFactor) => ({ id: f.id, friendly_name: f.friendly_name, factor_type: 'totp', status: f.status, created_at: f.created_at })

async function users() {
  return (await getDb()).collection<UserDoc>('users')
}

async function issueToken(userId: string, type: TokenDoc['type'], hours: number) {
  const db = await getDb()
  const token = newToken()
  await db.collection<TokenDoc>('auth_tokens').deleteMany({ userId, type })
  await db.collection<TokenDoc>('auth_tokens').insertOne({ _id: hashToken(token), userId, type, expiresAt: new Date(Date.now() + hours * 3600_000) })
  return token
}

async function consumeToken(token: unknown, type: TokenDoc['type']) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) throw new HttpError(400, 'This link is invalid or has expired.', 'invalid_token')
  const db = await getDb()
  const doc = await db.collection<TokenDoc>('auth_tokens').findOneAndDelete({ _id: hashToken(token), type, expiresAt: { $gt: new Date() } })
  if (!doc) throw new HttpError(400, 'This link is invalid or has expired. Request a new one.', 'invalid_token')
  return doc
}

/** Links a confirmed client account to the company whose contact email matches. */
async function autoLinkClient(user: UserDoc) {
  if (user.role !== 'client' || user.client_id) return
  const db = await getDb()
  const escaped = user.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const client = await db.collection('clients').findOne({ contact_email: { $regex: `^${escaped}$`, $options: 'i' } })
  if (client) await db.collection<UserDoc>('users').updateOne({ _id: user._id }, { $set: { client_id: String(client._id) } })
}

const actions: Record<string, (req: Request) => Promise<Response>> = {
  async session() {
    const ctx = await getAuth()
    return json({ session: ctx ? sessionPayload(ctx) : null })
  },

  async signin(req) {
    const body = await readJson(req)
    const email = normEmail(body.email)
    const password = typeof body.password === 'string' ? body.password : ''
    await rateLimit(`signin-ip:${clientIp(req)}`, 30, 900)
    await rateLimit(`signin-email:${email.toLowerCase()}`, 10, 900)
    const coll = await users()
    const user = await coll.findOne({ emailLower: email.toLowerCase() })
    const ok = await verifyPassword(password, user?.passwordHash)
    if (!user || !ok || user.disabled) throw new HttpError(400, 'Invalid login credentials', 'invalid_credentials')
    await coll.updateOne({ _id: user._id }, { $set: { last_sign_in_at: nowIso() } })
    await createSession(user._id, 'aal1')
    const ctx = await getAuth()
    return json({ session: ctx ? sessionPayload(ctx) : null })
  },

  async signup(req) {
    const body = await readJson(req)
    await rateLimit(`signup-ip:${clientIp(req)}`, 5, 3600)
    const email = normEmail(body.email)
    const password = checkPasswordStrength(body.password)
    const fullName = typeof body.full_name === 'string' ? body.full_name.trim().slice(0, 200) : null
    const coll = await users()
    const existing = await coll.findOne({ emailLower: email.toLowerCase() })
    let emailSent = false
    // Same response whether or not the email is registered, so the form does not reveal accounts.
    if (!existing) {
      const user: UserDoc = {
        _id: newId(),
        email,
        emailLower: email.toLowerCase(),
        passwordHash: await hashPassword(password),
        emailVerified: false,
        full_name: fullName,
        role: 'client',
        superadmin: false,
        client_id: null,
        mfa: [],
        created_at: nowIso(),
      }
      await coll.insertOne(user)
      if (emailConfigured()) {
        const token = await issueToken(user._id, 'verify', 48)
        emailSent = await sendEmail(
          email,
          'Confirm your Metlamarc Group portal account',
          `Hello${fullName ? ` ${fullName}` : ''},\n\nConfirm your email address to finish setting up your client portal account:\n\n${siteUrl(req)}/api/auth/verify/?token=${token}\n\nThis link expires in 48 hours. If you did not create this account, ignore this email.\n\nMetlamarc Group`,
        ).catch(() => false)
      }
    }
    return json({ ok: true, emailSent: emailSent || (Boolean(existing) && emailConfigured()) })
  },

  async verify(req) {
    const token = new URL(req.url).searchParams.get('token')
    const base = siteUrl(req)
    try {
      const doc = await consumeToken(token, 'verify')
      const coll = await users()
      await coll.updateOne({ _id: doc.userId }, { $set: { emailVerified: true } })
      const user = await coll.findOne({ _id: doc.userId })
      if (user) await autoLinkClient(user)
      return Response.redirect(`${base}/portal/login/?verified=1`, 303)
    } catch {
      return Response.redirect(`${base}/portal/login/?verified=0`, 303)
    }
  },

  async signout() {
    await destroySession()
    return json({ ok: true })
  },

  async 'reset-request'(req) {
    const body = await readJson(req)
    const email = normEmail(body.email)
    await rateLimit(`reset-ip:${clientIp(req)}`, 10, 3600)
    await rateLimit(`reset-email:${email.toLowerCase()}`, 3, 3600)
    const configured = emailConfigured()
    if (configured) {
      const user = await (await users()).findOne({ emailLower: email.toLowerCase() })
      if (user && !user.disabled) {
        const token = await issueToken(user._id, 'reset', 1)
        await sendEmail(
          user.email,
          'Reset your Metlamarc Group portal password',
          `A password reset was requested for your Metlamarc Group portal account.\n\nChoose a new password here (the link expires in 1 hour):\n\n${siteUrl(req)}/portal/login/?reset=${token}\n\nIf you did not request this, you can ignore this email; your password will not change.\n\nMetlamarc Group`,
        ).catch((e) => console.error('[auth] reset email failed', e))
      }
    }
    return json({ ok: true, emailConfigured: configured })
  },

  async 'reset-confirm'(req) {
    const body = await readJson(req)
    const password = checkPasswordStrength(body.password)
    const doc = await consumeToken(body.token, 'reset')
    const coll = await users()
    await coll.updateOne({ _id: doc.userId }, { $set: { passwordHash: await hashPassword(password), emailVerified: true, updated_at: nowIso() } })
    await destroyOtherSessions(doc.userId, false)
    const user = await coll.findOne({ _id: doc.userId })
    if (user) await autoLinkClient(user)
    return json({ ok: true })
  },

  async 'update-password'(req) {
    const ctx = await requireAuth()
    const body = await readJson(req)
    if (hasSecondStep(ctx.user) && ctx.session.aal !== 'aal2') throw new HttpError(403, 'Verify your two-step code first.', 'mfa_required')
    const password = checkPasswordStrength(body.password)
    await (await users()).updateOne({ _id: ctx.user._id }, { $set: { passwordHash: await hashPassword(password), updated_at: nowIso() } })
    await destroyOtherSessions(ctx.user._id, true)
    return json({ ok: true })
  },

  async sessions() {
    const ctx = await requireAuth()
    const db = await getDb()
    const active = await db.collection('sessions').countDocuments({ userId: ctx.user._id, expiresAt: { $gt: new Date() } })
    return json({ active, current: { created_at: ctx.session.createdAt, aal: ctx.session.aal }, last_sign_in_at: ctx.user.last_sign_in_at ?? null })
  },

  async 'signout-others'() {
    const ctx = await requireAuth()
    await destroyOtherSessions(ctx.user._id, true)
    return json({ ok: true })
  },

  async 'mfa-factors'() {
    const ctx = await requireAuth()
    const all = (ctx.user.mfa || []).map(factorView)
    return json({
      all,
      totp: all.filter((f) => f.status === 'verified'),
      aal: sessionPayload(ctx).aal,
      recovery_left: (ctx.user.recovery || []).length,
      email_codes: { enabled: Boolean(ctx.user.mfa_email), available: emailConfigured(), to: maskEmail(ctx.user.email) },
    })
  },

  async 'mfa-enroll'(req) {
    const ctx = await requireAuth()
    const body = await readJson(req)
    if (hasSecondStep(ctx.user) && ctx.session.aal !== 'aal2') throw new HttpError(403, 'Verify your two-step code first.', 'mfa_required')
    const secret = newTotpSecret()
    const factor: MfaFactor = {
      id: newId(),
      friendly_name: typeof body.friendlyName === 'string' ? body.friendlyName.slice(0, 80) : 'Authenticator',
      secret,
      status: 'unverified',
      created_at: nowIso(),
    }
    const coll = await users()
    await coll.updateOne({ _id: ctx.user._id }, { $pull: { mfa: { status: 'unverified' } } })
    await coll.updateOne({ _id: ctx.user._id }, { $push: { mfa: factor } })
    const uri = totpFor(secret, ctx.user.email).toString()
    const qr = await QRCode.toDataURL(uri, { margin: 1, width: 360 })
    return json({ id: factor.id, type: 'totp', friendly_name: factor.friendly_name, totp: { qr_code: qr, secret, uri } })
  },

  async 'mfa-verify'(req) {
    const ctx = await requireAuth()
    const body = await readJson(req)
    await rateLimit(`mfa:${ctx.user._id}`, 10, 300)
    const factor = (ctx.user.mfa || []).find((f) => f.id === body.factorId)
    if (!factor) throw new HttpError(400, 'Authenticator not found. Start again.', 'mfa_factor_not_found')
    const step = checkTotp(factor, ctx.user.email, body.code)
    if (step === null) throw new HttpError(400, 'That code is not valid. Check the time on your phone and try the newest code.', 'mfa_verification_failed')
    await (await users()).updateOne({ _id: ctx.user._id, 'mfa.id': factor.id }, { $set: { 'mfa.$.status': 'verified', 'mfa.$.last_step': step } })
    await setSessionAal(ctx, 'aal2')
    return json({ ok: true, aal: { currentLevel: 'aal2', nextLevel: 'aal2' } })
  },

  async 'mfa-unenroll'(req) {
    const ctx = await requireAuth()
    const body = await readJson(req)
    const factor = (ctx.user.mfa || []).find((f) => f.id === body.factorId)
    if (!factor) return json({ ok: true })
    if (factor.status === 'verified') {
      if (ctx.session.aal !== 'aal2') throw new HttpError(403, 'Verify your authenticator code first.', 'mfa_required')
      if (ctx.isAdmin && verifiedFactors(ctx.user).length <= 1) throw new HttpError(400, 'Administrators must keep at least one authenticator.')
    }
    await (await users()).updateOne({ _id: ctx.user._id }, { $pull: { mfa: { id: factor.id } } })
    return json({ ok: true })
  },

  /** New set of 10 one-time recovery codes. Replaces any earlier set. Shown once. */
  async 'recovery-codes'() {
    const ctx = await requireAuth()
    if (!hasSecondStep(ctx.user)) throw new HttpError(400, 'Turn on two-step verification first.')
    if (ctx.session.aal !== 'aal2') throw new HttpError(403, 'Verify your two-step code first.', 'mfa_required')
    const codes = newRecoveryCodes()
    await (await users()).updateOne({ _id: ctx.user._id }, { $set: { recovery: codes.map((c) => hashToken(normalizeRecovery(c))), updated_at: nowIso() } })
    return json({ codes })
  },

  /** Sign in with a recovery code when the phone is lost. Each code works once. */
  async 'mfa-recover'(req) {
    const ctx = await requireAuth()
    const body = await readJson(req)
    await rateLimit(`mfa:${ctx.user._id}`, 10, 300)
    const hash = hashToken(normalizeRecovery(body.code))
    const res = await (await users()).updateOne({ _id: ctx.user._id, recovery: hash }, { $pull: { recovery: hash } })
    if (!res.modifiedCount) throw new HttpError(400, 'That recovery code is not valid or has already been used.', 'mfa_verification_failed')
    await setSessionAal(ctx, 'aal2')
    return json({ ok: true, remaining: Math.max(0, (ctx.user.recovery || []).length - 1) })
  },

  /** Email a six-digit code: to turn email codes on, or as the second step at sign in. */
  async 'email-code-send'(req) {
    const ctx = await requireAuth()
    const body = await readJson(req)
    if (!emailConfigured()) throw new HttpError(400, 'Email is not set up on the server yet, so codes cannot be emailed.')
    const enabling = body.purpose === 'enable'
    if (!enabling && !ctx.user.mfa_email) throw new HttpError(400, 'Email codes are not turned on for this account.')
    if (enabling && hasSecondStep(ctx.user) && ctx.session.aal !== 'aal2') throw new HttpError(403, 'Verify your two-step code first.', 'mfa_required')
    await rateLimit(`eotp-send:${ctx.user._id}`, 4, 600)
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
    const db = await getDb()
    await db.collection<TokenDoc>('auth_tokens').replaceOne(
      { _id: `eotp:${ctx.user._id}` },
      { userId: ctx.user._id, type: 'email_otp', codeHash: hashToken(code), attempts: 0, expiresAt: new Date(Date.now() + 10 * 60_000) },
      { upsert: true },
    )
    const sent = await sendEmail(
      ctx.user.email,
      `${code} is your Metlamarc Group sign-in code`,
      `Your Metlamarc Group portal code is:\n\n    ${code}\n\nIt expires in 10 minutes. If you did not try to sign in, change your password now; someone may know it.\n\nMetlamarc Group`,
    ).catch(() => false)
    if (!sent) throw new HttpError(502, 'The email could not be sent. Try again in a minute.')
    return json({ ok: true, to: maskEmail(ctx.user.email) })
  },

  async 'email-code-verify'(req) {
    const ctx = await requireAuth()
    const body = await readJson(req)
    await rateLimit(`mfa:${ctx.user._id}`, 10, 300)
    const db = await getDb()
    const coll = db.collection<TokenDoc>('auth_tokens')
    const doc = await coll.findOne({ _id: `eotp:${ctx.user._id}`, type: 'email_otp', expiresAt: { $gt: new Date() } })
    const code = typeof body.code === 'string' ? body.code.replace(/\s/g, '') : ''
    if (!doc || !doc.codeHash || (doc.attempts ?? 0) >= 5) {
      if (doc) await coll.deleteOne({ _id: doc._id })
      throw new HttpError(400, 'That code has expired. Send a new one.', 'mfa_verification_failed')
    }
    const a = Buffer.from(hashToken(code))
    const b = Buffer.from(doc.codeHash)
    if (!/^\d{6}$/.test(code) || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      await coll.updateOne({ _id: doc._id }, { $inc: { attempts: 1 } })
      throw new HttpError(400, 'That code is not right. Check the newest email.', 'mfa_verification_failed')
    }
    await coll.deleteOne({ _id: doc._id })
    if (body.purpose === 'enable') {
      await (await users()).updateOne({ _id: ctx.user._id }, { $set: { mfa_email: true, updated_at: nowIso() } })
    } else if (!ctx.user.mfa_email) {
      throw new HttpError(400, 'Email codes are not turned on for this account.')
    }
    await setSessionAal(ctx, 'aal2')
    return json({ ok: true })
  },

  async 'email-code-off'() {
    const ctx = await requireAuth()
    if (ctx.session.aal !== 'aal2') throw new HttpError(403, 'Verify your two-step code first.', 'mfa_required')
    if (ctx.isAdmin && !verifiedFactors(ctx.user).length) throw new HttpError(400, 'Administrators must keep an authenticator app.')
    await (await users()).updateOne({ _id: ctx.user._id }, { $set: { mfa_email: false, updated_at: nowIso() } })
    return json({ ok: true })
  },
}

function maskEmail(email: string) {
  const [name, domain] = email.split('@')
  if (!domain) return email
  return `${name.slice(0, 2)}${'•'.repeat(Math.max(1, Math.min(6, name.length - 2)))}@${domain}`
}

const GET_ACTIONS = new Set(['session', 'verify'])

async function route(req: Request, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params
  const fn = Object.prototype.hasOwnProperty.call(actions, action) ? actions[action] : undefined
  if (!fn) throw new HttpError(404, 'Not found')
  if (req.method === 'GET' && !GET_ACTIONS.has(action)) throw new HttpError(405, 'Method not allowed')
  if (req.method === 'POST' && action === 'verify') throw new HttpError(405, 'Method not allowed')
  assertSameOrigin(req)
  return fn(req)
}

export const GET = handle(route)
export const POST = handle(route)
