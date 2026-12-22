import { revalidateTag } from 'next/cache'
import { requireSection } from '@/server/access'
import { requireAdmin } from '@/server/auth'
import { SITE_CONTENT_TAG } from '@/server/siteConfig'
import { HttpError, assertSameOrigin, handle, json, rateLimit, readJson } from '@/server/http'
import { backupDownload, dataSummary, purge, restore } from '@/server/dataAdmin'

// Data management (Settings > Data).
//   GET  summary           record counts per group and recent backups
//   GET  download?batch=   a backup as JSON (super admin)
//   POST purge             { groups, password, confirm: "DELETE" }   copies to a backup, then clears (super admin)
//   POST restore           { batch, password }                         puts a backup back (super admin)

export const GET = handle(async (req: Request, ctx: { params: Promise<{ action: string }> }) => {
  const { action } = await ctx.params
  const admin = await requireAdmin()
  requireSection(admin, 'settings', 'view')
  if (action === 'summary') return json(await dataSummary())
  if (action === 'download') {
    const data = await backupDownload(admin, new URL(req.url).searchParams.get('batch'))
    return new Response(JSON.stringify(data, null, 2), {
      headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="metlamarc-backup-${data.batch}.json"`, 'Cache-Control': 'no-store' },
    })
  }
  throw new HttpError(404, 'Not found')
})

export const POST = handle(async (req: Request, ctx: { params: Promise<{ action: string }> }) => {
  const { action } = await ctx.params
  assertSameOrigin(req)
  const admin = await requireAdmin()
  requireSection(admin, 'settings')
  await rateLimit(`data-admin:${admin.user._id}`, 8, 900)
  const body = await readJson(req, 10_000)
  const result = action === 'purge' ? await purge(admin, body) : action === 'restore' ? await restore(admin, body) : null
  if (!result) throw new HttpError(404, 'Not found')
  // Settings, services, photos and the catalog feed the public website.
  revalidateTag(SITE_CONTENT_TAG, { expire: 0 })
  return json(result)
})
