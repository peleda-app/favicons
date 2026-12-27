import type { ComponentProps, ReactNode } from 'react'

import { cn } from '../ui/kit.tsx'

export type SponsorLinkProps = Omit<ComponentProps<'a'>, 'children'> & {
  fact: ReactNode
  action: ReactNode
}

export function EnergyCan({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path
        d="M7 2.5h6l1.5 2.5v10.5L13 17.5H7l-1.5-2V5z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M5.5 5h9" stroke="currentColor" strokeWidth="1.4" />
      <path d="M10.8 6.8 7.8 11.4h1.9l-.5 3.8 3-4.7h-1.9z" fill="currentColor" />
    </svg>
  )
}

export function SponsorLink({ fact, action, className, ...props }: SponsorLinkProps) {
  return (
    <a
      data-slot="sponsor-link"
      className={cn(
        'group/sponsor relative isolate flex min-w-0 shrink-0 items-center gap-2 bg-[linear-gradient(100deg,#ffc53dd9,#ff9a4ad9_50%,#ff8fa8d9)] px-3.5 py-2.25 text-xs text-[#2b1200]',
        'outline-none focus-visible:ring-3 focus-visible:ring-[#2b1200] focus-visible:ring-inset',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-1 bg-[linear-gradient(100deg,#ffffff59,#ffffff14)] opacity-0 transition-opacity duration-moderate-01 ease-productive group-hover/sponsor:opacity-100 group-focus-visible/sponsor:opacity-100"
      />
      <EnergyCan className="-ms-0.5 size-6.5 shrink-0" />
      <span className="flex min-w-0 flex-col">
        <span className="text-2xs text-balance text-[#4a2400]">{fact}</span>
        <span className="font-semibold">{action}</span>
      </span>
    </a>
  )
}
