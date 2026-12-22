'use client'

import { Icon } from '@/components/ui/Icon'

export function PrintButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={className}>
      <Icon name="printer" className="size-4" /> Print or save as PDF
    </button>
  )
}
