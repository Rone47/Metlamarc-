import type { IconName } from '@/components/ui/Icon'

// SOC Labs service catalogue. Coverage, response times and scope for each
// engagement are agreed in the service agreement; nothing here promises a
// specific uptime, certification or response time.

export type SocService = { icon: IconName; title: string; text: string; points: string[] }
export type SocDomain = { id: string; eyebrow: string; title: string; lead: string; services: SocService[] }

export const socDomains: SocDomain[] = [
  {
    id: 'detect-respond',
    eyebrow: 'Detect and respond',
    title: 'See threats early and act fast.',
    lead: 'Monitoring, detection and response across servers, endpoints, cloud and network.',
    services: [
      { icon: 'activity', title: 'Managed detection and response', text: 'Analysts watch your security events, triage alerts and escalate what matters.', points: ['Alert triage and escalation', 'Agreed coverage hours', 'Response playbooks'] },
      { icon: 'radar', title: 'SIEM with Wazuh', text: 'Central log collection and correlation with detection rules tuned to your environment.', points: ['Log collection and retention', 'Rule tuning', 'File integrity monitoring'] },
      { icon: 'laptop', title: 'Endpoint protection (EDR)', text: 'Protection and visibility on laptops, desktops and servers.', points: ['Malware and ransomware detection', 'Device isolation on compromise', 'Policy and agent management'] },
      { icon: 'search', title: 'Threat hunting', text: 'Proactive searches for attackers who slipped past automated alerts.', points: ['Hypothesis-led hunts', 'Indicators of compromise sweeps', 'Findings with next steps'] },
      { icon: 'siren', title: 'Incident response', text: 'Contain, investigate and recover when an incident happens, on demand or on retainer.', points: ['Rapid scoping call', 'Containment and eradication', 'Recovery and lessons learned'] },
      { icon: 'scan', title: 'Digital forensics', text: 'Evidence collection and analysis to establish exactly what happened.', points: ['Timeline reconstruction', 'Scope and impact analysis', 'Report for management or legal'] },
      { icon: 'eye', title: 'Threat intelligence', text: 'Relevant threat information for your sector and technology, turned into action.', points: ['Brand and domain monitoring', 'Leaked credential alerts', 'Advisories for your stack'] },
      { icon: 'server', title: 'Infrastructure monitoring', text: 'Availability, capacity and performance monitoring alongside security telemetry.', points: ['Health and capacity alerts', 'Service availability checks', 'Certificate expiry tracking'] },
    ],
  },
  {
    id: 'prevent-harden',
    eyebrow: 'Prevent and harden',
    title: 'Close the gaps before attackers find them.',
    lead: 'Find weaknesses, fix them, and keep systems configured securely.',
    services: [
      { icon: 'bug', title: 'Vulnerability management', text: 'Regular scanning with findings ranked by real exposure, not raw scanner output.', points: ['Internal and external scans', 'Risk-ranked findings', 'Re-test after fixes'] },
      { icon: 'wrench', title: 'Patch management', text: 'We recommend, test and apply updates for operating systems, applications and plugins.', points: ['Patch schedule and reporting', 'Emergency patching for critical flaws', 'Rollback plan for every change'] },
      { icon: 'target', title: 'Penetration testing', text: 'Controlled attacks on your network, web apps and APIs to prove what is exploitable.', points: ['External, internal and web scopes', 'Clear rules of engagement', 'Findings, fixes and re-test'] },
      { icon: 'checklist', title: 'Secure configuration', text: 'Servers, cloud and network devices hardened against recognised benchmarks such as CIS.', points: ['Baseline review', 'Hardening changes', 'Drift detection'] },
      { icon: 'mail', title: 'Email security', text: 'Stop spoofing and phishing with properly configured email authentication and filtering.', points: ['SPF, DKIM and DMARC', 'Phishing and spam filtering', 'Spoofing reports'] },
      { icon: 'cloud', title: 'Cloud security', text: 'Review and secure cloud accounts, storage, networking and identities.', points: ['Misconfiguration review', 'Least-privilege access', 'Logging and alerts'] },
      { icon: 'firewall', title: 'Network security', text: 'Firewalls, VPNs and segmentation that limit what an attacker can reach.', points: ['Firewall rule review', 'Secure remote access', 'Network segmentation'] },
      { icon: 'key', title: 'Identity and access', text: 'Strong sign-in and tight permissions for staff, admins and service accounts.', points: ['Multi-factor authentication', 'Privileged access control', 'Joiner, mover and leaver checks'] },
    ],
  },
  {
    id: 'web-security',
    eyebrow: 'Website and application security',
    title: 'Websites protected from malware and attacks.',
    lead: 'We protect business websites and web applications, clean them when they are hit, and patch them so it does not happen again.',
    services: [
      { icon: 'shield-alert', title: 'Malware scanning and removal', text: 'Find and remove malware, backdoors, injected spam and malicious redirects.', points: ['Full file and database scan', 'Backdoor and web shell removal', 'Blacklist and search warning removal'] },
      { icon: 'firewall', title: 'Web application firewall', text: 'Block common attacks such as SQL injection, cross-site scripting and bad bots before they reach your site.', points: ['WAF rules and bot protection', 'Rate limiting for logins and forms', 'DDoS mitigation through the edge'] },
      { icon: 'wrench', title: 'Website patching', text: 'Core, theme, plugin and server updates applied safely, with a backup first.', points: ['WordPress and CMS updates', 'Dependency and library updates', 'Test, apply and verify'] },
      { icon: 'lock', title: 'Website hardening', text: 'Configuration changes that make a site much harder to break into.', points: ['TLS and security headers', 'Admin area protection and 2FA', 'File permission and upload controls'] },
      { icon: 'bug', title: 'Web and API vulnerability testing', text: 'Test your site and APIs against the OWASP Top 10 and fix what we find.', points: ['Authenticated testing', 'Business logic checks', 'Fix guidance for developers'] },
      { icon: 'eye', title: 'Uptime and defacement monitoring', text: 'Know immediately when a site goes down, changes unexpectedly or its certificate is about to expire.', points: ['Uptime checks', 'Content change alerts', 'SSL expiry alerts'] },
      { icon: 'refresh', title: 'Hacked site recovery', text: 'Restore a compromised site to a clean, working state and find out how it happened.', points: ['Clean restore from backup', 'Root cause analysis', 'Hardening so it does not recur'] },
      { icon: 'code', title: 'Secure development (DevSecOps)', text: 'Security built into how your software is written, reviewed and deployed.', points: ['Secure code review', 'Dependency scanning in CI', 'Secrets management'] },
    ],
  },
  {
    id: 'govern-recover',
    eyebrow: 'Govern, train and recover',
    title: 'Policies, people and resilience.',
    lead: 'Security is also about decisions, habits and being able to recover.',
    services: [
      { icon: 'file', title: 'Security reports', text: 'Clear reports for technical teams and leadership: what we saw, what it means, what to do.', points: ['Regular activity summaries', 'Open risk register', 'Executive briefings'] },
      { icon: 'chart', title: 'Risk assessment', text: 'Identify your most important assets and the risks to them, then plan what to do first.', points: ['Asset and data mapping', 'Risk scoring', 'Prioritised roadmap'] },
      { icon: 'landmark', title: 'Compliance readiness', text: 'Prepare for data protection and security standards, such as the Kenya Data Protection Act, ISO 27001 and PCI DSS.', points: ['Gap assessment', 'Policies and controls', 'Evidence for auditors'] },
      { icon: 'training', title: 'Security awareness training', text: 'Practical training that helps staff spot phishing, scams and unsafe behaviour.', points: ['Short role-based sessions', 'Phishing simulations', 'Progress reporting'] },
      { icon: 'briefcase', title: 'Virtual CISO and advisory', text: 'Senior security guidance on demand, without a full-time hire.', points: ['Security strategy and budget', 'Board and vendor questions', 'Policy ownership'] },
      { icon: 'database', title: 'Backup and disaster recovery', text: 'Backups that are tested, isolated from attackers and fast to restore.', points: ['Backup design and testing', 'Ransomware-resistant copies', 'Recovery runbooks'] },
      { icon: 'layers', title: 'Business continuity planning', text: 'Plans that keep critical services running through an incident or outage.', points: ['Impact analysis', 'Continuity plans', 'Tabletop exercises'] },
      { icon: 'users', title: 'Third-party risk', text: 'Check that suppliers and software vendors meet your security expectations.', points: ['Vendor questionnaires', 'Contract security clauses', 'Ongoing reviews'] },
    ],
  },
]

/** How we handle a website that has been hacked or infected. */
export const webIncidentSteps = [
  { title: 'Detect', text: 'Monitoring, scans or your report tell us something is wrong.' },
  { title: 'Contain', text: 'Put the site behind protection or maintenance and stop the damage spreading.' },
  { title: 'Clean', text: 'Remove malware, backdoors and injected content, or restore a clean backup.' },
  { title: 'Patch', text: 'Update the vulnerable software and close the hole the attacker used.' },
  { title: 'Harden', text: 'Firewall rules, stronger access and safer settings to prevent a repeat.' },
  { title: 'Monitor', text: 'Watch closely afterwards and report what happened and what changed.' },
]

export const socEngagements: { name: string; tag: string; text: string; points: string[]; topic: string; featured?: boolean }[] = [
  { name: 'Security Assessment', tag: 'Start here', text: 'A one-off review of your exposure with a prioritised remediation report.', points: ['Scoping workshop', 'Vulnerability and configuration review', 'Findings report and debrief'], topic: 'soc-assessment' },
  { name: 'Managed Monitoring', tag: 'Ongoing', text: 'Continuous monitoring with alert triage, escalation and regular reporting.', points: ['Agent onboarding and tuning', 'Alert triage and escalation', 'Regular security reports'], topic: 'soc-monitoring', featured: true },
  { name: 'Website Protection', tag: 'Ongoing', text: 'Firewall, malware scanning, patching and monitoring for your websites.', points: ['WAF and bot protection', 'Malware scans and cleanup', 'Managed updates'], topic: 'website-protection' },
  { name: 'Incident Response', tag: 'On demand', text: 'Help when you suspect a compromise, or a retainer so we are ready in advance.', points: ['Rapid scoping call', 'Containment and investigation', 'Recovery and report'], topic: 'incident-response' },
  { name: 'Penetration Test', tag: 'Project', text: 'A scoped, controlled test of your network, website or app.', points: ['Rules of engagement', 'Exploitation and evidence', 'Fixes and re-test'], topic: 'penetration-test' },
  { name: 'Security Advisory', tag: 'Retainer', text: 'Virtual CISO guidance, policies, training and compliance readiness.', points: ['Strategy and roadmap', 'Policies and training', 'Compliance readiness'], topic: 'security-advisory' },
]
