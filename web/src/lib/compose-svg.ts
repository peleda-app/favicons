import type { IconOffset, IconWindow } from './icon-meta.ts'
import type { Tint } from './studio.ts'

const SIZE = 64
const color = /^#[0-9a-f]{3,8}$/i

function safe(value: string | undefined): string | undefined {
  return value && color.test(value) ? value : undefined
}

const shapes = ':not(defs *):not(mask *):not(clipPath *)'

function ink(id: string, c: string): string {
  const i = `.${id}i`
  return `${i} [fill]:not([fill="none"])${shapes},${i} [style*=fill]${shapes},${i} :not([fill]):not(g):not(svg):not(defs):not(clipPath):not(mask):not(stop):not(style)${shapes}{fill:${c}!important}`
}

function clean(markup: string): string {
  return markup
    .replace(/<script\b[\s\S]*?(?:<\/script\s*>|$)/gi, '')
    .replace(/<foreignObject\b[\s\S]*?(?:<\/foreignObject\s*>|$)/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*'|(?!["'#])[^\s>]+)/gi, '')
}

function hash(text: string): string {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}

export function sizeSvg(svg: string, size: number): string {
  return svg.replace(/<svg\b([^>]*)>/i, (_match, raw: string) => {
    const selfClose = raw.trimEnd().endsWith('/') ? '/' : ''
    const trimmed = selfClose ? raw.replace(/\/\s*$/, '') : raw
    let viewBox = ''
    if (!/\bviewBox\s*=/i.test(trimmed)) {
      const w = /\bwidth\s*=\s*["']\s*([0-9]+(?:\.[0-9]+)?)(?:px)?\s*["']/i.exec(trimmed)?.[1]
      const h = /\bheight\s*=\s*["']\s*([0-9]+(?:\.[0-9]+)?)(?:px)?\s*["']/i.exec(trimmed)?.[1]
      if (w && h && Number(w) > 0 && Number(h) > 0) viewBox = ` viewBox="0 0 ${w} ${h}"`
    }
    const rest = trimmed.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
    return `<svg${rest}${viewBox} width="${size}" height="${size}"${selfClose}>`
  })
}

export function innerSvg(svg: string, size: number): string | null {
  const body = clean(svg)
    .replace(/<\?xml[^>]*>/, '')
    .trim()
  const open = /^<svg\b([^>]*)>/i.exec(body)
  if (!open) return null
  const attrs = (open[1] ?? '')
    .replace(/\s(?:width|height|x|y)\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/\/$/, '')
  return `<svg${attrs} width="${size}" height="${size}">${body.slice(open[0].length)}`
}

const turned = (degrees: number) => {
  const angle = (degrees * Math.PI) / 180
  return [Math.cos(angle), Math.sin(angle)] as const
}

export function rotationFit(degrees: number): number {
  const [cos, sin] = turned(degrees)
  return 1 / (Math.abs(cos) + Math.abs(sin))
}

export function rotatePoint({ x, y }: IconOffset, degrees: number): IconOffset {
  const [cos, sin] = turned(degrees)
  return { x: x * cos - y * sin, y: x * sin + y * cos }
}

const turn = (degrees: number) =>
  `translate(64 64) scale(${Number(rotationFit(degrees).toFixed(4))}) rotate(${degrees}) translate(-64 -64)`

export function holeSvg({ window, round }: IconWindow, paint: string, degrees = 0): string {
  const px = (value: number) => Number((value * 128).toFixed(2))
  const [x, y, width, height] = window
  const rx = round ? ` rx="${px(width / 2)}"` : ''
  return `<rect ${paint} x="${px(x)}" y="${px(y)}" width="${px(width)}" height="${px(height)}"${rx}${degrees === 0 ? '' : ` transform="${turn(degrees)}"`}/>`
}

export function fillHole(svg: string, hole: IconWindow, color: string, degrees = 0): string {
  const inner = innerSvg(svg, 128)
  if (!inner) return svg
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">${holeSvg(hole, `fill="${color}"`, degrees)}${inner}</svg>`
}

export function rotateSvg(svg: string, degrees: number): string {
  const inner = degrees === 0 ? null : innerSvg(svg, 128)
  if (!inner) return svg
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128"><g transform="${turn(degrees)}">${inner}</g></svg>`
}

function tintStyle(id: string, tint: Tint): string {
  const light = safe(tint.light)
  const dark = safe(tint.dark)
  const rules = [
    light && ink(id, light),
    dark && `@media (prefers-color-scheme:dark){${ink(id, dark)}}`,
  ]
    .filter(Boolean)
    .join('')
  return rules && `<style>${rules}</style>`
}

export function tintSvg(svg: string, tint: Tint, size = SIZE): string | null {
  const inner = innerSvg(svg, size)
  if (!inner) return null
  const id = `c${hash(JSON.stringify([svg, tint, size]))}`
  const style = tintStyle(id, tint)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${style}<g class="${id}i">${inner}</g></svg>`
}

export function plateIds(
  seed: string,
): Record<'plate' | 'light' | 'dark' | 'glyph' | 'window' | 'mask' | 'clip', string> {
  const id = hash(seed)
  return {
    plate: `p-${id}`,
    light: `l-${id}`,
    dark: `d-${id}`,
    glyph: `c${id}`,
    window: `w-${id}`,
    mask: `m-${id}`,
    clip: `s-${id}`,
  }
}

export interface GlyphOptions {
  readonly id: string
  readonly scale: number
  readonly move?: IconOffset
  readonly tint?: Tint
  readonly behind?: string
}

export function glyphSvg(
  svg: string,
  { id, scale, move, tint, behind = '' }: GlyphOptions,
  size = 128,
): string | null {
  const inner = innerSvg(svg, size)
  if (!inner) return null
  const at = (percent = 0) =>
    Number((size * ((1 - scale) / 2 + (scale * percent) / 100)).toFixed(2))
  return `${tint ? tintStyle(id, tint) : ''}<g class="${id}i" transform="translate(${at(move?.x)} ${at(move?.y)}) scale(${scale})">${behind}${inner}</g>`
}
