import 'server-only'
import crypto from 'node:crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { HttpError } from './http'

// Supabase is used ONLY for file storage now:
//   site-media  (public)  Learning Hub downloads, and website photos when Cloudinary is not configured
//   documents   (private) PDF and Word documents, served via short-lived links
// The service role key stays on the server and is never sent to browsers.

let client: SupabaseClient | undefined

export function storage(): SupabaseClient {
  if (client) return client
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY
  if (!url || !key) throw new HttpError(503, 'File storage is not configured yet (SUPABASE_SERVICE_ROLE_KEY is missing on the server).', 'storage_unconfigured')
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  return client
}

export const MEDIA_BUCKET = 'site-media'
export const DOCS_BUCKET = 'documents'

export const IMAGE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' }
export const DOC_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
}

/** Public downloads for the Learning Hub. Office files and ZIP archives share the ZIP signature. */
export const RESOURCE_TYPES: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/zip': 'zip',
  'application/x-zip-compressed': 'zip',
}

/** Checks the file's first bytes match its declared type (not just the name). */
export function sniffMatches(type: string, bytes: Uint8Array) {
  const starts = (...sig: number[]) => sig.every((v, i) => bytes[i] === v)
  switch (type) {
    case 'image/jpeg':
      return starts(0xff, 0xd8, 0xff)
    case 'image/png':
      return starts(0x89, 0x50, 0x4e, 0x47)
    case 'image/webp':
      return starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45
    case 'image/avif':
      return bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70
    case 'application/pdf':
      return starts(0x25, 0x50, 0x44, 0x46)
    case 'application/msword':
      return starts(0xd0, 0xcf, 0x11, 0xe0)
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
    case 'application/zip':
    case 'application/x-zip-compressed':
      return starts(0x50, 0x4b, 0x03, 0x04)
    default:
      return false
  }
}

let docsBucketReady: Promise<void> | undefined
async function ensureDocsBucket() {
  docsBucketReady ??= (async () => {
    const s = storage()
    const { data } = await s.storage.getBucket(DOCS_BUCKET)
    if (!data) {
      const { error } = await s.storage.createBucket(DOCS_BUCKET, { public: false, fileSizeLimit: 20 * 1024 * 1024, allowedMimeTypes: Object.keys(DOC_TYPES) })
      if (error && !/already exists/i.test(error.message)) throw new Error(error.message)
    }
  })().catch((e) => {
    docsBucketReady = undefined
    throw e
  })
  return docsBucketReady
}

/** Checks type, size and content signature; returns the bytes. */
export async function readCheckedFile(file: File, types: Record<string, string>, maxBytes: number) {
  if (!types[file.type]) throw new HttpError(400, 'That file type is not allowed.')
  if (file.size > maxBytes) throw new HttpError(400, `Files must be ${Math.round(maxBytes / 1048576)} MB or smaller.`)
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!sniffMatches(file.type, bytes)) throw new HttpError(400, 'The file content does not match its type.')
  return bytes
}

export async function putFile(bucket: string, folder: string, file: File, types: Record<string, string>, maxBytes: number) {
  const bytes = await readCheckedFile(file, types, maxBytes)
  if (bucket === DOCS_BUCKET) await ensureDocsBucket()
  const safeFolder = folder.replace(/[^a-z0-9-]/gi, '').slice(0, 60) || 'misc'
  const path = `${safeFolder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${types[file.type]}`
  const { error } = await storage().storage.from(bucket).upload(path, bytes, { contentType: file.type, cacheControl: '31536000', upsert: false })
  if (error) throw new HttpError(502, /bucket not found/i.test(error.message) ? 'The storage bucket does not exist yet.' : error.message)
  return path
}

export function publicUrl(path: string) {
  return storage().storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl
}

export async function removeByPublicUrl(url: string) {
  const marker = `/object/public/${MEDIA_BUCKET}/`
  const i = url.indexOf(marker)
  if (i < 0) return
  await storage().storage.from(MEDIA_BUCKET).remove([decodeURIComponent(url.slice(i + marker.length))])
}

export async function signedDocUrl(path: string, downloadName: string) {
  const { data, error } = await storage().storage.from(DOCS_BUCKET).createSignedUrl(path, 60, { download: downloadName })
  if (error || !data) throw new HttpError(502, 'Could not create a download link.')
  return data.signedUrl
}

export async function removeDoc(path: string) {
  await storage().storage.from(DOCS_BUCKET).remove([path])
}
