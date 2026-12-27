import { DownloadIcon } from 'lucide-react'
import type { ComponentProps, PointerEvent, ReactNode } from 'react'

import { Button, cn } from '../ui/kit.tsx'
import { checkerboard } from './studio-canvas.tsx'

export function VariantBoard({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="variant-board"
      className={cn(
        'grid grid-cols-[repeat(3,max-content)] items-start gap-x-20 gap-y-16 p-2',
        className,
      )}
      {...props}
    />
  )
}

export type VariantGroupProps = Omit<ComponentProps<'section'>, 'title'> & {
  title: ReactNode
  columns: number
}

export function VariantGroup({ title, columns, children, className, ...props }: VariantGroupProps) {
  return (
    <section data-slot="variant-group" className={cn('flex flex-col gap-4', className)} {...props}>
      <h2 className="min-w-0 truncate text-sm font-medium text-fg">{title}</h2>
      <div
        className="grid items-start gap-x-10 gap-y-12"
        style={{ gridTemplateColumns: `repeat(${columns}, 14rem)` }}
      >
        {children}
      </div>
    </section>
  )
}

export type TileSurface = 'light' | 'dark' | 'checker'

export type VariantTileProps = Omit<ComponentProps<'button'>, 'type' | 'title'> & {
  title: ReactNode
  surface: TileSurface
  caption?: ReactNode
  note?: ReactNode
  selected?: boolean
  actions?: ReactNode
}

export function VariantTile({
  title,
  surface,
  caption,
  note,
  selected = false,
  actions,
  children,
  className,
  style,
  'data-tile': tile,
  ...props
}: VariantTileProps & { 'data-tile'?: string }) {
  return (
    <div
      data-slot="variant-tile"
      data-tile={tile}
      data-selected={selected || undefined}
      className={cn('group/tile relative flex min-w-0 flex-col gap-1.5', className)}
      style={style}
    >
      <div className="flex min-h-6 min-w-0 items-center gap-1">
        <button
          type="button"
          aria-pressed={selected}
          className={cn(
            'shrink-0 rounded-xs text-start whitespace-nowrap text-2xs outline-none after:absolute after:inset-0 after:rounded-xs focus-visible:after:ring-3 focus-visible:after:ring-focus',
            selected ? 'text-accent' : 'text-fg-subtle group-hover/tile:text-fg',
          )}
          {...props}
        >
          {title}
        </button>
        {actions}
      </div>
      <span
        data-scheme={surface === 'checker' ? undefined : surface}
        className={cn(
          'pointer-events-none relative flex min-h-50 w-full flex-col items-center justify-center gap-3.5 rounded-xs px-4 py-6',
          surface === 'light' && 'bg-surface text-fg',
          surface === 'dark' && 'bg-bg text-fg ring-1 ring-border-subtle',
          surface === 'checker' && checkerboard,
          selected && 'outline-2 outline-offset-2 outline-accent',
        )}
      >
        <span className="relative inline-flex items-center justify-center">
          {note}
          {children}
        </span>
        {caption && (
          <span className="max-w-full min-w-0 truncate text-sm font-semibold">{caption}</span>
        )}
      </span>
    </div>
  )
}

export function DetailCard({
  title,
  className,
  children,
  ...props
}: ComponentProps<'div'> & { title: string }) {
  return (
    <div data-slot="detail-card" className="flex min-w-0 flex-col gap-1.5" {...props}>
      <h3 className="flex min-h-6 items-center text-2xs text-fg-subtle">{title}</h3>
      <div
        className={cn(
          'flex min-h-50 cursor-default flex-col justify-between gap-1 rounded-xs bg-bg-subtle px-3 py-2.5 ring-1 ring-border',
          className,
        )}
      >
        {children}
      </div>
    </div>
  )
}

export type TileActionsProps = Omit<ComponentProps<'div'>, 'children'> & {
  onDownload: (format: 'svg' | 'png' | 'webp') => void
  svgLabel: string
  pngLabel?: string
  webpLabel?: string
  raster?: boolean
  webp?: boolean
  busy?: boolean
}

export function TileActions({
  onDownload,
  svgLabel,
  pngLabel = 'Download PNG',
  webpLabel = 'Download WebP',
  raster = true,
  webp = false,
  busy = false,
  className,
  onPointerDown,
  ...props
}: TileActionsProps) {
  const stop = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation()
    onPointerDown?.(event)
  }
  return (
    <div
      data-slot="tile-actions"
      className={cn(
        'relative z-10 ms-auto flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-fast-02 ease-productive group-focus-within/tile:opacity-100 group-hover/tile:opacity-100 [@media(hover:none)]:opacity-100',
        className,
      )}
      onPointerDown={stop}
      {...props}
    >
      <Button
        size="xs"
        variant="ghost"
        aria-label={svgLabel}
        disabled={busy}
        onClick={() => onDownload('svg')}
      >
        <DownloadIcon aria-hidden="true" />
        SVG
      </Button>
      {raster && (
        <Button
          size="xs"
          variant="ghost"
          aria-label={pngLabel}
          disabled={busy}
          onClick={() => onDownload('png')}
        >
          PNG
        </Button>
      )}
      {raster && webp && (
        <Button
          size="xs"
          variant="ghost"
          aria-label={webpLabel}
          disabled={busy}
          onClick={() => onDownload('webp')}
        >
          WebP
        </Button>
      )}
    </div>
  )
}

export type SchemeSwapProps = Omit<ComponentProps<'span'>, 'children'> & {
  light: ReactNode
  dark: ReactNode
}

export function SchemeSwap({ light, dark, className, ...props }: SchemeSwapProps) {
  return (
    <span data-slot="scheme-swap" className={cn('contents', className)} {...props}>
      <span className="contents [@media(prefers-color-scheme:dark)]:hidden">{light}</span>
      <span className="hidden [@media(prefers-color-scheme:dark)]:contents">{dark}</span>
    </span>
  )
}
