import { SearchIcon, UploadIcon } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'

import { createCopy as copy } from '../content/create.ts'
import { type Loadable, useCatalogLists } from '../data/catalogs.ts'
import { svgDataUri, type Fetcher } from '../data/probe.ts'
import { SettledIcon } from '../data/settled-icons.tsx'
import {
  type CatalogItem,
  type CatalogSummary,
  filterCatalog,
  popularSlugs,
} from '../lib/catalog-filter.ts'
import { librarySets, setOf, type UploadedIcon } from '../lib/create.ts'
import { toUnicode } from '../lib/domain.ts'
import { iconUrl, listPlate, targetOf } from '../lib/icon-url.ts'
import { Button, cn, focusRing, Spinner } from '../ui/kit.tsx'
import { ChoiceRow, InspectorHint } from './inspector.tsx'
import { checkerboard } from './studio-canvas.tsx'

const PAGE = 120
const AHEAD = '400px'

function moveFocus(event: KeyboardEvent<HTMLElement>): void {
  const cells = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')]
  const at = cells.findIndex((cell) => cell === document.activeElement)
  const top = cells[0]?.offsetTop
  const columns = cells.filter((cell) => cell.offsetTop === top).length
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[event.key]
  const to =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? cells.length - 1
        : step === undefined
          ? -1
          : at + step
  if (at < 0 || !cells[to] || event.altKey || event.ctrlKey || event.metaKey) return
  event.preventDefault()
  for (const cell of cells) cell.tabIndex = -1
  cells[to].tabIndex = 0
  cells[to].focus()
}

function withStyle(items: readonly CatalogItem[], suffix?: string): readonly CatalogItem[] {
  return suffix ? items.filter(({ slug }) => slug.endsWith(suffix)) : items
}

function Message({ children }: { children: ReactNode }) {
  return <p className="px-3.5 py-3 text-xs text-fg-subtle">{children}</p>
}

function More({ shown, onMore }: { shown: number; onMore: () => void }) {
  const row = useRef<HTMLDivElement>(null)
  const latest = useRef(onMore)
  latest.current = onMore
  useEffect(() => {
    const end = row.current
    if (!end || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) latest.current()
      },
      { root: end.parentElement, rootMargin: `0px 0px ${AHEAD} 0px` },
    )
    observer.observe(end)
    return () => observer.disconnect()
  }, [shown])
  return (
    <div ref={row} className="mt-2">
      <Button size="sm" variant="ghost" className="w-full" onClick={onMore}>
        {copy.more}
      </Button>
    </div>
  )
}

export function librarySetsOf(catalogs: Loadable<CatalogSummary[]>) {
  if (catalogs.status !== 'ready') return null
  return librarySets.flatMap((set) => {
    const summary = catalogs.data.find(({ id }) => id === set.id)
    return summary ? [{ ...set, ...summary }] : []
  })
}

export interface LibraryProps {
  origin: string
  fetch?: Fetcher
  catalogs: Loadable<CatalogSummary[]>
  icon: string | null
  onPick: (icon: string) => void
  offer?: ReactNode
}

export function Library({ origin, fetch, catalogs, icon, onPick, offer }: LibraryProps) {
  const searchId = useId()
  const [wanted, setWanted] = useState(() => setOf(icon)?.id)
  const [suffix, setSuffix] = useState(
    () => setOf(icon)?.styles?.find((style) => icon?.endsWith(style.suffix))?.suffix,
  )
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [attempt, setAttempt] = useState(0)
  const sets = librarySetsOf(catalogs) ?? []
  const set = sets.find(({ id }) => id === wanted) ?? sets[0]
  const lists = useCatalogLists(set ? [set.id] : [], { origin, fetch, attempt })
  const list = set && lists[set.id]
  const style = set?.styles?.find((option) => option.suffix === suffix) ?? set?.styles?.[0]

  if (catalogs.status === 'loading') return <Message>{copy.loading}</Message>
  if (catalogs.status === 'error') return <Message>{copy.setsFailed}</Message>
  if (!set) {
    return (
      <>
        <Message>{copy.noSets}</Message>
        <div className="mt-auto">{offer}</div>
      </>
    )
  }

  const found =
    list?.status === 'ready'
      ? filterCatalog(withStyle(list.data, style?.suffix), query, popularSlugs[set.id])
      : []
  const visible = found.slice(0, shown)
  const focusable = Math.max(
    0,
    visible.findIndex(({ slug }) => `${set.id}/${slug}` === icon),
  )
  const reset = () => setShown(PAGE)

  return (
    <>
      <div className="flex shrink-0 flex-col gap-2.5 px-3.5 pb-1.5">
        <div className="flex h-8 items-center gap-2 rounded-field border border-border-control bg-bg px-2.5 focus-within:border-accent focus-within:ring-3 focus-within:ring-accent-subtle">
          <SearchIcon aria-hidden="true" className="size-3.5 shrink-0 text-fg-subtle" />
          <label htmlFor={searchId} className="sr-only">
            {copy.search}
          </label>
          <input
            id={searchId}
            type="search"
            value={query}
            placeholder={copy.search}
            onInput={(event) => {
              setQuery(event.currentTarget.value)
              reset()
            }}
            className="w-full min-w-0 text-xs text-fg outline-none"
          />
        </div>
        <div role="group" aria-label={copy.sets} className="flex flex-wrap gap-1.5">
          {sets.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === set.id}
              onClick={() => {
                setWanted(id)
                reset()
              }}
              className={cn(
                'rounded-full px-2.5 py-1 text-xs',
                id === set.id
                  ? 'bg-accent-subtle text-accent-subtle-fg'
                  : 'bg-bg-soft text-fg-muted hover:bg-bg-hover hover:text-fg',
                focusRing,
              )}
            >
              {name}
            </button>
          ))}
        </div>
        {set.styles && style && (
          <ChoiceRow
            aria-label={copy.iconStyle}
            options={set.styles.map((option) => ({ value: option.suffix, label: option.label }))}
            value={style.suffix}
            onValueChange={(value) => {
              setSuffix(value)
              reset()
            }}
          />
        )}
      </div>
      <div
        key={`${set.id} ${style?.suffix} ${query}`}
        className="min-h-0 flex-1 overflow-y-auto px-2.5 pt-1 pb-3"
      >
        {list?.status === 'error' ? (
          <div className="flex flex-col items-start gap-2 px-1 py-2">
            <p role="alert" className="text-xs text-danger">
              {copy.setsFailed}
            </p>
            <Button size="xs" onClick={() => setAttempt(attempt + 1)}>
              {copy.retry}
            </Button>
          </div>
        ) : list?.status !== 'ready' ? (
          <Spinner label={copy.loading} className="m-3 text-fg-subtle" />
        ) : found.length === 0 ? (
          <p className="px-1 py-2 text-xs text-fg-subtle">{copy.noIcons}</p>
        ) : (
          <>
            <div
              data-slot="icon-grid"
              role="group"
              aria-label={copy.icons}
              onKeyDown={moveFocus}
              className="grid grid-cols-[repeat(auto-fill,minmax(2.375rem,1fr))] gap-1"
            >
              {visible.map(({ slug, name }, i) => {
                const path = `${set.id}/${slug}`
                return (
                  <button
                    key={path}
                    type="button"
                    title={name}
                    aria-label={name}
                    aria-pressed={path === icon}
                    tabIndex={i === focusable ? 0 : -1}
                    onClick={() => onPick(path)}
                    className={cn(
                      'flex aspect-square items-center justify-center rounded-md',
                      path === icon ? 'bg-accent-subtle ring-2 ring-accent' : 'hover:bg-bg-hover',
                      focusRing,
                    )}
                  >
                    <SettledIcon
                      src={iconUrl(origin, { catalog: set.id, slug })}
                      className={cn('size-6 object-contain', set.mono && 'invert')}
                    />
                  </button>
                )
              })}
            </div>
            {found.length > shown && (
              <More shown={shown} onMore={() => setShown((n) => n + PAGE)} />
            )}
          </>
        )}
      </div>
      <p className="shrink-0 truncate border-t border-border px-3.5 py-2.5 text-2xs text-fg-subtle">
        {[set.name, set.license].filter(Boolean).join(' · ')}
      </p>
    </>
  )
}

export function SiteCard({
  origin,
  icon,
  catalogs,
}: {
  origin: string
  icon: string
  catalogs: Loadable<CatalogSummary[]>
}) {
  const target = targetOf(icon)
  const from =
    'catalog' in target
      ? copy.fromCatalog(
          (catalogs.status === 'ready' &&
            catalogs.data.find(({ id }) => id === target.catalog)?.name) ||
            target.catalog,
        )
      : copy.from(toUnicode(target.domain))
  return (
    <div
      data-slot="site-card"
      className="flex shrink-0 items-start gap-3 border-b border-border px-3.5 py-3"
    >
      <SettledIcon src={iconUrl(origin, target, listPlate)} className="size-10 shrink-0" />
      <p className="min-w-0 text-xs text-fg-muted">
        <strong className="block truncate text-sm font-semibold text-fg">{from}</strong>
        {copy.owner}
      </p>
    </div>
  )
}

function Picture({ label, src, onError }: { label: string; src: string; onError?: () => void }) {
  return (
    <figure className="flex min-w-0 flex-1 flex-col items-center gap-1">
      <span
        className={cn(
          'flex h-24 w-full items-center justify-center rounded-md p-2.5',
          checkerboard,
        )}
      >
        <img src={src} alt="" onError={onError} className="size-full object-contain" />
      </span>
      <figcaption className="text-2xs text-fg-subtle">{label}</figcaption>
    </figure>
  )
}

export interface UploadPanelProps {
  upload: UploadedIcon | null
  saved: UploadedIcon | null
  original?: string
  busy: boolean
  error?: string
  kept: boolean
  onFile: (file: File) => void
  onReuse: (upload: UploadedIcon) => void
  onRemove: () => void
}

export function UploadPanel({
  upload,
  saved,
  original,
  busy,
  error,
  kept,
  onFile,
  onReuse,
  onRemove,
}: UploadPanelProps) {
  const input = useRef<HTMLInputElement>(null)
  const [hidden, setHidden] = useState<string>()
  const browse = () => input.current?.click()
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3.5 pb-3">
        <input
          ref={input}
          type="file"
          accept="image/*,.svg,.ico"
          aria-label={copy.upload}
          tabIndex={-1}
          className="hidden"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) onFile(file)
          }}
        />
        {(!upload || busy) && (
          <button
            type="button"
            disabled={busy}
            aria-busy={busy || undefined}
            onClick={browse}
            className={cn(
              'flex flex-col items-center gap-1 rounded-lg border-2 border-dashed px-3 py-7 text-center text-fg-muted hover:border-fg-subtle hover:text-fg',
              error ? 'border-danger' : 'border-border-control',
              focusRing,
            )}
          >
            {busy ? (
              <Spinner size="lg" hidden />
            ) : (
              <UploadIcon aria-hidden="true" className="size-6" />
            )}
            <span className="pt-1 text-sm font-semibold">{busy ? copy.sending : copy.drop}</span>
            {!busy && <span className="text-2xs text-fg-subtle">{copy.dropHint}</span>}
          </button>
        )}
        {error && (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        )}
        {!upload && saved && !busy && (
          <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-surface p-2.5">
            <div className="flex">
              <Picture label={copy.lastFile} src={svgDataUri(saved.color)} />
            </div>
            <p className="truncate text-xs font-semibold text-fg">{saved.file}</p>
            <div className="flex gap-1.5">
              <Button size="sm" onClick={() => onReuse(saved)}>
                {copy.reuse}
              </Button>
              <Button size="sm" variant="ghost" onClick={onRemove}>
                {copy.remove}
              </Button>
            </div>
          </div>
        )}
        {upload && !busy && (
          <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-surface p-2.5">
            <div className="flex gap-2">
              {original && original !== hidden && (
                <Picture label={copy.yourFile} src={original} onError={() => setHidden(original)} />
              )}
              <Picture label={copy.result} src={svgDataUri(upload.color)} />
            </div>
            <p className="truncate text-xs font-semibold text-fg">{upload.file}</p>
            {upload.traced && <InspectorHint>{copy.traced}</InspectorHint>}
            {!kept && <p className="text-2xs text-amber-soft-fg">{copy.notKept}</p>}
            <div className="flex gap-1.5">
              <Button size="sm" onClick={browse}>
                {copy.replace}
              </Button>
              <Button size="sm" variant="ghost" onClick={onRemove}>
                {copy.remove}
              </Button>
            </div>
          </div>
        )}
      </div>
      <p className="shrink-0 border-t border-border px-3.5 py-2.5 text-2xs text-fg-subtle">
        {copy.private}
      </p>
    </>
  )
}
