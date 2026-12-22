const isProd = process.env.NODE_ENV === 'production'

// Security headers (previously set by the Render static site).
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://*.supabase.co https://res.cloudinary.com",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ')

const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  ...(isProd
    ? [
        { key: 'Content-Security-Policy', value: csp },
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
      ]
    : []),
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Runs as a Next.js server (portal API + MongoDB). Public pages are still
  // prerendered at build time.
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
  async redirects() {
    // Old portal URLs from the previous site.
    return [
      { source: '/admin', destination: '/portal/admin/', permanent: true },
      { source: '/client', destination: '/portal/client/', permanent: true },
      { source: '/invoices/:id', destination: '/portal/invoices/:id/', permanent: true },
      { source: '/quotes/:id', destination: '/portal/quotes/:id/', permanent: true },
    ]
  },
  async rewrites() {
    // The client/admin portal is a single client-side app.
    return [{ source: '/portal/:path+', destination: '/portal/' }]
  },
}

export default nextConfig
