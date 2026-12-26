import { useMemo, useRef, useState } from 'react'

import { type Loadable, useCatalogLists } from '../data/catalogs.ts'
import type { Fetcher } from '../data/probe.ts'
import {
  type CatalogItem,
  type CatalogSummary,
  filterCatalog,
  popularSlugs,
  sampleSlugs,
} from '../lib/catalog-filter.ts'
import { DEFAULT_ORIGIN, iconUrl, listPlate, stackPlate } from '../lib/icon-url.ts'
import { Spinner } from '../ui/kit.tsx'
import { CatalogPicker } from './catalog-picker.tsx'
import { LayerGroup, LayerRow } from './layers-panel.tsx'

const LIMIT = 200
const loading = { status: 'loading' } as const

export interface CatalogLayersCopy {
  readonly catalogs: string
  readonly filter: string
  readonly empty: string
  readonly failed: string
  readonly loading: string
}

export type CatalogLayersLiveProps = {
  list: Loadable<CatalogSummary[]>
  origin?: string
  fetch?: Fetcher
  selected: string
  onSelect: (path: string) => void
  copy: CatalogLayersCopy
}

export function CatalogLayersLive({
  list,
  origin = DEFAULT_ORIGIN,
  fetch,
  selected,
  onSelect,
  copy,
}: CatalogLayersLiveProps) {
  const [chosen, setChosen] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const catalogs = list.status === 'ready' ? list.data : []
  const catalogId = catalogs.find((c) => c.id === chosen)?.id ?? catalogs[0]?.id ?? null
  const [opened, setOpened] = useState(0)
  const wanted = [catalogId, ...(opened ? catalogs.map((c) => c.id) : [])]
  const lists = useCatalogLists([...new Set(wanted.filter((id): id is string => id !== null))], {
    origin,
    fetch,
    attempt: opened,
  })
  const items = (catalogId && lists[catalogId]) || loading
  const samples = useRef(new Map<string, { data: readonly CatalogItem[]; slugs: string[] }>())
  const iconsOf = (id: string) => {
    const loaded = lists[id]
    if (loaded?.status === 'error') return []
    if (loaded?.status !== 'ready') return undefined
    let sample = samples.current.get(id)
    if (sample?.data !== loaded.data) {
      sample = { data: loaded.data, slugs: sampleSlugs(loaded.data, popularSlugs[id]) }
      samples.current.set(id, sample)
    }
    return sample?.slugs.map((slug) => iconUrl(origin, { catalog: id, slug }, stackPlate))
  }
  const shown = useMemo(
    () =>
      items.status === 'ready' && catalogId
        ? filterCatalog(items.data, query, popularSlugs[catalogId]).slice(0, LIMIT)
        : [],
    [items, query, catalogId],
  )
  if (list.status === 'loading') {
    return <Spinner label={copy.loading} className="mx-auto my-6 text-fg-subtle" />
  }
  if (list.status === 'error')
    return <p className="px-3.5 py-3 text-xs text-danger">{copy.failed}</p>
  if (!catalogId) return <p className="px-3.5 py-3 text-xs text-fg-subtle">{copy.empty}</p>
  const anySelected = shown.some((item) => selected === `${catalogId}/${item.slug}`)
  const total = items.status === 'ready' ? items.data.length : 0
  return (
    <div className="flex flex-col">
      <CatalogPicker
        label={copy.catalogs}
        value={catalogId}
        options={catalogs.map((c) => ({ ...c, icons: iconsOf(c.id) }))}
        onValueChange={setChosen}
        onOpen={() => setOpened((n) => n + 1)}
      />
      <label className="flex flex-col gap-1 px-3.5 pt-2 text-2xs text-fg-subtle">
        <span className="sr-only">{copy.filter}</span>
        <input
          type="search"
          value={query}
          placeholder={copy.filter}
          onChange={(event) => setQuery(event.target.value)}
          className="min-h-7 rounded-sm border border-border-control bg-bg px-2 py-1 text-xs text-fg outline-none focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent-subtle"
        />
      </label>
      {items.status === 'loading' ? (
        <Spinner label={copy.loading} className="mx-auto my-6 text-fg-subtle" />
      ) : items.status === 'error' ? (
        <p className="px-3.5 py-3 text-xs text-danger">{copy.failed}</p>
      ) : (
        <LayerGroup
          title={catalogs.find((c) => c.id === catalogId)?.name ?? catalogId}
          count={total}
        >
          {shown.map((item, i) => {
            const path = `${catalogId}/${item.slug}`
            return (
              <LayerRow
                key={item.slug}
                name={item.name}
                meta={item.category}
                iconSrc={iconUrl(origin, { catalog: catalogId, slug: item.slug }, listPlate)}
                selected={selected === path}
                tabIndex={selected === path || (i === 0 && !anySelected) ? 0 : -1}
                onClick={() => onSelect(path)}
              />
            )
          })}
        </LayerGroup>
      )}
    </div>
  )
}
