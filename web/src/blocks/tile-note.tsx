import {
  ZOOM_EGG_IMAGE_SCALE,
  ZOOM_EGG_READABLE_SCALE,
  type ZoomEgg,
  zoomEggAppearance,
} from '../lib/zoom-egg.ts'
import squint from '../squint.svg' with { type: 'text' }
import { cn } from '../ui/kit.tsx'
import type { TileSurface } from './variant-grid.tsx'

const NOTE_IMAGE = `data:image/svg+xml,${encodeURIComponent(squint)}`

export interface TileNoteProps {
  egg: ZoomEgg
  surface: TileSurface
  scale: number
}

export function TileNote({ egg, surface, scale }: TileNoteProps) {
  const look = zoomEggAppearance(scale)
  return (
    <span
      data-slot="tile-note"
      aria-hidden={scale < ZOOM_EGG_READABLE_SCALE || undefined}
      className="pointer-events-none absolute inset-x-0 bottom-full flex justify-center pb-[0.4px]"
    >
      <span
        className={cn(
          'flex w-40 shrink-0 origin-bottom flex-col items-center gap-1.5 rounded-sm p-2 text-center',
          surface === 'light' ? 'bg-surface/95' : 'bg-bg-subtle/90',
        )}
        style={{
          transform: `scale(${look.scale})`,
          opacity: look.opacity,
          filter: `blur(${look.blur}px)`,
        }}
      >
        <span className="h-20 w-36 shrink-0 overflow-hidden rounded-xs">
          {scale >= ZOOM_EGG_IMAGE_SCALE && (
            <img
              src={NOTE_IMAGE}
              alt=""
              width={144}
              height={80}
              decoding="async"
              draggable={false}
              className="size-full"
            />
          )}
        </span>
        <span className="w-full font-mono text-xs leading-snug text-fg-subtle">
          {egg.text}
          {egg.face && (
            <>
              {' '}
              <span aria-hidden="true" className="inline-block whitespace-nowrap">
                {egg.face}
              </span>
            </>
          )}
        </span>
      </span>
    </span>
  )
}
