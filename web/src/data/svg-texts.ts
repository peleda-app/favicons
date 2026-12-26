import { useEffect, useState } from 'react'

import { type Fetcher, fetchIcon } from './probe.ts'

export const MAX_SVG_TEXTS = 16

export function keepLatest(
  current: ReadonlyMap<string, string>,
  entries: readonly (readonly [string, string])[],
  max = MAX_SVG_TEXTS,
): ReadonlyMap<string, string> {
  const next = new Map(current)
  for (const [url, svg] of entries) {
    next.delete(url)
    next.set(url, svg)
  }
  return new Map([...next].slice(-max))
}

export interface SvgTexts {
  readonly get: (url: string) => string | undefined
  readonly failed: boolean
}

export function useSvgTexts(urls: readonly string[], fetch?: Fetcher): SvgTexts {
  const [texts, setTexts] = useState<ReadonlyMap<string, string>>(new Map())
  const [failed, setFailed] = useState(false)
  const key = urls.join('\n')

  useEffect(() => {
    const missing = key ? key.split('\n').filter((url) => !texts.has(url)) : []
    if (missing.length === 0) {
      setFailed(false)
      return undefined
    }
    const controller = new AbortController()
    setFailed(false)
    const load = async () => {
      try {
        const entries = await Promise.all(
          missing.map(
            async (url) =>
              [url, (await fetchIcon(url, { fetch, signal: controller.signal })).svg] as const,
          ),
        )
        if (!controller.signal.aborted) setTexts((current) => keepLatest(current, entries))
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      }
    }
    void load()
    return () => controller.abort()
  }, [key, fetch, texts])

  return { get: (url) => texts.get(url), failed }
}
