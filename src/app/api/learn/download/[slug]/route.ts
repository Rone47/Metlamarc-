import { clientIp, handle, HttpError, rateLimit } from '@/server/http'
import { asMarkdownFile, getLearnResource } from '@/server/learn'
import { getDb } from '@/server/mongo'
import { site } from '@/content/site'

// GET /api/learn/download/<slug>/  Counts the download, then sends the attached
// file (PDF, Word...) or the resource itself as a Markdown file.

export const dynamic = 'force-dynamic'

export const GET = handle(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params
  const r = await getLearnResource(slug)
  if (!r) throw new HttpError(404, 'Not found')

  // Count at most a few downloads per visitor so the number stays honest.
  try {
    await rateLimit(`learn-dl:${clientIp(req)}:${slug}`, 3, 3600)
    const db = await getDb()
    await db.collection('learn_stats').updateOne({ _id: slug as never }, { $inc: { downloads: 1 }, $set: { last_at: new Date().toISOString() } }, { upsert: true })
  } catch {
    // Over the limit or no database: still serve the file.
  }

  if (r.file_url && /^https:\/\//i.test(r.file_url)) return Response.redirect(r.file_url, 302)
  return new Response(asMarkdownFile(r, site.url, site.legalName), {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="${slug}.md"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
})
