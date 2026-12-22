// Places on the public website where an admin can add a photo
// (Admin portal > Website Photos). An empty slot shows nothing, so the site
// always looks finished. Shared by the website and the admin portal.

/** @type {{ slot: string; page: string; label: string; hint: string }[]} */
export const mediaSlots = [
  { slot: 'home-feature', page: 'Home', label: 'Team at work', hint: 'Wide photo of the team, office or a client engagement. Shown after the introduction.' },
  { slot: 'about-story', page: 'About', label: 'Our story', hint: 'Wide photo of the office, workspace or team. Shown under “Our story”.' },
  { slot: 'about-team', page: 'About', label: 'Leadership group photo', hint: 'Optional group photo shown above the leadership profiles.' },
  { slot: 'soc-labs-operations', page: 'SOC Labs', label: 'Security operations', hint: 'Photo of the operations area or analysts at work. Never show real dashboards or client data.' },
  { slot: 'hosting-infrastructure', page: 'Hosting', label: 'Infrastructure', hint: 'Photo of servers, racks or the infrastructure team.' },
  { slot: 'investors-company', page: 'Investors', label: 'Company', hint: 'Photo of leadership or the team for the investor page.' },
  { slot: 'contact-office', page: 'Contact', label: 'Office', hint: 'Photo of the office or reception.' },
]
