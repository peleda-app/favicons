import { DownloadIcon, PencilIcon } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { createPortal } from 'react-dom'

import { iconSetCopy as copy, setCopy } from '../content/icon-set.ts'
import type { SiteName } from '../data/mode.ts'
import type { CustomColors } from '../lib/custom-colors.ts'
import { iconName } from '../lib/export-snippets.ts'
import { type IconOffset, type IconPalette, offsetOf } from '../lib/icon-meta.ts'
import {
  iconSets,
  type IconSet,
  type IconSetInput,
  lostOn,
  macVariant,
  phoneDarkVariant,
  phoneVariant,
  pickedVariant,
  setRoot,
} from '../lib/icon-set.ts'
import type { Ground } from '../lib/studio-grid.ts'
import type { StudioVariant } from '../lib/studio.ts'
import { Button, cn } from '../ui/kit.tsx'
import { IconSetDialog } from './icon-set-dialog.tsx'
import { ChoiceRow, InspectorHint, InspectorSection } from './inspector.tsx'
import { maskStyle } from './studio-icon.tsx'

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

export function Scene({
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
      className={cn('overflow-hidden rounded-md border border-border bg-bg', wide && 'col-span-2')}
    >
      <div aria-hidden="true" className={cn('flex select-none', className)}>
        {children}
      </div>
      <figcaption className="border-t border-border px-2 py-1 text-2xs text-fg-subtle">
        {caption}
      </figcaption>
    </figure>
  )
}

export function Tab({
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
      className={cn('h-14 flex-col ps-2.5 pt-3', dark ? 'bg-[#1b1c1f]' : 'bg-[#dee1e6]')}
    >
      <span
        className={cn(
          'flex h-7 w-30 shrink-0 items-center gap-2 rounded-t-md px-2 text-2xs',
          dark ? 'bg-[#35363a] text-[#e3e3e3]' : 'bg-[#ffffff] text-[#202124]',
        )}
      >
        {children}
        <span className="min-w-0 truncate">{name}</span>
      </span>
      <span className={cn('-ms-2.5 flex-1', dark ? 'bg-[#35363a]' : 'bg-[#ffffff]')} />
    </Scene>
  )
}

export function HomeScreen({
  caption,
  className,
  name,
  children,
}: {
  caption: string
  className: string
  name: string
  children: ReactNode
}) {
  return (
    <Scene
      caption={caption}
      className={cn('h-23 flex-col items-center justify-center gap-1 px-2', className)}
    >
      {children}
      <span className="max-w-full truncate text-2xs text-[#ffffff]">{name}</span>
    </Scene>
  )
}

export const iosMask = 'size-12.5 overflow-hidden rounded-[22.5%]'

export function Neighbour({ className }: { className: string }) {
  return <span className={cn('shrink-0', className)} />
}

function Warning({ children }: { children: ReactNode }) {
  return <p className="text-2xs leading-normal text-amber-soft-fg">{children}</p>
}

export interface IconImage {
  readonly src?: string
  readonly ink?: string
}

export interface IconSetSectionProps {
  preview: (variant: StudioVariant, ground: Ground) => IconImage
  domain: string
  variant: StudioVariant
  palette: IconPalette | null
  colors: CustomColors | null
  ready: boolean
  traced?: boolean
  busy?: boolean
  error?: string
  title?: string
  lostHint?: string
  file?: string
  initialSet?: IconSet
  onSetChange?: (set: IconSet) => void
  initialName?: SiteName | null
  onNameChange?: (name: SiteName) => void
  onEdit?: (name: string) => void
  onDownload: (input: IconSetInput) => void
}

export function IconSetSection({
  preview,
  domain,
  variant,
  palette,
  colors,
  ready,
  traced = false,
  busy = false,
  error,
  title,
  lostHint,
  file,
  initialSet = 'website',
  onSetChange,
  initialName,
  onNameChange,
  onEdit,
  onDownload,
}: IconSetSectionProps) {
  const [set, setSet] = useState(initialSet)
  const [named, setNamed] = useState(initialName ?? { domain, name: iconName(domain) })
  const [folder, setFolder] = useState('/')
  const [dialog, setDialog] = useState(false)
  const [downloaded, setDownloaded] = useState<IconSetInput | null>(null)

  const given = title?.trim() || iconName(domain)
  const typed = named.domain === domain ? named.name : iconName(domain)
  const name = title === undefined ? typed.trim() || given : given
  const input: IconSetInput = { set, domain, variant, palette, colors, name, folder }
  const text = setCopy[set]
  const download = () => {
    setDownloaded(input)
    setDialog(true)
    onDownload(input)
  }
  const rename = (value: string) => {
    const next = { domain, name: value }
    setNamed(next)
    onNameChange?.(next)
  }
  const lost = lostOn(set, variant, palette)

  const icon = (wanted: StudioVariant, ground: Ground, className: string) => (
    <Glyph {...(ready ? preview(wanted, ground) : {})} className={className} />
  )
  const phone = icon(phoneVariant(variant), 'light', 'size-full')
  const picked = pickedVariant(variant)

  const scenes = {
    website: () => (
      <>
        <Tab name={name}>{icon(variant, 'light', 'size-4')}</Tab>
        <Tab dark name={name}>
          {icon(variant, 'dark', 'size-4')}
        </Tab>
        <HomeScreen caption={copy.iphone} className="bg-[#4d5279]" name={name}>
          <span className={iosMask}>{phone}</span>
        </HomeScreen>
        <HomeScreen caption={copy.android} className="bg-[#2f5254]" name={name}>
          <span className="size-12.5 overflow-hidden rounded-full">{phone}</span>
        </HomeScreen>
      </>
    ),
    mobile: () => (
      <>
        <HomeScreen caption={copy.iphone} className="bg-[#4d5279]" name={name}>
          <span className={iosMask}>{phone}</span>
        </HomeScreen>
        <HomeScreen caption={copy.iphoneDark} className="bg-[#171728]" name={name}>
          <span className={iosMask}>
            {icon(phoneDarkVariant(variant, palette, colors), 'dark', 'size-full')}
          </span>
        </HomeScreen>
        <HomeScreen caption={copy.android} className="bg-[#2f5254]" name={name}>
          <span className="size-12.5 overflow-hidden rounded-full">{phone}</span>
        </HomeScreen>
        <HomeScreen caption={copy.androidThemed} className="bg-[#3a4735]" name={name}>
          <span className="flex size-12.5 items-center justify-center rounded-full bg-[#dbe7c8]">
            <Glyph
              src={
                ready
                  ? preview({ style: 'mono', shape: 'none', theme: 'auto' }, 'light').src
                  : undefined
              }
              ink="#38512a"
              move={offsetOf(palette, 'mono')}
              className="size-8"
            />
          </span>
        </HomeScreen>
      </>
    ),
    desktop: () => (
      <>
        <Scene
          wide
          caption={copy.macos}
          className="h-20 items-end justify-center bg-[#52598a] pb-2"
        >
          <span className="flex gap-3 rounded-xl bg-[#ffffff38] p-2">
            <Neighbour className="size-9 rounded-md bg-[#ffffff40]" />
            <Neighbour className="size-9 rounded-md bg-[#ffffff40]" />
            {icon(macVariant(variant), 'light', 'size-9')}
            <Neighbour className="size-9 rounded-md bg-[#ffffff40]" />
            <Neighbour className="size-9 rounded-md bg-[#ffffff40]" />
          </span>
        </Scene>
        <Scene caption={copy.windows} className="h-16 items-end bg-[#2d679c]">
          <span className="flex h-9 flex-1 items-center justify-center gap-2.5 bg-[#e8edf4]">
            <Neighbour className="size-5 rounded-xs bg-[#0000001c]" />
            {icon(picked, 'light', 'size-5')}
            <Neighbour className="size-5 rounded-xs bg-[#0000001c]" />
          </span>
        </Scene>
        <Scene caption={copy.linux} className="h-16 items-center justify-center gap-3 bg-[#2b2b30]">
          <Neighbour className="size-9 rounded-md bg-[#ffffff14]" />
          {icon(picked, 'light', 'size-9')}
          <Neighbour className="size-9 rounded-md bg-[#ffffff14]" />
        </Scene>
      </>
    ),
  }

  return (
    <InspectorSection
      data-slot="icon-set"
      title={copy.title}
      action={<span className="text-2xs text-fg-subtle">{text.summary}</span>}
    >
      <ChoiceRow
        aria-label={copy.title}
        options={iconSets.map((value) => ({ value, label: setCopy[value].label }))}
        value={set}
        onValueChange={(value) => {
          setSet(value)
          onSetChange?.(value)
        }}
        columns={3}
      />
      {title === undefined && <div className="grid grid-cols-2 gap-1.5">{scenes[set]()}</div>}
      {lost && (
        <Warning>
          {lostHint ?? (variant.style === 'mono' ? copy.lostMono : copy.lost[lost])}
        </Warning>
      )}
      {traced && set !== 'website' && <Warning>{copy.traced}</Warning>}
      <InspectorHint>{text.hint}</InspectorHint>
      {onEdit && (
        <Button size="sm" className="w-full" disabled={!ready} onClick={() => onEdit(name)}>
          <PencilIcon aria-hidden="true" />
          {copy.edit}
        </Button>
      )}
      <Button
        size="sm"
        variant="primary"
        className="w-full"
        loading={busy}
        disabled={!ready}
        onClick={download}
      >
        <DownloadIcon aria-hidden="true" />
        {text.download}
      </Button>
      <Button
        size="xs"
        variant="ghost"
        className="self-center"
        disabled={!ready}
        onClick={() => {
          if (!busy) setDownloaded(null)
          setDialog(true)
        }}
      >
        {copy.setup}
      </Button>
      {error && !dialog && (
        <p role="alert" className="text-2xs text-danger">
          {error}
        </p>
      )}
      {dialog &&
        createPortal(
          <IconSetDialog
            input={input}
            picture={phone}
            archive={`${setRoot(file ?? domain, set)}.zip`}
            downloaded={downloaded}
            busy={busy}
            error={downloaded ? error : undefined}
            typedName={typed}
            onName={title === undefined ? rename : undefined}
            onFolder={setFolder}
            onDownload={download}
            onClose={() => setDialog(false)}
          />,
          document.body,
        )}
    </InspectorSection>
  )
}
