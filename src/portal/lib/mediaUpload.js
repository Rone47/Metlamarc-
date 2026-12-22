import { storageAction, uploadFile } from './apiClient'

// Website photos are uploaded through the portal server, which stores them in
// the public "site-media" storage bucket. Only admins can upload.

const MAX_BYTES = 5 * 1024 * 1024
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif']

export function validateImage(file) {
  if (!file) return 'Choose an image first.'
  if (!TYPES.includes(file.type)) return 'Use a JPG, PNG, WebP or AVIF image.'
  if (file.size > MAX_BYTES) return 'Images must be 5 MB or smaller. Export a smaller version and try again.'
  return null
}

/** Uploads an image and returns its public URL. Throws with a readable message on failure. */
export async function uploadImage(file, folder) {
  const problem = validateImage(file)
  if (problem) throw new Error(problem)
  const form = new FormData()
  form.append('file', file)
  form.append('folder', folder)
  const { url } = await uploadFile('media-upload', form)
  return url
}

/** Best-effort removal of a previously uploaded image. */
export async function removeImage(publicUrl) {
  if (!publicUrl) return
  await storageAction('media-remove', { url: publicUrl }).catch(() => {})
}
