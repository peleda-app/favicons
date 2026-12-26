import { useEffect, useState } from 'react'

import type { Fetcher } from '../src/data/probe.ts'
import { parseStats, type PublishedStats, STATS_URL } from './counts.ts'

export const STATS_INTERVAL = 10 * 60_000

export async function readJson(
  fetcher: Fetcher,
  url: string,
  signal: AbortSignal,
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

export function useStats(fetcher?: Fetcher): PublishedStats | null | undefined {
  const [stats, setStats] = useState<PublishedStats | null | undefined>(undefined)

  useEffect(() => {
    const run = fetcher ?? globalThis.fetch.bind(globalThis)
    const controller = new AbortController()
    const load = async () => {
      const next = await readJson(run, STATS_URL, controller.signal)
        .then(parseStats)
        .catch(() => null)
      if (!controller.signal.aborted) setStats((current) => next ?? current ?? null)
    }
    void load()
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') void load()
    }, STATS_INTERVAL)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [fetcher])

  return stats
}
