import 'server-only'
import { unstable_cache } from 'next/cache'
import { builtinResources, type LearnResource } from '@/content/learn'
import { readingMinutes } from '@/lib/miniMarkdown'
import { getDb } from './mongo'
import { SITE_CONTENT_TAG } from './siteConfig'

// The Learning Hub library: built-in resources, replaced or hidden by rows an
// admin saved with the same slug, plus resources the admin added.

type Row = Record<string, unknown>

const str = (v: unknown) => (typeof v === 'string' && v ? v : null)

function fromRow(row: Row, builtin: boolean, downloads: number): LearnResource {
  const body = String(row.body ?? '')
  return {
    slug: String(row.slug),
    title: String(row.title ?? ''),
    category: (row.category as LearnResource['category']) || 'guide',
    level: (row.level as LearnResource['level']) || 'beginner',
    summary: String(row.summary ?? ''),
    body,
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    read_minutes: typeof row.read_minutes === 'number' && row.read_minutes > 0 ? row.read_minutes : readingMinutes(body),
    author: str(row.author) || 'Metlamarc Engineering',
    published: row.published === true,
    featured: row.featured === true,
    file_url: str(row.file_url),
    file_name: str(row.file_name),
    external_url: str(row.external_url),
    updated_at: String(row.updated_at ?? row.created_at ?? '').slice(0, 10),
    builtin,
    downloads,
  }
}

async function loadLibrary(): Promise<LearnResource[]> {
  let rows: Row[] = []
  let stats = new Map<string, number>()
  if (process.env.MONGODB_URI) {
    try {
      const db = await getDb()
      const [r, s] = await Promise.all([db.collection('learn_resources').find({}).limit(500).toArray(), db.collection('learn_stats').find({}).limit(2000).toArray()])
      rows = r as Row[]
      stats = new Map(s.map((x) => [String(x._id), Number(x.downloads) || 0]))
    } catch {
      rows = []
    }
  }
  const bySlug = new Map(rows.map((row) => [String(row.slug), row]))
  const builtinSlugs = new Set(builtinResources.map((b) => b.slug))
  const merged = [
    ...builtinResources.map((b) => {
      const row = bySlug.get(b.slug)
      return row ? fromRow(row, true, stats.get(b.slug) || 0) : { ...b, downloads: stats.get(b.slug) || 0 }
    }),
    ...rows.filter((row) => !builtinSlugs.has(String(row.slug))).map((row) => fromRow(row, false, stats.get(String(row.slug)) || 0)),
  ]
  return merged.filter((x) => x.published).sort((a, b) => Number(b.featured) - Number(a.featured) || b.updated_at.localeCompare(a.updated_at) || a.title.localeCompare(b.title))
}

export const getLearnLibrary = unstable_cache(loadLibrary, ['learn-library-v1'], { revalidate: 300, tags: [SITE_CONTENT_TAG] })

export async function getLearnResource(slug: string) {
  return (await getLearnLibrary()).find((r) => r.slug === slug) || null
}

/** The resource as a Markdown file people can keep. */
export function asMarkdownFile(r: LearnResource, siteUrl: string, legalName: string) {
  const year = new Date().getFullYear()
  const url = `${siteUrl}/learn/${r.slug}/`
  const notice = `© ${year} ${legalName}. All rights reserved.`
  return [
    '<!--',
    `  METLAMARC GROUP · Learning Hub`,
    `  ${notice}`,
    `  Original: ${url}`,
    '  You may read, print and share this document inside your own organisation.',
    '  Do not republish, resell, or remove the Metlamarc branding without written permission.',
    '-->',
    '',
    `**METLAMARC GROUP · Learning Hub**`,
    '',
    `# ${r.title}`,
    '',
    `> ${r.summary}`,
    '',
    r.body,
    '',
    '---',
    '',
    `${notice}`,
    '',
    'You may read, print and share this document inside your own organisation. Do not republish, resell, or remove the Metlamarc branding without written permission.',
    '',
    `Original: ${url} · Updated ${r.updated_at}`,
    '',
  ].join('\n')
}
