import { describe, expect, test } from 'bun:test'

import { defaultProbeQuery } from '../data/query.ts'
import { iconShapes, iconStyles, type PlateTheme, plateThemes } from './icon-url.ts'
import {
  canonicalVariant,
  canvasShapes,
  gridVariants,
  previewUrl,
  previewUrls,
  selectionPatch,
  tileGrounds,
  tileKey,
  tileSurface,
  variantGroups,
} from './studio-grid.ts'
import { type StudioVariant, studioShapes } from './studio.ts'

const origin = 'https://favicons.page'

describe('combination list', () => {
  test('three columns: superellipse, circle and no plate above rounded and square', () => {
    expect(variantGroups().map((group) => group.shape)).toEqual([
      'superellipse',
      'circle',
      'none',
      'rounded',
      'square',
    ])
    expect(new Set(canvasShapes)).toEqual(new Set(studioShapes))
  })

  test('the default selection is the first tile on the board', () => {
    const { style, shape, theme } = defaultProbeQuery
    expect(tileKey(gridVariants()[0]!)).toBe(tileKey({ style, shape, theme }))
  })

  test('every API shape is on the board', () => {
    const shapes = new Set(gridVariants().map((variant) => variant.shape))
    for (const shape of iconShapes) expect(shapes.has(shape)).toBe(true)
  })

  test('each group has a row per style and a column per theme that matters', () => {
    for (const group of variantGroups()) {
      expect(group.rows.map((row) => row.style)).toEqual([...iconStyles])
      const themes: PlateTheme[] = group.shape === 'none' ? ['auto'] : [...plateThemes]
      expect(group.themes).toEqual(themes)
      for (const row of group.rows) {
        expect(row.tiles.map((tile) => tile.theme)).toEqual(themes)
        expect(row.tiles.every((tile) => tile.style === row.style)).toBe(true)
      }
    }
  })

  test('26 distinct tiles: 2 bare plus 2 styles × 4 plated shapes × 3 themes', () => {
    const keys = gridVariants().map(tileKey)
    expect(keys).toHaveLength(2 + 2 * 4 * 3)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('selection ↔ panel', () => {
  test('every possible panel state selects exactly one tile', () => {
    const keys = new Set(gridVariants().map(tileKey))
    for (const style of iconStyles)
      for (const shape of studioShapes)
        for (const theme of plateThemes)
          expect(keys.has(tileKey({ style, shape, theme }))).toBe(true)
  })

  test('without a plate the theme does not change the tile', () => {
    expect(tileKey({ style: 'mono', shape: 'none', theme: 'dark' })).toBe(
      tileKey({ style: 'mono', shape: 'none', theme: 'auto' }),
    )
    expect(canonicalVariant({ style: 'mono', shape: 'none', theme: 'dark' }).theme).toBe('auto')
    expect(tileKey({ style: 'mono', shape: 'rounded', theme: 'dark' })).not.toBe(
      tileKey({ style: 'mono', shape: 'rounded', theme: 'auto' }),
    )
  })

  test('clicking a tile and reading the panel back selects the same tile', () => {
    const panel: StudioVariant = { style: 'color', shape: 'superellipse', theme: 'dark' }
    for (const tile of gridVariants()) {
      const next = { ...panel, ...selectionPatch(tile) }
      expect(tileKey(next)).toBe(tileKey(tile))
    }
  })

  test('a bare tile keeps the theme the panel had for the next plated shape', () => {
    expect(selectionPatch({ style: 'mono', shape: 'none', theme: 'auto' })).toEqual({
      style: 'mono',
      shape: 'none',
    })
    expect(selectionPatch({ style: 'color', shape: 'circle', theme: 'light' })).toEqual({
      style: 'color',
      shape: 'circle',
      theme: 'light',
    })
  })

  test('keys are safe in an attribute selector', () => {
    for (const key of gridVariants().map(tileKey)) expect(key).toMatch(/^[a-z-]+$/)
  })
})

describe('previews', () => {
  test('auto and bare tiles show both grounds, pinned tiles only their own', () => {
    expect(tileGrounds({ style: 'color', shape: 'rounded', theme: 'auto' })).toEqual([
      'light',
      'dark',
    ])
    expect(tileGrounds({ style: 'color', shape: 'none', theme: 'dark' })).toEqual(['light', 'dark'])
    expect(tileGrounds({ style: 'mono', shape: 'circle', theme: 'dark' })).toEqual(['dark'])
  })

  test('auto plates reuse the pinned URLs of their ground', () => {
    const auto: StudioVariant = { style: 'color', shape: 'rounded', theme: 'auto' }
    expect(previewUrl(origin, 'github.com', auto, 'dark')).toBe(
      previewUrl(origin, 'github.com', { ...auto, theme: 'dark' }, 'dark'),
    )
    expect(previewUrl(origin, 'github.com', auto, 'light')).toBe(
      'https://favicons.page/color/github.com/rounded/light',
    )
  })

  test('bare tiles load the bare icon', () => {
    expect(
      previewUrl(
        origin,
        'selfhst/jellyfin',
        { style: 'color', shape: 'none', theme: 'auto' },
        'light',
      ),
    ).toBe('https://favicons.page/color/selfhst/jellyfin')
  })

  test('the whole board costs eighteen image requests', () => {
    const urls = previewUrls(origin, 'github.com')
    expect(urls).toHaveLength(18)
    expect(urls.toSorted()).toEqual(
      [
        'https://favicons.page/color/github.com',
        'https://favicons.page/mono/github.com',
        ...['color', 'mono'].flatMap((style) =>
          ['square', 'rounded', 'superellipse', 'circle'].flatMap((shape) =>
            ['light', 'dark'].map(
              (theme) => `https://favicons.page/${style}/github.com/${shape}/${theme}`,
            ),
          ),
        ),
      ].toSorted(),
    )
  })
})

describe('tile surface', () => {
  test('auto and bare tiles sit on the checker, pinned tiles on their theme', () => {
    expect(tileSurface({ style: 'color', shape: 'rounded', theme: 'auto' })).toBe('checker')
    expect(tileSurface({ style: 'mono', shape: 'none', theme: 'dark' })).toBe('checker')
    expect(tileSurface({ style: 'mono', shape: 'circle', theme: 'light' })).toBe('light')
    expect(tileSurface({ style: 'color', shape: 'superellipse', theme: 'dark' })).toBe('dark')
  })
})
