import { useId } from 'react'
import { cn } from '../ui/primitives'

/** Metlamarc mark: two interlocking peaks forming an "M", from the original wordmark. */
export function LogoMark({ className }: { className?: string }) {
  const id = useId()
  return (
    <svg viewBox="0 0 48 32" className={className} aria-hidden="true">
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

export function Logo({ tone = 'dark', className }: { tone?: 'dark' | 'light'; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark className="h-7 w-auto" />
      <span className="flex flex-col leading-none">
        <span className={cn('text-[1.05rem] font-extrabold tracking-[0.06em]', tone === 'dark' ? 'text-white' : 'text-ink-900')}>
          METLAMARC
        </span>
        <span className={cn('mt-1 text-[0.6rem] font-semibold tracking-[0.42em]', tone === 'dark' ? 'text-electric-300' : 'text-electric-600')}>
          GROUP
        </span>
      </span>
    </span>
  )
}
