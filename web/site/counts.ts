import type { Fetcher } from '../src/data/probe.ts'

export const STATS_URL = 'https://stats.favicons.page/favicons/stats.json'

const VERSION = 1

export interface PublishedStats {
  readonly served: number | null
  readonly stars: number | null
}

export function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.min(Math.floor(value), Number.MAX_SAFE_INTEGER)
    : null
}

export function parseStats(value: unknown): PublishedStats | null {
  if (typeof value !== 'object' || value === null) return null
  if (Reflect.get(value, 'version') !== VERSION) return null
  return {
    served: count(Reflect.get(value, 'icons_served')),
    stars: count(Reflect.get(value, 'stars')),
  }
}

export function formatCount(value: number): string {
  return Math.floor(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

export function shortCount(value: number): string {
  if (value >= 10_000) return `${Math.round(value / 1000)}k`
  if (value >= 1000) return `${(Math.floor(value / 100) / 10).toFixed(1).replace(/\.0$/, '')}k`
  return String(Math.max(0, Math.floor(value)))
}

export async function readJson(
  fetcher: Fetcher,
  url: string,
  signal?: AbortSignal,
): Promise<unknown> {
  const response = await fetcher(url, {
    signal,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`status ${response.status}`)
  return response.json()
}
