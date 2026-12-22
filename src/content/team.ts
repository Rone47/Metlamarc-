import type { TeamMember } from '@/lib/siteContent'

// Shown on the About page until the team list exists in the database. In
// Admin > Website > Leadership Team these people appear as "Built-in"; editing
// one saves it to the database, and from then on the admin list is used.
// TODO(owner): review the bio wording; it describes the role only.
export const BUILTIN_TEAM: TeamMember[] = [
  {
    id: 'ceo',
    name: 'Byrone Aketch',
    title: 'Chief Executive Officer',
    bio: 'Byrone leads Metlamarc Group’s strategy, client relationships and delivery across software engineering, managed infrastructure and SOC Labs security operations.',
    photo_url: null,
    linkedin_url: null,
    email: null,
    sort_order: 10,
  },
]
