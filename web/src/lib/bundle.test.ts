import { describe, expect, test } from 'bun:test'

import {
  bundleFiles,
  bundleLicense,
  bundleReadme,
  bundleRoot,
  exportFiles,
  exportName,
  RASTER_SIZES,
  rasterVariants,
  tileSource,
} from './bundle.ts'
import type { IconPalette } from './icon-meta.ts'

const palette: IconPalette = {
  fill: 'bleed',
  accent: '#5865f2',
  light: { plate: '#eff0f8', text: '#5a67f2', mono: '#5a67f2', monoPlate: '#ededf8' },
  dark: { plate: '#191b2e', text: '#6b77f3', mono: '#7a85f5', monoPlate: '#20223c' },
}

describe('files', () => {
  test('one SVG per tile including auto, and explicit light/dark rasters at every size with no auto duplicates', () => {
    const files = bundleFiles('discord.com', ['png', 'webp'])
    const svgs = files.filter((file) => file.format === 'svg')
    expect(svgs).toHaveLength(26)
    expect(svgs.map((f) => f.path)).toContain('discord-com/svg/discord.com-color-superellipse.svg')
    const perSize = 19
    for (const format of ['png', 'webp'] as const) {
      const ofFormat = files.filter((file) => file.format === format)
      expect(ofFormat).toHaveLength(perSize * RASTER_SIZES.length)
      expect(ofFormat.some((file) => file.path.includes('-auto-'))).toBe(false)
      for (const size of RASTER_SIZES) {
        expect(ofFormat.filter((file) => file.size === size)).toHaveLength(perSize)
      }
    }
    const paths = files.map((file) => file.path)
    expect(new Set(paths).size).toBe(paths.length)
    expect(paths.every((path) => path.startsWith('discord-com/'))).toBe(true)
    expect(paths).toContain('discord-com/svg/discord.com-mono-circle-dark.svg')
    expect(paths).toContain('discord-com/svg/discord.com-color-square.svg')
    expect(paths).toContain('discord-com/png/16/discord.com-color-rounded-light.png')
    expect(paths).toContain('discord-com/png/180/discord.com-color-superellipse-light.png')
    expect(paths).toContain('discord-com/webp/512/discord.com-color-superellipse-dark.webp')
    expect(paths).toContain('discord-com/png/32/discord.com-mono-light.png')
    expect(paths).toContain('discord-com/png/32/discord.com-mono-dark.png')
    expect(paths).toContain('discord-com/png/64/discord.com-color.png')
    expect(paths).not.toContain('discord-com/png/512/discord.com-color-superellipse.png')
  })

  test('plated auto tiles produce no rasters, bare color produces one, bare mono produces light and dark', () => {
    expect(rasterVariants({ style: 'color', shape: 'superellipse', theme: 'auto' })).toEqual([])
    expect(rasterVariants({ style: 'mono', shape: 'circle', theme: 'auto' })).toEqual([])
    expect(rasterVariants({ style: 'color', shape: 'none', theme: 'auto' })).toEqual([
      { style: 'color', shape: 'none', theme: 'auto' },
    ])
    expect(rasterVariants({ style: 'mono', shape: 'none', theme: 'auto' })).toEqual([
      { style: 'mono', shape: 'none', theme: 'light' },
      { style: 'mono', shape: 'none', theme: 'dark' },
    ])
    expect(rasterVariants({ style: 'mono', shape: 'rounded', theme: 'dark' })).toEqual([
      { style: 'mono', shape: 'rounded', theme: 'dark' },
    ])
  })

  test('one icon has a light and a dark raster when it follows the theme', () => {
    const paths = (variant: Parameters<typeof exportFiles>[1]) =>
      exportFiles('discord.com', variant, ['svg', 'png'], [32]).map((file) => file.path)
    expect(paths({ style: 'color', shape: 'rounded', theme: 'auto' })).toEqual([
      'discord.com-color-rounded.svg',
      'discord.com-color-rounded-light-32.png',
      'discord.com-color-rounded-dark-32.png',
    ])
    expect(paths({ style: 'color', shape: 'rounded', theme: 'dark' })).toEqual([
      'discord.com-color-rounded-dark.svg',
      'discord.com-color-rounded-dark-32.png',
    ])
    expect(paths({ style: 'color', shape: 'none', theme: 'dark' })).toEqual([
      'discord.com-color.svg',
      'discord.com-color-32.png',
    ])
  })

  test('one file keeps its name, several are named after the icon', () => {
    const variant = { style: 'mono', shape: 'circle', theme: 'light' } as const
    const name = (sizes: Parameters<typeof exportFiles>[3]) =>
      exportName('selfhst/x', variant, exportFiles('selfhst/x', variant, ['webp'], sizes))
    expect(name([64])).toBe('selfhst-x-mono-circle-light-64.webp')
    expect(name([64, 128])).toBe('selfhst-x-mono-circle-light.zip')
  })

  test('without WebP only PNG rasters are listed', () => {
    const formats = new Set(bundleFiles('discord.com', ['png']).map((file) => file.format))
    expect(formats).toEqual(new Set(['svg', 'png']))
  })

  test('catalog icons and hostile names stay inside one safe folder', () => {
    expect(bundleRoot('selfhst/jellyfin')).toBe('selfhst-jellyfin')
    for (const file of bundleFiles('selfhst/../../x', ['png'])) {
      expect(file.path).not.toContain('..')
      expect(file.path.split('/')).toHaveLength(file.format === 'svg' ? 3 : 4)
    }
  })
})

describe('README', () => {
  const files = bundleFiles('discord.com', ['png', 'webp'])
  const readme = bundleReadme({
    origin: 'https://favicons.page',
    domain: 'discord.com',
    palette,
    files,
    date: '2026-12-05',
  })

  test('lists every SVG with its source URL, every raster size and folder, and no auto rasters', () => {
    for (const file of files.filter((f) => f.format === 'svg')) {
      expect(readme).toContain(`\`${file.path.slice('discord-com/'.length)}\``)
    }
    for (const size of RASTER_SIZES) {
      expect(readme).toContain(`\`png/${size}/\``)
      expect(readme).toContain(`\`webp/${size}/\``)
    }
    expect(readme).toContain('`png/<size>/discord.com-color-rounded-light.png`')
    expect(readme).toContain('`png/<size>/discord.com-mono-light.png`')
    expect(readme).toContain('`png/<size>/discord.com-mono-dark.png`')
    expect(readme).not.toContain('-auto-light')
    expect(readme).not.toContain('-auto-dark')
    expect(readme).toContain('<https://favicons.page/color/discord.com/rounded/dark>')
    expect(readme).toContain(
      'composed in the browser from <https://favicons.page/mono/discord.com>',
    )
  })

  test('carries the palette and usage', () => {
    expect(readme).toContain('| Plate | `#eff0f8` | `#191b2e` |')
    expect(readme).toContain('| Mono plate | `#ededf8` | `#20223c` |')
    expect(readme).toContain('Accent: `#5865f2`. Fill: bleed.')
    expect(readme).toContain('<img src="svg/discord.com-color-superellipse.svg"')
    expect(readme).toContain('`.favicons--discord-com`')
    expect(readme).toContain('rendered on 2026-12-05')
  })

  test('palette values that are not colours never reach the file', () => {
    const hostile = bundleReadme({
      origin: 'https://favicons.page',
      domain: 'discord.com',
      palette: { ...palette, light: { plate: '</table><script>' }, accent: 'red | x' },
      files,
      date: '2026-12-05',
    })
    expect(hostile).not.toContain('<script>')
    expect(hostile).toContain('| Plate | — |')
    expect(hostile).toContain('Accent: —.')
  })

  test('the sources match the composition rules', () => {
    expect(
      tileSource('https://favicons.page', 'discord.com', {
        style: 'color',
        shape: 'none',
        theme: 'dark',
      }),
    ).toBe('<https://favicons.page/color/discord.com>')
  })
})

describe('LICENSE', () => {
  test('a site icon belongs to the site owner and no licence is claimed', () => {
    const text = bundleLicense({ domain: 'discord.com' })
    expect(text).toContain('website icon of discord.com')
    expect(text).toContain('favicons.page grants no rights to it')
    expect(text).toContain('MIT License')
    expect(text).not.toMatch(/licensed under|CC-|Apache/)
  })

  test('a catalog icon carries the catalog licence and attribution', () => {
    const text = bundleLicense({
      domain: 'selfhst/jellyfin',
      license: 'CC-BY-4.0',
      catalog: {
        id: 'selfhst',
        name: 'selfh.st icons',
        license: 'CC-BY-4.0',
        attribution: 'Icons by selfh.st',
        count: 1,
      },
    })
    expect(text).toContain('`jellyfin` comes from the selfh.st icons catalog')
    expect(text).toContain('**CC-BY-4.0**')
    expect(text).toContain('https://spdx.org/licenses/CC-BY-4.0.html')
    expect(text).toContain('Attribution: Icons by selfh.st')
    expect(text).toContain('trademark')
  })

  test('without a licence it says so instead of inventing one', () => {
    const text = bundleLicense({ domain: 'selfhst/jellyfin', license: '<b>free</b>' })
    expect(text).toContain('did not receive a licence')
    expect(text).not.toContain('<b>')
  })
})
