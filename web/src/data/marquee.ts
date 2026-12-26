import { useEffect, useState } from 'react'

import { marqueeRows, shuffled } from '../lib/studio.ts'

export interface UseMarqueeOptions {
  readonly domains: readonly string[]
  readonly rows?: number
  readonly perRow?: number
  readonly enabled?: boolean
}

export function useMarquee({
  domains,
  rows = 3,
  perRow = 14,
  enabled = true,
}: UseMarqueeOptions): string[][] {
  const [list, setList] = useState<readonly string[]>(domains)

  useEffect(() => {
    if (enabled) setList(shuffled(domains))
  }, [domains, enabled])

  return marqueeRows(list, rows, perRow)
}
