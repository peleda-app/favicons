import { describe, expect, test } from 'bun:test'

import {
  apiVariant,
  hasRaster,
  isComposed,
  fileName,
  frameTheme,
  isStudioShape,
  marqueeRows,
  shuffled,
  studioUrl,
  tintOf,
  tintOn,
} from './studio.ts'

const palette = {
  fill: 'bleed' as const,
  light: { plate: '#eeeeff', text: '#3344aa', mono: '#5865f2', monoPlate: '#ebecfa' },
  dark: { plate: '#181b3f', text: '#8b93ff', mono: '#8b93ff', monoPlate: '#22264d' },
}

describe('studio variants', () => {
  test('a bare icon has no theme', () => {
    expect(apiVariant({ style: 'mono', shape: 'none', theme: 'dark' })).toEqual({
      style: 'mono',
      shape: 'none',
      theme: 'auto',
    })
  })
  test('plated shapes keep the theme', () => {
    expect(
      studioUrl('https://favicons.page/', 'github.com', {
        style: 'color',
        shape: 'rounded',
        theme: 'dark',
      }),
    ).toBe('https://favicons.page/color/github.com/rounded/dark')
    expect(
      studioUrl('https://favicons.page', 'github.com', {
        style: 'mono',
        shape: 'superellipse',
        theme: 'auto',
      }),
    ).toBe('https://favicons.page/mono/github.com/superellipse')
  })
  test('circle is a shape of the API', () => {
    expect(
      studioUrl('https://favicons.page', 'github.com', {
        style: 'color',
        shape: 'circle',
        theme: 'light',
      }),
    ).toBe('https://favicons.page/color/github.com/circle/light')
  })
  test('catalog paths are not encoded', () => {
    expect(
      studioUrl('https://favicons.page', 'selfhst/jellyfin', {
        style: 'color',
        shape: 'none',
        theme: 'auto',
      }),
    ).toBe('https://favicons.page/color/selfhst/jellyfin')
  })
  test('shape guard', () => {
    expect(isStudioShape('circle')).toBe(true)
    expect(isStudioShape('star')).toBe(false)
  })
  test('frame theme follows auto or the pinned theme', () => {
    expect(frameTheme('auto', 'dark')).toBe('dark')
    expect(frameTheme('light', 'dark')).toBe('light')
  })
})

describe('fileName', () => {
  test('names every part', () => {
    expect(fileName('github.com', { style: 'color', shape: 'circle', theme: 'dark' }, 'svg')).toBe(
      'github.com-color-circle-dark.svg',
    )
    expect(
      fileName('selfhst/jellyfin', { style: 'mono', shape: 'none', theme: 'dark' }, 'png'),
    ).toBe('selfhst-jellyfin-mono-dark.png')
    expect(
      fileName('selfhst/jellyfin', { style: 'mono', shape: 'none', theme: 'auto' }, 'svg'),
    ).toBe('selfhst-jellyfin-mono.svg')
    expect(
      fileName('github.com', { style: 'color', shape: 'none', theme: 'dark' }, 'png', 32),
    ).toBe('github.com-color-32.png')
    expect(
      fileName('github.com', { style: 'color', shape: 'rounded', theme: 'light' }, 'webp', 180),
    ).toBe('github.com-color-rounded-light-180.webp')
  })
})

describe('hasRaster', () => {
  test('plated auto tiles have no raster, pinned and bare tiles do', () => {
    expect(hasRaster({ style: 'color', shape: 'superellipse', theme: 'auto' })).toBe(false)
    expect(hasRaster({ style: 'mono', shape: 'circle', theme: 'auto' })).toBe(false)
    expect(hasRaster({ style: 'color', shape: 'rounded', theme: 'light' })).toBe(true)
    expect(hasRaster({ style: 'mono', shape: 'rounded', theme: 'dark' })).toBe(true)
    expect(hasRaster({ style: 'color', shape: 'none', theme: 'auto' })).toBe(true)
    expect(hasRaster({ style: 'mono', shape: 'none', theme: 'auto' })).toBe(true)
  })
})

describe('marquee helpers', () => {
  test('shuffle keeps every item', () => {
    const items = ['a', 'b', 'c', 'd']
    const values = [0.9, 0.1, 0.5, 0.3]
    const random = () => values.shift() ?? 0
    expect(shuffled(items, random)).toEqual(['b', 'd', 'c', 'a'])
  })
  test('rows split the list', () => {
    expect(marqueeRows([1, 2, 3, 4, 5], 2, 2)).toEqual([
      [1, 2],
      [3, 4],
    ])
  })
})

describe('tint shared by tiles, downloads and snippets', () => {
  const bare = { style: 'mono', shape: 'none', theme: 'auto' } as const

  test('only bare mono icons are composed in the browser', () => {
    expect(isComposed(bare)).toBe(true)
    expect(isComposed({ ...bare, style: 'color' })).toBe(false)
    expect(isComposed({ ...bare, shape: 'circle' })).toBe(false)
    expect(tintOf(palette, { ...bare, shape: 'rounded' })).toBeNull()
  })

  test('auto has a colour per scheme, a pinned theme one for every ground', () => {
    const auto = tintOf(palette, bare)
    expect(auto).toEqual({ light: '#5865f2', dark: '#8b93ff' })
    if (auto) expect(tintOn(auto, 'dark')).toBe('#8b93ff')
    const dark = tintOf(palette, { ...bare, theme: 'dark' })
    expect(dark).toEqual({ light: '#8b93ff' })
    if (dark) expect(tintOn(dark, 'light')).toBe(tintOn(dark, 'dark'))
  })

  test('without a palette the tint has no colours', () => {
    expect(tintOf(null, bare)).toEqual({ light: undefined, dark: undefined })
  })
})
