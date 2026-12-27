import { useEffect, useState } from 'react'

import type { Fetcher } from '../src/data/probe.ts'
import { parseStats, type PublishedStats, readJson, STATS_URL } from './counts.ts'

export const STATS_INTERVAL = 10 * 60_000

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
