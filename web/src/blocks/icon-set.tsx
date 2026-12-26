import { DownloadIcon } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'

import { desktopToolCopy, iconSetCopy as copy, mobileSteps, setCopy } from '../content/icon-set.ts'
import type { CustomColors } from '../lib/custom-colors.ts'
import { iconName } from '../lib/export-snippets.ts'
import { type IconOffset, type IconPalette, offsetOf } from '../lib/icon-meta.ts'
import {
  desktopConfig,
  desktopTools,
  headHtml,
  iconSets,
  type IconSet,
  type IconSetInput,
  lostOn,
  macVariant,
  phoneDarkVariant,
  phoneVariant,
  pickedVariant,
  webManifest,
} from '../lib/icon-set.ts'
import type { Ground } from '../lib/studio-grid.ts'
import type { StudioVariant } from '../lib/studio.ts'
import { Button, cn, CopyButton, TextField } from '../ui/kit.tsx'
import { CodeView } from './code-view.tsx'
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
  onDownload,
}: IconSetSectionProps) {
  const [set, setSet] = useState<IconSet>('website')
  const [siteCode, setSiteCode] = useState<'head' | 'manifest'>('head')
  const [tool, setTool] = useState<(typeof desktopTools)[number]>('tauri')
  const [named, setNamed] = useState({ domain, name: iconName(domain) })
  const [folder, setFolder] = useState('/')
  const nameId = useId()
  const folderId = useId()

  const given = title?.trim() || iconName(domain)
  const typed = named.domain === domain ? named.name : iconName(domain)
  const name = title === undefined ? typed.trim() || given : given
  const input: IconSetInput = { set, domain, variant, palette, colors, name, folder }
  const text = setCopy[set]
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

  const code = (file: string, language: 'html' | 'json', value: string) => (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-h-6 min-w-0 items-center gap-2">
        <span dir="ltr" className="min-w-0 flex-1 truncate font-mono text-2xs text-fg-subtle">
          {file}
        </span>
        {(ready || set !== 'website') && (
          <CopyButton text={value} label={`${copy.copy} ${file}`} copiedLabel={copy.copied} />
        )}
      </div>
      {ready || set !== 'website' ? (
        <CodeView code={value} language={language} label={file} />
      ) : (
        <InspectorHint>{copy.waiting}</InspectorHint>
      )}
    </div>
  )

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
        onValueChange={setSet}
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
      {set === 'website' && (
        <>
          <div className="flex min-w-0 gap-2">
            {title === undefined && (
              <TextField
                id={nameId}
                label={copy.name}
                value={typed}
                maxLength={60}
                onValueChange={(value) => setNamed({ domain, name: value })}
                className="flex-1"
              />
            )}
            <TextField
              id={folderId}
              label={copy.folder}
              value={folder}
              dir="ltr"
              maxLength={200}
              spellCheck={false}
              onValueChange={setFolder}
              className={title === undefined ? 'w-24' : 'flex-1'}
            />
          </div>
          <ChoiceRow
            aria-label={copy.code}
            options={[
              { value: 'head', label: copy.head },
              { value: 'manifest', label: copy.manifest },
            ]}
            value={siteCode}
            onValueChange={setSiteCode}
          />
          {siteCode === 'head'
            ? code('index.html', 'html', headHtml(input))
            : code('site.webmanifest', 'json', webManifest(input))}
        </>
      )}
      {set === 'mobile' && (
        <dl className="flex flex-col gap-1.5 text-xs">
          {mobileSteps.map(([system, step]) => (
            <div key={system} className="flex gap-2">
              <dt className="w-12 shrink-0 text-fg-subtle">{system}</dt>
              <dd className="min-w-0 text-fg-muted">{step}</dd>
            </div>
          ))}
        </dl>
      )}
      {set === 'desktop' && (
        <>
          <ChoiceRow
            aria-label={copy.code}
            options={desktopTools.map((value) => ({ value, label: desktopToolCopy[value].label }))}
            value={tool}
            onValueChange={setTool}
          />
          <InspectorHint>{desktopToolCopy[tool].hint}</InspectorHint>
          {code(desktopToolCopy[tool].file, 'json', desktopConfig[tool])}
        </>
      )}
      <details className="rounded-md border border-border text-xs">
        <summary className="cursor-pointer rounded-md px-2.5 py-1.5 text-fg-muted outline-none focus-visible:ring-3 focus-visible:ring-focus">
          {copy.contents}
        </summary>
        <ul className="flex flex-col gap-1.5 px-2.5 pb-2 text-2xs">
          {text.contents.map(([file, note]) => (
            <li key={file} className="flex min-w-0 gap-2">
              <span dir="ltr" className="min-w-0 flex-1 truncate font-mono text-fg">
                {file}
              </span>
              <span className="shrink-0 text-fg-subtle">{note}</span>
            </li>
          ))}
        </ul>
      </details>
      <Button
        size="sm"
        variant="primary"
        className="w-full"
        loading={busy}
        disabled={!ready}
        onClick={() => onDownload(input)}
      >
        <DownloadIcon aria-hidden="true" />
        {text.download}
      </Button>
      {error && (
        <p role="alert" className="text-2xs text-danger">
          {error}
        </p>
      )}
    </InspectorSection>
  )
}
