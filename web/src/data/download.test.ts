import { describe, expect, test } from 'bun:test'
import { inflateRawSync } from 'node:zlib'

import { RASTER_SIZES } from '../lib/bundle.ts'
import type { IconPalette } from '../lib/icon-meta.ts'
import type { StudioVariant } from '../lib/studio.ts'
import {
  buildBundle,
  type CanvasLike,
  deflateRaw,
  detectWebp,
  exportIcon,
  variantSvg,
} from './download.ts'

const palette: IconPalette = {
  fill: 'bleed',
  light: { plate: '#eff0f8', text: '#5a67f2', mono: '#5a67f2', monoPlate: '#ededf8' },
  dark: { plate: '#191b2e', text: '#6b77f3', mono: '#7a85f5', monoPlate: '#20223c' },
}

const mono =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path fill="#000000" d="M0 0h1v1z"/></svg>'
const color =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path fill="#5865f2" d="M0 0h128v128z"/></svg>'

function server(seen: string[]) {
  return async (url: string) => {
    seen.push(url)
    const body = url.includes('/mono/') ? mono : color
    return new Response(body, { status: 200, headers: { 'content-type': 'image/svg+xml' } })
  }
}

async function svgFor(variant: StudioVariant, seen: string[] = []) {
  return variantSvg(
    { domain: 'discord.com', variant, palette },
    { origin: 'https://favicons.page', fetch: server(seen) },
  )
}

describe('downloads match the canvas tile', () => {
  test('a bare mono icon is tinted with the palette mono colours, as the tile shows it', async () => {
    const svg = await svgFor({ style: 'mono', shape: 'none', theme: 'auto' })
    expect(svg).toContain('fill:#5a67f2!important')
    expect(svg).toContain('fill:#7a85f5!important')
    expect(svg).not.toContain('<circle')
  })

  test('a bare mono icon ignores a theme left over from a plated shape', async () => {
    const svg = await svgFor({ style: 'mono', shape: 'none', theme: 'dark' })
    expect(svg).toContain('@media (prefers-color-scheme:dark){')
  })

  test('own colours are composed from the bare icon and leave the other theme alone', async () => {
    const seen: string[] = []
    const colors = {
      mono: { light: { plate: { from: '#6366f1', to: '#ec4899', angle: 90 } }, dark: {} },
    }
    const get = (theme: 'light' | 'dark') =>
      variantSvg(
        {
          domain: 'discord.com',
          variant: { style: 'mono', shape: 'circle', theme },
          palette,
          colors,
        },
        { origin: 'https://favicons.page', fetch: server(seen) },
      )
    expect(await get('light')).toContain('stop-color="#ec4899"')
    expect(await get('dark')).toBe(mono)
    expect(seen).toEqual([
      'https://favicons.page/mono/discord.com',
      'https://favicons.page/mono/discord.com/circle/dark',
    ])
  })

  test('a click before the palette is known does not shrink an icon with its own background', async () => {
    const plate = { from: '#ff0000', angle: 135 }
    const served = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h2v2z"/></svg>'
    const svg = await variantSvg(
      {
        domain: 'discord.com',
        variant: { style: 'color', shape: 'rounded', theme: 'light' },
        palette: null,
        colors: { color: { light: { plate }, dark: {} } },
      },
      {
        origin: 'https://favicons.page',
        fetch: async (url) =>
          new Response(url.endsWith('/rounded/light') ? served : color, {
            headers: {
              'x-icon-fill': 'bleed',
              'x-icon-light-plate': '#ffffff',
              'x-icon-dark-plate': '#ffffff',
            },
          }),
      },
    )
    expect(svg).toBe(served)
  })

  test('plated and bare colour icons come from the server as they are', async () => {
    const seen: string[] = []
    expect(await svgFor({ style: 'color', shape: 'rounded', theme: 'dark' }, seen)).toBe(color)
    expect(await svgFor({ style: 'mono', shape: 'circle', theme: 'dark' }, seen)).toBe(mono)
    expect(await svgFor({ style: 'color', shape: 'none', theme: 'auto' }, seen)).toBe(color)
    expect(seen).toEqual([
      'https://favicons.page/color/discord.com/rounded/dark',
      'https://favicons.page/mono/discord.com/circle/dark',
      'https://favicons.page/color/discord.com',
    ])
  })
})

function fakeCanvas(type: string | null): () => CanvasLike {
  return () => ({
    width: 0,
    height: 0,
    toBlob(callback, requested) {
      callback(type === null ? null : new Blob(['x'], { type: type === 'echo' ? requested : type }))
    },
  })
}

describe('WebP detection', () => {
  test('only a canvas that really encodes WebP counts', async () => {
    expect(await detectWebp(fakeCanvas('echo'))).toBe(true)
    expect(await detectWebp(fakeCanvas('image/png'))).toBe(false)
    expect(await detectWebp(fakeCanvas(null))).toBe(false)
    expect(
      await detectWebp(() => {
        throw new Error('no canvas')
      }),
    ).toBe(false)
  })
})

function entries(archive: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength)
  const out = new Map<string, Uint8Array>()
  let at = 0
  while (view.getUint32(at, true) === 0x04034b50) {
    const method = view.getUint16(at + 8, true)
    const size = view.getUint32(at + 18, true)
    const nameLength = view.getUint16(at + 26, true)
    const extra = view.getUint16(at + 28, true)
    const name = new TextDecoder().decode(archive.subarray(at + 30, at + 30 + nameLength))
    const body = archive.subarray(at + 30 + nameLength + extra, at + 30 + nameLength + extra + size)
    out.set(name, method === 8 ? new Uint8Array(inflateRawSync(body)) : body)
    at += 30 + nameLength + extra + size
  }
  return out
}

function catalogServer(seen: string[]) {
  const icons = server(seen)
  return async (url: string) => {
    if (url.endsWith('/catalogs.json')) {
      seen.push(url)
      return Response.json([
        {
          id: 'selfhst',
          name: 'selfh.st icons',
          license: 'CC-BY-4.0',
          attribution: 'selfh.st',
          count: 1,
        },
      ])
    }
    const response = await icons(url)
    return new Response(await response.text(), {
      status: 200,
      headers: { 'content-type': 'image/svg+xml', 'x-icon-license': 'CC-BY-4.0' },
    })
  }
}

async function rasterize(svg: string, size: number, format: string) {
  return new TextEncoder().encode(`${format}:${size}:${svg.length}`)
}

describe('export of one icon', () => {
  const run = (
    variant: StudioVariant,
    formats: Parameters<typeof exportIcon>[1],
    sizes: Parameters<typeof exportIcon>[2] = [],
    file?: string,
  ) =>
    exportIcon({ domain: 'discord.com', variant, palette, file }, formats, sizes, {
      fetch: server([]),
      now: new Date('2026-12-05T10:00:00Z'),
      rasterize,
    })
  const bytes = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())

  test('one file is saved as it is', async () => {
    const svg = await run({ style: 'color', shape: 'circle', theme: 'auto' }, ['svg'])
    expect(svg.name).toBe('discord.com-color-circle.svg')
    expect(svg.blob.type).toStartWith('image/svg+xml')
    expect(await svg.blob.text()).toBe(color)
    const png = await run(
      { style: 'color', shape: 'circle', theme: 'dark' },
      ['png'],
      [32],
      'orbit',
    )
    expect(png.name).toBe('orbit-color-circle-dark-32.png')
    expect(png.blob.type).toBe('image/png')
    expect(await png.blob.text()).toStartWith('png:32:')
  })

  test('several files are one flat archive with the same names', async () => {
    const drawn: string[] = []
    const zip = await exportIcon(
      { domain: 'discord.com', variant: { style: 'mono', shape: 'none', theme: 'auto' }, palette },
      ['svg', 'png', 'webp'],
      [16, 48],
      {
        fetch: server([]),
        now: new Date('2026-12-05T10:00:00Z'),
        rasterize: async (svg, size, format) => {
          drawn.push(svg)
          return rasterize(svg, size, format)
        },
      },
    )
    expect(zip.name).toBe('discord.com-mono.zip')
    expect(zip.blob.type).toBe('application/zip')
    const files = entries(await bytes(zip.blob))
    expect([...files.keys()]).toEqual([
      'discord.com-mono.svg',
      'discord.com-mono-light-16.png',
      'discord.com-mono-dark-16.png',
      'discord.com-mono-light-48.png',
      'discord.com-mono-dark-48.png',
      'discord.com-mono-light-16.webp',
      'discord.com-mono-dark-16.webp',
      'discord.com-mono-light-48.webp',
      'discord.com-mono-dark-48.webp',
    ])
    expect(drawn[0]).toContain('fill:#5a67f2!important')
    expect(drawn[1]).toContain('fill:#7a85f5!important')
    expect(drawn.some((svg) => svg.includes('@media'))).toBe(false)
  })

  test('nothing picked is an error, not an empty file', async () => {
    const variant: StudioVariant = { style: 'color', shape: 'circle', theme: 'auto' }
    expect(run(variant, [])).rejects.toThrow('Nothing to export')
    expect(run(variant, ['png'], [])).rejects.toThrow('Nothing to export')
  })
})

describe('archive of every variant', () => {
  test('holds every SVG and explicit light/dark rasters at every size from 16 to 512 px', async () => {
    const seen: string[] = []
    const renderedSizes = new Set<number>()
    const archive = await buildBundle(
      { domain: 'discord.com', palette },
      {
        origin: 'https://favicons.page',
        fetch: server(seen),
        rasters: ['png', 'webp'],
        now: new Date('2026-12-05T10:00:00Z'),
        rasterize: async (svg, size, format) => {
          renderedSizes.add(size)
          return rasterize(svg, size, format)
        },
      },
    )
    const files = entries(archive)
    const names = [...files.keys()]
    expect(names.filter((n) => n.endsWith('.svg'))).toHaveLength(26)
    expect(names.filter((n) => n.endsWith('.png'))).toHaveLength(19 * RASTER_SIZES.length)
    expect(names.filter((n) => n.endsWith('.webp'))).toHaveLength(19 * RASTER_SIZES.length)
    expect(names.some((n) => n.includes('-auto-'))).toBe(false)
    expect([...renderedSizes].toSorted((a, b) => a - b)).toEqual([...RASTER_SIZES])
    expect(names).toContain('discord-com/README.md')
    expect(names).toContain('discord-com/LICENSE.md')
    const decode = (name: string) => new TextDecoder().decode(files.get(name))
    expect(decode('discord-com/svg/discord.com-color-rounded-dark.svg')).toBe(color)
    expect(decode('discord-com/svg/discord.com-mono-circle-dark.svg')).toBe(mono)
    expect(decode('discord-com/png/16/discord.com-color-rounded-light.png')).toStartWith('png:16:')
    expect(decode('discord-com/png/512/discord.com-color-rounded-light.png')).toStartWith(
      'png:512:',
    )
    expect(decode('discord-com/webp/180/discord.com-mono-dark.webp')).toStartWith('webp:180:')
    expect(decode('discord-com/README.md')).toContain('# Discord icons')
    expect(decode('discord-com/LICENSE.md')).toContain('website icon of discord.com')
    expect(seen.some((url) => url.endsWith('/catalogs.json'))).toBe(false)
  })

  test('keeps to the picked formats and sizes', async () => {
    const files = entries(
      await buildBundle(
        { domain: 'discord.com', palette },
        {
          fetch: server([]),
          rasters: ['png'],
          svg: false,
          sizes: [32],
          now: new Date(0),
          rasterize,
        },
      ),
    )
    const names = [...files.keys()]
    expect(names.filter((n) => n.startsWith('discord-com/png/32/'))).toHaveLength(19)
    expect(names).toHaveLength(21)
    const readme = new TextDecoder().decode(files.get('discord-com/README.md'))
    expect(readme).not.toContain('svg/')
    expect(readme).toContain(
      '<img src="png/32/discord.com-color-superellipse-light.png" width="40"',
    )
  })

  test('bare mono rasters are pinned to light and dark without @media queries', async () => {
    const seen: string[] = []
    const svgs = new Map<string, string>()
    await buildBundle(
      { domain: 'discord.com', palette },
      {
        fetch: server(seen),
        rasters: ['png'],
        sizes: [32],
        now: new Date(0),
        rasterize: async (svg, size, format) => {
          svgs.set(`${svgs.size}`, svg)
          return rasterize(svg, size, format)
        },
      },
    )
    const values = [...svgs.values()]
    expect(values.some((s) => s.includes('fill:#5a67f2!important') && !s.includes('@media'))).toBe(
      true,
    )
    expect(values.some((s) => s.includes('fill:#7a85f5!important') && !s.includes('@media'))).toBe(
      true,
    )
  })

  test('a catalog icon carries its licence and attribution', async () => {
    const seen: string[] = []
    const files = entries(
      await buildBundle(
        { domain: 'selfhst/jellyfin', palette },
        { fetch: catalogServer(seen), rasters: [], now: new Date(0), rasterize },
      ),
    )
    const license = new TextDecoder().decode(files.get('selfhst-jellyfin/LICENSE.md'))
    expect(license).toContain('**CC-BY-4.0**')
    expect(license).toContain('Attribution: selfh.st')
    expect(seen).toContain('https://favicons.page/catalogs.json')
  })

  test('text files are deflated when the platform can', async () => {
    const data = new TextEncoder().encode('<svg/>'.repeat(100))
    const packed = await deflateRaw(data)
    expect(packed).toBeDefined()
    expect(packed!.length).toBeLessThan(data.length)
    expect(new TextDecoder().decode(inflateRawSync(packed!))).toBe('<svg/>'.repeat(100))
  })
})
