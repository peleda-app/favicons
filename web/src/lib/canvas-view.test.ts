import { describe, expect, test } from 'bun:test'

import {
  clampScale,
  constrainView,
  easeOutCubic,
  elasticPanBy,
  elasticPinchView,
  elasticScale,
  elasticZoomAt,
  bringView,
  centerView,
  fitView,
  focusView,
  interpolateView,
  isVisible,
  MAX_SCALE,
  MIN_SCALE,
  MIN_TILE_VISIBLE,
  OVER_MIN_SCALE,
  panBy,
  pinchView,
  revealView,
  screenRect,
  settleView,
  viewTransform,
  visibleFraction,
  wheelPan,
  wheelZoomFactor,
  zoomAt,
  zoomPercent,
  zoomStep,
} from './canvas-view.ts'

const viewport = { width: 800, height: 600 }
const wheel = { deltaX: 0, deltaY: 0, deltaMode: 0, shiftKey: false }

describe('zoom', () => {
  test('scale is clamped to 70%–4500% and survives garbage', () => {
    expect(MIN_SCALE).toBe(0.7)
    expect(MAX_SCALE).toBe(45)
    expect(clampScale(100)).toBe(MAX_SCALE)
    expect(clampScale(0)).toBe(MIN_SCALE)
    expect(clampScale(0.5)).toBe(MIN_SCALE)
    expect(clampScale(Number.NaN)).toBe(1)
  })

  test('zooming keeps the point under the cursor in place', () => {
    const view = { x: 30, y: -20, scale: 0.8 }
    const at = { x: 412, y: 233 }
    const next = zoomAt(view, 1.7, at)
    const contentX = (at.x - view.x) / view.scale
    const contentY = (at.y - view.y) / view.scale
    expect(next.x + contentX * next.scale).toBeCloseTo(at.x)
    expect(next.y + contentY * next.scale).toBeCloseTo(at.y)
    expect(next.scale).toBeCloseTo(1.36)
  })

  test('zooming past the limit stops at the limit and keeps the anchor', () => {
    const next = zoomAt({ x: 0, y: 0, scale: 10 }, 10, { x: 100, y: 100 })
    expect(next.scale).toBe(MAX_SCALE)
    expect(next.x).toBeCloseTo(100 - 100 * (MAX_SCALE / 10))
  })

  test('buttons zoom around the centre of the viewport', () => {
    const view = { x: 0, y: 0, scale: 1 }
    const zoomed = zoomStep(view, 1, viewport)
    expect(zoomed.scale).toBeCloseTo(1.35)
    expect(zoomed.x).toBeCloseTo(400 - 400 * 1.35)
    const back = zoomStep(zoomed, -1, viewport)
    expect(back.scale).toBeCloseTo(1)
    expect(back.x).toBeCloseTo(0)
    expect(back.y).toBeCloseTo(0)
  })

  test('wheel zoom grows on scroll up and shrinks on scroll down, capped per event', () => {
    expect(wheelZoomFactor({ ...wheel, deltaY: -10 })).toBeGreaterThan(1)
    expect(wheelZoomFactor({ ...wheel, deltaY: 10 })).toBeLessThan(1)
    expect(wheelZoomFactor({ ...wheel, deltaY: 1e6 })).toBeCloseTo(Math.exp(-1))
  })

  test('the label is a whole percentage', () => {
    expect(zoomPercent(1)).toBe('100%')
    expect(zoomPercent(0.3333)).toBe('33%')
  })
})

describe('pan', () => {
  test('trackpad scroll pans both ways against the delta', () => {
    expect(wheelPan({ ...wheel, deltaX: 12, deltaY: -5 }, viewport)).toEqual({ x: -12, y: 5 })
  })

  test('line and page deltas become pixels', () => {
    expect(wheelPan({ ...wheel, deltaY: 3, deltaMode: 1 }, viewport)).toEqual({ x: -0, y: -48 })
    expect(wheelPan({ ...wheel, deltaX: 1, deltaMode: 2 }, viewport)).toEqual({ x: -800, y: -0 })
  })

  test('shift turns a vertical mouse wheel into horizontal panning', () => {
    expect(wheelPan({ ...wheel, deltaY: 20, shiftKey: true }, viewport)).toEqual({ x: -20, y: 0 })
  })

  test('panBy keeps the scale', () => {
    expect(panBy({ x: 1, y: 2, scale: 2 }, 3, -4)).toEqual({ x: 4, y: -2, scale: 2 })
  })

  test('a two-finger pinch zooms around the midpoint and follows it', () => {
    const view = { x: 0, y: 0, scale: 1 }
    const next = pinchView(
      view,
      [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
      ],
      [
        { x: 60, y: 120 },
        { x: 260, y: 120 },
      ],
    )
    expect(next.scale).toBeCloseTo(2)
    const midBefore = { x: 150, y: 100 }
    const midAfter = { x: 160, y: 120 }
    expect(next.x + midBefore.x * next.scale).toBeCloseTo(midAfter.x)
    expect(next.y + midBefore.y * next.scale).toBeCloseTo(midAfter.y)
  })

  test('a pinch with both fingers on one spot does not explode', () => {
    const p = { x: 5, y: 5 }
    expect(pinchView({ x: 0, y: 0, scale: 1 }, [p, p], [p, p])).toEqual({ x: 0, y: 0, scale: 1 })
  })
})

describe('fit', () => {
  test('small content is centred at 100%', () => {
    expect(fitView({ width: 200, height: 100 }, viewport)).toEqual({ x: 300, y: 250, scale: 1 })
  })

  test('large content shrinks to the padded viewport and stops at the 70% minimum', () => {
    const view = fitView({ width: 880, height: 630 }, viewport, 48)
    expect(view.scale).toBeCloseTo(0.8)
    const rect = screenRect(view, { x: 0, y: 0, width: 880, height: 630 })
    expect(rect.x).toBeCloseTo(800 / 2 - rect.width / 2)
    expect(rect.y).toBeCloseTo(600 / 2 - rect.height / 2)
    expect(rect.y).toBeGreaterThanOrEqual(48)
    expect(fitView({ width: 1408, height: 1000 }, viewport, 48)).toEqual({
      x: 48,
      y: 48,
      scale: MIN_SCALE,
    })
  })

  test('the zoom buttons stop at 100% on the way', () => {
    const at = (scale: number) => ({ x: 0, y: 0, scale })
    expect(zoomStep(at(0.95), 1, viewport).scale).toBeCloseTo(1)
    expect(zoomStep(at(1.2), -1, viewport).scale).toBeCloseTo(1)
    expect(zoomStep(at(1), 1, viewport).scale).toBeCloseTo(1.35)
    expect(zoomStep(at(1), -1, viewport).scale).toBeCloseTo(1 / 1.35)
    expect(zoomStep(at(0.7), 1, viewport).scale).toBeCloseTo(0.945)
  })

  test('bringing a rectangle moves no more than it has to', () => {
    const pad = { top: 60, right: 30, bottom: 50, left: 30 }
    const at = { x: 0, y: 0, scale: 1 }
    const rect = (x: number, y: number, width = 200) => ({ x, y, width, height: 100 })
    expect(bringView(at, rect(100, 100), viewport, pad)).toBeNull()
    expect(bringView(at, rect(700, 100), viewport, pad)).toEqual({ x: -130, y: 0, scale: 1 })
    expect(bringView(at, rect(100, 0), viewport, pad)).toEqual({ x: 0, y: 60, scale: 1 })
    expect(bringView(at, rect(900, 100, 3000), viewport, pad)?.x).toBeCloseTo(30 - 900 * 0.7)
    const wide = bringView({ ...at, scale: 4 }, rect(900, 100, 752), viewport, pad)!
    const shown = screenRect(wide, rect(900, 100, 752))
    expect(wide.scale).toBeCloseTo(740 / 752)
    expect(shown.x).toBeCloseTo(30)
    expect(shown.y).toBeGreaterThanOrEqual(60)
    const tight = { x: 10, y: 0, scale: 0.7 }
    expect(bringView(tight, rect(0, 100, 1100), viewport, pad)).toBeNull()
    expect(bringView({ ...tight, x: 90 }, rect(0, 100, 1100), viewport, pad)?.x).toBeCloseTo(15)
    expect(bringView(at, rect(700, 100), { width: 0, height: 0 }, pad)).toBeNull()
  })

  test('empty content and a collapsed viewport stay finite', () => {
    expect(fitView({ width: 0, height: 0 }, viewport)).toEqual({ x: 0, y: 0, scale: 1 })
    const view = fitView({ width: 100, height: 100 }, { width: 0, height: 0 })
    expect(view.scale).toBe(MIN_SCALE)
    expect(Number.isFinite(view.x)).toBe(true)
  })

  test('overflowing content anchors to the top-left padding so the first tile stays visible without centering it', () => {
    const firstTile = { x: 8, y: 44, width: 224, height: 230 }
    const laptop = { width: 848, height: 772 }
    const view = fitView({ width: 1600, height: 1168 }, laptop, {
      top: 64,
      right: 32,
      bottom: 48,
      left: 32,
    })
    expect(view).toEqual({ x: 32, y: 64, scale: MIN_SCALE })
    expect(isVisible(view, firstTile, laptop, 24)).toBe(true)
    expect(revealView(view, firstTile, laptop)).toBeNull()
  })

  test('content overflowing on one axis anchors that axis and centres the other', () => {
    const wide = fitView(
      { width: 1600, height: 1168 },
      { width: 1328, height: 892 },
      {
        top: 64,
        right: 32,
        bottom: 48,
        left: 32,
      },
    )
    expect(wide.scale).toBe(MIN_SCALE)
    expect(wide.x).toBeCloseTo((1328 - 1600 * MIN_SCALE) / 2)
    expect(wide.y).toBe(64)

    const tall = fitView(
      { width: 1600, height: 1168 },
      { width: 900, height: 1200 },
      {
        top: 64,
        right: 32,
        bottom: 48,
        left: 32,
      },
    )
    expect(tall.scale).toBe(MIN_SCALE)
    expect(tall.x).toBe(32)
    expect(tall.y).toBeCloseTo(64 + (1200 - 64 - 48 - 1168 * MIN_SCALE) / 2)
  })
})

describe('reveal', () => {
  const tile = { x: 1000, y: 700, width: 160, height: 112 }

  test('a tile already on screen leaves the view alone', () => {
    const view = { x: -900, y: -600, scale: 1 }
    expect(isVisible(view, tile, viewport, 24)).toBe(true)
    expect(revealView(view, tile, viewport)).toBeNull()
  })

  test('focus centres a rect at a readable size, even one that is visible', () => {
    const rect = { x: 1000, y: 500, width: 200, height: 400 }
    expect(focusView(rect, viewport)).toEqual({ x: 400 - 1100, y: 300 - 700, scale: 1 })
    expect(focusView({ ...rect, height: 690 }, viewport).scale).toBeCloseTo(0.8)
    expect(isVisible(focusView(rect, viewport, 1.2), rect, viewport)).toBe(true)
  })

  test('an off-screen tile is centred at the current scale', () => {
    const view = { x: 0, y: 0, scale: 0.75 }
    const next = revealView(view, tile, viewport)
    expect(next).not.toBeNull()
    if (!next) return
    expect(next.scale).toBe(0.75)
    const rect = screenRect(next, tile)
    expect(rect.x + rect.width / 2).toBeCloseTo(400)
    expect(rect.y + rect.height / 2).toBeCloseTo(300)
    expect(isVisible(next, tile, viewport, 24)).toBe(true)
  })

  test('a partly clipped tile counts as hidden', () => {
    const view = { x: -1000 + 790 - 160 + 40, y: -600, scale: 1 }
    expect(isVisible(view, tile, viewport, 24)).toBe(false)
    expect(revealView(view, tile, viewport)).not.toBeNull()
  })

  test('a tile larger than the viewport zooms out until it fits', () => {
    const next = revealView({ x: 0, y: 0, scale: 4 }, tile, { width: 248, height: 600 }, 24)
    expect(next?.scale).toBeCloseTo(200 / 160)
    if (next) expect(isVisible(next, tile, { width: 248, height: 600 }, 23.99)).toBe(true)
  })
})

describe('animation', () => {
  test('easing starts at 0, ends at 1 and is clamped', () => {
    expect(easeOutCubic(0)).toBe(0)
    expect(easeOutCubic(1)).toBe(1)
    expect(easeOutCubic(2)).toBe(1)
    expect(easeOutCubic(-1)).toBe(0)
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5)
  })

  test('interpolation lands exactly on both ends', () => {
    const a = { x: 0, y: 10, scale: 1 }
    const b = { x: 100, y: -10, scale: 2 }
    expect(interpolateView(a, b, 0)).toEqual(a)
    expect(interpolateView(a, b, 1)).toEqual(b)
    expect(interpolateView(a, b, 5)).toEqual(b)
  })

  test('the transform is translate then scale', () => {
    expect(viewTransform({ x: 1.5, y: -2, scale: 0.5 })).toBe('translate(1.5px, -2px) scale(0.5)')
  })
})

describe('elastic zoom and settle', () => {
  const tiles = [
    { x: 0, y: 0, width: 200, height: 200 },
    { x: 300, y: 0, width: 200, height: 200 },
  ]

  test('elastic zoom stretches below 70% with resistance and stays above the floor', () => {
    expect(elasticScale(1, 0.8)).toBeCloseTo(0.8)
    const stretched = elasticScale(MIN_SCALE, 0.5)
    expect(stretched).toBeLessThan(MIN_SCALE)
    expect(stretched).toBeGreaterThan(OVER_MIN_SCALE)
    expect(elasticScale(MIN_SCALE, 0.001)).toBeGreaterThan(OVER_MIN_SCALE)
    const step1 = elasticScale(MIN_SCALE, 0.9)
    const step2 = elasticScale(step1, 0.9)
    expect(step2).toBeCloseTo(elasticScale(MIN_SCALE, 0.81))
    expect(elasticScale(0.6, 1.1)).toBeCloseTo(0.66)
    expect(elasticScale(30, 2)).toBe(MAX_SCALE)
  })

  test('elasticZoomAt and elasticPinchView keep the cursor anchor while stretching', () => {
    const view = { x: 40, y: 20, scale: MIN_SCALE }
    const at = { x: 300, y: 250 }
    const next = elasticZoomAt(view, 0.5, at)
    expect(next.scale).toBeLessThan(MIN_SCALE)
    const cx = (at.x - view.x) / view.scale
    const cy = (at.y - view.y) / view.scale
    expect(next.x + cx * next.scale).toBeCloseTo(at.x)
    expect(next.y + cy * next.scale).toBeCloseTo(at.y)
    const pinched = elasticPinchView(
      view,
      [
        { x: 100, y: 100 },
        { x: 300, y: 100 },
      ],
      [
        { x: 150, y: 100 },
        { x: 250, y: 100 },
      ],
    )
    expect(pinched.scale).toBeLessThan(MIN_SCALE)
    expect(pinched.scale).toBeGreaterThan(OVER_MIN_SCALE)
  })

  test('constrainView leaves the view alone when at least 60% of any icon is visible', () => {
    const edgeView = { x: -80, y: 100, scale: 1 }
    expect(visibleFraction(edgeView, tiles[0]!, viewport)).toBeCloseTo(0.6)
    expect(constrainView(edgeView, tiles, viewport)).toBeNull()
  })

  test('panning far off a side returns only along that axis until 60% of the nearest icon shows', () => {
    const pannedLeft = { x: -700, y: 120, scale: 1 }
    const back = constrainView(pannedLeft, tiles, viewport)
    expect(back).not.toBeNull()
    if (!back) return
    expect(back.y).toBe(120)
    expect(visibleFraction(back, tiles[1]!, viewport)).toBeCloseTo(MIN_TILE_VISIBLE)
    expect(constrainView(back, tiles, viewport)).toBeNull()

    const pannedDown = { x: 100, y: 700, scale: 1 }
    const backY = constrainView(pannedDown, tiles, viewport)
    expect(backY).not.toBeNull()
    if (!backY) return
    expect(backY.x).toBe(100)
    expect(visibleFraction(backY, tiles[0]!, viewport)).toBeCloseTo(MIN_TILE_VISIBLE)
    expect(constrainView(backY, tiles, viewport)).toBeNull()
  })

  test('panning diagonally off a corner brings at least 60% of the nearest icon into frame', () => {
    const corner = { x: -800, y: -500, scale: 1 }
    const back = constrainView(corner, tiles, viewport)
    expect(back).not.toBeNull()
    if (!back) return
    expect(visibleFraction(back, tiles[1]!, viewport)).toBeCloseTo(MIN_TILE_VISIBLE)
    expect(constrainView(back, tiles, viewport)).toBeNull()
  })

  test('works when zoomed in so one tile is larger than the viewport', () => {
    const big = { x: -700, y: 0, scale: 4 }
    const smallViewport = { width: 400, height: 400 }
    const back = constrainView(big, tiles, smallViewport)
    expect(back).not.toBeNull()
    if (!back) return
    expect(visibleFraction(back, tiles[0]!, smallViewport)).toBeCloseTo(MIN_TILE_VISIBLE)
    expect(constrainView(back, tiles, smallViewport)).toBeNull()
  })

  test('settleView bounces both over-zoom and off-screen pan back in one step', () => {
    const stretched = { x: -900, y: 100, scale: 0.55 }
    const settled = settleView(stretched, tiles, viewport, { x: 400, y: 300 })
    expect(settled).not.toBeNull()
    if (!settled) return
    expect(settled.scale).toBe(MIN_SCALE)
    expect(
      Math.max(...tiles.map((t) => visibleFraction(settled, t, viewport))),
    ).toBeGreaterThanOrEqual(MIN_TILE_VISIBLE - 1e-5)
    expect(settleView(settled, tiles, viewport)).toBeNull()
  })

  test('elasticPanBy moves 1:1 inside bounds, resists pushing further out, and returns 1:1', () => {
    const inside = { x: 100, y: 100, scale: 1 }
    expect(elasticPanBy(inside, 20, -10, tiles, viewport)).toEqual({ x: 120, y: 90, scale: 1 })
    const outside = { x: -500, y: 100, scale: 1 }
    const pushed = elasticPanBy(outside, -100, 0, tiles, viewport)
    expect(pushed.x).toBeLessThan(outside.x)
    expect(pushed.x).toBeGreaterThan(-600)
    const pulledBack = elasticPanBy(outside, 40, 0, tiles, viewport)
    expect(pulledBack.x).toBe(-460)
  })
})

describe('centerView', () => {
  const padding = { top: 64, right: 32, bottom: 48, left: 32 }
  const content = { width: 768, height: 750 }
  const icon = { x: 224, y: 420, width: 320, height: 320 }
  const middleOf = (view: { x: number; y: number; scale: number }) => {
    const at = screenRect(view, icon)
    return { x: at.x + at.width / 2, y: at.y + at.height / 2 }
  }

  test('puts the tile in the middle with everything above it in view', () => {
    const size = { width: 1000, height: 1100 }
    const view = centerView(content, icon, size, padding)
    expect(middleOf(view).x).toBeCloseTo(500)
    expect(middleOf(view).y).toBeCloseTo(550)
    expect(view.y).toBeGreaterThanOrEqual(padding.top - 0.01)
    expect(view.scale).toBeLessThan(1)
  })

  test('a low window keeps the top in view and lets the tile sit lower', () => {
    const view = centerView(content, icon, { width: 1000, height: 700 }, padding)
    expect(view).toMatchObject({ y: padding.top, scale: MIN_SCALE })
    expect(middleOf(view).x).toBeCloseTo(500)
    expect(middleOf(view).y).toBeGreaterThan(350)
  })

  test('never enlarges, and an empty board stays put', () => {
    expect(centerView(content, icon, { width: 4000, height: 4000 }, padding).scale).toBe(1)
    expect(centerView({ width: 0, height: 0 }, icon, viewport, padding).scale).toBe(1)
  })
})
