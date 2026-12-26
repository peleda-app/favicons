import { useEffect, useRef, useState } from 'react'

import type { CatalogItem, CatalogSummary } from '../lib/catalog-filter.ts'
import { DEFAULT_ORIGIN, trimOrigin } from '../lib/icon-url.ts'
import { type Fetcher, type Sleeper, sleep } from './probe.ts'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

export function parseCatalogList(data: unknown): CatalogSummary[] {
  if (!Array.isArray(data)) return []
  return data.flatMap((entry: unknown) => {
    if (!isRecord(entry)) return []
    const id = text(entry.id)
    const name = text(entry.name)
    if (!id || !name || !/^[a-z0-9][a-z0-9._-]*$/.test(id)) return []
    const count = typeof entry.count === 'number' && entry.count >= 0 ? entry.count : 0
    return [{ id, name, license: text(entry.license), attribution: text(entry.attribution), count }]
  })
}

export function parseCatalogItems(data: unknown): CatalogItem[] {
  const items = isRecord(data) ? data.items : undefined
  if (!Array.isArray(items)) return []
  return items.flatMap((entry: unknown) => {
    if (!isRecord(entry)) return []
    const slug = text(entry.slug)
    const name = text(entry.name)
    if (!slug || !name) return []
    const tags = Array.isArray(entry.tags)
      ? entry.tags.filter((tag): tag is string => typeof tag === 'string')
      : undefined
    return [{ slug, name, category: text(entry.category), tags, license: text(entry.license) }]
  })
}

export interface FetchJsonOptions {
  readonly fetch?: Fetcher
  readonly sleep?: Sleeper
  readonly signal?: AbortSignal
  readonly attempts?: number
  readonly delay?: number
}

export async function fetchJson(url: string, options: FetchJsonOptions = {}): Promise<unknown> {
  const fetcher = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
  const wait = options.sleep ?? sleep
  const attempts = Math.max(1, options.attempts ?? 4)
  let lastStatus = 0
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) await wait(options.delay ?? 1500, options.signal)
    const response = await fetcher(url, { signal: options.signal, credentials: 'same-origin' })
    if (response.ok) return response.json()
    lastStatus = response.status
    if (response.status !== 429 && response.status < 500) break
  }
  throw new Error(`${lastStatus} for ${url}`)
}

export type Loadable<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly data: T }
  | { readonly status: 'error' }

export interface UseCatalogOptions {
  readonly origin?: string
  readonly fetch?: Fetcher
}

export function useCatalogList({
  origin = DEFAULT_ORIGIN,
  fetch,
}: UseCatalogOptions = {}): Loadable<CatalogSummary[]> {
  const [state, setState] = useState<Loadable<CatalogSummary[]>>({ status: 'loading' })
  const fetchRef = useRef(fetch)
  fetchRef.current = fetch
  useEffect(() => {
    const controller = new AbortController()
    setState({ status: 'loading' })
    void fetchJson(`${trimOrigin(origin)}/catalogs.json`, {
      fetch: fetchRef.current,
      signal: controller.signal,
    })
      .then((data): Loadable<CatalogSummary[]> => ({
        status: 'ready',
        data: parseCatalogList(data),
      }))
      .catch((): Loadable<CatalogSummary[]> => ({ status: 'error' }))
      .then((result) => {
        if (!controller.signal.aborted) setState(result)
        return result
      })
    return () => controller.abort()
  }, [origin])
  return state
}

export type CatalogLists = Readonly<Record<string, Loadable<CatalogItem[]>>>

export function useCatalogLists(
  ids: readonly string[],
  { origin = DEFAULT_ORIGIN, fetch, attempt = 0 }: UseCatalogOptions & { attempt?: number } = {},
): CatalogLists {
  const [state, setState] = useState<{ origin: string; lists: CatalogLists }>({ origin, lists: {} })
  const pending = useRef(new Set<string>())
  const controller = useRef<AbortController | null>(null)
  const fetchRef = useRef(fetch)
  fetchRef.current = fetch
  const lists = state.origin === origin ? state.lists : {}
  const wanted = ids.join('\n')
  useEffect(() => {
    const own = new AbortController()
    controller.current = own
    pending.current = new Set()
    return () => own.abort()
  }, [origin])
  useEffect(() => {
    const signal = controller.current?.signal
    const settle = (id: string, list: Loadable<CatalogItem[]>) => {
      if (signal?.aborted) return
      if (list.status === 'error') pending.current.delete(id)
      setState((old) => ({
        origin,
        lists: { ...(old.origin === origin ? old.lists : {}), [id]: list },
      }))
    }
    for (const id of wanted ? wanted.split('\n') : []) {
      if (pending.current.has(id)) continue
      pending.current.add(id)
      settle(id, { status: 'loading' })
      void fetchJson(`${trimOrigin(origin)}/catalogs/${encodeURIComponent(id)}.json`, {
        fetch: fetchRef.current,
        signal,
      })
        .then((data) => settle(id, { status: 'ready', data: parseCatalogItems(data) }))
        .catch(() => settle(id, { status: 'error' }))
    }
  }, [origin, wanted, attempt])
  return lists
}
