import 'server-only'
import crypto from 'node:crypto'
import { HttpError } from './http'

// Cloudinary holds the website photos (team, services, hardware, case studies, media).
// Uploads are signed here with the API secret, which never leaves the server.
// Documents (PDF, Word, Learning Hub files) stay in Supabase storage.

const ROOT = 'metlamarc'

type Config = { cloud: string; key: string; secret: string }

function config(): Config | null {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME?.trim()
  const key = process.env.CLOUDINARY_API_KEY?.trim()
  const secret = process.env.CLOUDINARY_API_SECRET?.trim()
  return cloud && key && secret ? { cloud, key, secret } : null
}

export const cloudinaryConfigured = () => config() !== null

/** Cloudinary signature: SHA-1 of the sorted parameters followed by the API secret. */
function sign(params: Record<string, string>, secret: string) {
  const base = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&')
  return crypto.createHash('sha1').update(base + secret).digest('hex')
}

async function call(c: Config, action: 'upload' | 'destroy', params: Record<string, string>, file?: Blob) {
  const form = new FormData()
  for (const [k, v] of Object.entries(params)) form.set(k, v)
  form.set('api_key', c.key)
  form.set('signature', sign(params, c.secret))
  if (file) form.set('file', file)
  const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(c.cloud)}/image/${action}`, { method: 'POST', body: form, signal: AbortSignal.timeout(30000) })
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) {
    const message = (body.error as { message?: string } | undefined)?.message
    throw new HttpError(502, `Photo storage refused the request${message ? `: ${message}` : '.'}`)
  }
  return body
}

/** Uploads an already validated image and returns an optimised delivery URL (auto format and quality). */
export async function uploadPhoto(bytes: Uint8Array, type: string, folder: string) {
  const c = config()
  if (!c) throw new HttpError(503, 'Photo storage is not configured (CLOUDINARY_* is missing on the server).', 'storage_unconfigured')
  const safeFolder = folder.replace(/[^a-z0-9-]/gi, '').slice(0, 60) || 'misc'
  const params = {
    folder: `${ROOT}/${safeFolder}`,
    public_id: `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: String(Math.floor(Date.now() / 1000)),
  }
  const out = await call(c, 'upload', params, new Blob([bytes as BlobPart], { type }))
  const url = typeof out.secure_url === 'string' ? out.secure_url : ''
  if (!url.startsWith('https://res.cloudinary.com/')) throw new HttpError(502, 'Photo storage returned an unexpected address.')
  return url.replace('/image/upload/', '/image/upload/f_auto,q_auto/')
}

/** The public id of one of OUR photos, or null for any other address. */
export function photoPublicId(url: string) {
  const c = config()
  if (!c) return null
  const prefix = `https://res.cloudinary.com/${c.cloud}/image/upload/`
  if (!url.startsWith(prefix)) return null
  const parts = url.slice(prefix.length).split('?')[0].split('/')
  // Skip transformation segments (f_auto,q_auto) and the version (v1712345678).
  while (parts.length && (/^[a-z]{1,3}_[^/]*$/.test(parts[0]) || /^v\d+$/.test(parts[0]))) parts.shift()
  const id = decodeURIComponent(parts.join('/')).replace(/\.[a-z0-9]{2,5}$/i, '')
  return id.startsWith(`${ROOT}/`) && !id.includes('..') ? id : null
}

export async function removePhoto(url: string) {
  const c = config()
  const id = photoPublicId(url)
  if (!c || !id) return false
  await call(c, 'destroy', { public_id: id, timestamp: String(Math.floor(Date.now() / 1000)), invalidate: 'true' })
  return true
}
