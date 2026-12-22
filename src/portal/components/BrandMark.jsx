import { useId } from 'react'

// Metlamarc Group logo for the portal (mirrors src/components/brand/Logo.tsx
// without depending on the website's Tailwind styles).
export function BrandMark({ size = 28 }) {
  const id = useId()
  return (
    <svg viewBox="0 0 48 32" height={size} width={(size * 48) / 32} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-a`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8ab8ff" />
          <stop offset="1" stopColor="#1d63ea" />
        </linearGradient>
        <linearGradient id={`${id}-b`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#34d6f2" />
          <stop offset="1" stopColor="#2e7bff" />
        </linearGradient>
      </defs>
      <path d="M2 30 14.5 3 27 30h-7.4L14.5 18.4 9.4 30Z" fill={`url(#${id}-a)`} />
      <path d="M21 30 33.5 3 46 30h-7.4L33.5 18.4 28.4 30Z" fill={`url(#${id}-b)`} />
    </svg>
  )
}

export function BrandLogo({ tone = 'light' }) {
  return (
    <span className={`brand-logo brand-logo-${tone}`}>
      <BrandMark />
      <span className="brand-logo-text">
        <span className="brand-logo-name">METLAMARC</span>
        <span className="brand-logo-sub">GROUP</span>
      </span>
    </span>
  )
}
