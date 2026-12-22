import type { IconName } from '@/components/ui/Icon'

// Hosting catalogue.
//
// RULE (from the master spec): a plan's price and resource limits are shown
// ONLY when `verified: true`, meaning the owner has confirmed the resource
// limits and costs on the real server and in Paymenter. Until then the
// storefront shows "Request a quote" and orders go through the enquiry form.

export type Plan = {
  name: string
  summary: string
  features: string[]
  verified: boolean
  /** Only rendered when verified. */
  price?: { amount: number; currency: string; period: 'month' | 'year' }
  /** Only rendered when verified, e.g. { label: 'Storage', value: '50 GB NVMe' }. */
  specs?: { label: string; value: string }[]
  highlighted?: boolean
}

export type HostingCategory = {
  id: string
  name: string
  icon: IconName
  tagline: string
  description: string
  plans: Plan[]
}

export const hostingCategories: HostingCategory[] = [
  {
    id: 'web-hosting',
    name: 'Web Hosting',
    icon: 'globe',
    tagline: 'Fast, secure hosting for websites and web applications.',
    description: 'Managed hosting for business websites, WordPress and web applications, with SSL, backups and support included.',
    plans: [
      { name: 'Starter', summary: 'A single business website.', features: ['Free SSL certificate', 'Daily backups', 'Malware scanning', 'Email support'], verified: false },
      { name: 'Business', summary: 'Several sites with more resources.', features: ['Everything in Starter', 'Staging environment', 'Priority support', 'Performance caching'], verified: false, highlighted: true },
      { name: 'Commerce', summary: 'Online stores and high-traffic sites.', features: ['Everything in Business', 'Enhanced resources', 'Uptime monitoring', 'Security hardening'], verified: false },
    ],
  },
  {
    id: 'vps',
    name: 'VPS Hosting',
    icon: 'cpu',
    tagline: 'Dedicated resources and full control.',
    description: 'Virtual private servers with guaranteed resources, root access and optional management.',
    plans: [
      { name: 'VPS Standard', summary: 'Small applications and development.', features: ['Root access', 'Choice of Linux distribution', 'Snapshot backups', 'Private networking'], verified: false },
      { name: 'VPS Professional', summary: 'Production workloads.', features: ['Everything in Standard', 'More CPU and memory', 'Monitoring included', 'Priority support'], verified: false, highlighted: true },
      { name: 'VPS Performance', summary: 'Demanding databases and apps.', features: ['Everything in Professional', 'High-performance resources', 'Optional management', 'Optional SOC monitoring'], verified: false },
    ],
  },
  {
    id: 'managed-servers',
    name: 'Managed Servers',
    icon: 'server',
    tagline: 'We run the server. You run your business.',
    description: 'Fully managed servers including patching, monitoring, backups, hardening and incident response.',
    plans: [
      { name: 'Managed Server', summary: 'Scoped to your workload.', features: ['OS and security patching', 'Alerting routed to engineers', 'Tested backups', 'Hardening baseline', 'Monthly report'], verified: false },
    ],
  },
  {
    id: 'domains',
    name: 'Domains & SSL',
    icon: 'link',
    tagline: 'Register, transfer and secure your domains.',
    description: 'Domain registration and transfer, DNS management and SSL certificates, including .com, .co.ke and other popular extensions.',
    plans: [
      { name: 'Domain registration', summary: 'Register or transfer a domain.', features: ['DNS management', 'Renewal reminders', 'Transfer assistance'], verified: false },
      { name: 'SSL certificates', summary: 'Encrypt and authenticate your site.', features: ['Free automated certificates', 'Commercial certificates on request', 'Installation included'], verified: false },
    ],
  },
  {
    id: 'business-email',
    name: 'Business Email',
    icon: 'mail',
    tagline: 'Professional email on your own domain.',
    description: 'Reliable business email with spam filtering, mobile sync and migration from your existing provider.',
    plans: [
      { name: 'Business Email', summary: 'Per mailbox.', features: ['Your own domain', 'Spam and virus filtering', 'Webmail and mobile sync', 'Migration assistance'], verified: false },
    ],
  },
  {
    id: 'managed-infrastructure',
    name: 'Managed Infrastructure',
    icon: 'layers',
    tagline: 'Complete environments, operated by Metlamarc.',
    description: 'Multi-server environments, private networking, backups and monitoring designed and run under a service agreement.',
    plans: [
      { name: 'Custom environment', summary: 'Designed around your requirements.', features: ['Architecture design', 'Operations and monitoring', 'Backup and recovery', 'Optional SOC Labs coverage'], verified: false },
    ],
  },
]
