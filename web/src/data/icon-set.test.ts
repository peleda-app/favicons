import { describe, expect, test } from 'bun:test'

import type { CustomColors } from '../lib/custom-colors.ts'
import type { IconPalette } from '../lib/icon-meta.ts'
import type { IconSet, IconSetInput } from '../lib/icon-set.ts'
import { buildIconSet, type Drawing } from './icon-set.ts'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M0 0h8v8z"/></svg>'
const palette: IconPalette = {
  fill: 'inset',
  light: { plate: '#eff0f8', mono: '#5a67f2', monoPlate: '#ededf8' },
  dark: { plate: '#191b2e', mono: '#7a85f5', monoPlate: '#20223c' },
}

function names(archive: Uint8Array): string[] {
  const view = new DataView(archive.buffer)
  const out: string[] = []
  for (let at = 0; view.getUint32(at, true) === 0x04034b50;) {
    const length = view.getUint16(at + 26, true)
    out.push(new TextDecoder().decode(archive.subarray(at + 30, at + 30 + length)))
    at += 30 + length + view.getUint32(at + 18, true)
  }
  return out
}

async function build(
  set: IconSet,
  colors: CustomColors | null = null,
  more: Partial<IconSetInput> = {},
) {
  const requests: string[] = []
  const drawings: (Drawing & { size: number })[] = []
  const archive = await buildIconSet(
    {
      set,
      domain: 'discord.com',
      variant: { style: 'color', shape: 'rounded', theme: 'auto' },
      palette,
      colors,
      name: 'Discord',
      folder: '/',
      ...more,
    },
    {
      origin: 'https://icons.example',
      now: new Date('2026-12-26T10:00:00Z'),
      fetch: async (url) => {
        requests.push(url)
        return new Response(SVG, { headers: { 'content-type': 'image/svg+xml' } })
      },
      draw: async (drawing, size) => {
        drawings.push({ ...drawing, size })
        return new Uint8Array(4)
      },
    },
  )
  return { archive, requests, drawings, files: names(archive) }
}

describe('buildIconSet', () => {
  test('packs the website set in one folder with the licence', async () => {
    const { files } = await build('website')
    expect(files.toSorted()).toEqual(
      [
        'LICENSE.md',
        'README.md',
        'apple-touch-icon.png',
        'favicon.ico',
        'icon-192.png',
        'icon-512.png',
        'icon-maskable-512.png',
        'icon.svg',
        'site.webmanifest',
      ].map((name) => `discord-com-website/${name}`),
    )
  })

  test('asks for every icon once and only on the own server', async () => {
    for (const set of ['website', 'mobile', 'desktop'] as const) {
      const { requests } = await build(set)
      expect(requests.every((url) => url.startsWith('https://icons.example/'))).toBe(true)
      const plain = 'https://icons.example/color/discord.com'
      const others = requests.filter((url) => url !== plain)
      expect(new Set(others).size, set).toBe(others.length - (set === 'mobile' ? 1 : 0))
    }
  })

  test('draws a picture of one size once, up to 1024 px', async () => {
    const { drawings } = await build('desktop')
    const keys = drawings.map(({ glyph, size }) => `${glyph?.svg}${glyph?.scale} ${size}`)
    expect(new Set(keys).size).toBe(keys.length)
    expect(Math.max(...drawings.map(({ size }) => size))).toBe(1024)
  })

  test('paints the one-colour layers with their own ink', async () => {
    const { drawings } = await build('mobile')
    expect(drawings.some(({ glyph }) => glyph?.svg.includes('fill:#ffffff!important'))).toBe(true)
    expect(drawings.some(({ glyph }) => glyph?.svg.includes('fill:#000000!important'))).toBe(true)
    expect(drawings.every(({ glyph }) => !glyph?.svg.includes('prefers-color-scheme'))).toBe(true)
  })

  test('own colours are drawn from the bare icon', async () => {
    const { drawings, requests } = await build('desktop', {
      color: { light: { plate: { from: '#6366f1', to: '#ec4899', angle: 135 } }, dark: {} },
    })
    expect(drawings.every(({ glyph }) => glyph?.svg.includes('stop-color="#ec4899"'))).toBe(true)
    expect(new Set(requests)).toEqual(new Set(['https://icons.example/color/discord.com']))
  })

  test('an uploaded icon is packed under its name without a licence', async () => {
    const { files } = await build('website', null, { file: 'orbit', own: true })
    expect(files).toContain('orbit-website/icon.svg')
    expect(files.join()).not.toContain('LICENSE')
  })
})

test('what shows through a tile is in the layer for Android as well', async () => {
  const hole = { window: [0.25, 0.25, 0.5, 0.5], round: true } as const
  const look = { ink: '#1c1c1e', plate: { from: '#00d632', angle: 135 } }
  const { drawings } = await build(
    'mobile',
    { color: { light: look, dark: look } },
    { palette: { ...palette, scale: 1, hole } },
  )
  const layers = drawings.filter(({ glyph }) => glyph && glyph.scale < 1)
  expect(layers.some(({ glyph }) => glyph?.svg.includes('<rect fill="#1c1c1e" x="32"'))).toBe(true)
})
