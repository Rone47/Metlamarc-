import 'server-only'
import { normalizePermissions, type Permissions } from '@/lib/adminAccess'
import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { cookies } from 'next/headers'
import * as OTPAuth from 'otpauth'
import { getDb } from './mongo'
import { HttpError } from './http'

// ---------------------------------------------------------------------------
// Data shapes
// ---------------------------------------------------------------------------
export type MfaFactor = {
  id: string
  friendly_name: string | null
  secret: string
  status: 'verified' | 'unverified'
  created_at: string
  last_step?: number
}

export type UserDoc = {
  _id: string
  email: string
  emailLower: string
  passwordHash: string | null
  emailVerified: boolean
  full_name: string | null
  role: 'admin' | 'client'
  superadmin?: boolean
  client_id: string | null
  disabled?: boolean
  mfa?: MfaFactor[]
  /** SHA-256 hashes of unused one-time recovery codes. */
  recovery?: string[]
  /** Six-digit codes by email as a second step (optional). */
  mfa_email?: boolean
  /** Section access set by a super admin (administrators only). Missing means full access. */
  permissions?: Permissions | null
  created_at: string
  updated_at?: string
  last_sign_in_at?: string | null
}

type SessionDoc = { _id: string; userId: string; aal: 'aal1' | 'aal2'; createdAt: Date; expiresAt: Date; lastSeenAt: Date }

export type AuthContext = { user: UserDoc; session: SessionDoc; isAdmin: boolean; isSuperadmin: boolean; clientId: string | null; permissions: Permissions | null }

const SESSION_DAYS = 7
const COOKIE = process.env.NODE_ENV === 'production' ? '__Host-mm_session' : 'mm_session'

export const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex')
export const newToken = () => crypto.randomBytes(32).toString('base64url')
export const newId = () => crypto.randomUUID()

// ---------------------------------------------------------------------------
// Passwords
// ---------------------------------------------------------------------------
export const MIN_PASSWORD = 10

export function checkPasswordStrength(password: unknown): string {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) throw new HttpError(400, `Use a password of at least ${MIN_PASSWORD} characters.`, 'weak_password')
  if (password.length > 200) throw new HttpError(400, 'That password is too long.', 'weak_password')
  return password
}

export const hashPassword = (password: string) => bcrypt.hash(password, 12)

// Constant-ish time even for unknown users (compares against a dummy hash).
let dummyHash: Promise<string> | undefined
export async function verifyPassword(password: string, hash: string | null | undefined) {
  dummyHash ??= bcrypt.hash('not-a-real-password', 12)
  // Supabase stored bcrypt hashes ($2a$/$2b$), so migrated passwords keep working.
  const ok = await bcrypt.compare(password, hash && hash.startsWith('$2') ? hash : await dummyHash)
  return Boolean(hash) && ok
}

// ---------------------------------------------------------------------------
// Sessions (opaque random token in an httpOnly cookie; only its hash is stored)
// ---------------------------------------------------------------------------
export async function createSession(userId: string, aal: 'aal1' | 'aal2' = 'aal1') {
  const db = await getDb()
  const token = newToken()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86400_000)
  await db.collection<SessionDoc>('sessions').insertOne({ _id: hashToken(token), userId, aal, createdAt: now, expiresAt, lastSeenAt: now })
  const store = await cookies()
  store.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  })
}

export async function destroySession() {
  const store = await cookies()
  const token = store.get(COOKIE)?.value
  if (token) {
    const db = await getDb()
    await db.collection<SessionDoc>('sessions').deleteOne({ _id: hashToken(token) })
  }
  store.delete(COOKIE)
}

export async function destroyOtherSessions(userId: string, keepCurrent = true) {
  const db = await getDb()
  const store = await cookies()
  const token = store.get(COOKIE)?.value
  const keep = keepCurrent && token ? hashToken(token) : null
  await db.collection<SessionDoc>('sessions').deleteMany(keep ? { userId, _id: { $ne: keep } } : { userId })
}

export async function getAuth(): Promise<AuthContext | null> {
  const store = await cookies()
  const token = store.get(COOKIE)?.value
  if (!token) return null
  const db = await getDb()
  const session = await db.collection<SessionDoc>('sessions').findOne({ _id: hashToken(token), expiresAt: { $gt: new Date() } })
  if (!session) return null
  const user = await db.collection<UserDoc>('users').findOne({ _id: session.userId })
  if (!user || user.disabled) return null
  if (Date.now() - session.lastSeenAt.getTime() > 5 * 60_000) {
    await db.collection<SessionDoc>('sessions').updateOne({ _id: session._id }, { $set: { lastSeenAt: new Date() } })
  }
  const isAdmin = user.role === 'admin'
  const isSuperadmin = isAdmin && Boolean(user.superadmin)
  const permissions = isAdmin && !isSuperadmin ? normalizePermissions(user.permissions) : null
  return { user, session, isAdmin, isSuperadmin, clientId: user.client_id ?? null, permissions }
}

export async function setSessionAal(ctx: AuthContext, aal: 'aal1' | 'aal2') {
  const db = await getDb()
  await db.collection<SessionDoc>('sessions').updateOne({ _id: ctx.session._id }, { $set: { aal } })
  ctx.session.aal = aal
}

export async function requireAuth(): Promise<AuthContext> {
  const ctx = await getAuth()
  if (!ctx) throw new HttpError(401, 'Please sign in again.', 'not_authenticated')
  return ctx
}

/** Admin actions always require a two-factor verified session. */
export async function requireAdmin(): Promise<AuthContext> {
  const ctx = await requireAuth()
  if (!ctx.isAdmin) throw new HttpError(403, 'Not authorized', '42501')
  if (ctx.session.aal !== 'aal2') throw new HttpError(403, 'Verify your authenticator code to continue.', 'mfa_required')
  return ctx
}

// ---------------------------------------------------------------------------
// Shapes the portal expects (kept compatible with the previous Supabase client)
// ---------------------------------------------------------------------------
export const verifiedFactors = (u: UserDoc) => (u.mfa || []).filter((f) => f.status === 'verified')

/** Whether the account asks for a second step at sign in (an authenticator app, or email codes). */
export const hasSecondStep = (u: UserDoc) => verifiedFactors(u).length > 0 || Boolean(u.mfa_email)

export function assurance(ctx: AuthContext) {
  const u = ctx.user
  return {
    currentLevel: ctx.session.aal,
    nextLevel: hasSecondStep(u) ? 'aal2' : ctx.session.aal,
    methods: { totp: verifiedFactors(u).length, email: Boolean(u.mfa_email), recovery: (u.recovery || []).length },
  }
}

// ---------------------------------------------------------------------------
// Recovery codes (one-time, shown once, stored hashed)
// ---------------------------------------------------------------------------
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const normalizeRecovery = (code: unknown) => (typeof code === 'string' ? code.toUpperCase().replace(/[^A-Z0-9]/g, '') : '')

export function newRecoveryCodes(count = 10) {
  return Array.from({ length: count }, () => {
    const chars = Array.from({ length: 10 }, () => RECOVERY_ALPHABET[crypto.randomInt(RECOVERY_ALPHABET.length)]).join('')
    return `${chars.slice(0, 5)}-${chars.slice(5)}`
  })
}

export function publicUser(u: UserDoc) {
  return { id: u._id, email: u.email, user_metadata: { full_name: u.full_name } }
}

export function publicProfile(u: UserDoc) {
  return {
    id: u._id,
    email: u.email,
    full_name: u.full_name,
    role: u.role,
    superadmin: Boolean(u.superadmin),
    permissions: u.role === 'admin' && !u.superadmin ? normalizePermissions(u.permissions) : null,
    client_id: u.client_id,
    email_verified: u.emailVerified,
    created_at: u.created_at,
    last_sign_in_at: u.last_sign_in_at ?? null,
  }
}

export function sessionPayload(ctx: AuthContext) {
  return { user: publicUser(ctx.user), profile: publicProfile(ctx.user), aal: assurance(ctx) }
}

// ---------------------------------------------------------------------------
// TOTP two-factor authentication
// ---------------------------------------------------------------------------
export function totpFor(secret: string, label: string) {
  return new OTPAuth.TOTP({ issuer: 'Metlamarc Group', label, algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(secret) })
}

export const newTotpSecret = () => new OTPAuth.Secret({ size: 20 }).base32

/** Returns the matched time step, or null. Rejects reuse of a code. */
export function checkTotp(factor: MfaFactor, label: string, code: unknown): number | null {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) return null
  const totp = totpFor(factor.secret, label)
  const delta = totp.validate({ token: code.trim(), window: 1 })
  if (delta === null) return null
  const step = Math.floor(Date.now() / 30000) + delta
  if (factor.last_step && step <= factor.last_step) return null
  return step
}
