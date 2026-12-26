import { glyphSvg, plateIds } from './compose-svg.ts'
import {
  contrastRatio,
  DARK_INK,
  LIGHT_INK,
  luminance,
  parseHex,
  type Rgb,
  toHex,
} from './contrast.ts'
import { type IconCutout, type IconPalette, offsetOf } from './icon-meta.ts'
import { type IconStyle, iconStyles } from './icon-url.ts'
import type { StudioShape, StudioVariant } from './studio.ts'

export type Scheme = 'light' | 'dark'
export const schemes = ['light', 'dark'] as const

export interface Fill {
  readonly from: string
  readonly to?: string
  readonly angle: number
}

export interface SchemeColors {
  readonly ink?: string
  readonly plate?: Fill
}

export type StyleColors = Readonly<Record<Scheme, SchemeColors>>
export type CustomColors = Readonly<Partial<Record<IconStyle, StyleColors>>>

export const DEFAULT_ANGLE = 135
export const ANGLE_STEP = 15
export const GLYPH_SCALE = 0.64

export const readyGradients = [
  ['#6366f1', '#ec4899'],
  ['#0ea5e9', '#22d3ee'],
  ['#f97316', '#e11d48'],
  ['#10b981', '#0f766e'],
  ['#8b5cf6', '#312e81'],
  ['#3f3f46', '#09090b'],
  ['#fde68a', '#fb923c'],
  ['#f8fafc', '#cbd5e1'],
] as const

export function hexColor(value: string): string | null {
  const rgb = parseHex(value)
  return rgb && toHex(rgb)
}

export function changeColors(
  colors: CustomColors | null,
  style: IconStyle,
  scheme: Scheme,
  change: SchemeColors,
): CustomColors {
  const current = colors?.[style] ?? { light: {}, dark: {} }
  return { ...colors, [style]: { ...current, [scheme]: { ...current[scheme], ...change } } }
}

export function resetColors(colors: CustomColors | null, style: IconStyle): CustomColors | null {
  const other = style === 'mono' ? 'color' : 'mono'
  const kept = colors?.[other]
  return kept ? { [other]: kept } : null
}

export function fillEnds({ from, to }: Fill): string[] {
  return to ? [from, to] : [from]
}

export function fillLine(angle: number): { x1: number; y1: number; x2: number; y2: number } {
  const turn = ((angle - 90) * Math.PI) / 180
  const [x, y] = [Math.cos(turn), Math.sin(turn)]
  const half = (Math.abs(x) + Math.abs(y)) / 2
  const at = (value: number) => Math.round((0.5 + value * half) * 1e4) / 1e4
  return { x1: at(-x), y1: at(-y), x2: at(x), y2: at(y) }
}

export function fillCss(fill: Fill): string {
  return fill.to ? `linear-gradient(${fill.angle}deg, ${fill.from}, ${fill.to})` : fill.from
}

export function secondColor(from: string): string {
  const rgb = parseHex(from) ?? [0, 0, 0]
  const goal = (luminance(from) ?? 0) > 0.05 ? 0 : 255
  return toHex(rgb.map((v) => v + (goal - v) * 0.45) as unknown as Rgb)
}

export function worstContrast(ink: string, fill: Fill): number | null {
  const ratios = fillEnds(fill).map((color) => contrastRatio(ink, color))
  if (!ratios.every((ratio) => ratio !== null)) return null
  const [own = 0, from = 0, to = from] = [ink, ...fillEnds(fill)].map((c) => luminance(c) ?? 0)
  return (own - from) * (own - to) < 0 ? 1 : Math.min(...ratios)
}

export function inkFor(fill: Fill): string {
  const light = worstContrast(LIGHT_INK, fill) ?? 0
  const dark = worstContrast(DARK_INK, fill) ?? 0
  return light >= dark ? LIGHT_INK : DARK_INK
}

export function monoCutout(
  palette: IconPalette | null,
  style: StudioVariant['style'],
): IconCutout | undefined {
  return style === 'mono' ? palette?.monoCutout : undefined
}

export function shownColors(
  colors: CustomColors | null,
  palette: IconPalette | null,
  { style, shape }: Pick<StudioVariant, 'style' | 'shape'>,
  scheme: Scheme,
): { ink: string; plate: Fill } {
  const own = colors?.[style]?.[scheme]
  const site = palette?.[scheme]
  const cut = shape !== 'none' && monoCutout(palette, style) !== undefined
  const [ink, monoPlate] = cut ? [site?.monoPlate, site?.mono] : [site?.mono, site?.monoPlate]
  const plate = hexColor((style === 'mono' ? monoPlate : site?.plate) ?? '') ?? '#ffffff'
  return {
    ink: own?.ink ?? hexColor(ink ?? '') ?? DARK_INK,
    plate: own?.plate ?? { from: plate, angle: DEFAULT_ANGLE },
  }
}

export function coversPlate(palette: IconPalette | null, style: StudioVariant['style']): boolean {
  return style === 'color' && (palette?.fill === 'bleed' || palette?.cutout !== undefined)
}

export function customPlate(
  colors: CustomColors | null | undefined,
  palette: IconPalette | null,
  style: StudioVariant['style'],
  scheme: Scheme,
): Fill | undefined {
  return coversPlate(palette, style) ? undefined : colors?.[style]?.[scheme].plate
}

export function isCustom(
  variant: StudioVariant,
  palette: IconPalette | null,
  colors: CustomColors | null | undefined,
): boolean {
  const own = colors?.[variant.style]
  if (!own) return false
  const used = variant.theme === 'auto' || variant.shape === 'none' ? schemes : [variant.theme]
  return used.some(
    (scheme) =>
      (variant.style === 'mono' && own[scheme].ink !== undefined) ||
      (variant.shape !== 'none' &&
        customPlate(colors, palette, variant.style, scheme) !== undefined),
  )
}

export function isCustomPlate(
  variant: StudioVariant,
  palette: IconPalette | null,
  colors: CustomColors | null | undefined,
): boolean {
  return variant.shape !== 'none' && isCustom(variant, palette, colors)
}

export function customPalette(
  palette: IconPalette | null,
  colors: CustomColors | null | undefined,
): IconPalette | null {
  if (!palette || !colors) return palette
  const scheme = (name: Scheme) => {
    const plate = customPlate(colors, palette, 'color', name)
    const mono = colors.mono?.[name]
    return {
      ...palette[name],
      ...(mono?.ink ? { mono: mono.ink } : {}),
      ...(mono?.plate ? { monoPlate: mono.plate.from } : {}),
      ...(plate ? { plate: plate.from } : {}),
    }
  }
  return { ...palette, light: scheme('light'), dark: scheme('dark') }
}

const SUPERELLIPSE =
  'M127.89 49.83Q128 64 127.89 78.17Q127.78 92.34 127.45 96.81Q127.12 101.27 126.56 104.43Q126 107.58 125.21 110.04Q124.42 112.5 123.38 114.49Q122.34 116.48 121.03 118.1Q119.72 119.72 118.1 121.03Q116.48 122.34 114.49 123.38Q112.5 124.42 110.04 125.21Q107.58 126 104.43 126.56Q101.27 127.12 96.81 127.45Q92.34 127.78 78.17 127.89Q64 128 49.83 127.89Q35.66 127.78 31.19 127.45Q26.73 127.12 23.57 126.56Q20.42 126 17.96 125.21Q15.5 124.42 13.51 123.38Q11.52 122.34 9.9 121.03Q8.28 119.72 6.97 118.1Q5.66 116.48 4.62 114.49Q3.58 112.5 2.79 110.04Q2 107.58 1.44 104.43Q0.88 101.27 0.55 96.81Q0.22 92.34 0.11 78.17Q0 64 0.11 49.83Q0.22 35.66 0.55 31.19Q0.88 26.73 1.44 23.57Q2 20.42 2.79 17.96Q3.58 15.5 4.62 13.51Q5.66 11.52 6.97 9.9Q8.28 8.28 9.9 6.97Q11.52 5.66 13.51 4.62Q15.5 3.58 17.96 2.79Q20.42 2 23.57 1.44Q26.73 0.88 31.19 0.55Q35.66 0.22 49.83 0.11Q64 0 78.17 0.11Q92.34 0.22 96.81 0.55Q101.27 0.88 104.43 1.44Q107.58 2 110.04 2.79Q112.5 3.58 114.49 4.62Q116.48 5.66 118.1 6.97Q119.72 8.28 121.03 9.9Q122.34 11.52 123.38 13.51Q124.42 15.5 125.21 17.96Q126 20.42 126.56 23.57Q127.12 26.73 127.45 31.19Q127.78 35.66 127.89 49.83Z'

const platePaths: Readonly<Record<Exclude<StudioShape, 'none' | 'superellipse'>, string>> = {
  square: 'M0 0h128v128H0Z',
  rounded:
    'M28.8 0h70.4A28.8 28.8 0 0 1 128 28.8v70.4A28.8 28.8 0 0 1 99.2 128H28.8A28.8 28.8 0 0 1 0 99.2V28.8A28.8 28.8 0 0 1 28.8 0Z',
  circle: 'M64 0A64 64 0 0 1 64 128A64 64 0 0 1 64 0Z',
}

const platePath = (shape: Exclude<StudioShape, 'none'>) =>
  shape === 'superellipse' ? SUPERELLIPSE : platePaths[shape]

function gradient(id: string, fill: Fill): string {
  if (!fill.to) return ''
  const { x1, y1, x2, y2 } = fillLine(fill.angle)
  return `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop stop-color="${fill.from}"/><stop offset="1" stop-color="${fill.to}"/></linearGradient>`
}

type Ids = ReturnType<typeof plateIds>

const clipPath = (ids: Ids, path: string) =>
  `<clipPath id="${ids.clip}"><path d="${path}"/></clipPath>`

function holes(ids: Ids, glyph: string, path: string): string {
  return `${clipPath(ids, path)}<mask id="${ids.mask}" maskUnits="userSpaceOnUse" x="0" y="0" width="128" height="128"><path fill="#fff" d="M0 0h128v128H0Z"/>${glyph}</mask>`
}

function windowSvg(ids: Ids, { scale, window, round }: IconCutout, ink: string): string {
  const [x, y, width, height] = window
  const size = 128 * scale
  const at = (128 - size) / 2
  const px = (value: number) => Number(value.toFixed(2))
  const rx = round ? ` rx="${px((width * size) / 2)}"` : ''
  return `<g clip-path="url(#${ids.clip})"><g mask="url(#${ids.mask})"><rect class="${ids.window}" x="${px(at + x * size)}" y="${px(at + y * size)}" width="${px(width * size)}" height="${px(height * size)}"${rx} fill="${ink}"/></g></g>`
}

export function customSvg(
  bare: string,
  variant: StudioVariant,
  palette: IconPalette | null,
  colors: CustomColors | null,
): string | null {
  if (variant.shape === 'none') return null
  const { style, shape, theme } = variant
  const first = shownColors(colors, palette, variant, theme === 'dark' ? 'dark' : 'light')
  const second = theme === 'auto' ? shownColors(colors, palette, variant, 'dark') : null
  const ids = plateIds(JSON.stringify([bare, variant, first, second]))
  const paint = (id: string, fill: Fill) => (fill.to ? `url(#${id})` : fill.from)
  const cut = monoCutout(palette, style)
  const glyph = glyphSvg(bare, {
    id: ids.glyph,
    scale: cut?.scale ?? palette?.scale ?? GLYPH_SCALE,
    move: cut ? undefined : offsetOf(palette, style),
    tint: style === 'mono' && !cut ? { light: first.ink, dark: second?.ink } : undefined,
  })
  if (!glyph) return null
  const path = platePath(shape)
  const clip = palette?.scale !== undefined ? 'clip' : ''
  const dark = second
    ? `<style>@media (prefers-color-scheme:dark){.${ids.plate}{fill:${paint(ids.dark, second.plate)}}${cut ? `.${ids.window}{fill:${second.ink}}` : ''}}</style>`
    : ''
  const defs = `${gradient(ids.light, first.plate)}${second ? gradient(ids.dark, second.plate) : ''}${cut ? holes(ids, glyph, path) : clip && clipPath(ids, path)}`
  const icon = cut
    ? windowSvg(ids, cut, first.ink)
    : clip
      ? `<g clip-path="url(#${ids.clip})">${glyph}</g>`
      : glyph
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">${dark}${defs && `<defs>${defs}</defs>`}<path class="${ids.plate}" fill="${paint(ids.light, first.plate)}" d="${path}"/>${icon}</svg>`
}

const COLOR = '[0-9a-f]{6}'
const SCHEME = new RegExp(`^(${COLOR})?(?:,(${COLOR})(?:,(${COLOR}),(\\d{1,3}))?)?$`)

export function readScheme(value: string | null): SchemeColors {
  const [, ink, from, to, angle] = SCHEME.exec(value?.toLowerCase() ?? '') ?? []
  return {
    ...(ink ? { ink: `#${ink}` } : {}),
    ...(from
      ? {
          plate: {
            from: `#${from}`,
            ...(to ? { to: `#${to}` } : {}),
            angle: to ? Number(angle) % 360 : DEFAULT_ANGLE,
          },
        }
      : {}),
  }
}

export function writeScheme({ ink, plate }: SchemeColors): string {
  const parts = [ink ?? '', ...(plate ? fillEnds(plate) : []), ...(plate?.to ? [plate.angle] : [])]
  return parts.join(',').replaceAll('#', '')
}

const param = (style: IconStyle, scheme: Scheme) => `${style}-${scheme}`

export function parseColors(search: string): CustomColors | null {
  const params = new URLSearchParams(search)
  const found = iconStyles
    .map((style) => {
      const read = (scheme: Scheme) => readScheme(params.get(param(style, scheme)))
      return [style, { light: read('light'), dark: read('dark') }] as const
    })
    .filter(([, own]) => schemes.some((scheme) => writeScheme(own[scheme])))
  return found.length > 0 ? Object.fromEntries(found) : null
}

export function writeColors(colors: CustomColors | null | undefined): string {
  return iconStyles
    .flatMap((style) =>
      schemes.map(
        (scheme) => [param(style, scheme), writeScheme(colors?.[style]?.[scheme] ?? {})] as const,
      ),
    )
    .filter(([, value]) => value)
    .map(([name, value]) => `${name}=${value}`)
    .join('&')
}
