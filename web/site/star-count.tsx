import { StarIcon } from 'lucide-react'
import type { ComponentProps } from 'react'

import { cn } from '../src/ui/kit.tsx'
import { shortCount } from './counts.ts'

export type StarCountProps = Omit<ComponentProps<'span'>, 'children'> & {
  stars: number | null | undefined
  label?: string
  loadingLabel?: string
}

export function StarCount({
  stars,
  label = 'stars',
  loadingLabel = 'Loading',
  className,
  ...props
}: StarCountProps) {
  if (stars === null) return null
  return (
    <span
      data-slot="star-count"
      data-loading={stars === undefined || undefined}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full bg-bg-soft px-1.5 py-0.5 text-2xs text-fg-muted tabular-nums',
        className,
      )}
      {...props}
    >
      <StarIcon aria-hidden="true" className="size-3 shrink-0" />
      {stars === undefined ? (
        <>
          <span
            aria-hidden="true"
            className="inline-block h-3 w-[3ch] animate-pulse rounded-full bg-bg-hover motion-reduce:animate-none"
          />
          <span className="sr-only">{loadingLabel}</span>
        </>
      ) : (
        <span dir="ltr" className="min-w-[3ch] text-center">
          {shortCount(stars)}
          <span className="sr-only"> {label}</span>
        </span>
      )}
    </span>
  )
}
