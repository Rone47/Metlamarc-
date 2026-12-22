import type { Metadata } from 'next'
import PortalClient from './PortalClient'

export const metadata: Metadata = {
  title: 'Client & Admin Portal',
  robots: { index: false, follow: false },
}

export default function PortalPage() {
  return <PortalClient />
}
