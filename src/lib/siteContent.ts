// Public website content managed from the admin portal (team, photos, case
// studies). Fetched once per page view from the site's own API.

export type SiteMedia = { slot: string; image_url: string; alt: string }
export type TeamMember = {
  id: string
  name: string
  title: string
  bio: string | null
  photo_url: string | null
  linkedin_url: string | null
  email: string | null
  /** Extra profile links (website, X, Facebook…). */
  links?: { type: string; url: string }[]
  sort_order: number
}
export type PublishedCaseStudy = {
  slug: string
  name: string
  client_name: string
  category: string | null
  summary: string | null
  challenge: string | null
  solution: string | null
  stack: string[] | null
  outcomes: string[] | null
  url: string | null
}

type SiteContent = { team: TeamMember[]; media: SiteMedia[]; caseStudies: PublishedCaseStudy[] }

let contentPromise: Promise<SiteContent | null> | undefined

function getContent(): Promise<SiteContent | null> {
  contentPromise ??= fetch('/api/public/site/')
    .then((res) => (res.ok ? (res.json() as Promise<SiteContent>) : null))
    .catch(() => null)
  return contentPromise
}

/** Admin-uploaded photo slots. Empty on any failure. */
export async function getSiteMedia(): Promise<Record<string, SiteMedia>> {
  const content = await getContent()
  return Object.fromEntries((content?.media ?? []).map((m) => [m.slot, m]))
}

/** Published leadership profiles, or null when unavailable (callers fall back). */
export async function getTeam(): Promise<TeamMember[] | null> {
  return (await getContent())?.team ?? null
}

export async function getPublishedCaseStudies(): Promise<PublishedCaseStudy[]> {
  return (await getContent())?.caseStudies ?? []
}
