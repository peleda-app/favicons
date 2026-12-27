import {
  DownloadIcon,
  GlobeIcon,
  ImageIcon,
  type LucideIcon,
  MonitorIcon,
  SmartphoneIcon,
} from 'lucide-react'
import { type ComponentProps, type ReactNode, useState } from 'react'
import { createPortal } from 'react-dom'

import { iconSetCopy as copy, setCopy } from '../content/icon-set.ts'
import type { SiteName } from '../data/mode.ts'
import type { CustomColors } from '../lib/custom-colors.ts'
import { iconName } from '../lib/export-snippets.ts'
import type { IconPalette } from '../lib/icon-meta.ts'
import {
  iconSets,
  type IconSet,
  type IconSetInput,
  lostOn,
  phoneVariant,
  setRoot,
} from '../lib/icon-set.ts'
import { tileKey } from '../lib/studio-grid.ts'
import type { StudioVariant } from '../lib/studio.ts'
import { Button } from '../ui/kit.tsx'
import { type DrawIcon, Glyph } from './icon-previews.tsx'
import { IconSetDialog, SetWarning } from './icon-set-dialog.tsx'
import { InspectorSection } from './inspector.tsx'

export interface IconSetOptions {
  preview: DrawIcon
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
  initialName?: SiteName | null
  onNameChange?: (name: SiteName) => void
  onDownload: (input: IconSetInput) => void
}

export interface IconSetWindow {
  readonly name: string
  readonly shown: boolean
  readonly dialog: ReactNode
  readonly open: (set: IconSet) => void
  readonly warningsOf: (set: IconSet) => readonly string[]
}

export function useIconSet({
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
  initialName,
  onNameChange,
  onDownload,
}: IconSetOptions): IconSetWindow {
  const [named, setNamed] = useState(initialName ?? { domain, name: iconName(domain) })
  const [folder, setFolder] = useState('/')
  const [shown, setShown] = useState<IconSet | null>(null)
  const [downloaded, setDownloaded] = useState<IconSetInput | null>(null)

  const given = title?.trim() || iconName(domain)
  const typed = named.domain === domain ? named.name : iconName(domain)
  const name = title === undefined ? typed.trim() || given : given
  const rename = (value: string) => {
    const next = { domain, name: value }
    setNamed(next)
    onNameChange?.(next)
  }
  const warningsOf = (set: IconSet) => {
    const lost = lostOn(set, variant, palette)
    const warnings: string[] = []
    if (lost)
      warnings.push(lostHint ?? (variant.style === 'mono' ? copy.lostMono : copy.lost[lost]))
    if (traced && set !== 'website') warnings.push(copy.traced)
    return warnings
  }
  const open = (set: IconSet) => {
    const same =
      downloaded?.set === set &&
      downloaded.domain === domain &&
      tileKey(downloaded.variant) === tileKey(variant)
    if (!busy || !same) setDownloaded(null)
    setShown(set)
  }
  const input = shown && { set: shown, domain, variant, palette, colors, name, folder }
  const dialog =
    input &&
    createPortal(
      <IconSetDialog
        input={input}
        warnings={warningsOf(input.set)}
        picture={
          <Glyph
            {...(ready ? preview(phoneVariant(variant), 'light') : {})}
            className="size-full"
          />
        }
        archive={`${setRoot(file ?? domain, input.set)}.zip`}
        downloaded={downloaded}
        busy={busy}
        other={busy && !downloaded}
        error={downloaded ? error : undefined}
        typedName={typed}
        onName={title === undefined ? rename : undefined}
        onFolder={setFolder}
        onDownload={() => {
          setDownloaded(input)
          onDownload(input)
        }}
        onClose={() => setShown(null)}
      />,
      document.body,
    )
  return { name, shown: shown !== null, dialog, open, warningsOf }
}

export function SetButtons({
  sets = iconSets,
  labelOf,
  size,
  variant,
  disabled,
  onOpen,
}: {
  sets?: readonly IconSet[]
  labelOf: (set: IconSet) => string
  size: 'xs' | 'md'
  variant?: 'ghost'
  disabled: boolean
  onOpen: (set: IconSet) => void
}) {
  return sets.map((set) => (
    <Button
      key={set}
      data-set={set}
      size={size}
      variant={variant}
      aria-label={setCopy[set].download}
      disabled={disabled}
      onClick={() => onOpen(set)}
    >
      <DownloadIcon aria-hidden="true" />
      {labelOf(set)}
    </Button>
  ))
}

const setIcons: Readonly<Record<IconSet, LucideIcon>> = {
  website: GlobeIcon,
  mobile: SmartphoneIcon,
  desktop: MonitorIcon,
}

function ExportRow({
  icon: Icon,
  title,
  summary,
  ...props
}: Omit<ComponentProps<'button'>, 'title' | 'icon'> & {
  icon: LucideIcon
  title: string
  summary: string
}) {
  return (
    <li className="border-border not-first:border-t">
      <button
        type="button"
        data-slot="export-row"
        className="group/row flex w-full min-w-0 items-center gap-3 px-3 py-2.5 text-start outline-none enabled:hover:bg-bg-hover focus-visible:ring-3 focus-visible:ring-focus focus-visible:ring-inset disabled:opacity-50"
        {...props}
      >
        <Icon aria-hidden="true" className="size-4 shrink-0 text-fg-muted" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-xs font-medium text-fg">{title}</span>
          <span className="truncate text-2xs text-fg-subtle">{summary}</span>
        </span>
        <DownloadIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-fg-subtle group-enabled/row:group-hover/row:text-accent"
        />
      </button>
    </li>
  )
}

export interface ExportSectionProps extends IconSetOptions {
  pictureError?: string
  onOpenSet?: (set: IconSet) => void
  onPicture: () => void
}

export function ExportSection({
  pictureError,
  onOpenSet,
  onPicture,
  ...options
}: ExportSectionProps) {
  const { shown, dialog, open, warningsOf } = useIconSet(options)
  const lost = new Set(iconSets.flatMap(warningsOf).filter((warning) => warning !== copy.traced))
  const errors = new Set([shown ? undefined : options.error, pictureError].filter(Boolean))
  return (
    <InspectorSection data-slot="export-section" title={copy.exportTitle}>
      <ul className="flex flex-col overflow-hidden rounded-lg border border-border bg-surface">
        {iconSets.map((set) => (
          <ExportRow
            key={set}
            data-set={set}
            icon={setIcons[set]}
            title={setCopy[set].label}
            summary={setCopy[set].summary}
            aria-label={setCopy[set].download}
            disabled={!options.ready}
            onClick={() => {
              onOpenSet?.(set)
              open(set)
            }}
          />
        ))}
        <ExportRow
          icon={ImageIcon}
          title={copy.picture}
          summary={copy.pictureFormats}
          disabled={!options.ready}
          onClick={onPicture}
        />
      </ul>
      {[...lost].map((warning) => (
        <SetWarning key={warning}>{warning}</SetWarning>
      ))}
      {[...errors].map((error) => (
        <p key={error} role="alert" className="text-2xs text-danger">
          {error}
        </p>
      ))}
      {dialog}
    </InspectorSection>
  )
}
