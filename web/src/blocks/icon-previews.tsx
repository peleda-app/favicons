import type { ReactNode } from 'react'

import { iconSetCopy as copy } from '../content/icon-set.ts'
import type { CustomColors } from '../lib/custom-colors.ts'
import { type IconOffset, type IconPalette, offsetOf } from '../lib/icon-meta.ts'
import {
  type IconSet,
  macVariant,
  phoneDarkVariant,
  phoneVariant,
  pickedVariant,
} from '../lib/icon-set.ts'
import type { Ground } from '../lib/studio-grid.ts'
import type { StudioVariant } from '../lib/studio.ts'
import { cn, focusRing } from '../ui/kit.tsx'
import { maskStyle } from './studio-icon.tsx'
import { VariantGroup } from './variant-grid.tsx'

export interface IconImage {
  readonly src?: string
  readonly ink?: string
}

export type DrawIcon = (variant: StudioVariant, ground: Ground) => IconImage

export const noPreview: DrawIcon = () => ({})

export function Glyph({
  src,
  ink,
  move,
  className,
}: {
  src?: string
  ink?: string
  move?: IconOffset
  className?: string
}) {
  const box = cn('block shrink-0', className)
  const style = move && { translate: `${move.x}% ${move.y}%` }
  if (!src) return <span className={box} />
  if (ink) return <span className={box} style={{ ...maskStyle(src, ink), ...style }} />
  return (
    <img
      key={src}
      src={src}
      alt=""
      draggable={false}
      decoding="async"
      referrerPolicy="no-referrer"
      className={box}
      style={style}
    />
  )
}

function Scene({
  caption,
  className,
  children,
}: {
  caption: string
  className: string
  children: ReactNode
}) {
  return (
    <figure data-tile={`preview-${caption}`} className="flex min-w-0 flex-col gap-1.5">
      <figcaption className="truncate py-1 text-2xs text-fg-subtle">{caption}</figcaption>
      <div
        aria-hidden="true"
        className={cn('flex h-26 select-none overflow-hidden rounded-xs', className)}
      >
        {children}
      </div>
    </figure>
  )
}

function Tab({
  dark = false,
  name,
  children,
}: {
  dark?: boolean
  name: string
  children: ReactNode
}) {
  return (
    <span
      className={cn(
        'flex min-h-0 flex-1 flex-col justify-end ps-2.5',
        dark ? 'bg-[#1b1c1f]' : 'bg-[#dee1e6]',
      )}
    >
      <span
        className={cn(
          'me-2.5 flex h-7 max-w-34 shrink-0 items-center gap-2 rounded-t-md px-2 text-2xs',
          dark ? 'bg-[#35363a] text-[#e3e3e3]' : 'bg-[#ffffff] text-[#202124]',
        )}
      >
        {children}
        <span className="min-w-0 truncate">{name}</span>
      </span>
      <span className={cn('-ms-2.5 h-4', dark ? 'bg-[#35363a]' : 'bg-[#ffffff]')} />
    </span>
  )
}

function HomeScreen({
  caption,
  className,
  name,
  round = false,
  children,
}: {
  caption: string
  className: string
  name: string
  round?: boolean
  children: ReactNode
}) {
  return (
    <Scene
      caption={caption}
      className={cn('flex-col items-center justify-center gap-1 px-2', className)}
    >
      <span className={cn('size-14 overflow-hidden', round ? 'rounded-full' : 'rounded-[22.5%]')}>
        {children}
      </span>
      <span className="max-w-full truncate text-2xs text-[#ffffff]">{name}</span>
    </Scene>
  )
}

function Neighbour({ className }: { className: string }) {
  return <span className={cn('shrink-0', className)} />
}

export interface PreviewProps {
  preview: DrawIcon
  variant: StudioVariant
  palette: IconPalette | null
  colors: CustomColors | null
  name: string
}

function scenesOf({ preview, variant, palette, colors, name }: PreviewProps) {
  const icon = (wanted: StudioVariant, ground: Ground, size: string) => (
    <Glyph {...preview(wanted, ground)} className={size} />
  )
  const phone = icon(phoneVariant(variant), 'light', 'size-full')
  const picked = pickedVariant(variant)
  return {
    tabs: (
      <Scene caption={copy.tabs} className="flex-col">
        <Tab name={name}>{icon(variant, 'light', 'size-4')}</Tab>
        <Tab dark name={name}>
          {icon(variant, 'dark', 'size-4')}
        </Tab>
      </Scene>
    ),
    macos: (
      <Scene caption={copy.macos} className="items-end justify-center bg-[#3d4258] pb-3">
        <span className="flex gap-2.5 rounded-xl bg-[#ffffff38] p-2">
          <Neighbour className="size-12 rounded-lg bg-[#ffffff40]" />
          {icon(macVariant(variant), 'light', 'size-12')}
          <Neighbour className="size-12 rounded-lg bg-[#ffffff40]" />
        </span>
      </Scene>
    ),
    windows: (
      <Scene caption={copy.windows} className="items-end bg-[#3a4d60]">
        <span className="flex h-16 flex-1 items-center justify-center gap-3.5 bg-[#dde2e9]">
          <Neighbour className="size-9 rounded-sm bg-[#0000001c]" />
          <span className="relative">
            {icon(picked, 'light', 'size-9')}
            <span className="absolute inset-x-2 -bottom-1.5 h-0.75 rounded-full bg-[#4b7ba6]" />
          </span>
          <Neighbour className="size-9 rounded-sm bg-[#0000001c]" />
        </span>
      </Scene>
    ),
    linux: (
      <Scene caption={copy.linux} className="items-center justify-center gap-3 bg-[#2b2b30]">
        <Neighbour className="size-12 rounded-lg bg-[#ffffff14]" />
        {icon(picked, 'light', 'size-12')}
        <Neighbour className="size-12 rounded-lg bg-[#ffffff14]" />
      </Scene>
    ),
    iphone: (
      <HomeScreen caption={copy.iphone} className="bg-[#3d4258]" name={name}>
        {phone}
      </HomeScreen>
    ),
    iphoneDark: (
      <HomeScreen caption={copy.iphoneDark} className="bg-[#17181f]" name={name}>
        {icon(phoneDarkVariant(variant, palette, colors), 'dark', 'size-full')}
      </HomeScreen>
    ),
    android: (
      <HomeScreen round caption={copy.android} className="bg-[#354a4c]" name={name}>
        {phone}
      </HomeScreen>
    ),
    androidThemed: (
      <HomeScreen round caption={copy.androidThemed} className="bg-[#3b4338]" name={name}>
        <span className="flex size-full items-center justify-center bg-[#dbe7c8]">
          <Glyph
            src={preview({ style: 'mono', shape: 'none', theme: 'auto' }, 'light').src}
            ink="#38512a"
            move={offsetOf(palette, 'mono')}
            className="size-8"
          />
        </span>
      </HomeScreen>
    ),
  }
}

function Pair({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-5">{children}</div>
}

export function boardOf(set: IconSet): string {
  return `[data-slot="${set === 'desktop' ? 'preview-desktop' : 'preview-devices'}"]`
}

export function PreviewStrip(props: PreviewProps) {
  const scenes = scenesOf(props)
  return (
    <div
      data-slot="preview-strip"
      role="group"
      aria-label={copy.previews}
      tabIndex={0}
      className={cn('flex shrink-0 gap-2.5 overflow-x-auto px-4 pb-2 lg:hidden', focusRing)}
    >
      <div className="w-44 shrink-0">{scenes.tabs}</div>
      <div className="w-24 shrink-0">{scenes.iphone}</div>
      <div className="w-24 shrink-0">{scenes.iphoneDark}</div>
      <div className="w-24 shrink-0">{scenes.android}</div>
      <div className="w-24 shrink-0">{scenes.androidThemed}</div>
      <div className="w-52 shrink-0">{scenes.macos}</div>
      <div className="w-44 shrink-0">{scenes.windows}</div>
      <div className="w-52 shrink-0">{scenes.linux}</div>
    </div>
  )
}

export function PreviewBoard({
  stacked = false,
  actionsOf,
  ...props
}: PreviewProps & {
  stacked?: boolean
  actionsOf?: (sets: readonly IconSet[]) => ReactNode
}) {
  const scenes = scenesOf(props)
  const desktop = (
    <VariantGroup
      data-slot="preview-desktop"
      title={copy.desktopBoard}
      columns={3}
      actions={actionsOf?.(['desktop'])}
    >
      {scenes.macos}
      {scenes.windows}
      {scenes.linux}
    </VariantGroup>
  )
  const devices = (
    <VariantGroup
      data-slot="preview-devices"
      title={copy.devicesBoard}
      columns={3}
      actions={actionsOf?.(['website', 'mobile'])}
    >
      <Pair>
        {scenes.iphone}
        {scenes.iphoneDark}
      </Pair>
      <Pair>
        {scenes.android}
        {scenes.androidThemed}
      </Pair>
      {scenes.tabs}
    </VariantGroup>
  )
  return (
    <div
      data-slot="previews"
      className={cn('col-span-full flex justify-self-start', stacked ? 'flex-col gap-6' : 'gap-20')}
    >
      {stacked ? desktop : devices}
      {stacked ? devices : desktop}
    </div>
  )
}
