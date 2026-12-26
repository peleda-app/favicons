import { describe, expect, test } from 'bun:test'

import {
  changeColors,
  type CustomColors,
  customPalette,
  customSvg,
  fillCss,
  fillLine,
  inkFor,
  isCustom,
  isCustomPlate,
  parseColors,
  resetColors,
  secondColor,
  shownColors,
  worstContrast,
  writeColors,
} from './custom-colors.ts'
import type { IconPalette } from './icon-meta.ts'
import type { StudioVariant } from './studio.ts'

const palette: IconPalette = {
  fill: 'inset',
  monoOffset: { x: -0.3, y: 1.3 },
  light: { plate: '#eff0f8', mono: '#5a67f2', monoPlate: '#ededf8' },
  dark: { plate: '#191b2e', mono: '#7a85f5', monoPlate: '#20223c' },
}
const tile: IconPalette = { ...palette, fill: 'bleed' }
const plate = { from: '#6366f1', to: '#ec4899', angle: 90 }
const colors: CustomColors = {
  mono: { light: { ink: '#ffffff', plate }, dark: {} },
  color: { light: { plate }, dark: {} },
}
const mono: StudioVariant = { style: 'mono', shape: 'rounded', theme: 'auto' }
const color: StudioVariant = { ...mono, style: 'color' }
const BARE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><path fill="#000000" d="M0 0h1v1z"/></svg>'

describe('address', () => {
  test.each([
    ['color-light=,6366f1,ec4899,90&mono-light=ffffff,6366f1,ec4899,90', colors],
    [
      'color-dark=,111111',
      { color: { light: {}, dark: { plate: { from: '#111111', angle: 135 } } } },
    ],
    [
      'mono-light=ffffff&mono-dark=000000',
      { mono: { light: { ink: '#ffffff' }, dark: { ink: '#000000' } } },
    ],
  ] as const)('%s survives a round trip', (text, value) => {
    expect(parseColors(text)).toEqual(value)
    expect(writeColors(value)).toBe(text)
  })

  test.each([
    '',
    'mono-light=',
    'mono-light=red',
    'mono-light=fff',
    'mono-light=ffffff"/><script>',
    'mono-light=,6366f1,ec4899',
    'mono-light=,6366f1,ec4899,9999',
    'other=ffffff',
  ])('%p has no colours', (text) => {
    expect(parseColors(text)).toBeNull()
  })

  test('nothing edited writes nothing', () => {
    expect(writeColors(null)).toBe('')
    expect(writeColors({ mono: { light: {}, dark: {} } })).toBe('')
  })
})

describe('what an edit touches', () => {
  test('only the theme it was made for', () => {
    expect(isCustom(mono, palette, colors)).toBe(true)
    expect(isCustom({ ...mono, theme: 'light' }, palette, colors)).toBe(true)
    expect(isCustom({ ...mono, theme: 'dark' }, palette, colors)).toBe(false)
    expect(isCustom(mono, palette, null)).toBe(false)
  })

  test('a colour icon has only its plate changed, unless the icon covers it', () => {
    const { mono: own } = colors
    expect(isCustom(color, palette, { mono: own })).toBe(false)
    expect(isCustom(color, palette, colors)).toBe(true)
    expect(isCustom(color, tile, colors)).toBe(false)
    expect(isCustom(mono, tile, colors)).toBe(true)
  })

  test('without a plate only the ink counts', () => {
    const bare: StudioVariant = { ...mono, shape: 'none' }
    expect(isCustom(bare, palette, colors)).toBe(true)
    expect(isCustomPlate(bare, palette, colors)).toBe(false)
    expect(isCustom({ ...bare, style: 'color' }, palette, colors)).toBe(false)
  })

  test('the palette keeps what was not edited', () => {
    expect(customPalette(palette, colors)).toMatchObject({
      light: { plate: '#6366f1', mono: '#ffffff', monoPlate: '#6366f1' },
      dark: palette.dark,
    })
    expect(customPalette(tile, colors)?.light.plate).toBe('#eff0f8')
    expect(customPalette(palette, null)).toBe(palette)
  })

  test('one change leaves the others', () => {
    const next = changeColors(colors, 'mono', 'dark', { ink: '#000000' })
    expect(next).toEqual({
      color: colors.color,
      mono: { light: { ink: '#ffffff', plate }, dark: { ink: '#000000' } },
    })
    const again = changeColors(next, 'mono', 'light', { ink: '#111111' })
    expect(again.mono?.light).toEqual({ ink: '#111111', plate })
  })

  test('a reset leaves the other style', () => {
    expect(resetColors(colors, 'mono')).toEqual({ color: colors.color })
    expect(resetColors({ mono: colors.mono }, 'mono')).toBeNull()
  })
})

describe('gradient', () => {
  test('runs like a CSS gradient of the same angle', () => {
    expect(fillLine(90)).toEqual({ x1: 0, y1: 0.5, x2: 1, y2: 0.5 })
    expect(fillLine(180)).toEqual({ x1: 0.5, y1: 0, x2: 0.5, y2: 1 })
    expect(fillLine(135)).toEqual({ x1: 0, y1: 0, x2: 1, y2: 1 })
    expect(fillCss(plate)).toBe('linear-gradient(90deg, #6366f1, #ec4899)')
    expect(fillCss({ from: '#111111', angle: 90 })).toBe('#111111')
  })

  test('is judged by its worse end', () => {
    const fill = { from: '#000000', to: '#ffffff', angle: 0 }
    expect(worstContrast('#ffffff', fill)).toBe(1)
    expect(worstContrast('#777777', fill)).toBe(1)
    expect(worstContrast('#777777', { ...fill, to: undefined })).toBeGreaterThan(4)
    expect(inkFor({ from: '#312e81', to: '#111111', angle: 0 })).toBe('#ffffff')
    expect(inkFor({ from: '#fde68a', to: '#fb923c', angle: 0 })).toBe('#111111')
  })

  test('starts with a second colour that differs from the first', () => {
    for (const from of ['#000000', '#ffffff', '#6366f1']) {
      expect(secondColor(from)).toMatch(/^#[0-9a-f]{6}$/)
      expect(secondColor(from)).not.toBe(from)
    }
  })
})

describe('customSvg', () => {
  test('puts the icon where the server puts it', () => {
    const svg = customSvg(BARE, mono, palette, colors)
    expect(svg).toContain('translate(22.79 24.1) scale(0.64)')
  })

  test('has the edited light theme and the colours of the site in the dark one', () => {
    const svg = customSvg(BARE, mono, palette, colors)!
    expect(svg).toContain('<stop stop-color="#6366f1"/><stop offset="1" stop-color="#ec4899"/>')
    expect(svg).toContain('fill:#ffffff!important')
    const dark = svg.split('@media (prefers-color-scheme:dark){').slice(1).join()
    expect(dark).toContain('fill:#20223c')
    expect(dark).toContain('fill:#7a85f5!important')
  })

  test('a pinned theme does not follow the system', () => {
    const svg = customSvg(BARE, { ...mono, theme: 'light' }, palette, colors)
    expect(svg).not.toContain('prefers-color-scheme')
  })

  test('a colour icon keeps its colours', () => {
    expect(customSvg(BARE, color, palette, colors)).not.toContain('!important')
  })

  test('two icons on one page do not share names', () => {
    const ids = (svg: string | null) => new Set(svg?.match(/(?<=(?:id|class)=")[^"]+/g))
    const first = ids(customSvg(BARE, mono, palette, colors))
    const second = ids(customSvg(BARE, { ...mono, shape: 'circle' }, palette, colors))
    expect(first.size).toBeGreaterThan(2)
    expect([...first].filter((id) => second.has(id))).toEqual([])
  })

  describe('a tile with the drawing cut out', () => {
    const cut: IconPalette = {
      ...palette,
      monoCutout: { scale: 0.8, window: [0.25, 0.25, 0.5, 0.5], round: true },
    }

    test('is the plate, and the icon colour fills its holes', () => {
      expect(shownColors(null, cut, mono, 'light')).toMatchObject({
        ink: '#ededf8',
        plate: { from: '#5a67f2' },
      })
      expect(shownColors(null, cut, { ...mono, shape: 'none' }, 'light').ink).toBe('#5a67f2')
    })

    test('keeps the size and the place the server gives it', () => {
      const svg = customSvg(BARE, mono, cut, colors)!
      expect(svg).toContain('translate(12.8 12.8) scale(0.8)')
      expect(svg).toContain('x="38.4" y="38.4" width="51.2" height="51.2" rx="25.6" fill="#ffffff"')
      expect(svg).toMatch(/<mask id="(m-\w+)".*mask="url\(#\1\)"/)
      expect(svg).not.toContain('!important')
      const dark = svg.split('@media (prefers-color-scheme:dark){')[1]!
      expect(dark).toMatch(/^\.p-\w+\{fill:#7a85f5\}\.w-\w+\{fill:#20223c\}\}/)
    })

    test('in colour has a background of its own', () => {
      const tiled: IconPalette = { ...palette, cutout: cut.monoCutout }
      expect(isCustom(color, tiled, colors)).toBe(false)
      expect(isCustom(mono, tiled, colors)).toBe(true)
    })
  })

  test('has no plate to draw without a shape, and refuses what is not an SVG', () => {
    expect(customSvg(BARE, { ...mono, shape: 'none' }, palette, colors)).toBeNull()
    expect(customSvg('<html></html>', mono, palette, colors)).toBeNull()
  })
})
