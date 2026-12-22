import type { IconName } from '@/components/ui/Icon'

// Hardware categories Metlamarc sources. Item listings come from the admin catalog.
export const hardwareCategories: { value: string; label: string; icon: IconName; text: string }[] = [
  { value: 'laptops', label: 'Laptops & Workstations', icon: 'laptop', text: 'Business laptops and engineering workstations, imaged and ready to deploy.' },
  { value: 'desktops', label: 'Desktops & Monitors', icon: 'monitor', text: 'Office desktops, all-in-ones and displays for teams of any size.' },
  { value: 'servers', label: 'Servers', icon: 'server', text: 'Rack and tower servers specified for your workloads, with warranty options.' },
  { value: 'networking', label: 'Networking', icon: 'router', text: 'Switches, routers, firewalls and Wi-Fi access points, configured on delivery.' },
  { value: 'storage', label: 'Storage & Backup', icon: 'harddrive', text: 'NAS, SAN, drives and backup appliances sized for growth and recovery.' },
  { value: 'security', label: 'CCTV & Physical Security', icon: 'cctv', text: 'IP cameras, recorders and access control for offices and sites.' },
  { value: 'power', label: 'Power & UPS', icon: 'battery', text: 'UPS units, PDUs and power protection for server rooms and offices.' },
  { value: 'peripherals', label: 'Peripherals & Accessories', icon: 'keyboard', text: 'Printers, docks, headsets, cabling and everyday accessories.' },
  { value: 'software', label: 'Software & Licences', icon: 'database', text: 'Operating system, productivity and security licences, properly assigned.' },
  { value: 'other', label: 'Something else', icon: 'package', text: 'Specialised equipment? Describe it and we will find it.' },
]

export const categoryLabel = (value: string) => hardwareCategories.find((c) => c.value === value)?.label || 'Other'
