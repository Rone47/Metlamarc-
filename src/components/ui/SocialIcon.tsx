import type { SVGProps } from 'react'

// Simple brand marks for social links. Drawn here (no external icon requests).

const Svg = ({ children, ...p }: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...p}>
    {children}
  </svg>
)

const Stroke = ({ children, ...p }: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>
    {children}
  </svg>
)

export function SocialIcon({ type, className }: { type: string; className?: string }) {
  switch (type) {
    case 'linkedin':
      return (
        <Svg className={className}>
          <path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9.75h4v11H3v-11Zm6.5 0h3.8v1.6h.05c.53-.95 1.83-1.95 3.77-1.95 4.03 0 4.78 2.5 4.78 5.75v5.6h-4v-4.97c0-1.18-.02-2.7-1.7-2.7-1.7 0-1.96 1.28-1.96 2.6v5.07h-4v-11Z" />
        </Svg>
      )
    case 'x':
      return (
        <Svg className={className}>
          <path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.78L17.75 3Zm-1.08 16.17h1.7L7.4 4.73H5.58l11.09 14.44Z" />
        </Svg>
      )
    case 'facebook':
      return (
        <Svg className={className}>
          <path d="M13.5 21.9v-7.4h2.5l.4-3h-2.9V9.6c0-.86.25-1.45 1.5-1.45h1.55V5.47A20.7 20.7 0 0 0 14.3 5.35c-2.24 0-3.78 1.37-3.78 3.88v2.27H8v3h2.52v7.4A10 10 0 1 1 13.5 21.9Z" />
        </Svg>
      )
    case 'instagram':
      return (
        <Stroke className={className}>
          <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.3" cy="6.7" r="0.6" fill="currentColor" stroke="none" />
        </Stroke>
      )
    case 'youtube':
      return (
        <Svg className={className}>
          <path d="M21.6 7.2a2.6 2.6 0 0 0-1.83-1.84C18.15 4.9 12 4.9 12 4.9s-6.15 0-7.77.46A2.6 2.6 0 0 0 2.4 7.2 27 27 0 0 0 2 12a27 27 0 0 0 .4 4.8 2.6 2.6 0 0 0 1.83 1.84c1.62.46 7.77.46 7.77.46s6.15 0 7.77-.46a2.6 2.6 0 0 0 1.83-1.84A27 27 0 0 0 22 12a27 27 0 0 0-.4-4.8ZM10 15.1V8.9l5.2 3.1L10 15.1Z" />
        </Svg>
      )
    case 'tiktok':
      return (
        <Svg className={className}>
          <path d="M16.6 3c.35 2.3 1.8 3.9 4.1 4.1v3.1a7.2 7.2 0 0 1-4.05-1.3v6.15A5.95 5.95 0 1 1 10.7 9.1v3.2a2.8 2.8 0 1 0 2.8 2.75V3h3.1Z" />
        </Svg>
      )
    case 'github':
      return (
        <Svg className={className}>
          <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.94.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
        </Svg>
      )
    case 'whatsapp':
      return (
        <Svg className={className}>
          <path d="M12 2.2a9.8 9.8 0 0 0-8.4 14.85L2.2 21.8l4.88-1.36A9.8 9.8 0 1 0 12 2.2Zm0 17.8a8 8 0 0 1-4.17-1.17l-.3-.18-2.9.8.82-2.8-.2-.31A8 8 0 1 1 12 20Zm4.42-5.98c-.24-.12-1.43-.7-1.65-.79-.22-.08-.38-.12-.54.12-.16.24-.62.79-.76.95-.14.16-.28.18-.52.06a6.6 6.6 0 0 1-3.27-2.86c-.25-.42.25-.4.7-1.3.08-.16.04-.3-.02-.42-.06-.12-.54-1.3-.74-1.78-.2-.47-.4-.4-.54-.41h-.46a.9.9 0 0 0-.64.3 2.7 2.7 0 0 0-.84 2c0 1.18.86 2.32.98 2.48.12.16 1.7 2.6 4.12 3.64 1.53.66 2.13.72 2.9.6.46-.07 1.43-.58 1.63-1.15.2-.57.2-1.05.14-1.15-.06-.1-.22-.16-.46-.28Z" />
        </Svg>
      )
    case 'threads':
      return (
        <Stroke className={className}>
          <path d="M16.8 11.3c-.4-2.6-2.1-3.8-4.4-3.8-2.5 0-4 1.6-4 1.6" />
          <path d="M19.5 7.5C18.2 4.6 15.6 3 12.1 3 6.9 3 4 6.6 4 12s2.9 9 8.1 9c4.4 0 7.4-2.5 7.4-5.6 0-3.4-3.3-4.6-6.4-4.3-2.3.2-3.8 1.4-3.6 3 .2 1.7 2 2.3 3.6 2.1 2.2-.3 3.6-2 3.6-5.2" />
        </Stroke>
      )
    case 'email':
      return (
        <Stroke className={className}>
          <rect x="3" y="5" width="18" height="14" rx="2.5" />
          <path d="m4 7 8 6 8-6" />
        </Stroke>
      )
    case 'website':
      return (
        <Stroke className={className}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
        </Stroke>
      )
    default:
      return (
        <Stroke className={className}>
          <path d="M10 14a4.5 4.5 0 0 0 6.4.4l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
          <path d="M14 10a4.5 4.5 0 0 0-6.4-.4l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
        </Stroke>
      )
  }
}
