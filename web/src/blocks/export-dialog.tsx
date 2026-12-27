import { CheckIcon, CircleCheckIcon, CopyIcon, DownloadIcon } from 'lucide-react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { canvasCopy, exportCopy as copy } from '../content/studio.ts'
import {
  type BundleFormat,
  bundleFiles,
  bundleRoot,
  DEFAULT_RASTER_SIZE,
  exportFiles,
  exportName,
  RASTER_SIZES,
  type RasterSize,
  rasterVariants,
} from '../lib/bundle.ts'
import { tileKey, tileSurface } from '../lib/studio-grid.ts'
import type { StudioVariant } from '../lib/studio.ts'
import { manualCopyHint } from '../ui/copy.ts'
import { Button, cn, Dialog, focusRing, Spinner } from '../ui/kit.tsx'
import { useCopy } from '../ui/use-copy.ts'
import { type DrawIcon, Glyph } from './icon-previews.tsx'
import { ChoiceRow, InspectorHint } from './inspector.tsx'
import { checkerboard } from './studio-canvas.tsx'
import { SchemeSwap } from './variant-grid.tsx'
import { Views } from './views.tsx'

export type ExportTab = 'files' | 'code'

export interface ExportChoice {
  readonly formats: readonly BundleFormat[]
  readonly sizes: readonly RasterSize[]
}

export const defaultExport: ExportChoice = { formats: ['svg'], sizes: [DEFAULT_RASTER_SIZE] }

export interface ExportRequest extends ExportChoice {
  readonly variant: StudioVariant | null
}

const formatNames = { svg: 'SVG', png: 'PNG', webp: 'WebP' } as const
const COLUMNS = 6
const formats: readonly BundleFormat[] = ['svg', 'png', 'webp']

function toggled<T>(all: readonly T[], picked: readonly T[], value: T): T[] {
  return all.filter((item) => (item === value) !== picked.includes(item))
}

function Chip({
  pressed,
  disabled,
  onClick,
  children,
}: {
  pressed: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'min-h-7 rounded-full px-3 text-xs tabular-nums disabled:pointer-events-none disabled:opacity-50',
        pressed
          ? 'bg-accent-subtle text-accent-subtle-fg'
          : 'bg-bg-soft text-fg-muted hover:bg-bg-hover hover:text-fg',
        focusRing,
      )}
    >
      {children}
    </button>
  )
}

function Part({
  title,
  action,
  children,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  const id = useId()
  return (
    <section role="group" aria-labelledby={id} className="flex min-w-0 flex-col gap-2.5">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h3 id={id} className="text-sm font-semibold text-fg">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  )
}

export function Thumb({
  tile,
  preview,
  className = 'size-3/5',
}: {
  tile: StudioVariant
  preview: DrawIcon
  className?: string
}) {
  const surface = tileSurface(tile)
  if (surface !== 'checker' || tile.shape === 'none') {
    const ground = surface === 'checker' ? 'dark' : surface
    return <Glyph {...preview(tile, ground)} className={className} />
  }
  return (
    <SchemeSwap
      light={<Glyph {...preview(tile, 'light')} className={className} />}
      dark={<Glyph {...preview(tile, 'dark')} className={className} />}
    />
  )
}

export function FloatingExport({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <Button
      data-slot="floating-export"
      variant="primary"
      size="float"
      disabled={disabled}
      onClick={onClick}
      className="fixed end-4 bottom-4 z-20 shadow-overlay lg:absolute lg:bottom-17 lg:[@media(hover:hover)]:hidden"
    >
      <DownloadIcon aria-hidden="true" />
      {canvasCopy.export}
    </Button>
  )
}

function CopyCode({ text }: { text: string }) {
  const { copied, manual, copy: write } = useCopy()
  return (
    <span className="flex items-center">
      <span role="status" className="text-xs text-fg-subtle not-empty:me-2">
        {manual !== null
          ? manualCopyHint(navigator.platform || navigator.userAgent)
          : copied && copy.copied}
      </span>
      <Button
        variant="primary"
        onClick={async (event) => {
          const code = event.currentTarget
            .closest('dialog')
            ?.querySelector('[data-slot="code-view"]')
          if ((await write(text)) === 'manual' && code)
            window.getSelection()?.selectAllChildren(code)
        }}
      >
        {copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
        {copy.copyCode}
      </Button>
    </span>
  )
}

export interface ExportDialogProps {
  file: string
  variant: StudioVariant
  onVariant?: (variant: StudioVariant) => void
  code?: ReactNode
  codeText?: string
  tab?: ExportTab
  onTab?: (tab: ExportTab) => void
  tiles?: readonly StudioVariant[]
  labelOf?: (tile: StudioVariant) => string
  preview: DrawIcon
  choice: ExportChoice
  onChoice: (choice: ExportChoice) => void
  webp: boolean
  ready?: boolean
  busy: boolean
  failed: boolean
  onDownload: (request: ExportRequest) => void
  onClose: () => void
}

export function ExportDialog({
  file,
  variant: tile,
  onVariant,
  code,
  codeText,
  tab = 'files',
  onTab,
  tiles,
  labelOf,
  preview,
  choice,
  onChoice,
  webp,
  ready = true,
  busy,
  failed,
  onDownload,
  onClose,
}: ExportDialogProps) {
  const id = useId()
  const title = useRef<HTMLHeadingElement>(null)
  const [every, setAll] = useState(false)
  const coding = code !== undefined && tab === 'code'
  const all = every && !coding
  const [started, setStarted] = useState<string | null>(null)
  const [joined, setJoined] = useState(busy)
  const reset = () => {
    if (busy) return
    setStarted(null)
    setJoined(false)
  }
  useEffect(() => title.current?.focus(), [])

  const offered = formats.filter((format) => format !== 'webp' || webp)
  const picked = offered.filter((format) => choice.formats.includes(format))
  const rasters = picked.filter((format) => format !== 'svg')
  const wholeRange = choice.sizes.length === RASTER_SIZES.length
  const sized = rasters.length === 0 || choice.sizes.length > 0
  const files = !sized
    ? []
    : all
      ? bundleFiles(file, rasters, choice.sizes, picked.includes('svg'))
      : exportFiles(file, tile, picked, choice.sizes)
  const name = all ? `${bundleRoot(file)}.zip` : exportName(file, tile, files)
  const twice = !all && sized && rasters.length > 0 && rasterVariants(tile).length !== 1
  const error = !busy && failed && (started !== null || joined)
  const change = (next: Partial<ExportChoice>) => {
    reset()
    onChoice({ ...choice, ...next })
  }
  const select = (next: StudioVariant) => {
    reset()
    setAll(false)
    onVariant?.(next)
  }

  const codeFirst = coding && window.matchMedia('(width < 48rem)').matches
  const picker = tiles && (
    <div
      key="picker"
      className={cn(
        'flex min-w-0 flex-col gap-3 border-border px-5 py-4 md:order-first md:border-e',
        codeFirst ? 'max-md:border-t' : 'max-md:border-b',
      )}
    >
      <ChoiceRow
        aria-label={copy.icons}
        options={[
          { value: 'one', label: copy.one },
          { value: 'all', label: copy.all, disabled: coding },
        ]}
        value={all ? 'all' : 'one'}
        onValueChange={(value) => {
          reset()
          setAll(value === 'all')
        }}
      />
      <div role="group" aria-label={copy.icon} className="grid grid-cols-6 gap-2 p-0.5">
        {tiles.map((item, i) => {
          const key = tileKey(item)
          const surface = tileSurface(item)
          const on = all || key === tileKey(tile)
          const column = i % COLUMNS
          return (
            <div key={key} className="relative flex min-w-0">
              <button
                type="button"
                data-export={key}
                data-scheme={surface === 'checker' ? undefined : surface}
                aria-label={labelOf?.(item)}
                aria-pressed={on}
                onClick={() => select(item)}
                className={cn(
                  'peer flex aspect-square min-w-0 flex-1 items-center justify-center rounded-md text-fg',
                  surface === 'light' && 'bg-surface',
                  surface === 'dark' && 'bg-bg',
                  surface === 'checker' && checkerboard,
                  focusRing,
                  on ? 'ring-2 ring-accent' : 'ring-1 ring-border',
                )}
              >
                <Thumb tile={item} preview={preview} />
              </button>
              <span
                data-slot="tooltip"
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute bottom-full z-10 mb-1.5 rounded-sm bg-fg px-2 py-1 text-2xs whitespace-nowrap text-bg opacity-0 transition-opacity duration-fast-02 peer-hover:opacity-100 peer-focus-visible:opacity-100',
                  column === 0
                    ? 'start-0'
                    : column === COLUMNS - 1
                      ? 'end-0'
                      : 'left-1/2 -translate-x-1/2',
                )}
              >
                {labelOf?.(item)}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
  const main = (
    <div key="main" className="min-w-0 px-5 py-4">
      <Views
        shown={coding ? 'code' : 'files'}
        views={{
          files: (
            <div className="flex min-w-0 flex-col gap-4">
              <Part title={copy.formats}>
                <div className="flex flex-wrap gap-1.5">
                  {offered.map((format) => (
                    <Chip
                      key={format}
                      pressed={picked.includes(format)}
                      onClick={() => change({ formats: toggled(formats, choice.formats, format) })}
                    >
                      {formatNames[format]}
                    </Chip>
                  ))}
                </div>
                {twice && <InspectorHint>{copy.twice}</InspectorHint>}
              </Part>
              <Part
                title={copy.sizes}
                action={
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={rasters.length === 0}
                    onClick={() =>
                      change({ sizes: wholeRange ? [DEFAULT_RASTER_SIZE] : RASTER_SIZES })
                    }
                  >
                    {wholeRange ? copy.oneSize : copy.allSizes}
                  </Button>
                }
              >
                <div className="flex flex-wrap gap-1.5">
                  {RASTER_SIZES.map((size) => (
                    <Chip
                      key={size}
                      pressed={rasters.length > 0 && choice.sizes.includes(size)}
                      disabled={rasters.length === 0}
                      onClick={() => change({ sizes: toggled(RASTER_SIZES, choice.sizes, size) })}
                    >
                      {size}
                    </Chip>
                  ))}
                </div>
                <InspectorHint>{rasters.length === 0 ? copy.anySize : copy.pixels}</InspectorHint>
              </Part>
            </div>
          ),
          ...(code !== undefined && { code }),
        }}
      />
    </div>
  )

  return createPortal(
    <Dialog
      open
      onClose={onClose}
      labelledBy={`${id}-title`}
      describedBy={`${id}-status`}
      className={tiles ? 'max-w-200' : 'max-w-110'}
    >
      <header className="flex flex-wrap items-center gap-x-3.5 gap-y-3 border-b border-border py-4 ps-5 pe-14">
        <span
          aria-hidden="true"
          className={cn(
            'flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md',
            checkerboard,
          )}
        >
          <Thumb tile={tile} preview={preview} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2
            ref={title}
            id={`${id}-title`}
            tabIndex={-1}
            className="text-md font-semibold text-fg outline-none"
          >
            {tiles ? copy.title : copy.titleOne}
          </h2>
          <div id={`${id}-status`} role="status" className="text-xs text-fg-subtle">
            {busy ? (
              <span className="flex min-w-0 items-center gap-1.5">
                <Spinner size="sm" hidden />
                <span className="min-w-0 truncate">
                  {started === null ? copy.waiting : copy.making(started)}
                </span>
              </span>
            ) : started !== null && !failed && !coding ? (
              <span className="flex min-w-0 items-center gap-1.5">
                <CircleCheckIcon
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-green-soft-fg"
                />
                <span className="min-w-0 truncate">{copy.started(started)}</span>
              </span>
            ) : (
              !error && (all ? copy.everyIcon : (labelOf?.(tile) ?? copy.hint))
            )}
          </div>
          {error && (
            <p role="alert" className="text-xs text-danger">
              {copy.failed}
            </p>
          )}
        </div>
        {code !== undefined && (
          <div className="flex max-sm:basis-full sm:w-44">
            <ChoiceRow
              aria-label={copy.view}
              options={[
                { value: 'files', label: copy.files },
                { value: 'code', label: copy.code },
              ]}
              value={tab}
              onValueChange={(next) => onTab?.(next)}
            />
          </div>
        )}
      </header>
      <div className={cn('grid', tiles && 'md:grid-cols-[4fr_3fr]')}>
        {codeFirst ? [main, picker] : [picker, main]}
      </div>
      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
        <p className="min-w-0 basis-full text-xs text-fg-subtle [overflow-wrap:anywhere] sm:flex-1">
          {coding
            ? copy.codeHint
            : files.length === 0
              ? copy.nothing
              : copy.result(name, files.length)}
        </p>
        <Button onClick={onClose}>
          {coding ? copy.close : started === null ? copy.cancel : copy.done}
        </Button>
        {coding ? (
          codeText !== undefined && <CopyCode key={codeText} text={codeText} />
        ) : (
          <Button
            variant="primary"
            loading={busy}
            disabled={!ready || files.length === 0}
            onClick={() => {
              title.current?.focus()
              setStarted(name)
              setJoined(false)
              onDownload({ variant: all ? null : tile, formats: picked, sizes: choice.sizes })
            }}
          >
            <DownloadIcon aria-hidden="true" />
            {error ? copy.retry : copy.download}
          </Button>
        )}
      </footer>
    </Dialog>,
    document.body,
  )
}
