import { DownloadIcon, PencilIcon } from 'lucide-react'
import { type ReactNode, useState } from 'react'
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
import { type DrawIcon, Glyph, IconPreviews, noPreview } from './icon-previews.tsx'
import { IconSetDialog } from './icon-set-dialog.tsx'
import { ChoiceRow, InspectorHint, InspectorSection } from './inspector.tsx'

function Warning({ children }: { children: ReactNode }) {
  return <p className="text-2xs leading-normal text-amber-soft-fg">{children}</p>
}

export interface IconSetSectionProps {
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
    onDownload(input)
  }
  const rename = (value: string) => {
    const next = { domain, name: value }
    setNamed(next)
    onNameChange?.(next)
  }
  const lost = lostOn(set, variant, palette)
  const sameIcon =
    downloaded?.set === set &&
    downloaded.domain === domain &&
    tileKey(downloaded.variant) === tileKey(variant)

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
      <IconPreviews
        set={set}
        preview={ready ? preview : noPreview}
        variant={variant}
        palette={palette}
        colors={colors}
        name={name}
      />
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
        disabled={!ready}
        onClick={() => {
          if (!busy || !sameIcon) setDownloaded(null)
          setDialog(true)
        }}
      >
        <DownloadIcon aria-hidden="true" />
        {text.download}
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
            picture={
              <Glyph
                {...(ready ? preview(phoneVariant(variant), 'light') : {})}
                className="size-full"
              />
            }
            archive={`${setRoot(file ?? domain, set)}.zip`}
            downloaded={downloaded}
            busy={busy}
            other={busy && !downloaded}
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
