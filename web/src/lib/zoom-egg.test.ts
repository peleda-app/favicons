import { describe, expect, test } from 'bun:test'

import {
  assignZoomEggs,
  ZOOM_EGG_FLOOR,
  zoomEggAppearance,
  zoomEggLines,
  zoomEggScale,
} from './zoom-egg.ts'

describe('zoom easter egg', () => {
  test('stays under a physical pixel at 100% on 3x screens and reaches 1:1 at 4500%', () => {
    expect(zoomEggScale(1) * 160 * 3).toBeLessThan(1)
    expect(zoomEggScale(0.7) * 0.7).toBeCloseTo(ZOOM_EGG_FLOOR)
    expect(zoomEggScale(45) * 45).toBeCloseTo(1)
    expect(zoomEggScale(20) * 20).toBeGreaterThan(zoomEggScale(4) * 4)
    expect(zoomEggScale(Number.NaN)).toBe(ZOOM_EGG_FLOOR)
  })

  test('is faint and blurred at 100% and clear from 400%', () => {
    expect(zoomEggAppearance(1).opacity).toBeCloseTo(0.1)
    expect(zoomEggAppearance(1).blur).toBeCloseTo(4)
    expect(zoomEggAppearance(2.5).opacity).toBeCloseTo(0.55)
    expect(zoomEggAppearance(20)).toEqual({ scale: zoomEggScale(20), opacity: 1, blur: 0 })
  })

  test('gives every tile its own line, in a fixed order until it is shuffled', () => {
    const keys = Array.from({ length: 26 }, (_, i) => `tile-${i}`)
    const lines = (eggs: ReturnType<typeof assignZoomEggs>) =>
      Object.values(eggs).map((egg) => egg.text)
    expect(lines(assignZoomEggs(keys))).toEqual(zoomEggLines.slice(0, 26).map((egg) => egg.text))
    expect(new Set(lines(assignZoomEggs(keys, () => 0.42))).size).toBe(26)
  })
})
