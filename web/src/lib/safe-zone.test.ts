import { describe, expect, test } from 'bun:test'

import { parseHex } from './contrast.ts'
import { ZONE_SIZE, zoneLines } from './safe-zone.ts'

const SIZE = 160

function picture(colorAt: (x: number, y: number) => string): number[] {
  return Array.from({ length: SIZE * SIZE }, (_, i) => [
    ...parseHex(colorAt((i % SIZE) / SIZE, Math.floor(i / SIZE) / SIZE))!,
    255,
  ]).flat()
}

const inks = (colorAt: (x: number, y: number) => string) => [
  ...new Set(zoneLines(picture(colorAt), SIZE).map(({ ink }) => ink)),
]

const pathOf = (lines: ReturnType<typeof zoneLines>, ink: string) =>
  lines.find((line) => line.ink === ink)?.path ?? ''

describe('the lines of the safe zone', () => {
  test('are white on dark and mid colours and black on light ones', () => {
    expect(inks(() => '#121212')).toEqual(['#ffffff'])
    expect(inks(() => '#6366f1')).toEqual(['#ffffff'])
    expect(inks(() => '#808080')).toEqual(['#ffffff'])
    expect(inks(() => '#ffffff')).toEqual(['#000000'])
    expect(inks(() => '#f8e08e')).toEqual(['#000000'])
  })

  test('keep one ink over a gradient of mid colours, whatever its noise', () => {
    expect(inks((x, y) => (Math.round((x + y) * SIZE) % 2 ? '#ec4899' : '#6366f1'))).toEqual([
      '#ffffff',
    ])
  })

  test('take one ink for a dash that is half on white and half on a mid colour', () => {
    const lines = zoneLines(
      picture((x) => (x < 0.5 ? '#ffffff' : '#6366f1')),
      SIZE,
    )
    expect(pathOf(lines, '#000000')).toContain('M156.8 160')
    expect(pathOf(lines, '#ffffff')).not.toContain('M160 160L')
  })

  test('split a dash between white and black', () => {
    const lines = zoneLines(
      picture((x) => (x < 0.5 ? '#ffffff' : '#000000')),
      SIZE,
    )
    expect(pathOf(lines, '#000000')).toContain('M156.8 160')
    expect(pathOf(lines, '#ffffff')).toContain('M160 160L')
  })

  test('are the same on both sides of the centre', () => {
    const numbers = zoneLines(
      picture(() => '#000000'),
      SIZE,
    )
      .flatMap(({ path }) => path.match(/[\d.]+/g)!)
      .map(Number)
    const seen = new Set(numbers.map((value) => value.toFixed(1)))
    const mirrored = numbers.filter((value) =>
      [-0.1, 0, 0.1].some((slip) => seen.has((ZONE_SIZE - value + slip).toFixed(1))),
    )
    expect(mirrored).toHaveLength(numbers.length)
  })

  test('have dashes of one length, and one in the middle of every crossing', () => {
    const [line] = zoneLines([], SIZE)
    const dashes = line!.path
      .split('M')
      .slice(1)
      .map((part) => part.split('L').map((point) => point.split(' ').map(Number)))
    for (const points of dashes) {
      const [x1, y1] = points[0]!
      const [x2, y2] = points.at(-1)!
      expect(Math.hypot(x2! - x1!, y2! - y1!)).toBeCloseTo(6.4, 1)
    }
    const middles = dashes.map((points) => points[4]!.join(' '))
    for (const crossing of ['160 160', '288 160', '160 288', '32 160', '160 32']) {
      expect(middles.filter((middle) => middle === crossing)).toHaveLength(2)
    }
  })

  test('are there without a picture', () => {
    expect(zoneLines([], SIZE).map(({ ink }) => ink)).toEqual(['#ffffff'])
  })
})
