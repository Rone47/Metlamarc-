import { handle } from '@/server/http'
import { getDb } from '@/server/mongo'
import { SITE_DEFAULTS, sanitizeSite } from '@/lib/settingsSchema'

// Public website content: published team, photos, approved case studies and the public contact details.
export const GET = handle(async () => {
  const db = await getDb()
  const [team, media, caseStudies, siteDoc] = await Promise.all([
    db.collection('team_members').find({ published: true }, { sort: { sort_order: 1 } }).toArray(),
    db.collection('site_media').find({}).toArray(),
    db.collection('case_studies').find({ published: true, client_approved: true }, { sort: { sort_order: 1 } }).toArray(),
    db.collection('settings').findOne({ _id: 'site' as never }),
  ])
  const contact = (siteDoc?.data ? sanitizeSite(siteDoc.data) : SITE_DEFAULTS).contact
  const body = {
    contact,
    team: team.map((m) => ({ id: m._id, name: m.name, title: m.title, bio: m.bio ?? null, photo_url: m.photo_url ?? null, linkedin_url: m.linkedin_url ?? null, email: m.email ?? null, links: Array.isArray(m.links) ? m.links : [], sort_order: m.sort_order })),
    media: media.map((m) => ({ slot: m._id, image_url: m.image_url, alt: m.alt ?? '' })),
    caseStudies: caseStudies.map((c) => ({
      slug: c.slug, name: c.name, client_name: c.client_name, category: c.category ?? null, summary: c.summary ?? null,
      challenge: c.challenge ?? null, solution: c.solution ?? null, stack: c.stack ?? [], outcomes: c.outcomes ?? [], url: c.url ?? null,
    })),
  }
  return Response.json(body, { headers: { 'Cache-Control': 'public, max-age=30, s-maxage=60, stale-while-revalidate=300' } })
})
