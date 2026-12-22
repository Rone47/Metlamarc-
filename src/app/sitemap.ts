import type { MetadataRoute } from 'next'
import { articles } from '@/content/insights'
import { builtinResources } from '@/content/learn'
import { detailServices } from '@/content/services'
import { site } from '@/content/site'

export const dynamic = 'force-static'

export default function sitemap(): MetadataRoute.Sitemap {
  const staticPaths = ['', 'about', 'services', 'soc-labs', 'hosting', 'domains', 'hardware', 'status', 'projects', 'industries', 'investors', 'insights', 'learn', 'contact', 'legal/privacy', 'legal/terms', 'legal/security']
  return [
    ...staticPaths.map((p) => ({ url: `${site.url}/${p ? `${p}/` : ''}`, changeFrequency: 'monthly' as const, priority: p === '' ? 1 : 0.7 })),
    ...detailServices.map((s) => ({ url: `${site.url}/services/${s.slug}/`, changeFrequency: 'monthly' as const, priority: 0.8 })),
    ...articles.map((a) => ({ url: `${site.url}/insights/${a.slug}/`, lastModified: a.date, priority: 0.5 })),
    ...builtinResources.map((r) => ({ url: `${site.url}/learn/${r.slug}/`, lastModified: r.updated_at, priority: 0.5 })),
  ]
}
