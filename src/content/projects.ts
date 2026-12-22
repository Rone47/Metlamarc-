import type { IconName } from '@/components/ui/Icon'

// In-house projects, rendered statically (good for SEO).
//
// CLIENT case studies (Flank Funded, House of Scents, Vapor Connect, …) are
// NOT kept here. They live in the Supabase table public.case_studies as
// private drafts and are published from the admin portal's "Case Studies"
// tab once the client approves. See supabase/migration-v5.sql.

export type Project = {
  slug: string
  name: string
  client: string
  category: string
  icon: IconName
  summary: string
  challenge: string
  solution: string
  stack: string[]
  outcomes: string[]
  url?: string
  published: boolean
}

export const projects: Project[] = [
  {
    slug: 'metlamarc-infrastructure',
    name: 'Metlamarc Hosting & SOC Labs Infrastructure',
    client: '',
    category: 'Infrastructure',
    icon: 'server',
    summary: 'Our own self-managed server platform that runs client hosting, billing and SOC Labs security monitoring.',
    challenge:
      'Offer hosting and security services on infrastructure we control end-to-end, rather than reselling a third-party platform we cannot see inside.',
    solution:
      'A containerised server platform with reverse-proxy TLS termination, isolated service networks, Wazuh-based security monitoring, and Prometheus/Grafana observability kept on private networks.',
    stack: ['Docker', 'Nginx Proxy Manager', 'Wazuh', 'Prometheus', 'Grafana', 'Cloudflare'],
    outcomes: [
      'Hosting, billing and monitoring operated on infrastructure Metlamarc controls',
      'Security telemetry from our own estate feeds SOC Labs playbooks',
      'Monitoring interfaces kept private and never exposed to the public internet',
    ],
    published: true,
  },
  {
    slug: 'metlamarc-client-portal',
    name: 'Client & Billing Portal',
    client: '',
    category: 'Software',
    icon: 'layout',
    summary: 'A secure client portal and admin console for projects, quotes, itemised invoices, receipts and account status.',
    challenge:
      'Give clients a single place to follow their projects and invoices, and give administrators one console for quoting, invoicing and account management.',
    solution:
      'A Next.js application on MongoDB. Every request is checked on the server, so each client sees only their own records. Administrators sign in with an authenticator app, and super admins decide which sections each administrator can see. Quotes, invoices and receipts print and download as PDFs.',
    stack: ['Next.js', 'React', 'TypeScript', 'MongoDB', 'TOTP two-factor', 'Role-based access', 'PDF generation'],
    outcomes: [
      'Each client sees only their own records, enforced on the server',
      'Quotes convert into itemised invoices in one step, with receipts once paid',
      'Every administrator change is written to an audit log',
    ],
    published: true,
  },
  {
    slug: 'metlamarc-service-health',
    name: 'Service Health & Status Monitoring',
    client: '',
    category: 'Operations',
    icon: 'activity',
    summary: 'Uptime checks for websites and services, with CPU, memory and disk from our servers, and a public status page.',
    challenge: 'Know about an outage before a client does, without exposing private monitoring dashboards to the internet.',
    solution:
      'Scheduled HTTP and keyword checks run from the application, and a small agent on each server reports its health over an authenticated connection. Only checks marked public appear on the status page; the monitoring tools themselves stay on private networks.',
    stack: ['Next.js', 'MongoDB', 'Bash agent', 'HTTPS checks', 'Prometheus', 'Grafana'],
    outcomes: [
      'One view of every website, SOC Labs service and server',
      'A public status page that shows only what we choose to share',
      'Server agents authenticate with their own revocable tokens',
    ],
    published: true,
  },
  {
    slug: 'metlamarc-container-control',
    name: 'Container Control & Auto-Suspension',
    client: '',
    category: 'Infrastructure',
    icon: 'layers',
    summary: 'Start, stop and restart client containers from the admin console, and pause sites automatically when invoices go unpaid.',
    challenge: 'Operate client workloads safely from a browser, without opening the Docker socket to the internet.',
    solution:
      'The server agent pulls queued commands instead of accepting inbound connections. Only containers an administrator has allowed can be controlled, only start, stop and restart are possible, and every command is logged with its result.',
    stack: ['Docker', 'Bash agent', 'Next.js API', 'MongoDB', 'Audit logging'],
    outcomes: [
      'No inbound access to the Docker socket',
      'Overdue accounts can be suspended and restored automatically',
      'Databases and billing services can be locked against control',
    ],
    published: true,
  },
  {
    slug: 'metlamarc-domain-search',
    name: 'Domain Search & Hosting Storefront',
    client: '',
    category: 'Software',
    icon: 'globe',
    summary: 'Live availability checks across .co.ke, .com, .africa and more, with prices managed from the admin console.',
    challenge: 'Let visitors find a domain and request it in seconds, with prices we control and no third-party storefront.',
    solution:
      'Searches query each registry directly through RDAP, the registries’ public lookup service, so results reflect the registry itself. Requests go straight into the admin console as leads, and prices per extension are set by administrators.',
    stack: ['Next.js', 'RDAP', 'MongoDB', 'Rate limiting'],
    outcomes: [
      'Availability from the registries, not from a cached list',
      'Domain requests arrive as leads ready to follow up',
      'Prices and featured extensions edited without a code change',
    ],
    published: true,
  },
  {
    slug: 'metlamarc-finance-console',
    name: 'Finance & Cash Flow Console',
    client: '',
    category: 'Software',
    icon: 'chart',
    summary: 'Money in and out by day, week, month and year, with receivables, expenses and a full transaction ledger.',
    challenge: 'See the company’s cash position at any moment without keeping a separate spreadsheet in step with invoicing.',
    solution:
      'Invoice payments are read directly from billing, never copied, and expenses and other income are recorded alongside them. Each currency is reported on its own, and access is limited to the administrators a super admin allows.',
    stack: ['Next.js', 'React', 'MongoDB', 'CSV export', 'Role-based access'],
    outcomes: [
      'Cash flow and money owed in one place',
      'Payments counted once, straight from invoices',
      'Every entry recorded in the audit log',
    ],
    published: true,
  },
]

export const publishedProjects = projects.filter((p) => p.published)
