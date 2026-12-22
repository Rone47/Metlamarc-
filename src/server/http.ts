import 'server-only'
import { getDb } from './mongo'

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message)
  }
}

export const json = (body: unknown, init?: ResponseInit) =>
  Response.json(body, { ...init, headers: { 'Cache-Control': 'no-store', ...(init?.headers || {}) } })

/** Wraps a handler: converts thrown errors to safe JSON responses. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args)
    } catch (err) {
      if (err instanceof HttpError) return json({ error: { message: err.message, code: err.code } }, { status: err.status })
      console.error('[api]', err)
      const message =
        err instanceof Error && /MONGODB_URI|querySrv|ECONNREFUSED|ServerSelection|timed out/i.test(err.message)
          ? 'The portal database is temporarily unreachable. Please try again shortly.'
          : 'Something went wrong. Please try again.'
      return json({ error: { message, code: 'server_error' } }, { status: 500 })
    }
  }
}

/**
 * Blocks cross-site requests that try to use a visitor's session cookie.
 * Browsers always send Origin on POST/PATCH/DELETE fetches.
 */
export function assertSameOrigin(req: Request) {
  if (req.method === 'GET' || req.method === 'HEAD') return
  const origin = req.headers.get('origin')
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host')
  if (!origin || !host) throw new HttpError(403, 'Request blocked', 'bad_origin')
  let originHost: string
  try {
    originHost = new URL(origin).host
  } catch {
    throw new HttpError(403, 'Request blocked', 'bad_origin')
  }
  if (originHost !== host) throw new HttpError(403, 'Request blocked', 'bad_origin')
}

export async function readJson<T = Record<string, unknown>>(req: Request, maxBytes = 200_000): Promise<T> {
  const text = await req.text()
  if (text.length > maxBytes) throw new HttpError(413, 'Request too large')
  if (!text) return {} as T
  try {
    return JSON.parse(text) as T
  } catch {
    throw new HttpError(400, 'Invalid request body')
  }
}

export function clientIp(req: Request) {
  return (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown'
}

/** Fixed-window rate limit stored in MongoDB (expires automatically). */
export async function rateLimit(key: string, max: number, windowSeconds: number) {
  const db = await getDb()
  const now = Date.now()
  const windowStart = Math.floor(now / (windowSeconds * 1000))
  const id = `${key}:${windowStart}`
  const res = await db.collection<{ _id: string; count: number; expiresAt: Date }>('rate_limits').findOneAndUpdate(
    { _id: id },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((windowStart + 1) * windowSeconds * 1000 + 60_000) } },
    { upsert: true, returnDocument: 'after' },
  )
  if ((res?.count ?? 0) > max) throw new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.', 'rate_limited')
}

export const nowIso = () => new Date().toISOString()
export const todayDate = () => new Date().toISOString().slice(0, 10)

/** Public base URL for links in emails. Set SITE_URL in production. */
export function siteUrl(req: Request) {
  return (process.env.SITE_URL || new URL(req.url).origin).replace(/\/$/, '')
}
