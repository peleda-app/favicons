import { describe, expect, test } from 'bun:test'

import {
  formatBytes,
  formatMs,
  parseIconMeta,
  parsePalette,
  responseRows,
  serverTiming,
} from './icon-meta.ts'

const headers = new Headers({
  'x-icon-domain': 'discord.com',
  'x-icon-source': 'cache',
  'x-icon-shape': 'square',
  'x-icon-fill': 'bleed',
  'x-icon-offset': '0 7.5',
  'x-icon-mono-offset': '-2 0',
  'x-icon-accent': '#5a67f2',
  'x-icon-light-plate': '#eff0f8',
  'x-icon-light-text': '#5a67f2',
  'x-icon-light-mono': '#5a67f2',
  'x-icon-light-mono-plate': '#ededf8',
  'x-icon-dark-plate': '#191b2e',
  'x-icon-dark-text': '#6b77f3',
  'x-icon-dark-mono': '#5a67f2',
  'x-icon-dark-mono-plate': '#20223c',
  'x-icon-vector': 'original',
  'x-icon-provenance': 'bimi',
  'cdn-cache-control': 'public, max-age=2592000',
  'server-timing': 'app;dur=0.588',
})

const colours = Object.fromEntries(
  ['light', 'dark'].map((theme) => [`x-icon-${theme}-plate`, '#ffffff']),
)

test.each([
  ['80 12.5 12.5 75 75 round', { scale: 0.8, window: [0.125, 0.125, 0.75, 0.75], round: true }],
  ['100 0 10 100 80', { scale: 1, window: [0, 0.1, 1, 0.8], round: false }],
  ['80 1 1 1', undefined],
  ['80 1 1 1 "/>', undefined],
  ['800 1 1 1 1', undefined],
  ['80 -1 1 1 1', undefined],
] as const)('cut-out %p', (value, expected) => {
  const found = parsePalette(new Headers({ ...colours, 'x-icon-mono-cutout': value }))
  expect(found?.monoCutout as unknown).toEqual(expected)
  expect(found?.cutout).toBeUndefined()
})

describe('parseIconMeta', () => {
  test('reads every header', () => {
    const meta = parseIconMeta(headers)
    expect(meta.domain).toBe('discord.com')
    expect(meta.provenance).toBe('bimi')
    expect(meta.serverMs).toBeCloseTo(0.588)
    expect(meta.cache).toBe('public, max-age=2592000')
    expect(meta.license).toBeUndefined()
    expect(meta.fallbackReason).toBeUndefined()
    expect(meta.palette).toEqual({
      shape: 'square',
      fill: 'bleed',
      offset: { x: 0, y: 7.5 },
      monoOffset: { x: -2, y: 0 },
      accent: '#5a67f2',
      light: { plate: '#eff0f8', text: '#5a67f2', mono: '#5a67f2', monoPlate: '#ededf8' },
      dark: { plate: '#191b2e', text: '#6b77f3', mono: '#5a67f2', monoPlate: '#20223c' },
    })
  })
  test('palette needs both themes', () => {
    expect(parsePalette(new Headers({ 'x-icon-light-plate': '#fff' }))).toBeNull()
  })
  test('unknown fill is dropped', () => {
    const h = new Headers(headers)
    h.set('x-icon-fill', 'weird')
    expect(parsePalette(h)?.fill).toBeUndefined()
  })
  test('reads x-icon-license when present', () => {
    const h = new Headers(headers)
    h.set('x-icon-license', 'CC0-1.0')
    expect(parseIconMeta(h).license).toBe('CC0-1.0')
  })
})

describe('responseRows', () => {
  test('omits license when the header is absent and includes it when present', () => {
    const meta = parseIconMeta(headers)
    expect(responseRows(meta, meta.palette).map((r) => r.label)).toEqual([
      'provenance',
      'source',
      'vector',
      'fill',
      'offset',
      'fallback',
    ])
    const h = new Headers(headers)
    h.set('x-icon-license', 'CC-BY-4.0')
    const licensed = parseIconMeta(h)
    expect(responseRows(licensed, licensed.palette)).toContainEqual({
      label: 'license',
      value: 'CC-BY-4.0',
    })
  })
})

describe('offset', () => {
  test('follows the style of the answer', () => {
    const row = (style: string) => {
      const h = new Headers(headers)
      h.set('x-icon-style', style)
      const meta = parseIconMeta(h)
      return responseRows(meta, meta.palette).find(({ label }) => label === 'offset')?.value
    }
    expect(row('color')).toBe('0 7.5')
    expect(row('mono')).toBe('-2 0')
  })

  test('ignores what is not a pair of numbers', () => {
    for (const value of ['', '1', '1 2 3', '1% 2%', 'a b', '100 0', '1;x 2']) {
      const h = new Headers(headers)
      h.set('x-icon-offset', value)
      expect(parseIconMeta(h).palette?.offset).toBeUndefined()
    }
  })
})

describe('formatting', () => {
  test('server timing', () => {
    expect(serverTiming('cdn;dur=4, app;desc="x";dur=12.5')).toBe(12.5)
    expect(serverTiming(null)).toBeUndefined()
    expect(serverTiming('db;dur=3')).toBeUndefined()
  })
  test('bytes and ms', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatMs(0.588)).toBe('0.59 ms')
    expect(formatMs(38.4)).toBe('38 ms')
  })
})

test.each([
  ['75', { scale: 0.75, color: undefined }],
  ['95.2 #3e4348', { scale: 95.2 / 100, color: '#3e4348' }],
  ['100 red', undefined],
  ['200', undefined],
  ['100 #000000"/><script>', undefined],
])('the tile header %p', (value, tile) => {
  expect(parsePalette(new Headers({ ...colours, 'x-icon-tile': value }))?.tile).toEqual(tile)
})
