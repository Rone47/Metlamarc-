'use client'

import dynamic from 'next/dynamic'

// The portal is a browser-only React Router app (Supabase auth lives in the
// browser), so it is never server-rendered.
const PortalApp = dynamic(() => import('@/portal/PortalApp'), {
  ssr: false,
  loading: () => (
    <div
      role="status"
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        background: 'radial-gradient(120% 80% at 0% 0%, #0f2a5c 0%, #071230 45%, #030817 100%)',
        color: '#c7d2e4',
        fontFamily: 'var(--font-geist), system-ui, sans-serif',
        fontSize: '0.95rem',
        letterSpacing: '0.02em',
      }}
    >
      Loading secure portal…
    </div>
  ),
})

export default function PortalClient() {
  return <PortalApp />
}
