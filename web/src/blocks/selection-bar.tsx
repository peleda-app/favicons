import { CheckIcon, CodeIcon, CopyIcon, DownloadIcon, PencilIcon, XIcon } from 'lucide-react'
import { type ReactNode, useState } from 'react'

import { iconSetCopy } from '../content/icon-set.ts'
import { canvasCopy as copy } from '../content/studio.ts'
import { Button, IconButton } from '../ui/kit.tsx'
import { useCopy } from '../ui/use-copy.ts'

export interface BarNotice {
  readonly text: string
  readonly error?: boolean
  readonly onDismiss?: () => void
}

export interface SelectionBarProps {
  picture: ReactNode
  label: string
  link: string
  linkNote?: string
  ready: boolean
  notice?: BarNotice
  onCode: () => void
  onEdit: () => void
  onExport: () => void
}

const share = 'max-lg:flex-1 max-[22rem]:[&_svg]:hidden'

export function SelectionBar({
  picture,
  label,
  link,
  linkNote,
  ready,
  notice: given,
  onCode,
  onEdit,
  onExport,
}: SelectionBarProps) {
  const { copied, copy: write } = useCopy()
  const [noted, setNoted] = useState<string | null>(null)
  const notice: BarNotice | undefined =
    given ??
    (linkNote && noted === link ? { text: linkNote, onDismiss: () => setNoted(null) } : undefined)
  return (
    <div
      data-slot="selection-bar"
      role="group"
      aria-label={`${copy.selected}: ${label}`}
      className="fixed inset-x-3 bottom-3 z-20 flex flex-col items-center gap-2 lg:absolute lg:inset-x-auto lg:bottom-4 lg:left-4 xl:left-1/2 xl:-translate-x-1/2"
    >
      {notice && (
        <div
          data-slot="bar-notice"
          className="flex max-w-full items-center gap-1.5 rounded-lg border border-border bg-bg-subtle px-3 py-1.5 text-xs shadow-overlay"
        >
          <p
            role={notice.error ? 'alert' : 'status'}
            className={notice.error ? 'text-danger' : 'text-fg-muted'}
          >
            {notice.text}
          </p>
          {notice.onDismiss && (
            <IconButton
              size="xs"
              label={copy.dismiss}
              onClick={(event) => {
                event.currentTarget
                  .closest('[data-slot="selection-bar"]')
                  ?.querySelector<HTMLElement>('[data-action="code"]')
                  ?.focus()
                notice.onDismiss?.()
              }}
            >
              <XIcon aria-hidden="true" />
            </IconButton>
          )}
        </div>
      )}
      <div className="flex w-full items-center gap-1 rounded-xl border border-border bg-bg-subtle p-1.5 shadow-overlay">
        <span
          aria-hidden="true"
          className="me-1 hidden shrink-0 items-center gap-2.5 border-e border-border ps-1 pe-3 text-sm lg:flex"
        >
          <span className="flex size-7 shrink-0">{picture}</span>
          <span className="hidden whitespace-nowrap xl:block">{label}</span>
        </span>
        <Button
          variant="ghost"
          size="bar"
          data-action="link"
          title={link}
          className={share}
          onClick={async () => {
            if ((await write(link)) === 'manual') onCode()
            else setNoted(link)
          }}
        >
          {copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
          {copy.copyLink}
        </Button>
        <span role="status" className="sr-only">
          {copied && copy.copied}
        </span>
        <Button data-action="code" variant="ghost" size="bar" className={share} onClick={onCode}>
          <CodeIcon aria-hidden="true" />
          {copy.code}
        </Button>
        <span className="hidden lg:flex">
          <Button data-action="edit" variant="ghost" size="bar" disabled={!ready} onClick={onEdit}>
            <PencilIcon aria-hidden="true" />
            {iconSetCopy.edit}
          </Button>
        </span>
        <Button
          data-action="export"
          variant="primary"
          size="bar"
          disabled={!ready}
          className={share}
          onClick={onExport}
        >
          <DownloadIcon aria-hidden="true" />
          {copy.export}
        </Button>
      </div>
    </div>
  )
}
