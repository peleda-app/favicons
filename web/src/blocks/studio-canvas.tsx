import type { ComponentProps, ReactNode } from 'react'

import { cn } from '../ui/kit.tsx'

export const dotGrid =
  'bg-[radial-gradient(var(--pl-color-border)_1px,transparent_1px)] bg-size-[20px_20px]'

export const checkerboard =
  'bg-[conic-gradient(var(--pl-color-bg-soft)_25%,var(--pl-color-surface)_0_50%,var(--pl-color-bg-soft)_0_75%,var(--pl-color-surface)_0)] bg-size-[16px_16px]'

export function StudioCanvas({ className, ...props }: ComponentProps<'main'>) {
  return (
    <main
      data-slot="studio-canvas"
      id="main"
      tabIndex={-1}
      className={cn(
        'relative flex min-h-72 min-w-0 flex-1 flex-col overflow-hidden bg-bg outline-none lg:h-auto lg:min-h-0',
        dotGrid,
        className,
      )}
      {...props}
    />
  )
}

export type IconPreviewProps = Omit<ComponentProps<'div'>, 'title'> & {
  title?: ReactNode
  surface: 'light' | 'dark' | 'checker'
  caption?: ReactNode
}

export function IconPreview({
  title,
  surface,
  caption,
  children,
  className,
  ...props
}: IconPreviewProps) {
  return (
    <div
      data-slot="icon-preview"
      className={cn('flex flex-1 flex-col items-center justify-center px-4 pt-6 pb-8', className)}
      {...props}
    >
      <div className="flex w-full max-w-60 flex-col gap-1.5">
        {title && <p className="truncate text-2xs text-fg-subtle">{title}</p>}
        <span
          data-scheme={surface === 'checker' ? undefined : surface}
          className={cn(
            'flex min-h-50 w-full flex-col items-center justify-center gap-3.5 rounded-xs px-4 py-6',
            surface === 'light' && 'bg-surface text-fg',
            surface === 'dark' && 'bg-bg text-fg ring-1 ring-border-subtle',
            surface === 'checker' && checkerboard,
          )}
        >
          {children}
          {caption && (
            <span className="max-w-full min-w-0 truncate text-sm font-semibold">{caption}</span>
          )}
        </span>
      </div>
    </div>
  )
}

export const HEADING_SPACE = 44

export function CanvasHeading({
  lead,
  text,
  covered = false,
  className,
  ...props
}: Omit<ComponentProps<'h1'>, 'children'> & {
  lead: ReactNode
  text: ReactNode
  covered?: boolean
}) {
  return (
    <h1
      data-slot="canvas-heading"
      className={cn(
        'pointer-events-none absolute start-4 end-4 top-5 z-10 text-sm font-medium text-fg-subtle transition-opacity duration-moderate-01 ease-productive sm:start-8',
        covered && 'lg:opacity-0',
        className,
      )}
      {...props}
    >
      {lead} <span className="text-fg">{text}</span>
    </h1>
  )
}
