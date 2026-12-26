import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  useLayoutEffect,
  useRef,
} from 'react'

import { SettledIcon } from '../data/settled-icons.tsx'
import { cn, focusRing } from '../ui/kit.tsx'

export function SidePanel({ className, ...props }: ComponentProps<'aside'>) {
  return (
    <aside
      data-slot="side-panel"
      className={cn(
        'flex min-h-0 shrink-0 flex-col border-border bg-bg-subtle lg:w-64 lg:border-e',
        className,
      )}
      {...props}
    />
  )
}

export function PanelSection({ className, ...props }: ComponentProps<'section'>) {
  return (
    <section
      data-slot="panel-section"
      className={cn('flex min-h-0 flex-col border-border not-first:border-t', className)}
      {...props}
    />
  )
}

export function PanelHeading({ className, children, ...props }: ComponentProps<'h2'>) {
  return (
    <h2
      data-slot="panel-heading"
      className={cn(
        'shrink-0 truncate border-b border-border px-3.5 py-2.5 text-sm font-semibold text-fg',
        className,
      )}
      {...props}
    >
      {children}
    </h2>
  )
}

export function PanelScroll({
  footer,
  className,
  children,
  ...props
}: ComponentProps<'div'> & { footer?: ReactNode }) {
  return (
    <div
      data-slot="panel-scroll"
      className={cn(
        'flex min-h-0 flex-1 flex-col overflow-y-auto',
        footer ? 'scroll-pb-42' : null,
        className,
      )}
      {...props}
    >
      {children}
      {footer && (
        <div data-slot="panel-footer" className="sticky bottom-0 z-1 shrink-0 backdrop-blur-md">
          {footer}
        </div>
      )}
    </div>
  )
}

const rowKeys = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End'])

export function moveLayerFocus(event: KeyboardEvent<HTMLElement>): void {
  if (!rowKeys.has(event.key)) return
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-slot="layer-row"]')]
  if (!rows.length) return
  const at = rows.findIndex((row) => row === document.activeElement)
  const index =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? rows.length - 1
        : Math.min(rows.length - 1, Math.max(0, at + (event.key === 'ArrowDown' ? 1 : -1)))
  event.preventDefault()
  for (const row of rows) row.tabIndex = -1
  const target = rows[index]
  if (target) {
    target.tabIndex = 0
    target.focus()
  }
}

export function LayerList({ className, ...props }: ComponentProps<'div'>) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const rows = [...(ref.current?.querySelectorAll<HTMLElement>('[data-slot="layer-row"]') ?? [])]
    if (rows.some((row) => row.tabIndex === 0)) return
    const first = rows[0]
    if (first) first.tabIndex = 0
  })
  return (
    <div
      ref={ref}
      data-slot="layer-list"
      role="group"
      className={className}
      onKeyDown={moveLayerFocus}
      {...props}
    />
  )
}

export type LayerGroupProps = Omit<ComponentProps<'section'>, 'title'> & {
  title: ReactNode
  count?: number
}

export function LayerGroup({ title, count, children, className, ...props }: LayerGroupProps) {
  return (
    <section data-slot="layer-group" className={cn('flex flex-col', className)} {...props}>
      <h3 className="flex items-center gap-2 px-3.5 pt-3 pb-1 text-2xs text-fg-subtle">
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {count !== undefined && <span className="tabular-nums">{count}</span>}
      </h3>
      <ul className="flex flex-col">{children}</ul>
    </section>
  )
}

export type LayerRowProps = Omit<ComponentProps<'button'>, 'children'> & {
  name: string
  iconSrc?: string
  meta?: string
  selected?: boolean
}

export function LayerRow({
  name,
  iconSrc,
  meta,
  selected = false,
  className,
  ...props
}: LayerRowProps) {
  return (
    <li className="flex">
      <button
        type="button"
        data-slot="layer-row"
        aria-current={selected || undefined}
        tabIndex={selected ? 0 : -1}
        className={cn(
          'flex min-h-7 w-full min-w-0 items-center gap-2.5 px-3.5 py-1 text-start text-xs transition-colors duration-fast-02 ease-productive',
          selected ? 'bg-accent-subtle text-accent-subtle-fg' : 'text-fg hover:bg-bg-hover',
          focusRing,
          className,
        )}
        {...props}
      >
        <span className="inline-flex size-5 shrink-0 items-center justify-center">
          {iconSrc && <SettledIcon src={iconSrc} className="size-full object-contain" />}
        </span>
        <bdi dir="ltr" className="min-w-0 flex-1 truncate">
          {name}
        </bdi>
        {meta && <span className="shrink-0 font-mono text-2xs text-fg-subtle">{meta}</span>}
      </button>
    </li>
  )
}
