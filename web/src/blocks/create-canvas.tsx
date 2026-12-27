import { Redo2Icon, Undo2Icon } from 'lucide-react'
import { type ReactNode, useState } from 'react'

import { createCopy as copy } from '../content/create.ts'
import type { CanvasViewState } from '../data/canvas-view.ts'
import { useZoneLines } from '../data/safe-zone.ts'
import type { Scheme } from '../lib/custom-colors.ts'
import { ZONE_SIZE, ZONE_STROKE, type ZoneLine } from '../lib/safe-zone.ts'
import type { Ground } from '../lib/studio-grid.ts'
import type { StudioVariant } from '../lib/studio.ts'
import { Button, cn, IconButton, Spinner } from '../ui/kit.tsx'
import { BoardCanvas } from './board-canvas.tsx'
import { type DrawIcon, Glyph } from './icon-previews.tsx'
import { checkerboard } from './studio-canvas.tsx'

function SafeZone({ lines }: { lines: readonly ZoneLine[] }) {
  return (
    <svg
      viewBox={`0 0 ${ZONE_SIZE} ${ZONE_SIZE}`}
      fill="none"
      strokeWidth={ZONE_STROKE}
      aria-hidden="true"
      data-slot="safe-zone"
      className="pointer-events-none absolute inset-0 size-full"
    >
      {lines.map(({ ink, path }) => (
        <path key={ink} d={path} stroke={ink} />
      ))}
    </svg>
  )
}

export const ARTBOARD = 'artboard'

export interface CreateCanvasProps {
  canvas: CanvasViewState
  preview: DrawIcon
  variant: StudioVariant
  scheme: Scheme
  name: string
  loading: boolean
  problem?: ReactNode
  onUndo: (() => void) | null
  onRedo: (() => void) | null
  strip: ReactNode
  children: ReactNode
}

export function CreateCanvas({
  canvas,
  preview,
  variant,
  scheme,
  name,
  loading,
  problem,
  onUndo,
  onRedo,
  strip,
  children,
}: CreateCanvasProps) {
  const [zone, setZone] = useState(true)
  const marked = zone && !loading && !problem
  const lines = useZoneLines(preview(variant, scheme), marked)
  const icon = (wanted: StudioVariant, ground: Ground, className: string) => (
    <Glyph {...preview(wanted, ground)} className={className} />
  )
  const bare = variant.shape === 'none'
  const artboard = (
    <span
      data-slot="artboard"
      {...(loading || problem ? {} : { role: 'img', 'aria-label': name })}
      aria-busy={loading || undefined}
      className={cn(
        'relative inline-flex size-44 shrink-0 items-center justify-center lg:size-80',
        bare && cn('rounded-md', checkerboard),
      )}
    >
      {loading ? (
        <Spinner size="lg" label={copy.loading} className="text-fg-subtle" />
      ) : problem ? (
        <span className="flex flex-col items-center gap-2 text-center text-xs text-fg-muted">
          {problem}
        </span>
      ) : (
        icon(variant, scheme, 'size-full')
      )}
      {marked && <SafeZone lines={lines} />}
    </span>
  )
  return (
    <>
      <div className="pointer-events-none z-10 flex shrink-0 justify-center gap-1.5 p-3 *:pointer-events-auto lg:absolute lg:inset-x-0 lg:top-0">
        <Button
          size="sm"
          variant={zone ? 'secondary' : 'ghost'}
          aria-pressed={zone}
          onClick={() => setZone(!zone)}
        >
          {copy.safeZone}
        </Button>
        <IconButton label={copy.undo} disabled={!onUndo} onClick={() => onUndo?.()} variant="ghost">
          <Undo2Icon aria-hidden="true" />
        </IconButton>
        <IconButton label={copy.redo} disabled={!onRedo} onClick={() => onRedo?.()} variant="ghost">
          <Redo2Icon aria-hidden="true" />
        </IconButton>
      </div>
      {strip}
      <div className="flex flex-1 items-center justify-center px-4 pt-6 pb-8 lg:hidden">
        {artboard}
      </div>
      <BoardCanvas canvas={canvas}>
        <div className="flex flex-col items-center gap-10 p-2">
          {children}
          <div data-tile={ARTBOARD} className="flex">
            {artboard}
          </div>
        </div>
      </BoardCanvas>
    </>
  )
}
