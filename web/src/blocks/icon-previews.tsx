import { Fragment, type ReactNode } from 'react'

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
import { cn } from '../ui/kit.tsx'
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
  wide = false,
  children,
}: {
  caption: string
  className: string
  wide?: boolean
  children: ReactNode
}) {
  return (
    <figure
      data-tile={`preview-${caption}`}
      className={cn(
        'flex h-28 min-w-0 flex-col overflow-hidden rounded-md border border-border bg-bg lg:h-36',
        wide && 'max-lg:col-span-2',
      )}
    >
      <div aria-hidden="true" className={cn('flex min-h-0 flex-1 select-none', className)}>
        {children}
      </div>
      <figcaption className="truncate border-t border-border px-2 py-1 text-2xs text-fg-subtle">
        {caption}
      </figcaption>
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
    <Scene
      caption={dark ? copy.darkTab : copy.lightTab}
      className={cn('flex-col justify-end ps-2.5', dark ? 'bg-[#1b1c1f]' : 'bg-[#dee1e6]')}
    >
      <span
        className={cn(
          'me-2.5 flex h-7 max-w-30 shrink-0 items-center gap-2 rounded-t-md px-2 text-2xs',
          dark ? 'bg-[#35363a] text-[#e3e3e3]' : 'bg-[#ffffff] text-[#202124]',
        )}
      >
        {children}
        <span className="min-w-0 truncate">{name}</span>
      </span>
      <span className={cn('-ms-2.5 h-7', dark ? 'bg-[#35363a]' : 'bg-[#ffffff]')} />
    </Scene>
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
      <span className={cn('size-12.5 overflow-hidden', round ? 'rounded-full' : 'rounded-[22.5%]')}>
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
    lightTab: <Tab name={name}>{icon(variant, 'light', 'size-4')}</Tab>,
    darkTab: (
      <Tab dark name={name}>
        {icon(variant, 'dark', 'size-4')}
      </Tab>
    ),
    sizes: (
      <Scene
        wide
        caption={copy.sizes}
        className="items-end justify-center gap-4 bg-[#1b1c1f] pb-4 text-[#e3e3e3]"
      >
        {previewSizes.map(([px, size]) => (
          <span key={px} className="flex flex-col items-center gap-1.5 text-2xs">
            {icon(variant, 'dark', size)}
            {px}
          </span>
        ))}
      </Scene>
    ),
    macos: (
      <Scene wide caption={copy.macos} className="items-end justify-center bg-[#52598a] pb-3">
        <span className="flex gap-2.5 rounded-xl bg-[#ffffff38] p-2">
          <Neighbour className="size-9 rounded-md bg-[#ffffff40]" />
          {icon(macVariant(variant), 'light', 'size-9')}
          <Neighbour className="size-9 rounded-md bg-[#ffffff40]" />
        </span>
      </Scene>
    ),
    windows: (
      <Scene caption={copy.windows} className="items-end bg-[#2d679c]">
        <span className="flex h-10 flex-1 items-center justify-center gap-2.5 bg-[#e8edf4]">
          <Neighbour className="size-5 rounded-xs bg-[#0000001c]" />
          {icon(picked, 'light', 'size-5')}
          <Neighbour className="size-5 rounded-xs bg-[#0000001c]" />
        </span>
      </Scene>
    ),
    linux: (
      <Scene caption={copy.linux} className="items-center justify-center gap-3 bg-[#2b2b30]">
        <Neighbour className="size-9 rounded-md bg-[#ffffff14]" />
        {icon(picked, 'light', 'size-9')}
        <Neighbour className="size-9 rounded-md bg-[#ffffff14]" />
      </Scene>
    ),
    iphone: (
      <HomeScreen caption={copy.iphone} className="bg-[#4d5279]" name={name}>
        {phone}
      </HomeScreen>
    ),
    iphoneDark: (
      <HomeScreen caption={copy.iphoneDark} className="bg-[#171728]" name={name}>
        {icon(phoneDarkVariant(variant, palette, colors), 'dark', 'size-full')}
      </HomeScreen>
    ),
    android: (
      <HomeScreen round caption={copy.android} className="bg-[#2f5254]" name={name}>
        {phone}
      </HomeScreen>
    ),
    androidThemed: (
      <HomeScreen round caption={copy.androidThemed} className="bg-[#3a4735]" name={name}>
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

type SceneName = keyof ReturnType<typeof scenesOf>

const previewSizes = [
  [48, 'size-12'],
  [32, 'size-8'],
  [24, 'size-6'],
  [16, 'size-4'],
] as const

const setScenes: Readonly<Record<IconSet, readonly SceneName[]>> = {
  website: ['lightTab', 'darkTab', 'iphone', 'android', 'sizes'],
  mobile: ['iphone', 'iphoneDark', 'android', 'androidThemed'],
  desktop: ['macos', 'windows', 'linux'],
}

const boards: readonly {
  slot: string
  title: string
  columns: number
  scenes: readonly SceneName[]
}[] = [
  {
    slot: 'preview-browser',
    title: copy.browserBoard,
    columns: 3,
    scenes: ['lightTab', 'darkTab', 'sizes'],
  },
  {
    slot: 'preview-desktop',
    title: copy.desktopBoard,
    columns: 3,
    scenes: ['macos', 'windows', 'linux'],
  },
  {
    slot: 'preview-phones',
    title: copy.phonesBoard,
    columns: 4,
    scenes: ['iphone', 'iphoneDark', 'android', 'androidThemed'],
  },
]

const setBoards: Readonly<Record<IconSet, string>> = {
  website: 'preview-browser',
  mobile: 'preview-phones',
  desktop: 'preview-desktop',
}

export function boardOf(set: IconSet): string {
  return `[data-slot="${setBoards[set]}"]`
}

export function IconPreviews({ set, ...props }: PreviewProps & { set: IconSet }) {
  const scenes = scenesOf(props)
  return (
    <div data-slot="icon-previews" className="grid grid-cols-2 gap-1.5 lg:hidden">
      {setScenes[set].map((name) => (
        <Fragment key={name}>{scenes[name]}</Fragment>
      ))}
    </div>
  )
}

export function PreviewBoards(props: PreviewProps) {
  const scenes = scenesOf(props)
  return boards.map(({ slot, title, columns, scenes: names }) => (
    <VariantGroup key={slot} data-slot={slot} title={title} columns={columns}>
      {names.map((name) => (
        <Fragment key={name}>{scenes[name]}</Fragment>
      ))}
    </VariantGroup>
  ))
}
