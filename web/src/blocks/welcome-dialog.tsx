import type { ComponentProps, CSSProperties, ReactNode } from 'react'

import { SettledIcon } from '../data/settled-icons.tsx'
import { Button, cn, Dialog } from '../ui/kit.tsx'
import { dotGrid } from './studio-canvas.tsx'

export type MarqueeRowProps = Omit<ComponentProps<'div'>, 'children'> & {
  icons: readonly { readonly key: string; readonly src: string }[]
  direction?: 'start' | 'end'
  duration?: number
}

export function MarqueeRow({
  icons,
  direction = 'start',
  duration = 40,
  className,
  style,
  ...props
}: MarqueeRowProps) {
  const doubled = [...icons, ...icons]
  return (
    <div
      data-slot="marquee-row"
      dir="ltr"
      className={cn('flex w-max motion-safe:animate-[var(--marquee)]', className)}
      style={
        {
          '--marquee': `${direction === 'start' ? 'marquee-start' : 'marquee-end'} ${duration}s linear infinite`,
          ...style,
        } as CSSProperties
      }
      {...props}
    >
      {doubled.map((icon, i) => (
        <span
          key={`${icon.key}-${i}`}
          className="me-3.5 inline-flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-bg-soft"
        >
          <SettledIcon src={icon.src} draggable={false} className="size-full object-contain" />
        </span>
      ))}
    </div>
  )
}

export function MarqueeArt({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="marquee-art"
      aria-hidden="true"
      className={cn(
        'flex w-full flex-col gap-3.5 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_15%,#000_85%,transparent)]',
        className,
      )}
      {...props}
    />
  )
}

function SlideArt({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="slide-art"
      className={cn(
        'flex h-55 items-center justify-center gap-4.5 overflow-hidden border-b border-border bg-bg',
        dotGrid,
        className,
      )}
      {...props}
    />
  )
}

export function SlideStats({
  stats,
  className,
  ...props
}: Omit<ComponentProps<'dl'>, 'children'> & {
  stats: readonly { readonly value: string; readonly label: string }[]
}) {
  if (stats.length === 0) return null
  return (
    <dl
      data-slot="slide-stats"
      className={cn('flex flex-wrap gap-x-7 gap-y-3', className)}
      {...props}
    >
      {stats.map((stat) => (
        <div key={stat.label} className="flex min-w-0 flex-col-reverse">
          <dt className="text-xs text-fg-subtle">{stat.label}</dt>
          <dd dir="ltr" className="text-2xl font-bold tracking-tight text-fg tabular-nums">
            {stat.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function StepDots({
  count,
  current,
  label = 'Step',
  className,
  ...props
}: Omit<ComponentProps<'div'>, 'children'> & { count: number; current: number; label?: string }) {
  return (
    <div
      data-slot="step-dots"
      role="img"
      aria-label={`${label} ${current + 1} / ${count}`}
      className={cn('flex gap-1.25', className)}
      {...props}
    >
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={cn(
            'h-1.5 rounded-full transition-[width,background-color] duration-fast-02 ease-productive',
            i === current ? 'w-5.5 bg-accent' : 'w-1.5 bg-border-strong',
          )}
        />
      ))}
    </div>
  )
}

export type WelcomeDialogProps = {
  open: boolean
  art: ReactNode
  kicker: string
  title: string
  text: string
  stats?: readonly { readonly value: string; readonly label: string }[]
  step: number
  steps: number
  cta: string
  skipLabel?: string
  stepLabel?: string
  onNext: () => void
  onSkip: () => void
}

export function WelcomeDialog({
  open,
  art,
  kicker,
  title,
  text,
  stats = [],
  step,
  steps,
  cta,
  skipLabel = 'Skip',
  stepLabel = 'Step',
  onNext,
  onSkip,
}: WelcomeDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onSkip}
      labelledBy="welcome-title"
      describedBy="welcome-text"
      className="max-w-130"
    >
      <SlideArt>{art}</SlideArt>
      <div className="flex flex-col gap-3 px-7 pt-6 pb-5.5">
        <p dir="ltr" className="font-mono text-2xs text-accent">
          {kicker}
        </p>
        <h2 id="welcome-title" className="text-3xl leading-tight font-bold tracking-tight">
          {title}
        </h2>
        <p id="welcome-text" className="text-base leading-relaxed text-fg-muted">
          {text}
        </p>
        <SlideStats stats={stats} />
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <StepDots count={steps} current={step} label={stepLabel} />
          <Button variant="ghost" className="ms-auto" onClick={onSkip}>
            {skipLabel}
          </Button>
          <Button variant="primary" onClick={onNext}>
            {cta}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
