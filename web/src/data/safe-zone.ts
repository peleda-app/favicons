import { useEffect, useState } from 'react'

import type { IconImage } from '../blocks/icon-previews.tsx'
import { ZONE_GROUND, type ZoneLine, zoneLines } from '../lib/safe-zone.ts'
import { svgImage } from './download.ts'

const SIZE = 160

async function pixelsOf(src: string, ink?: string): Promise<ArrayLike<number>> {
  const image = await svgImage(decodeURIComponent(src.slice(src.indexOf(',') + 1)), SIZE)
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No canvas')
  context.drawImage(image, 0, 0, SIZE, SIZE)
  if (ink) {
    context.globalCompositeOperation = 'source-in'
    context.fillStyle = ink === 'currentColor' ? '#ffffff' : ink
    context.fillRect(0, 0, SIZE, SIZE)
  }
  context.globalCompositeOperation = 'destination-over'
  context.fillStyle = ZONE_GROUND
  context.fillRect(0, 0, SIZE, SIZE)
  return context.getImageData(0, 0, SIZE, SIZE).data
}

export type ReadPixels = typeof pixelsOf

export function useZoneLines(
  { src, ink }: IconImage,
  shown: boolean,
  read: ReadPixels = pixelsOf,
): readonly ZoneLine[] {
  const [lines, setLines] = useState<readonly ZoneLine[]>([])
  useEffect(() => {
    if (!src || !shown) return
    let live = true
    const run = async () => {
      const pixels = await read(src, ink).catch(() => [])
      if (live) setLines(zoneLines(pixels, SIZE))
    }
    void run()
    return () => {
      live = false
    }
  }, [src, ink, shown, read])
  return lines
}
