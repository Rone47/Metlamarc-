'use client'

import { useEffect, useState } from 'react'
import { Container, cn } from '@/components/ui/primitives'
import { getSiteMedia, type SiteMedia } from '@/lib/siteContent'

/**
 * A wide photo managed from Admin > Website Photos. Renders nothing until an
 * admin uploads an image for the slot, so the page never shows a placeholder.
 */
export function PhotoBand({
  slot,
  caption,
  className,
  contained = true,
  spaced = false,
}: {
  slot: string
  caption?: string
  className?: string
  contained?: boolean
  /** Adds top spacing, only when a photo is shown. */
  spaced?: boolean
}) {
  const [media, setMedia] = useState<SiteMedia | null>(null)

  useEffect(() => {
    let active = true
    getSiteMedia().then((all) => active && setMedia(all[slot] ?? null))
    return () => {
      active = false
    }
  }, [slot])

  if (!media) return null

  const figure = (
    <figure className={cn('animate-fade-up overflow-hidden rounded-[var(--radius-card)] border border-mist-200 bg-mist-100 shadow-sm', className)}>
      <img src={media.image_url} alt={media.alt} loading="lazy" decoding="async" className="aspect-[21/9] w-full object-cover" />
      {caption ? <figcaption className="bg-white px-5 py-3 text-sm text-slate-600">{caption}</figcaption> : null}
    </figure>
  )

  return contained ? <Container className={spaced ? 'mt-14' : undefined}>{figure}</Container> : figure
}
