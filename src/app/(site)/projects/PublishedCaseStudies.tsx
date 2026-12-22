'use client'

import { useEffect, useState } from 'react'
import { CaseStudy, type CaseStudyData } from '@/components/blocks/CaseStudy'
import { getPublishedCaseStudies } from '@/lib/siteContent'

// Client case studies are stored in the portal database. Only studies an admin
// has published (with the client’s approval) are served, so private drafts never
// reach the browser. Publishing in the admin portal shows them here immediately.
export function PublishedCaseStudies({ offset = 0 }: { offset?: number }) {
  const [studies, setStudies] = useState<CaseStudyData[]>([])

  useEffect(() => {
    let active = true
    ;(async () => {
      const data = await getPublishedCaseStudies()
      if (!active || !data.length) return
      setStudies(
        data.map((r) => ({
          slug: r.slug,
          name: r.name,
          client: r.client_name,
          category: r.category ?? 'Project',
          summary: r.summary,
          challenge: r.challenge,
          solution: r.solution,
          stack: r.stack ?? [],
          outcomes: r.outcomes ?? [],
          url: r.url,
        })),
      )
    })()
    return () => {
      active = false
    }
  }, [])

  return (
    <>
      {studies.map((s, i) => (
        <CaseStudy key={s.slug} study={s} flip={(i + offset) % 2 === 1} />
      ))}
    </>
  )
}
