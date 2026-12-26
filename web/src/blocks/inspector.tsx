import { ArchiveIcon, DownloadIcon } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'

import type { CodeLanguage } from '../lib/code-tokens.ts'
import { formatRatio, type WcagLevel } from '../lib/contrast.ts'
import {
  Button,
  cn,
  CopyButton,
  focusRing,
  SegmentedControl,
  SegmentedControlItem,
  Select,
  Spinner,
} from '../ui/kit.tsx'
import { CodeView } from './code-view.tsx'

export function Inspector({ className, ...props }: ComponentProps<'aside'>) {
  return (
    <aside
      data-slot="inspector"
      className={cn(
        'flex min-h-0 shrink-0 flex-col border-border bg-bg-subtle lg:w-80 lg:overflow-y-auto xl:w-88 lg:border-s',
        className,
      )}
      {...props}
    />
  )
}

export type InspectorSectionProps = Omit<ComponentProps<'section'>, 'title'> & {
  title: ReactNode
  action?: ReactNode
}

export function InspectorSection({
  title,
  action,
  children,
  className,
  ...props
}: InspectorSectionProps) {
  return (
    <section
      data-slot="inspector-section"
      className={cn(
        'flex flex-col gap-2.5 border-b border-border px-3.5 py-3 last:border-b-0',
        className,
      )}
      {...props}
    >
      <div className="flex min-h-6 items-center gap-2">
        <h2 className="min-w-0 flex-1 truncate text-xs font-semibold text-fg">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

interface ChoiceOption<T extends string> {
  readonly value: T
  readonly label: string
  readonly disabled?: boolean
}

export type ChoiceRowProps<T extends string> = Omit<
  ComponentProps<typeof SegmentedControl>,
  'value' | 'onValueChange' | 'children'
> & {
  options: readonly ChoiceOption<T>[]
  value: T
  onValueChange: (value: T) => void
  columns?: keyof typeof columnClass
}

const columnClass = { 2: 'grid-cols-2', 3: 'grid-cols-3' } as const

export function ChoiceRow<T extends string>({
  options,
  value,
  onValueChange,
  columns,
  className,
  ...props
}: ChoiceRowProps<T>) {
  return (
    <SegmentedControl
      value={value}
      onValueChange={(next) => {
        const found = options.find((option) => option.value === next)
        if (found) onValueChange(found.value)
      }}
      className={cn(
        columns ? 'grid w-full' : 'flex w-full *:flex-1',
        columns && columnClass[columns],
        className,
      )}
      {...props}
    >
      {options.map((option) => (
        <SegmentedControlItem key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  )
}

export function InspectorHint({ className, ...props }: ComponentProps<'p'>) {
  return (
    <p
      data-slot="inspector-hint"
      className={cn('text-2xs leading-normal text-fg-subtle', className)}
      {...props}
    />
  )
}

interface PaletteEntry {
  readonly color?: string
  readonly label: string
}

export type PaletteListProps = Omit<ComponentProps<'ul'>, 'children'> & {
  entries: readonly PaletteEntry[]
  emptyLabel?: string
}

export function PaletteList({ entries, emptyLabel = '—', className, ...props }: PaletteListProps) {
  return (
    <ul data-slot="palette-list" className={cn('flex flex-col gap-2', className)} {...props}>
      {entries.map((entry) => (
        <li key={entry.label} className="flex min-w-0 items-center gap-2 text-xs">
          <span
            aria-hidden="true"
            className="size-4 shrink-0 rounded-xs border border-border-strong bg-bg-soft"
            style={entry.color ? { backgroundColor: entry.color } : undefined}
          />
          <span dir="ltr" className="min-w-0 flex-1 truncate font-mono text-fg">
            {entry.color ?? emptyLabel}
          </span>
          <span className="min-w-0 shrink truncate text-fg-subtle">{entry.label}</span>
        </li>
      ))}
    </ul>
  )
}

export type ContrastLineProps = Omit<ComponentProps<'p'>, 'children'> & {
  label: string
  ratio: number
  level: WcagLevel
}

export function ContrastLine({ label, ratio, level, className, ...props }: ContrastLineProps) {
  return (
    <p data-slot="contrast-line" className={cn('text-xs text-fg-subtle', className)} {...props}>
      {label} ·{' '}
      <span
        dir="ltr"
        className={cn(
          'font-mono tabular-nums',
          level === 'fail' ? 'text-danger' : 'text-green-soft-fg',
        )}
      >
        {formatRatio(ratio)} {level === 'fail' ? '✕' : level}
      </span>
    </p>
  )
}

export interface ResponseRow {
  readonly label: string
  readonly value?: string
}

export type ResponseDetailsProps = Omit<ComponentProps<'div'>, 'children'> & {
  status?: number
  timing?: string
  rows: readonly ResponseRow[]
  busy?: boolean
  busyLabel?: string
  error?: string
  emptyLabel?: string
}

export function ResponseDetails({
  status,
  timing,
  rows,
  busy = false,
  busyLabel = 'Loading',
  error,
  emptyLabel = '—',
  className,
  ...props
}: ResponseDetailsProps) {
  return (
    <div
      data-slot="response-details"
      aria-busy={busy || undefined}
      aria-live="polite"
      className={cn('flex flex-col gap-1.5 font-mono text-2xs', className)}
      {...props}
    >
      {error ? (
        <p role="alert" className="font-sans text-xs text-danger">
          {error}
        </p>
      ) : busy ? (
        <p className="flex items-center gap-2 font-sans text-xs text-fg-subtle">
          <Spinner size="sm" label={busyLabel} />
          <span>{busyLabel}</span>
        </p>
      ) : (
        <p dir="ltr">
          <span className={status && status < 300 ? 'text-green-soft-fg' : 'text-fg'}>
            {status ?? emptyLabel}
          </span>
          {timing && <span className="text-fg-subtle"> · {timing}</span>}
        </p>
      )}
      <dl className="flex flex-col gap-1">
        {rows.map((row) => (
          <div key={row.label} className="flex min-w-0 gap-2">
            <dt className="shrink-0 text-fg-subtle">{row.label}</dt>
            <dd dir="ltr" className="min-w-0 truncate text-fg">
              {row.value ?? emptyLabel}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

interface ExportOption<T extends string> {
  readonly id: T
  readonly label: string
  readonly disabled?: boolean
}

export interface ExportFile {
  readonly name: string
  readonly language: CodeLanguage
  readonly code: string
}

export type ExportPanelProps<T extends string, S extends string, M extends string> = Omit<
  ComponentProps<'div'>,
  'children'
> & {
  targets: readonly ExportOption<T>[]
  target: T
  onTargetChange: (target: T) => void
  sources: readonly ExportOption<S>[]
  source: S
  onSourceChange: (source: S) => void
  modes?: readonly ExportOption<M>[]
  mode?: M
  onModeChange?: (mode: M) => void
  hint?: ReactNode
  note?: ReactNode
  files: readonly ExportFile[] | null
  pendingLabel?: string
  error?: string
  copyLabel?: string
  copiedLabel?: string
  targetLabel?: string
  sourceLabel?: string
  modeLabel?: string
}

export function ExportPanel<T extends string, S extends string, M extends string>({
  targets,
  target,
  onTargetChange,
  sources,
  source,
  onSourceChange,
  modes,
  mode,
  onModeChange,
  hint,
  note,
  files,
  pendingLabel = 'Loading',
  error,
  copyLabel = 'Copy',
  copiedLabel = 'Copied',
  targetLabel = 'Target',
  sourceLabel = 'Source',
  modeLabel = 'Mode',
  className,
  ...props
}: ExportPanelProps<T, S, M>) {
  return (
    <div
      data-slot="export-panel"
      className={cn('flex min-w-0 flex-col gap-2.5', className)}
      {...props}
    >
      <ChoiceRow
        aria-label={targetLabel}
        options={targets.map((t) => ({ value: t.id, label: t.label, disabled: t.disabled }))}
        value={target}
        onValueChange={onTargetChange}
        columns={3}
      />
      <div className="flex min-w-0 flex-wrap gap-2">
        <ChoiceRow
          aria-label={sourceLabel}
          options={sources.map((t) => ({ value: t.id, label: t.label, disabled: t.disabled }))}
          value={source}
          onValueChange={onSourceChange}
          className="min-w-0 flex-[1_1_7rem]"
        />
        {modes && mode && onModeChange && (
          <ChoiceRow
            aria-label={modeLabel}
            options={modes.map((t) => ({ value: t.id, label: t.label, disabled: t.disabled }))}
            value={mode}
            onValueChange={onModeChange}
            className="min-w-0 flex-[1_1_7rem]"
          />
        )}
      </div>
      {hint && <InspectorHint>{hint}</InspectorHint>}
      {note && <InspectorHint>{note}</InspectorHint>}
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : files ? (
        files.map((file) => (
          <div key={file.name} data-slot="export-file" className="flex min-w-0 flex-col gap-1">
            <div className="flex min-h-6 min-w-0 items-center gap-2">
              <span dir="ltr" className="min-w-0 flex-1 truncate font-mono text-2xs text-fg-subtle">
                {file.name}
              </span>
              <CopyButton
                text={file.code}
                label={`${copyLabel} ${file.name}`}
                copiedLabel={copiedLabel}
              />
            </div>
            <CodeView code={file.code} language={file.language} label={file.name} />
          </div>
        ))
      ) : (
        <p role="status" className="flex items-center gap-2 text-xs text-fg-subtle">
          <Spinner size="sm" label={pendingLabel} />
          {pendingLabel}
        </p>
      )}
    </div>
  )
}

export type DownloadFormat = 'svg' | 'png' | 'webp'

export type DownloadActionsProps = Omit<ComponentProps<'div'>, 'children'> & {
  svgLabel?: string
  pngLabel?: string
  webpLabel?: string
  sizeLabel?: string
  sizes?: readonly number[]
  size?: number
  onSizeChange?: (size: number) => void
  rasterDisabled?: boolean
  rasterHint?: ReactNode
  zipLabel?: string
  zipHint?: ReactNode
  webp?: boolean
  busy?: boolean
  error?: string
  onDownload: (format: DownloadFormat) => void
  onDownloadAll?: () => void
}

export function DownloadActions({
  svgLabel = 'Download SVG',
  pngLabel = 'PNG',
  webpLabel = 'WebP',
  sizeLabel = 'Raster size',
  sizes,
  size,
  onSizeChange,
  rasterDisabled = false,
  rasterHint,
  zipLabel = 'Download all (.zip)',
  zipHint,
  webp = false,
  busy = false,
  error,
  onDownload,
  onDownloadAll,
  className,
  ...props
}: DownloadActionsProps) {
  const noRaster = busy || rasterDisabled
  return (
    <div data-slot="download-actions" className={cn('flex flex-col gap-1.5', className)} {...props}>
      <Button size="sm" className="w-full" loading={busy} onClick={() => onDownload('svg')}>
        <DownloadIcon aria-hidden="true" />
        {svgLabel}
      </Button>
      <div className="flex items-center gap-1.5">
        {sizes && size !== undefined && onSizeChange && (
          <span className="w-24 shrink-0">
            <Select
              value={String(size)}
              disabled={noRaster}
              aria-label={sizeLabel}
              dir="ltr"
              onChange={(event) => {
                const parsed = Number(event.currentTarget.value)
                if (sizes.includes(parsed)) onSizeChange(parsed)
              }}
              className="min-h-6.5 font-mono tabular-nums"
            >
              {sizes.map((option) => (
                <option key={option} value={String(option)}>
                  {option} px
                </option>
              ))}
            </Select>
          </span>
        )}
        <Button
          size="sm"
          variant="outline"
          className="grow basis-0"
          disabled={noRaster}
          onClick={() => onDownload('png')}
        >
          {pngLabel}
        </Button>
        {webp && (
          <Button
            size="sm"
            variant="outline"
            className="grow basis-0"
            disabled={noRaster}
            onClick={() => onDownload('webp')}
          >
            {webpLabel}
          </Button>
        )}
      </div>
      {rasterHint && <InspectorHint>{rasterHint}</InspectorHint>}
      {onDownloadAll && (
        <Button size="sm" variant="ghost" disabled={busy} onClick={onDownloadAll}>
          <ArchiveIcon aria-hidden="true" />
          {zipLabel}
        </Button>
      )}
      {zipHint && onDownloadAll && <InspectorHint>{zipHint}</InspectorHint>}
      {error && (
        <p role="alert" className="text-2xs text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
