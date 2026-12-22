// Single source of truth for brand and contact facts.
// Everything here is shown publicly. Only put verified information in it.

export const site = {
  brand: 'Metlamarc Group',
  // TODO(owner): confirm the legal entity behind the "Metlamarc Group" brand.
  legalName: 'Metlamarc Investments Limited',
  tagline: 'Engineering Technology. Securing Possibilities.',
  description:
    'Metlamarc Group builds, manages and secures digital infrastructure: managed infrastructure, SOC Labs cybersecurity, software engineering, cloud and DevOps, and hosting for businesses and institutions.',
  // TODO(owner): replace with the production domain once DNS is confirmed.
  url: 'https://metlamarc-site.onrender.com',
  email: 'metlamarcinvestmentslimited@gmail.com',
  locations: ['Kenya', 'United States'],
  phones: [
    { label: 'Kenya', display: '+254 719 174 450', tel: '+254719174450', whatsapp: '254719174450' },
    { label: 'United States', display: '+1 (253) 386-4512', tel: '+12533864512', whatsapp: '12533864512' },
  ],
  portalUrl: '/portal/login/',
} as const

export type NavItem = { label: string; href: string; description?: string; children?: NavItem[] }

export const primaryNav: NavItem[] = [
  { label: 'About', href: '/about/' },
  {
    label: 'Services',
    href: '/services/',
    children: [
      { label: 'Managed Infrastructure', href: '/services/managed-infrastructure/', description: 'Servers, networks and operations, run for you' },
      { label: 'Cybersecurity & SOC Labs', href: '/soc-labs/', description: 'Monitoring, SIEM, assessments and response' },
      { label: 'Software Engineering', href: '/services/software-engineering/', description: 'Custom platforms, web and mobile products' },
      { label: 'Cloud & DevOps', href: '/services/cloud-devops/', description: 'Automation, CI/CD and resilient cloud' },
      { label: 'IT Consulting', href: '/services/it-consulting/', description: 'Strategy, architecture and transformation' },
      { label: 'AI & Automation', href: '/services/ai-automation/', description: 'Practical AI and workflow automation' },
    ],
  },
  { label: 'SOC Labs', href: '/soc-labs/' },
  { label: 'Hosting', href: '/hosting/' },
  { label: 'Projects', href: '/projects/' },
  { label: 'Industries', href: '/industries/' },
  { label: 'Insights', href: '/insights/' },
  { label: 'Learn', href: '/learn/' },
]

export const footerNav: { title: string; links: NavItem[] }[] = [
  {
    title: 'Company',
    links: [
      { label: 'About', href: '/about/' },
      { label: 'Projects', href: '/projects/' },
      { label: 'Industries', href: '/industries/' },
      { label: 'Partners & Investors', href: '/investors/' },
      { label: 'Insights', href: '/insights/' },
      { label: 'Learning Hub', href: '/learn/' },
      { label: 'Contact', href: '/contact/' },
    ],
  },
  {
    title: 'Services',
    links: [
      { label: 'Managed Infrastructure', href: '/services/managed-infrastructure/' },
      { label: 'SOC Labs', href: '/soc-labs/' },
      { label: 'Software Engineering', href: '/services/software-engineering/' },
      { label: 'Cloud & DevOps', href: '/services/cloud-devops/' },
      { label: 'IT Consulting', href: '/services/it-consulting/' },
      { label: 'AI & Automation', href: '/services/ai-automation/' },
    ],
  },
  {
    title: 'Hosting',
    links: [
      { label: 'Web Hosting', href: '/hosting/#web-hosting' },
      { label: 'VPS Hosting', href: '/hosting/#vps' },
      { label: 'Managed Servers', href: '/hosting/#managed-servers' },
      { label: 'Domain Search', href: '/domains/' },
      { label: 'Transfer a Domain', href: '/domains/#transfer' },
      { label: 'Business Email', href: '/hosting/#business-email' },
      { label: 'Client Portal', href: '/portal/login/' },
    ],
  },
]
