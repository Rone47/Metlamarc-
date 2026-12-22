import type { IconName } from '@/components/ui/Icon'

export type Step = { title: string; text: string }

export type Service = {
  slug: string
  name: string
  short: string
  icon: IconName
  /** Where the card links. Most services use /services/[slug]; some have a dedicated page. */
  href: string
  /** Whether /services/[slug] should be generated. */
  hasDetailPage: boolean
  headline: string
  intro: string
  problem: { title: string; points: string[] }
  solution: { title: string; text: string; pillars: { title: string; text: string }[] }
  deliverables: string[]
  process: Step[]
  audience: string[]
  related: string[]
}

export const services: Service[] = [
  {
    slug: 'managed-infrastructure',
    name: 'Managed Infrastructure',
    short: 'Servers, networks, backups and operations, designed, run and monitored for you.',
    icon: 'server',
    href: '/services/managed-infrastructure/',
    hasDetailPage: true,
    headline: 'Infrastructure that stays up, stays patched and stays understood.',
    intro:
      'We design, operate and monitor the servers, networks and platforms your business depends on, so your team can focus on the work that actually earns revenue.',
    problem: {
      title: 'The problem',
      points: [
        'Critical systems run on servers nobody fully documents or owns.',
        'Patching, backups and certificate renewals happen only when someone remembers.',
        'Outages are discovered by customers before they are discovered by staff.',
        'Growth stalls because every new system adds unmanaged risk.',
      ],
    },
    solution: {
      title: 'How Metlamarc solves it',
      text: 'We take operational responsibility for your environment with clear runbooks, monitoring and change control: on your premises, in the cloud, or on Metlamarc-managed servers.',
      pillars: [
        { title: 'Design & build', text: 'Right-sized server, container and network architecture with documented configuration.' },
        { title: 'Operate', text: 'Patching, updates, user and access management, and controlled change windows.' },
        { title: 'Monitor', text: 'Health, capacity and availability monitoring with alerting routed to engineers.' },
        { title: 'Protect', text: 'Backups with tested restores, hardening baselines and optional SOC Labs security monitoring.' },
      ],
    },
    deliverables: [
      'Infrastructure assessment and documented inventory',
      'Hardened server and container baselines',
      'Monitoring dashboards and alert routing',
      'Backup policy with scheduled restore tests',
      'Patch and change-management schedule',
      'Monthly operations report',
    ],
    process: [
      { title: 'Assess', text: 'Inventory systems, dependencies, risks and current operating practices.' },
      { title: 'Stabilise', text: 'Close urgent gaps: backups, access, patching and monitoring coverage.' },
      { title: 'Transition', text: 'Document runbooks and move day-to-day operations to Metlamarc.' },
      { title: 'Operate & improve', text: 'Run the environment under an agreed service scope with regular reviews.' },
    ],
    audience: ['SMEs without a dedicated infrastructure team', 'Organisations running business-critical servers in-house', 'Teams migrating to managed or hosted environments'],
    related: ['cybersecurity', 'cloud-devops', 'hosting'],
  },
  {
    slug: 'cybersecurity',
    name: 'Cybersecurity & SOC Labs',
    short: 'Security monitoring, SIEM, vulnerability assessment and incident investigation.',
    icon: 'shield',
    href: '/soc-labs/',
    hasDetailPage: false,
    headline: 'Security operations from Metlamarc SOC Labs.',
    intro: 'See the SOC Labs page for full details.',
    problem: { title: '', points: [] },
    solution: { title: '', text: '', pillars: [] },
    deliverables: [],
    process: [],
    audience: [],
    related: [],
  },
  {
    slug: 'software-engineering',
    name: 'Software Engineering',
    short: 'Custom business platforms, web applications, portals and mobile products.',
    icon: 'code',
    href: '/services/software-engineering/',
    hasDetailPage: true,
    headline: 'Software built around how your business actually works.',
    intro:
      'From internal operations platforms to customer-facing web and mobile products, we engineer software that is secure, maintainable and ready to grow with you.',
    problem: {
      title: 'The problem',
      points: [
        'Off-the-shelf tools force teams into workarounds and spreadsheets.',
        'Previous builds were delivered without documentation, tests or a support path.',
        'Customer-facing products feel slow, fragile or insecure.',
        'Integrations between systems break silently.',
      ],
    },
    solution: {
      title: 'How Metlamarc solves it',
      text: 'We pair product thinking with disciplined engineering: clear requirements, modern stacks, security reviews and a supported path after launch.',
      pillars: [
        { title: 'Business platforms', text: 'Operations, inventory, finance, billing and workflow systems.' },
        { title: 'Web applications', text: 'Portals, SaaS products, e-commerce and corporate websites.' },
        { title: 'Mobile', text: 'iOS, Android and cross-platform applications.' },
        { title: 'Integrations & APIs', text: 'Payment, messaging, identity and third-party system integration.' },
      ],
    },
    deliverables: [
      'Requirements and solution design document',
      'Interactive prototypes for key flows',
      'Production application with source code ownership',
      'Automated tests and CI/CD pipeline',
      'Security review before launch',
      'Handover documentation and support plan',
    ],
    process: [
      { title: 'Discover', text: 'Clarify goals, users, constraints and success measures.' },
      { title: 'Design', text: 'Shape architecture, data model and user experience; agree scope and milestones.' },
      { title: 'Build & validate', text: 'Iterative delivery with regular demos, testing and review.' },
      { title: 'Launch & support', text: 'Deploy, monitor, and support through a maintenance agreement.' },
    ],
    audience: ['Businesses outgrowing spreadsheets and generic tools', 'Startups building an MVP or SaaS product', 'Organisations needing client portals or integrations'],
    related: ['cloud-devops', 'ai-automation', 'it-consulting'],
  },
  {
    slug: 'cloud-devops',
    name: 'Cloud & DevOps',
    short: 'Cloud architecture, CI/CD, containers and automation for reliable delivery.',
    icon: 'cloud',
    href: '/services/cloud-devops/',
    hasDetailPage: true,
    headline: 'Ship faster without trading away reliability.',
    intro:
      'We design cloud and container platforms, automate delivery pipelines and put observability in place so releases become routine rather than risky.',
    problem: {
      title: 'The problem',
      points: [
        'Deployments are manual, slow and depend on one person.',
        'Cloud bills grow without a clear view of what drives them.',
        'Environments drift apart, so bugs appear only in production.',
        'There is no reliable way to roll back a bad release.',
      ],
    },
    solution: {
      title: 'How Metlamarc solves it',
      text: 'We codify infrastructure, automate build and release, and introduce staging environments, monitoring and rollback as standard practice.',
      pillars: [
        { title: 'Cloud architecture', text: 'AWS, Azure, GCP or self-hosted platforms sized to real workloads.' },
        { title: 'Containers', text: 'Docker-based deployments with reverse proxy and TLS management.' },
        { title: 'CI/CD', text: 'Automated testing, builds and gated releases with rollback.' },
        { title: 'Observability', text: 'Metrics, logs and dashboards with Prometheus and Grafana.' },
      ],
    },
    deliverables: [
      'Target architecture and migration plan',
      'Infrastructure-as-code repositories',
      'CI/CD pipelines with staging environments',
      'Monitoring, logging and alerting setup',
      'Cost review and optimisation recommendations',
      'Runbooks and team enablement sessions',
    ],
    process: [
      { title: 'Review', text: 'Assess current environments, release process and costs.' },
      { title: 'Plan', text: 'Agree target architecture, migration order and risk controls.' },
      { title: 'Automate', text: 'Implement pipelines, infrastructure code and observability.' },
      { title: 'Hand over', text: 'Train your team, or continue under a managed service.' },
    ],
    audience: ['Product teams releasing frequently', 'Organisations planning a cloud migration', 'Teams with rising cloud costs'],
    related: ['managed-infrastructure', 'software-engineering', 'cybersecurity'],
  },
  {
    slug: 'hosting',
    name: 'Web, Hosting & Domains',
    short: 'Web hosting, VPS, managed servers, domains, SSL and business email.',
    icon: 'globe',
    href: '/hosting/',
    hasDetailPage: false,
    headline: '',
    intro: '',
    problem: { title: '', points: [] },
    solution: { title: '', text: '', pillars: [] },
    deliverables: [],
    process: [],
    audience: [],
    related: [],
  },
  {
    slug: 'it-consulting',
    name: 'IT Consulting & Transformation',
    short: 'Technology strategy, architecture reviews and digital transformation roadmaps.',
    icon: 'compass',
    href: '/services/it-consulting/',
    hasDetailPage: true,
    headline: 'Make technology decisions you will not have to undo.',
    intro:
      'We help leadership teams understand their technology estate, prioritise investment and plan transformation that delivers measurable business value.',
    problem: {
      title: 'The problem',
      points: [
        'Technology spend is growing but its business value is unclear.',
        'Systems were added one at a time, with no overall architecture.',
        'Security and compliance obligations are not well understood.',
        'Vendors give conflicting advice that serves their own products.',
      ],
    },
    solution: {
      title: 'How Metlamarc solves it',
      text: 'Independent, practical advice grounded in engineering experience, with the option to have the same team deliver the plan.',
      pillars: [
        { title: 'Technology assessment', text: 'Current-state review of systems, risks, costs and skills.' },
        { title: 'Architecture', text: 'Target architecture and integration strategy.' },
        { title: 'Roadmaps', text: 'Prioritised, costed transformation plans.' },
        { title: 'Vendor guidance', text: 'Requirements, evaluation and selection support.' },
      ],
    },
    deliverables: [
      'Current-state assessment report',
      'Risk register with prioritised actions',
      'Target architecture',
      'Phased transformation roadmap',
      'Vendor and solution evaluation',
      'Executive briefing',
    ],
    process: [
      { title: 'Listen', text: 'Interview stakeholders and understand business priorities.' },
      { title: 'Analyse', text: 'Review systems, processes, contracts and risks.' },
      { title: 'Recommend', text: 'Present options with costs, trade-offs and sequencing.' },
      { title: 'Enable', text: 'Support execution, or deliver it with Metlamarc teams.' },
    ],
    audience: ['Leadership teams planning technology investment', 'Institutions modernising legacy systems', 'Growing businesses formalising IT'],
    related: ['managed-infrastructure', 'software-engineering', 'cybersecurity'],
  },
  {
    slug: 'ai-automation',
    name: 'AI & Automation',
    short: 'Practical AI assistants, document workflows and process automation.',
    icon: 'spark',
    href: '/services/ai-automation/',
    hasDetailPage: true,
    headline: 'Automation that removes real work, not just adds a chatbot.',
    intro:
      'We identify repetitive, rules-heavy work in your organisation and apply automation and AI where it is reliable, secure and worth the investment.',
    problem: {
      title: 'The problem',
      points: [
        'Staff spend hours on data entry, reconciliation and copy-paste between systems.',
        'Customer questions repeat, but answers live across many documents.',
        'AI pilots stall because data, security or accuracy were not planned for.',
      ],
    },
    solution: {
      title: 'How Metlamarc solves it',
      text: 'We start from the business process, measure the opportunity, then build automation with human review where accuracy matters.',
      pillars: [
        { title: 'Workflow automation', text: 'Connect systems and remove manual hand-offs.' },
        { title: 'AI assistants', text: 'Assistants grounded in your own approved knowledge.' },
        { title: 'Document processing', text: 'Extract, classify and route information from documents.' },
        { title: 'Analytics', text: 'Reporting and forecasting from operational data.' },
      ],
    },
    deliverables: [
      'Automation opportunity assessment',
      'Data and security review',
      'Working pilot with success measures',
      'Production rollout with monitoring',
      'Human-review and escalation design',
      'Staff guidance and documentation',
    ],
    process: [
      { title: 'Identify', text: 'Map processes and estimate the value of automating each.' },
      { title: 'Pilot', text: 'Build a contained pilot and measure accuracy and time saved.' },
      { title: 'Scale', text: 'Harden, integrate and roll out what works.' },
      { title: 'Govern', text: 'Monitor quality, cost and security over time.' },
    ],
    audience: ['Operations-heavy businesses', 'Customer service and back-office teams', 'Organisations evaluating AI responsibly'],
    related: ['software-engineering', 'it-consulting', 'cloud-devops'],
  },
]

export const getService = (slug: string) => services.find((s) => s.slug === slug)
export const detailServices = services.filter((s) => s.hasDetailPage)
