import { luminanceOf } from './contrast.ts'

export const ZONE_SIZE = 320
export const ZONE_GROUND = '#121212'

type Point = readonly [number, number]
type Dash = readonly Point[]

export interface ZoneLine {
  readonly ink: '#ffffff' | '#000000'
  readonly width: number
  readonly path: string
}

const CENTRE = ZONE_SIZE / 2
const RADIUS = ZONE_SIZE * 0.4
const CIRCLE_DASHES = 56
const STEPS = 8
const READABLE = 3

function dash(from: number, to: number, at: (value: number) => Point): Dash {
  return Array.from({ length: STEPS + 1 }, (_, i) => at(from + ((to - from) * i) / STEPS))
}

const circle: readonly Dash[] = Array.from({ length: CIRCLE_DASHES }, (_, i) =>
  dash(i - 0.3, i + 0.3, (value) => {
    const angle = (value / CIRCLE_DASHES) * 2 * Math.PI
    return [CENTRE + RADIUS * Math.cos(angle), CENTRE + RADIUS * Math.sin(angle)]
  }),
)

const cross: readonly Dash[] = Array.from({ length: 27 }, (_, i) => CENTRE + (i - 13) * 12).flatMap(
  (middle) => [
    dash(middle - 3, middle + 3, (value) => [value, CENTRE]),
    dash(middle - 3, middle + 3, (value) => [CENTRE, value]),
  ],
)

function inked(points: Dash, light: (point: Point) => number): [ZoneLine['ink'], Dash][] {
  const below = points.map(light)
  const white = 1.05 / (Math.max(...below) + 0.05)
  if (white >= READABLE) return [['#ffffff', points]]
  const black = (Math.min(...below) + 0.05) / 0.05
  if (black < READABLE && points.length > 2) {
    const half = (points.length - 1) / 2
    return [...inked(points.slice(0, half + 1), light), ...inked(points.slice(half), light)]
  }
  return [[black >= white ? '#000000' : '#ffffff', points]]
}

/** Lines of the safe zone, each dash black or white by the opaque RGBA `pixels` below it. */
export function zoneLines(pixels: ArrayLike<number>, size: number): ZoneLine[] {
  const light = ([x, y]: Point) => {
    const cell = (value: number) => Math.min(size - 1, Math.floor((value / ZONE_SIZE) * size))
    const i = (cell(y) * size + cell(x)) * 4
    return luminanceOf([pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0])
  }
  const round = (value: number) => Number(value.toFixed(2))
  return [
    { dashes: circle, width: 2.5 },
    { dashes: cross, width: 1.5 },
  ].flatMap(({ dashes, width }) => {
    const parts = dashes.flatMap((points) => inked(points, light))
    return (['#ffffff', '#000000'] as const).flatMap((ink) => {
      const path = parts
        .filter(([wanted]) => wanted === ink)
        .map(([, points]) => `M${points.map((point) => point.map(round).join(' ')).join('L')}`)
        .join('')
      return path ? [{ ink, width, path }] : []
    })
  })
}
