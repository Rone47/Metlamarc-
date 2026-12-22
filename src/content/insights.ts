// Insights articles. TODO(owner): review each article before launch.

export type Block = { type: 'p'; text: string } | { type: 'h2'; text: string } | { type: 'ul'; items: string[] }

export type Article = {
  slug: string
  title: string
  excerpt: string
  category: 'Security' | 'Infrastructure' | 'Engineering'
  date: string // ISO
  readMinutes: number
  body: Block[]
}

export const articles: Article[] = [
  {
    slug: 'what-a-soc-does-for-a-growing-business',
    title: 'What a Security Operations Centre actually does for a growing business',
    excerpt:
      'A SOC is not just a wall of screens. It is a repeatable process for noticing, understanding and acting on security events before they become incidents.',
    category: 'Security',
    date: '2026-12-01',
    readMinutes: 5,
    body: [
      { type: 'p', text: 'Most organisations already produce the evidence they would need to spot an attack: server logs, login records, firewall events, endpoint alerts. The problem is that nobody is looking at it consistently. A Security Operations Centre (SOC) exists to close that gap.' },
      { type: 'h2', text: 'Collect: one place for security telemetry' },
      { type: 'p', text: 'The first job is to gather logs and events from servers, endpoints, cloud services and network devices into a SIEM (Security Information and Event Management) platform. Metlamarc SOC Labs uses Wazuh, an open-source SIEM and extended detection platform, for this layer.' },
      { type: 'h2', text: 'Detect: rules tuned to your environment' },
      { type: 'p', text: 'Raw logs are noise. Detection rules turn them into meaningful alerts: repeated failed logins, unexpected privilege changes, file integrity changes on critical paths, known-vulnerable software. Tuning matters: an untuned SIEM produces so many false alarms that real ones get ignored.' },
      { type: 'h2', text: 'Investigate and respond' },
      { type: 'p', text: 'When an alert fires, an analyst establishes what happened, what was affected, and what should be done. Good SOC work ends with a clear recommendation or action, not just a ticket.' },
      { type: 'h2', text: 'Report and improve' },
      { type: 'ul', items: ['Regular reports on alerts, trends and open risks', 'Vulnerability findings prioritised by real exposure', 'Recommendations that reduce future alert volume'] },
      { type: 'p', text: 'For a growing business, the value of a SOC is confidence: knowing that if something goes wrong, it will be noticed quickly and handled by people who understand your systems.' },
    ],
  },
  {
    slug: 'shared-hosting-vps-or-managed-server',
    title: 'Shared hosting, VPS or managed server: choosing the right home for your application',
    excerpt:
      'The right hosting depends less on traffic than on who will be responsible for keeping the server patched, backed up and secure.',
    category: 'Infrastructure',
    date: '2026-11-18',
    readMinutes: 4,
    body: [
      { type: 'p', text: 'Hosting decisions are often made on price alone. A better question is: who is responsible for the server when something goes wrong at 2 a.m.?' },
      { type: 'h2', text: 'Web hosting' },
      { type: 'p', text: 'Best for business websites and standard applications. The provider manages the server, security updates and backups. You manage your site content. It is the simplest and most cost-effective option for most small organisations.' },
      { type: 'h2', text: 'VPS hosting' },
      { type: 'p', text: 'A virtual private server gives you dedicated resources and full control. That control comes with responsibility: operating system updates, firewall configuration, backups and monitoring are yours unless you add management.' },
      { type: 'h2', text: 'Managed servers' },
      { type: 'p', text: 'A managed server combines dedicated resources with an operations team. Patching, monitoring, hardening, backups and incident response are handled for you under an agreed scope.' },
      { type: 'h2', text: 'A simple rule of thumb' },
      { type: 'ul', items: ['No technical staff: web hosting or a managed server', 'Developers who want control and accept responsibility: VPS', 'Business-critical workloads: managed server with security monitoring'] },
    ],
  },
  {
    slug: 'security-checklist-before-launching-a-web-app',
    title: 'A practical security checklist before you launch a web application',
    excerpt: 'Ten checks that prevent the most common, most avoidable security problems in new web applications.',
    category: 'Engineering',
    date: '2026-11-04',
    readMinutes: 4,
    body: [
      { type: 'p', text: 'Most security incidents in new applications are not sophisticated. They come from a handful of predictable gaps. Before launch, check these:' },
      {
        type: 'ul',
        items: [
          'Every data query enforces who is allowed to see what, on the server or in the database, never only in the browser.',
          'Secrets and API keys are kept out of source control and out of frontend bundles.',
          'Administrator accounts use multi-factor authentication.',
          'Passwords have a sensible minimum length and login is rate-limited.',
          'Inputs are validated on the server.',
          'HTTPS is enforced, with security headers such as HSTS and a Content Security Policy.',
          'Payments are confirmed server-side from the payment provider, never from the browser.',
          'Financial and administrative actions are written to an audit log.',
          'Dependencies are scanned for known vulnerabilities.',
          'Backups exist, and a restore has actually been tested.',
        ],
      },
      { type: 'p', text: 'None of these require a large budget. They require deciding, early, that security is part of the definition of done.' },
    ],
  },
]

export const getArticle = (slug: string) => articles.find((a) => a.slug === slug)
