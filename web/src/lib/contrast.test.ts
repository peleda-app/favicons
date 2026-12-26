import { describe, expect, test } from 'bun:test'

import {
  contrastRatio,
  formatRatio,
  hslHex,
  luminance,
  onColor,
  parseHex,
  readableHue,
  sharedTint,
  wcagLevel,
} from './contrast.ts'

describe('parseHex', () => {
  test('reads long and short forms', () => {
    expect(parseHex('#5a67f2')).toEqual([90, 103, 242])
    expect(parseHex('#fff')).toEqual([255, 255, 255])
    expect(parseHex('ABC')).toEqual([170, 187, 204])
  })
  test('rejects garbage', () => {
    expect(parseHex('red')).toBeNull()
    expect(parseHex('#12345')).toBeNull()
    expect(parseHex(undefined)).toBeNull()
  })
})

describe('contrast', () => {
  test('black on white is 21:1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5)
  })
  test('same colour is 1:1', () => {
    expect(contrastRatio('#5a67f2', '#5a67f2')).toBeCloseTo(1, 5)
  })
  test('matches the WCAG reference value for #767676 on white', () => {
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
  })
  test('luminance of white is 1', () => {
    expect(luminance('#ffffff')).toBeCloseTo(1, 5)
  })
  test('invalid input gives null', () => {
    expect(contrastRatio('nope', '#fff')).toBeNull()
  })
  test('levels and formatting', () => {
    expect(wcagLevel(7.1)).toBe('AAA')
    expect(wcagLevel(4.5)).toBe('AA')
    expect(wcagLevel(3.2)).toBe('AA large')
    expect(wcagLevel(2.9)).toBe('fail')
    expect(formatRatio(4.549)).toBe('4.54:1')
    expect(formatRatio(21)).toBe('21.00:1')
  })
  test('onColor picks the readable ink', () => {
    expect(onColor('#ffffff')).toBe('#111111')
    expect(onColor('#1c1c1e')).toBe('#ffffff')
  })
})

describe('hue tint', () => {
  test('hslHex hits the primaries', () => {
    expect(hslHex(0, 1, 0.5)).toBe('#ff0000')
    expect(hslHex(120, 1, 0.5)).toBe('#00ff00')
    expect(hslHex(240, 1, 0.5)).toBe('#0000ff')
    expect(hslHex(360, 1, 0.5)).toBe('#ff0000')
  })
  test('readableHue reaches the target', () => {
    const color = readableHue(210, 4.5, '#1c1c1e')
    expect(contrastRatio(color, '#1c1c1e')).toBeGreaterThanOrEqual(4.5)
  })
  test('sharedTint keeps masks and names readable', () => {
    for (const hue of [0, 60, 120, 210, 280, 330]) {
      const tint = sharedTint(hue)
      expect(contrastRatio(tint.mono, tint.monoPlate) ?? 0).toBeGreaterThanOrEqual(3)
      expect(contrastRatio(tint.text, '#1c1c1e') ?? 0).toBeGreaterThanOrEqual(4.5)
    }
  })
})
