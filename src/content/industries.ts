import type { IconName } from '@/components/ui/Icon'

export type Industry = {
  id: string
  name: string
  icon: IconName
  summary: string
  challenges: string[]
  help: string[]
}

export const industries: Industry[] = [
  {
    id: 'finance',
    name: 'Finance & Fintech',
    icon: 'chart',
    summary: 'Secure, performant platforms for trading, payments and financial services.',
    challenges: ['Strict security and audit expectations', 'Low tolerance for downtime', 'Payment and data integrations'],
    help: ['Security monitoring and assessments', 'Resilient hosting and infrastructure', 'Trading and financial platform engineering'],
  },
  {
    id: 'healthcare',
    name: 'Healthcare',
    icon: 'heart',
    summary: 'Reliable systems for environments where data privacy and availability matter every day.',
    challenges: ['Sensitive personal data', 'Legacy systems', 'Always-on operations'],
    help: ['Access control and data protection reviews', 'Operational software and integrations', 'Managed infrastructure and backups'],
  },
  {
    id: 'logistics',
    name: 'Logistics & Operations',
    icon: 'truck',
    summary: 'Tracking, field operations and automation for organisations that move goods and people.',
    challenges: ['Disconnected systems', 'Manual reporting', 'Field connectivity'],
    help: ['Operations and tracking platforms', 'Workflow automation', 'Mobile applications for field teams'],
  },
  {
    id: 'retail',
    name: 'Retail & E-commerce',
    icon: 'cart',
    summary: 'Online stores and customer platforms that stay fast and secure under load.',
    challenges: ['Payment security', 'Traffic peaks', 'Inventory and order integration'],
    help: ['E-commerce engineering', 'Performance-tuned hosting', 'Payment integration and monitoring'],
  },
  {
    id: 'faith-nonprofit',
    name: 'Faith & Non-profit',
    icon: 'users',
    summary: 'Digital platforms that help ministries and non-profits reach and serve their communities.',
    challenges: ['Limited technical staff', 'Tight budgets', 'Member data privacy'],
    help: ['Community and media platforms', 'Managed hosting and email', 'Simple, supported tools'],
  },
  {
    id: 'institutions',
    name: 'Institutions & Public Sector',
    icon: 'landmark',
    summary: 'Modernisation and security for institutions running critical public-facing services.',
    challenges: ['Legacy estates', 'Procurement and governance', 'Security obligations'],
    help: ['Technology assessments and roadmaps', 'Security operations', 'Infrastructure modernisation'],
  },
  {
    id: 'smes',
    name: 'Startups & SMEs',
    icon: 'rocket',
    summary: 'The right technology foundations, from first website to scalable product.',
    challenges: ['No in-house IT', 'Need to move quickly', 'Cost sensitivity'],
    help: ['Hosting, domains and email', 'MVP and product engineering', 'Fractional IT and security guidance'],
  },
]
