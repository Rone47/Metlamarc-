import { getAuth, newId, requireAdmin } from '@/server/auth'
import { requireSection } from '@/server/access'
import { audit } from '@/server/audit'
import { HttpError, assertSameOrigin, handle, json, nowIso, readJson } from '@/server/http'
import { getDb } from '@/server/mongo'
import { isAdmin } from '@/server/tables'
import { cloudinaryConfigured, removePhoto, uploadPhoto } from '@/server/cloudinary'
import { DOCS_BUCKET, DOC_TYPES, IMAGE_TYPES, MEDIA_BUCKET, RESOURCE_TYPES, publicUrl, putFile, readCheckedFile, removeByPublicUrl, removeDoc, signedDocUrl } from '@/server/storage'

// Pages that upload website photos.
const PHOTO_SECTIONS = ['media', 'team', 'case-studies', 'services', 'hardware', 'settings', 'learn']
const DOC_CATEGORIES = ['contract', 'proposal', 'invoice', 'report', 'other']

const actions: Record<string, (req: Request) => Promise<Response>> = {
  // Website photo upload (admin). Cloudinary when configured, otherwise Supabase. Returns the public URL.
  async 'media-upload'(req) {
    requireSection(await requireAdmin(), PHOTO_SECTIONS)
    const form = await req.formData()
    const file = form.get('file')
    if (!(file instanceof File)) throw new HttpError(400, 'Choose an image first.')
    const folder = String(form.get('folder') || 'misc')
    if (cloudinaryConfigured()) {
      const bytes = await readCheckedFile(file, IMAGE_TYPES, 5 * 1024 * 1024)
      return json({ url: await uploadPhoto(bytes, file.type, folder) })
    }
    const path = await putFile(MEDIA_BUCKET, folder, file, IMAGE_TYPES, 5 * 1024 * 1024)
    return json({ url: publicUrl(path) })
  },

  // Learning Hub download (admin): PDF, Word, PowerPoint, Excel or ZIP. Public once linked.
  async 'resource-upload'(req) {
    requireSection(await requireAdmin(), 'learn')
    const form = await req.formData()
    const file = form.get('file')
    if (!(file instanceof File)) throw new HttpError(400, 'Choose a file first.')
    const path = await putFile(MEDIA_BUCKET, 'learn', file, RESOURCE_TYPES, 25 * 1024 * 1024)
    return json({ url: publicUrl(path), file_name: file.name.slice(0, 200) })
  },

  async 'media-remove'(req) {
    requireSection(await requireAdmin(), PHOTO_SECTIONS)
    const body = await readJson(req)
    // Photos already on Supabase keep working and are removed from there.
    if (typeof body.url === 'string' && !(await removePhoto(body.url))) await removeByPublicUrl(body.url)
    return json({ ok: true })
  },

  // PDF / Word document upload for a client (admin).
  async 'doc-upload'(req) {
    const ctx = await requireAdmin()
    requireSection(ctx, 'documents')
    const form = await req.formData()
    const file = form.get('file')
    const clientId = String(form.get('client_id') || '')
    const title = String(form.get('title') || '').trim().slice(0, 200)
    const category = String(form.get('category') || 'other')
    if (!(file instanceof File)) throw new HttpError(400, 'Choose a file first.')
    if (!title) throw new HttpError(400, 'Give the document a title.')
    if (!DOC_CATEGORIES.includes(category)) throw new HttpError(400, 'Invalid category')
    const db = await getDb()
    if (!(await db.collection('clients').findOne({ _id: clientId as never }))) throw new HttpError(400, 'Choose a client.')
    const path = await putFile(DOCS_BUCKET, clientId, file, DOC_TYPES, 20 * 1024 * 1024)
    const doc = {
      _id: newId(),
      client_id: clientId,
      title,
      category,
      file_name: file.name.slice(0, 300),
      storage_path: path,
      mime_type: file.type,
      size_bytes: file.size,
      visible_to_client: form.get('visible_to_client') !== 'false',
      uploaded_by: ctx.user._id,
      created_at: nowIso(),
    }
    await db.collection('documents').insertOne(doc as never)
    await audit(ctx, 'documents', 'INSERT', doc._id, null, doc)
    const { _id, ...rest } = doc
    return json({ data: { id: _id, ...rest } })
  },

  // Short-lived download link; clients only for their own visible documents.
  async 'doc-download'(req) {
    const ctx = await getAuth()
    if (!ctx) throw new HttpError(401, 'Please sign in again.')
    const body = await readJson(req)
    const db = await getDb()
    const doc = await db.collection('documents').findOne({ _id: String(body.id || '') as never })
    const adminMayView = isAdmin(ctx) && (ctx.isSuperadmin || !ctx.permissions || ['view', 'edit'].includes(String(ctx.permissions.documents)))
    const allowed = doc && (adminMayView || (doc.client_id === ctx.clientId && doc.visible_to_client))
    if (!doc || !allowed) throw new HttpError(404, 'Document not found')
    return json({ url: await signedDocUrl(doc.storage_path, doc.file_name || `${doc.title}`) })
  },

  async 'doc-delete'(req) {
    const ctx = await requireAdmin()
    requireSection(ctx, 'documents')
    const body = await readJson(req)
    const db = await getDb()
    const doc = await db.collection('documents').findOne({ _id: String(body.id || '') as never })
    if (!doc) return json({ ok: true })
    await removeDoc(doc.storage_path)
    await db.collection('documents').deleteOne({ _id: doc._id })
    await audit(ctx, 'documents', 'DELETE', String(doc._id), doc, null)
    return json({ ok: true })
  },
}

export const POST = handle(async (req: Request, ctx: { params: Promise<{ action: string }> }) => {
  assertSameOrigin(req)
  const { action } = await ctx.params
  const fn = Object.prototype.hasOwnProperty.call(actions, action) ? actions[action] : undefined
  if (!fn) throw new HttpError(404, 'Not found')
  return fn(req)
})
