export interface CanvasView {
  readonly x: number
  readonly y: number
  readonly scale: number
}

export interface Point {
  readonly x: number
  readonly y: number
}

export interface Size {
  readonly width: number
  readonly height: number
}

export interface Rect extends Point, Size {}

export interface Padding {
  readonly top: number
  readonly right: number
  readonly bottom: number
  readonly left: number
}

export const MIN_SCALE = 0.7
export const OVER_MIN_SCALE = 0.45
export const MAX_SCALE = 45
export const ZOOM_STEP = 1.35
export const LINE_HEIGHT = 16
export const MIN_TILE_VISIBLE = 0.6
export const PAN_RESISTANCE = 0.35

const ZOOM_RESISTANCE = 0.45
const EPS = 1e-6

export const identityView: CanvasView = { x: 0, y: 0, scale: 1 }

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale))
}

export function elasticScale(current: number, factor: number): number {
  const raw = current * factor
  if (!Number.isFinite(raw)) return clampScale(current)
  if (raw >= MAX_SCALE) return MAX_SCALE
  if (raw >= MIN_SCALE) return raw
  if (factor >= 1) return Math.min(MIN_SCALE, raw)
  const start = Math.min(current, MIN_SCALE)
  const rem = start > 0 ? raw / start : 0
  const span = Math.max(0, start - OVER_MIN_SCALE)
  return OVER_MIN_SCALE + span * Math.max(0, rem) ** ZOOM_RESISTANCE
}

export function zoomAt(view: CanvasView, factor: number, at: Point): CanvasView {
  const scale = clampScale(view.scale * factor)
  const ratio = scale / view.scale
  return { x: at.x - (at.x - view.x) * ratio, y: at.y - (at.y - view.y) * ratio, scale }
}

export function elasticZoomAt(view: CanvasView, factor: number, at: Point): CanvasView {
  const scale = elasticScale(view.scale, factor)
  const ratio = scale / view.scale
  return { x: at.x - (at.x - view.x) * ratio, y: at.y - (at.y - view.y) * ratio, scale }
}

export function zoomStep(view: CanvasView, direction: 1 | -1, viewport: Size): CanvasView {
  const step = direction > 0 ? ZOOM_STEP : 1 / ZOOM_STEP
  const next = view.scale * step
  const factor = (view.scale - 1) * (next - 1) < -EPS ? 1 / view.scale : step
  return zoomAt(view, factor, { x: viewport.width / 2, y: viewport.height / 2 })
}

export function panBy(view: CanvasView, dx: number, dy: number): CanvasView {
  return { ...view, x: view.x + dx, y: view.y + dy }
}

export interface WheelInput {
  readonly deltaX: number
  readonly deltaY: number
  readonly deltaMode: number
  readonly shiftKey: boolean
}

function pixels(delta: number, mode: number, page: number): number {
  if (mode === 1) return delta * LINE_HEIGHT
  if (mode === 2) return delta * page
  return delta
}

export function wheelPan(input: WheelInput, viewport: Size): Point {
  const dx = pixels(input.deltaX, input.deltaMode, viewport.width)
  const dy = pixels(input.deltaY, input.deltaMode, viewport.height)
  if (input.shiftKey && dx === 0) return { x: -dy, y: 0 }
  return { x: -dx, y: -dy }
}

export function wheelZoomFactor(input: WheelInput): number {
  const dy = Math.max(-100, Math.min(100, pixels(input.deltaY, input.deltaMode, 800)))
  return Math.exp(-dy * 0.01)
}

function resolvePadding(padding: number | Padding): Padding {
  if (typeof padding === 'number') {
    return { top: padding, right: padding, bottom: padding, left: padding }
  }
  return padding
}

export function fitView(content: Size, viewport: Size, padding: number | Padding = 48): CanvasView {
  if (content.width <= 0 || content.height <= 0) return identityView
  const pad = resolvePadding(padding)
  const room = {
    width: Math.max(1, viewport.width - pad.left - pad.right),
    height: Math.max(1, viewport.height - pad.top - pad.bottom),
  }
  const scale = clampScale(Math.min(1, room.width / content.width, room.height / content.height))
  const scaledWidth = content.width * scale
  const scaledHeight = content.height * scale
  return {
    x: pad.left + Math.max(0, (viewport.width - pad.left - pad.right - scaledWidth) / 2),
    y: pad.top + Math.max(0, (viewport.height - pad.top - pad.bottom - scaledHeight) / 2),
    scale,
  }
}

export function centerView(
  content: Size,
  rect: Rect,
  viewport: Size,
  padding: Padding,
): CanvasView {
  if (content.width <= 0 || content.height <= 0) return identityView
  const middle = { x: viewport.width / 2, y: viewport.height / 2 }
  const at = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  const scale = clampScale(
    Math.min(
      1,
      (middle.x - padding.left) / at.x,
      (middle.x - padding.right) / (content.width - at.x),
      (middle.y - padding.top) / at.y,
      (middle.y - padding.bottom) / (content.height - at.y),
    ),
  )
  return {
    x: middle.x - at.x * scale,
    y: Math.max(padding.top, middle.y - at.y * scale),
    scale,
  }
}

function axisInto(pos: number, size: number, limit: number, start: number, end: number): number {
  if (size > limit) return start - pos
  if (size > limit - start - end) {
    return pos >= 0 && pos + size <= limit ? 0 : (limit - size) / 2 - pos
  }
  return pos < start ? start - pos : Math.min(0, limit - end - pos - size)
}

export function bringView(
  view: CanvasView,
  rect: Rect,
  viewport: Size,
  padding: Padding,
): CanvasView | null {
  if (viewport.width <= 0 || viewport.height <= 0) return null
  const fits = Math.min(
    (viewport.width - padding.left - padding.right) / rect.width,
    (viewport.height - padding.top - padding.bottom) / rect.height,
  )
  const scale = Math.min(view.scale, clampScale(fits))
  const middle = { x: viewport.width / 2, y: viewport.height / 2 }
  const zoomed = scale < view.scale ? zoomAt(view, scale / view.scale, middle) : view
  const s = screenRect(zoomed, rect)
  const dx = axisInto(s.x, s.width, viewport.width, padding.left, padding.right)
  const dy = axisInto(s.y, s.height, viewport.height, padding.top, padding.bottom)
  return zoomed === view && Math.abs(dx) < 1 && Math.abs(dy) < 1 ? null : panBy(zoomed, dx, dy)
}

export function screenRect(view: CanvasView, rect: Rect): Rect {
  return {
    x: view.x + rect.x * view.scale,
    y: view.y + rect.y * view.scale,
    width: rect.width * view.scale,
    height: rect.height * view.scale,
  }
}

export function isVisible(view: CanvasView, rect: Rect, viewport: Size, margin = 0): boolean {
  const s = screenRect(view, rect)
  return (
    s.x >= margin &&
    s.y >= margin &&
    s.x + s.width <= viewport.width - margin &&
    s.y + s.height <= viewport.height - margin
  )
}

export function revealView(
  view: CanvasView,
  rect: Rect,
  viewport: Size,
  margin = 24,
): CanvasView | null {
  return isVisible(view, rect, viewport, margin)
    ? null
    : focusView(rect, viewport, view.scale, margin)
}

export function focusView(rect: Rect, viewport: Size, scaleWanted = 1, margin = 24): CanvasView {
  const room = {
    width: Math.max(1, viewport.width - margin * 2),
    height: Math.max(1, viewport.height - margin * 2),
  }
  const scale = clampScale(
    Math.min(scaleWanted, room.width / rect.width, room.height / rect.height),
  )
  return {
    x: viewport.width / 2 - (rect.x + rect.width / 2) * scale,
    y: viewport.height / 2 - (rect.y + rect.height / 2) * scale,
    scale,
  }
}

export function pinchView(
  view: CanvasView,
  from: readonly [Point, Point],
  to: readonly [Point, Point],
): CanvasView {
  const span = (pair: readonly [Point, Point]) =>
    Math.hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y)
  const mid = (pair: readonly [Point, Point]) => ({
    x: (pair[0].x + pair[1].x) / 2,
    y: (pair[0].y + pair[1].y) / 2,
  })
  const before = span(from)
  const factor = before > 0 ? span(to) / before : 1
  const a = mid(from)
  const b = mid(to)
  return panBy(zoomAt(view, factor, a), b.x - a.x, b.y - a.y)
}

export function elasticPinchView(
  view: CanvasView,
  from: readonly [Point, Point],
  to: readonly [Point, Point],
): CanvasView {
  const span = (pair: readonly [Point, Point]) =>
    Math.hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y)
  const mid = (pair: readonly [Point, Point]) => ({
    x: (pair[0].x + pair[1].x) / 2,
    y: (pair[0].y + pair[1].y) / 2,
  })
  const before = span(from)
  const factor = before > 0 ? span(to) / before : 1
  const a = mid(from)
  const b = mid(to)
  return panBy(elasticZoomAt(view, factor, a), b.x - a.x, b.y - a.y)
}

export function visibleFraction(view: CanvasView, rect: Rect, viewport: Size): number {
  if (viewport.width <= 0 || viewport.height <= 0) return 0
  const s = screenRect(view, rect)
  if (s.width <= 0 || s.height <= 0) return 0
  const ox = Math.max(0, Math.min(s.x + s.width, viewport.width) - Math.max(s.x, 0))
  const oy = Math.max(0, Math.min(s.y + s.height, viewport.height) - Math.max(s.y, 0))
  const maxArea = Math.min(s.width, viewport.width) * Math.min(s.height, viewport.height)
  return maxArea > 0 ? (ox * oy) / maxArea : 0
}

function shift1D(pos: number, size: number, limit: number, want: number): number {
  const lo = want - size
  const hi = limit - want
  if (pos < lo) return lo - pos
  if (pos > hi) return hi - pos
  return 0
}

function tileShift(
  s: Rect,
  viewport: Size,
  minFraction: number,
): { readonly dx: number; readonly dy: number; readonly d2: number } | null {
  if (s.width <= 0 || s.height <= 0) return null
  const maxOx = Math.min(s.width, viewport.width)
  const maxOy = Math.min(s.height, viewport.height)
  const targetArea = minFraction * maxOx * maxOy
  const ox0 = Math.max(0, Math.min(s.x + s.width, viewport.width) - Math.max(s.x, 0))
  const oy0 = Math.max(0, Math.min(s.y + s.height, viewport.height) - Math.max(s.y, 0))
  const root = Math.sqrt(minFraction)
  const candidates: { dx: number; dy: number }[] = [
    {
      dx: shift1D(s.x, s.width, viewport.width, root * maxOx),
      dy: shift1D(s.y, s.height, viewport.height, root * maxOy),
    },
  ]
  if (oy0 * maxOx + EPS >= targetArea && oy0 > 0) {
    candidates.push({
      dx: shift1D(s.x, s.width, viewport.width, Math.min(maxOx, targetArea / oy0)),
      dy: 0,
    })
  }
  if (ox0 * maxOy + EPS >= targetArea && ox0 > 0) {
    candidates.push({
      dx: 0,
      dy: shift1D(s.y, s.height, viewport.height, Math.min(maxOy, targetArea / ox0)),
    })
  }
  let best = candidates[0]!
  let bestD2 = best.dx * best.dx + best.dy * best.dy
  for (let i = 1; i < candidates.length; i++) {
    const c = candidates[i]!
    const d2 = c.dx * c.dx + c.dy * c.dy
    if (d2 < bestD2) {
      best = c
      bestD2 = d2
    }
  }
  return { dx: best.dx, dy: best.dy, d2: bestD2 }
}

export function constrainView(
  view: CanvasView,
  tiles: readonly Rect[],
  viewport: Size,
  minFraction = MIN_TILE_VISIBLE,
): CanvasView | null {
  if (tiles.length === 0 || viewport.width <= 0 || viewport.height <= 0) return null
  if (tiles.some((tile) => visibleFraction(view, tile, viewport) + EPS >= minFraction)) return null
  let best: { readonly dx: number; readonly dy: number; readonly d2: number } | null = null
  for (const tile of tiles) {
    const shift = tileShift(screenRect(view, tile), viewport, minFraction)
    if (shift && (!best || shift.d2 < best.d2)) best = shift
  }
  if (!best) return null
  return { x: view.x + best.dx, y: view.y + best.dy, scale: view.scale }
}

export function settleView(
  view: CanvasView,
  tiles: readonly Rect[],
  viewport: Size,
  anchor?: Point,
  minFraction = MIN_TILE_VISIBLE,
): CanvasView | null {
  const clamped = clampScale(view.scale)
  const pivot = anchor ?? { x: viewport.width / 2, y: viewport.height / 2 }
  const scaled = clamped !== view.scale ? zoomAt(view, clamped / view.scale, pivot) : view
  const constrained = constrainView(scaled, tiles, viewport, minFraction)
  if (constrained) return constrained
  return scaled === view ? null : scaled
}

function dampAxis(prev: number, next: number, target: number, factor: number): number {
  const over = next - target
  if ((next - prev) * over <= 0) return next
  const base = (prev - target) * over > 0 ? prev : target
  return base + (next - base) * factor
}

export function elasticPanBy(
  view: CanvasView,
  dx: number,
  dy: number,
  tiles: readonly Rect[],
  viewport: Size,
  resistance = PAN_RESISTANCE,
): CanvasView {
  const raw = panBy(view, dx, dy)
  const bound = constrainView(raw, tiles, viewport)
  if (!bound) return raw
  return {
    x: dampAxis(view.x, raw.x, bound.x, resistance),
    y: dampAxis(view.y, raw.y, bound.y, resistance),
    scale: view.scale,
  }
}

export function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t))
  return 1 - (1 - clamped) ** 3
}

export function interpolateView(from: CanvasView, to: CanvasView, t: number): CanvasView {
  const k = easeOutCubic(t)
  return {
    x: from.x + (to.x - from.x) * k,
    y: from.y + (to.y - from.y) * k,
    scale: from.scale + (to.scale - from.scale) * k,
  }
}

export function zoomPercent(scale: number): string {
  return `${Math.round(scale * 100)}%`
}

export function viewTransform(view: CanvasView): string {
  return `translate(${view.x}px, ${view.y}px) scale(${view.scale})`
}
