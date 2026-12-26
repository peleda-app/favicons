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

export function tintSvg(svg: string, tint: Tint, size = SIZE): string | null {
  const inner = innerSvg(svg, size)
  if (!inner) return null
  const light = safe(tint.light)
  const dark = safe(tint.dark)
  const id = `c${hash(JSON.stringify([svg, tint, size]))}`
  const rules = [
    light && ink(id, light),
    dark && `@media (prefers-color-scheme:dark){${ink(id, dark)}}`,
  ]
    .filter(Boolean)
    .join('')
  const style = rules && `<style>${rules}</style>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${style}<g class="${id}i">${inner}</g></svg>`
}
