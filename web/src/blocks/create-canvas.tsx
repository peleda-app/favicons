import { Redo2Icon, Undo2Icon } from 'lucide-react'
import { type ReactNode, useState } from 'react'

import { createCopy as copy } from '../content/create.ts'
import { iconSetCopy } from '../content/icon-set.ts'
import type { Scheme } from '../lib/custom-colors.ts'
import { macVariant, phoneVariant } from '../lib/icon-set.ts'
import type { Ground } from '../lib/studio-grid.ts'
import type { StudioVariant } from '../lib/studio.ts'
import { Button, cn, IconButton, Spinner } from '../ui/kit.tsx'
import { Glyph, HomeScreen, type IconImage, iosMask, Neighbour, Scene, Tab } from './icon-set.tsx'
import { checkerboard } from './studio-canvas.tsx'

function SafeZone() {
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      stroke="#ffffff"
      strokeWidth="1"
      strokeDasharray="4 3"
      vectorEffect="non-scaling-stroke"
      className="pointer-events-none absolute inset-0 size-full mix-blend-difference"
    >
      <circle cx="50" cy="50" r="40" vectorEffect="non-scaling-stroke" />
      <path d="M50 0v100M0 50h100" opacity=".45" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export interface CreateCanvasProps {
  preview: (variant: StudioVariant, ground: Ground) => IconImage
  variant: StudioVariant
  scheme: Scheme
  name: string
  loading: boolean
  problem?: ReactNode
  onUndo: (() => void) | null
  onRedo: (() => void) | null
}

export function CreateCanvas({
  preview,
  variant,
  scheme,
  name,
  loading,
  problem,
  onUndo,
  onRedo,
}: CreateCanvasProps) {
  const [zone, setZone] = useState(false)
  const icon = (wanted: StudioVariant, ground: Ground, className: string) => (
    <Glyph {...preview(wanted, ground)} className={className} />
  )
  const phone = icon(phoneVariant(variant), 'light', 'size-full')
  const bare = variant.shape === 'none'
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="flex justify-center gap-1.5 p-3">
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
      <div className="flex flex-1 items-center justify-center px-4 pt-2 pb-8">
        <span
          data-slot="artboard"
          {...(loading || problem ? {} : { role: 'img', 'aria-label': name })}
          aria-busy={loading || undefined}
          className={cn(
            'relative inline-flex size-44 items-center justify-center lg:size-64',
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
          {zone && !problem && <SafeZone />}
        </span>
      </div>
      <div className="mx-auto hidden w-full max-w-160 grid-cols-4 gap-2 p-3 lg:grid">
        <Tab name={name}>{icon(variant, 'light', 'size-4')}</Tab>
        <Tab dark name={name}>
          {icon(variant, 'dark', 'size-4')}
        </Tab>
        <Scene
          wide
          caption={copy.sizesCard}
          className="h-14 items-center justify-center gap-6 bg-bg-soft"
        >
          {icon(variant, 'dark', 'size-12')}
          {icon(variant, 'dark', 'size-8')}
          {icon(variant, 'dark', 'size-6')}
          {icon(variant, 'dark', 'size-4')}
        </Scene>
        <HomeScreen caption={iconSetCopy.iphone} className="bg-[#4d5279]" name={name}>
          <span className={iosMask}>{phone}</span>
        </HomeScreen>
        <HomeScreen caption={iconSetCopy.android} className="bg-[#2f5254]" name={name}>
          <span className="size-12.5 overflow-hidden rounded-full">{phone}</span>
        </HomeScreen>
        <Scene
          wide
          caption={iconSetCopy.macos}
          className="h-23 items-end justify-center bg-[#52598a] pb-3"
        >
          <span className="flex gap-3 rounded-xl bg-[#ffffff38] p-2">
            <Neighbour className="size-10 rounded-md bg-[#ffffff40]" />
            {icon(macVariant(variant), 'light', 'size-10')}
            <Neighbour className="size-10 rounded-md bg-[#ffffff40]" />
          </span>
        </Scene>
      </div>
    </div>
  )
}
