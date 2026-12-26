import type { ComponentProps, CSSProperties, ReactNode } from 'react'

import { SettledIcon } from '../src/data/settled-icons.tsx'
import { cn } from '../src/ui/kit.tsx'
import { formatCount } from './counts.ts'

export type ServedBannerProps = Omit<ComponentProps<'div'>, 'children'> & {
  count: number | undefined
  label: ReactNode
  liveLabel: ReactNode
  icons?: readonly string[]
  loadingLabel?: string
}

const SECONDS_PER_ICON = 4
const ICON_PITCH = 30
const WIDEST_PANEL = 1024

export function ServedBanner({
  count,
  label,
  liveLabel,
  icons = [],
  loadingLabel = 'Loading',
  className,
  ...props
}: ServedBannerProps) {
  const repeats = icons.length > 0 ? Math.ceil(WIDEST_PANEL / (icons.length * ICON_PITCH)) : 0
  const half = Array.from({ length: repeats }, () => icons).flat()
  const motion: CSSProperties & { '--marquee': string } = {
    '--marquee': `marquee-start ${half.length * SECONDS_PER_ICON}s linear infinite`,
  }
  return (
    <div
      data-slot="served-banner"
      data-loading={count === undefined || undefined}
      className={cn('flex min-w-0 flex-col gap-3 py-3.5', className)}
      {...props}
    >
      {icons.length > 0 && (
        <span
          data-slot="served-icons"
          dir="ltr"
          aria-hidden="true"
          className="overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_14%,#000_86%,transparent)]"
        >
          <span className="flex w-max motion-safe:animate-[var(--marquee)]" style={motion}>
            {[...half, ...half].map((src, i) => (
              <SettledIcon
                key={i}
                src={src}
                width={22}
                height={22}
                draggable={false}
                className="me-2 size-5.5 shrink-0 object-contain"
              />
            ))}
          </span>
        </span>
      )}
      <span className="flex min-w-0 flex-col px-3.5">
        <span className="flex min-h-8 min-w-0 items-center">
          {count === undefined ? (
            <>
              <span
                aria-hidden="true"
                className="inline-block h-6 w-32 animate-pulse rounded-sm bg-bg-hover motion-reduce:animate-none"
              />
              <span className="sr-only">{loadingLabel}</span>
            </>
          ) : (
            <data
              value={count}
              dir="ltr"
              className={cn(
                'min-w-0 truncate font-semibold tracking-tight text-fg tabular-nums',
                count < 1_000_000_000 ? 'text-3xl' : 'text-lg',
              )}
            >
              {formatCount(count)}
            </data>
          )}
        </span>
        <span className="flex min-w-0 items-center justify-between gap-2 text-xs text-fg-subtle">
          <span className="min-w-0 truncate">{label}</span>
          <span className="inline-flex max-w-1/2 min-w-0 items-center gap-1.5 text-2xs text-green-soft-fg">
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-green-dot motion-safe:animate-pulse"
            />
            <span className="min-w-0 truncate">{liveLabel}</span>
          </span>
        </span>
      </span>
    </div>
  )
}
