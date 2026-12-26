import { describe, expect, test } from 'bun:test'

import type { IconPalette } from './icon-meta.ts'
import {
  desktopConfig,
  folderBase,
  headHtml,
  type IconSetInput,
  lostOn,
  phoneDarkVariant,
  type SetFile,
  setFiles,
  setRoot,
  webManifest,
} from './icon-set.ts'
import type { StudioVariant } from './studio.ts'

const palette: IconPalette = {
  fill: 'inset',
  offset: { x: 1, y: 2 },
  monoOffset: { x: 3, y: 4 },
  light: { plate: '#eff0f8', mono: '#5a67f2', monoPlate: '#ededf8' },
  dark: { plate: '#191b2e', mono: '#7a85f5', monoPlate: '#20223c' },
}
const github: IconPalette = {
  fill: 'inset',
  light: { plate: '#f4f3f3', mono: '#181717', monoPlate: '#f3f2f2' },
  dark: { plate: '#ffffff', mono: '#d4d4d8', monoPlate: '#2f2d2d' },
}
const auto: StudioVariant = { style: 'color', shape: 'rounded', theme: 'auto' }
const bare: StudioVariant = { style: 'color', shape: 'none', theme: 'auto' }

const input = (change: Partial<IconSetInput> = {}): IconSetInput => ({
  set: 'website',
  domain: 'discord.com',
  variant: auto,
  palette,
  colors: null,
  name: 'Discord',
  folder: '/',
  ...change,
})
const file = (files: readonly SetFile[], path: string) => {
  const found = files.find((entry) => entry.path === path)
  if (!found) throw new Error(`no ${path}`)
  return found
}
const picture = (files: readonly SetFile[], path: string) => {
  const found = file(files, path)
  if (!('picture' in found)) throw new Error(`${path} is no picture`)
  return found.picture
}
const layerOf = (files: readonly SetFile[], path: string) => {
  const { layer } = picture(files, path)
  if (!layer) throw new Error(`${path} has no icon`)
  return layer
}
const content = (files: readonly SetFile[], path: string) => {
  const found = file(files, path)
  if (found.kind !== 'text') throw new Error(`${path} is no text`)
  return found.text
}

describe('folder', () => {
  test.each([
    ['', '/'],
    ['/', '/'],
    ['icons', '/icons/'],
    [' /static//icons/ ', '/static/icons/'],
    ['../../x', '/x/'],
    ['a b', '/a%20b/'],
    ['a%20b', '/a%20b/'],
    ['x?y#z', '/x/'],
    ['"><script>', '/%22%3E%3Cscript%3E/'],
    ['//evil.example/x', '/evil.example/x/'],
    ['javascript:alert(1)', '/javascript%3Aalert(1)/'],
    ['https://cdn.example.com/icons', 'https://cdn.example.com/icons/'],
    ['https://cdn.example.com', 'https://cdn.example.com/'],
  ])('%p is %p', (value, base) => {
    expect(folderBase(value)).toBe(base)
  })
})

describe('website', () => {
  test('the head links every file and has a colour for each theme', () => {
    expect(headHtml(input({ folder: 'icons' }))).toBe(
      [
        '<link rel="icon" href="/icons/favicon.ico" sizes="32x32">',
        '<link rel="icon" href="/icons/icon.svg" type="image/svg+xml" sizes="any">',
        '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">',
        '<link rel="manifest" href="/icons/site.webmanifest">',
        '<meta name="theme-color" content="#eff0f8" media="(prefers-color-scheme: light)">',
        '<meta name="theme-color" content="#191b2e" media="(prefers-color-scheme: dark)">',
      ].join('\n'),
    )
  })

  test('a brand with a white dark plate does not turn a dark browser white', () => {
    expect(headHtml(input({ palette: github }))).toContain(
      'content="#2f2d2d" media="(prefers-color-scheme: dark)"',
    )
  })

  test('a pinned theme has one colour', () => {
    const html = headHtml(input({ variant: { ...auto, theme: 'dark' } }))
    expect(html).toContain('<meta name="theme-color" content="#191b2e">')
    expect(html.match(/theme-color/g)).toHaveLength(1)
  })

  test('the manifest keeps any name and points at files of the set', () => {
    const name = 'He said "hi" \\ </script>'
    const manifest = JSON.parse(webManifest(input({ name, folder: '/i' })))
    expect(manifest.name).toBe(name)
    expect(manifest.theme_color).toBe('#eff0f8')
    const paths = setFiles(input()).map(({ path }) => path)
    for (const icon of manifest.icons) {
      expect(icon.src).toStartWith('/i/')
      expect(paths).toContain(icon.src.slice(3))
    }
    expect(manifest.icons.map((icon: { purpose?: string }) => icon.purpose)).toEqual([
      undefined,
      undefined,
      'maskable',
    ])
  })

  test('phones get a full opaque square, whatever the shape', () => {
    for (const variant of [auto, bare, { ...auto, shape: 'circle' as const }]) {
      const files = setFiles(input({ variant }))
      for (const path of ['apple-touch-icon.png', 'icon-maskable-512.png']) {
        expect(picture(files, path).ground?.from).toBe('#eff0f8')
      }
      expect(layerOf(files, 'apple-touch-icon.png').variant.shape).toBe('square')
      expect(picture(files, 'favicon.ico').ground).toBeUndefined()
    }
  })

  test('a maskable icon stays inside the safe circle, and a tile of its own fills it', () => {
    const scale = layerOf(setFiles(input()), 'icon-maskable-512.png').scale
    expect(Math.SQRT1_2 * scale).toBeLessThanOrEqual(0.4)
    const tile = setFiles(input({ palette: { ...palette, fill: 'bleed' } }))
    expect(layerOf(tile, 'icon-maskable-512.png').scale).toBe(1)
  })

  test('the SVG follows the theme while the pictures are pinned', () => {
    const files = setFiles(input())
    expect(file(files, 'icon.svg')).toMatchObject({ variant: auto })
    expect(layerOf(files, 'icon-512.png').variant.theme).toBe('light')
  })
})

describe('mobile', () => {
  const files = setFiles(input({ set: 'mobile' }))

  test('Xcode finds the three looks', () => {
    const dir = 'ios/AppIcon.appiconset'
    const { images } = JSON.parse(content(files, `${dir}/Contents.json`))
    expect(images).toHaveLength(3)
    for (const image of images) {
      expect(file(files, `${dir}/${image.filename}`)).toMatchObject({ kind: 'png', size: 1024 })
      expect(picture(files, `${dir}/${image.filename}`).ground).toBeDefined()
    }
    expect(images[2].appearances).toEqual([{ appearance: 'luminosity', value: 'tinted' }])
  })

  test('every resource the Android files name is there, in every density', () => {
    const xml = content(files, 'android/res/mipmap-anydpi-v26/ic_launcher.xml')
    const names = [...xml.matchAll(/@mipmap\/(\w+)/g)].map((match) => match[1])
    expect(names).toEqual(['ic_launcher_foreground', 'ic_launcher_monochrome'])
    const sizes = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 }
    for (const [density, size] of Object.entries(sizes)) {
      for (const name of names) {
        expect(file(files, `android/res/mipmap-${density}/${name}.png`)).toMatchObject({ size })
      }
      expect(file(files, `android/res/mipmap-${density}/ic_launcher.png`)).toMatchObject({
        size: (size * 48) / 108,
      })
    }
    expect(content(files, 'android/res/values/ic_launcher_background.xml')).toContain('>#eff0f8<')
  })

  test('the glyph fits the 66 dp circle that no launcher cuts', () => {
    const layer = layerOf(files, 'android/res/mipmap-mdpi/ic_launcher_foreground.png')
    expect(layer.scale * 108 * Math.SQRT2).toBeLessThanOrEqual(66)
    expect(layer.move).toEqual({ x: 1, y: 2 })
    const mono = layerOf(files, 'android/res/mipmap-mdpi/ic_launcher_monochrome.png')
    expect(mono).toMatchObject({ ink: '#000000', move: { x: 3, y: 4 } })
  })

  test('an icon with its own background covers the visible 72 dp', () => {
    const tile = setFiles(input({ set: 'mobile', palette: { ...palette, fill: 'bleed' } }))
    const layer = layerOf(tile, 'android/res/mipmap-mdpi/ic_launcher_foreground.png')
    expect(layer.scale * 108).toBeCloseTo(72)
  })

  test('a mono tile with a cut-out drawing is the background itself', () => {
    const cut: IconPalette = {
      ...palette,
      monoCutout: { scale: 0.8, window: [0.2, 0.2, 0.6, 0.6], round: false },
    }
    const mono: StudioVariant = { ...auto, style: 'mono' }
    const phone = setFiles(input({ set: 'mobile', variant: mono, palette: cut }))
    const layer = layerOf(phone, 'android/res/mipmap-mdpi/ic_launcher_foreground.png')
    expect(layer.variant).toEqual({ style: 'mono', shape: 'square', theme: 'light' })
    expect(layer.scale * 108).toBeCloseTo(72)
    const xml = phone.find((file) => file.path.endsWith('values/ic_launcher_background.xml'))
    expect(xml).toMatchObject({ text: expect.stringContaining('#5a67f2') })
    const site = setFiles(input({ variant: mono, palette: cut }))
    expect(layerOf(site, 'icon-maskable-512.png')).toMatchObject({
      variant: { shape: 'square' },
      scale: 1,
    })
  })

  test('the dark icon is dark even when the dark plate of a brand is white', () => {
    expect(phoneDarkVariant(auto, palette, null).style).toBe('color')
    expect(phoneDarkVariant(auto, github, null)).toEqual({
      style: 'mono',
      shape: 'square',
      theme: 'dark',
    })
    const dark = setFiles(input({ set: 'mobile', palette: github }))
    expect(picture(dark, 'ios/AppIcon.appiconset/dark.png').ground?.from).toBe('#2f2d2d')
  })
})

describe('desktop', () => {
  const files = setFiles(input({ set: 'desktop', variant: { ...auto, shape: 'circle' } }))

  test('macOS has its own shape with a margin, the others the picked one', () => {
    const mac = layerOf(files, 'icons/icon.icns')
    expect(mac.variant.shape).toBe('superellipse')
    expect(mac.scale * 1024).toBe(824)
    expect(layerOf(files, 'icons/icon.ico').variant.shape).toBe('circle')
  })

  test('the settings for Tauri and Electron name files of the set', () => {
    const paths = files.map(({ path }) => path)
    for (const icon of JSON.parse(desktopConfig.tauri).bundle.icon) expect(paths).toContain(icon)
    const { mac, win } = JSON.parse(desktopConfig.electron).build
    for (const { icon } of [mac, win]) expect(paths).toContain(icon.replace('build/', ''))
  })
})

describe('own colours', () => {
  const own = {
    light: { ink: '#ffffff', plate: { from: '#6366f1', to: '#ec4899', angle: 90 } },
    dark: { plate: { from: '#fefefe', angle: 135 } },
  }
  const colors = { mono: own, color: own }
  const variant: StudioVariant = { ...auto, style: 'mono' }

  test('the gradient fills the whole picture of a phone', () => {
    const files = setFiles(input({ set: 'mobile', variant, colors }))
    expect(picture(files, 'ios/AppIcon.appiconset/light.png').ground).toEqual(own.light.plate)
    expect(picture(files, 'android/play-store.png').ground).toEqual(own.light.plate)
    expect(layerOf(files, 'android/res/mipmap-mdpi/ic_launcher_foreground.png').ink).toBe('#ffffff')
  })

  test('Android gets a gradient as a picture and one colour as a colour', () => {
    const gradient = setFiles(input({ set: 'mobile', variant, colors }))
    const xml = 'android/res/mipmap-anydpi-v26/ic_launcher.xml'
    expect(content(gradient, xml)).toContain('@mipmap/ic_launcher_background')
    const background = picture(gradient, 'android/res/mipmap-xhdpi/ic_launcher_background.png')
    expect(background).toMatchObject({ ground: own.light.plate, groundSpan: 72 / 108 })
    const solid = { mono: { ...own, light: { plate: { from: '#6366f1', angle: 135 } } } }
    const plain = setFiles(input({ set: 'mobile', variant, colors: solid }))
    expect(content(plain, xml)).toContain('@color/ic_launcher_background')
    expect(content(plain, 'android/res/values/ic_launcher_background.xml')).toContain('#6366f1')
    expect(plain.some(({ path }) => path.endsWith('ic_launcher_background.png'))).toBe(false)
  })

  test('a dark plate picked by hand is used even when it is bright', () => {
    expect(phoneDarkVariant(auto, github, colors).style).toBe('color')
    expect(headHtml(input({ palette: github, variant, colors }))).toContain('content="#fefefe"')
  })

  test('the background of a colour icon hides the plate, so nothing changes', () => {
    const tile: IconPalette = { ...palette, fill: 'bleed' }
    for (const set of ['website', 'mobile', 'desktop'] as const) {
      expect(setFiles(input({ set, palette: tile, colors }))).toEqual(
        setFiles(input({ set, palette: tile })),
      )
    }
  })
})

describe('every set', () => {
  test('has files of different names and a README', () => {
    for (const set of ['website', 'mobile', 'desktop'] as const) {
      const paths = setFiles(input({ set })).map(({ path }) => path)
      expect(new Set(paths).size).toBe(paths.length)
      expect(paths).toContain('README.md')
      expect(setRoot('discord.com', set)).toBe(`discord-com-${set}`)
    }
  })

  test('works without a palette', () => {
    for (const set of ['website', 'mobile', 'desktop'] as const) {
      expect(setFiles(input({ set, palette: null })).length).toBeGreaterThan(5)
    }
    expect(headHtml(input({ palette: null }))).toContain('content="#ffffff"')
  })
})

describe('warning', () => {
  test('a dark icon without a plate gets lost on dark', () => {
    expect(lostOn('website', bare, github)).toBe('dark')
    expect(lostOn('website', auto, github)).toBeNull()
    expect(lostOn('mobile', bare, github)).toBeNull()
    expect(lostOn('website', bare, palette)).toBeNull()
    expect(lostOn('website', bare, { ...github, fill: 'bleed' })).toBeNull()
  })

  test('a bright one on light, and mono only where it cannot follow the theme', () => {
    const bright = { ...palette, light: { plate: '#1c1c1e' }, dark: { plate: '#192e21' } }
    expect(lostOn('website', bare, bright)).toBe('light')
    const mono: StudioVariant = { ...bare, style: 'mono' }
    expect(lostOn('website', mono, github)).toBeNull()
    expect(lostOn('desktop', mono, github)).toBe('dark')
  })
})

describe('an icon made in the editor', () => {
  const made = (scale: number, set: IconSetInput['set']) =>
    setFiles(
      input({ set, palette: { ...palette, scale }, file: 'orbit', own: true, name: 'Orbit' }),
    )

  test('keeps its size on every surface', () => {
    expect(layerOf(made(0.32, 'website'), 'icon-maskable-512.png').scale).toBeCloseTo(0.2816)
    const adaptive = 'android/res/mipmap-mdpi/ic_launcher_foreground.png'
    expect(layerOf(made(0.32, 'mobile'), adaptive).scale).toBeCloseTo(0.215)
    expect(layerOf(made(0.32, 'mobile'), 'ios/AppIcon.appiconset/tinted.png').scale).toBe(0.32)
  })

  test('fills the maskable picture when it fills the plate', () => {
    expect(layerOf(made(1, 'website'), 'icon-maskable-512.png').variant.shape).toBe('square')
  })

  test('is called by its name and has no licence when it is yours', () => {
    const readme = content(made(0.64, 'website'), 'README.md')
    expect(readme).toStartWith('# Orbit website icons')
    expect(readme).not.toContain('LICENSE.md')
  })
})
