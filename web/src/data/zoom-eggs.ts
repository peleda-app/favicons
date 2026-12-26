import { useEffect, useState } from 'react'

import { tileKey, variantGroups } from '../lib/studio-grid.ts'
import { assignZoomEggs, type ZoomEgg } from '../lib/zoom-egg.ts'

const keys = variantGroups().flatMap((group) => group.rows.flatMap((row) => row.tiles.map(tileKey)))
const initial = assignZoomEggs(keys)

export function useZoomEggs(): Readonly<Record<string, ZoomEgg>> {
  const [eggs, setEggs] = useState(initial)
  useEffect(() => setEggs(assignZoomEggs(keys, Math.random)), [])
  return eggs
}
