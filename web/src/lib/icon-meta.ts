export interface HeaderSource {
  get(name: string): string | null
}

export interface PaletteScheme {
  readonly plate?: string
  readonly text?: string
  readonly mono?: string
  readonly monoPlate?: string
}

export type PaletteFill = 'bleed' | 'inset'

export interface IconOffset {
  readonly x: number
  readonly y: number
}

export interface IconCutout {
  readonly scale: number
  readonly window: readonly [x: number, y: number, width: number, height: number]
  readonly round: boolean
}

export interface IconTile {
  readonly scale: number
  readonly color?: string
}

export type IconWindow = Pick<IconCutout, 'window' | 'round'>

export interface IconPalette {
  readonly shape?: string
  readonly fill?: PaletteFill
  readonly offset?: IconOffset
  readonly monoOffset?: IconOffset
  readonly scale?: number
  readonly monoScale?: number
  readonly rotate?: number
  readonly cutout?: IconCutout
  readonly monoCutout?: IconCutout
  readonly hole?: IconWindow
  readonly tile?: IconTile
  readonly accent?: string
  readonly light: PaletteScheme
  readonly dark: PaletteScheme
}

export interface IconMeta {
  readonly domain?: string
  readonly source?: string
  readonly style?: string
  readonly vector?: string
  readonly monoSource?: string
  readonly provenance?: string
  readonly license?: string
  readonly fallbackReason?: string
  readonly blocked?: string
  readonly cache?: string
  readonly serverMs?: number
  readonly palette: IconPalette | null
}

export const PENDING_REASONS: ReadonlySet<string> = new Set(['queued', 'overloaded'])

function read(headers: HeaderSource, name: string): string | undefined {
  const value = headers.get(name)
  return value === null || value === '' ? undefined : value
}

function scheme(headers: HeaderSource, theme: 'light' | 'dark'): PaletteScheme | null {
  const plate = read(headers, `x-icon-${theme}-plate`)
  const text = read(headers, `x-icon-${theme}-text`)
  const mono = read(headers, `x-icon-${theme}-mono`)
  const monoPlate = read(headers, `x-icon-${theme}-mono-plate`)
  if (!plate && !text && !mono && !monoPlate) return null
  return { plate, text, mono, monoPlate }
}

function offset(headers: HeaderSource, name: string): IconOffset | undefined {
  const [, x, y] =
    /^(-?\d{1,2}(?:\.\d+)?) (-?\d{1,2}(?:\.\d+)?)$/.exec(read(headers, name) ?? '') ?? []
  return x && y ? { x: Number(x), y: Number(y) } : undefined
}

const PERCENT = '(\\d{1,2}(?:\\.\\d)?|100)'
const CUTOUT = new RegExp(`^${PERCENT} ${PERCENT} ${PERCENT} ${PERCENT} ${PERCENT}( round)?$`)

function cutout(headers: HeaderSource, name: string): IconCutout | undefined {
  const match = CUTOUT.exec(read(headers, name) ?? '')
  if (!match) return undefined
  const [scale = 0, x = 0, y = 0, width = 0, height = 0] = match
    .slice(1, 6)
    .map((v) => Number(v) / 100)
  return { scale, window: [x, y, width, height], round: match[6] !== undefined }
}

function tile(headers: HeaderSource): IconTile | undefined {
  const [, scale, color] =
    /^(\d{1,2}(?:\.\d)?|100)(?: (#[0-9a-f]{6}))?$/.exec(read(headers, 'x-icon-tile') ?? '') ?? []
  return scale ? { scale: Number(scale) / 100, color } : undefined
}

export function offsetOf(
  palette: IconPalette | null | undefined,
  style: string | undefined,
): IconOffset | undefined {
  return style === 'mono' ? palette?.monoOffset : palette?.offset
}

export function parsePalette(headers: HeaderSource): IconPalette | null {
  const light = scheme(headers, 'light')
  const dark = scheme(headers, 'dark')
  if (!light || !dark) return null
  const fill = read(headers, 'x-icon-fill')
  return {
    shape: read(headers, 'x-icon-shape'),
    fill: fill === 'bleed' || fill === 'inset' ? fill : undefined,
    offset: offset(headers, 'x-icon-offset'),
    monoOffset: offset(headers, 'x-icon-mono-offset'),
    cutout: cutout(headers, 'x-icon-cutout'),
    monoCutout: cutout(headers, 'x-icon-mono-cutout'),
    tile: tile(headers),
    accent: read(headers, 'x-icon-accent'),
    light,
    dark,
  }
}

export function serverTiming(value: string | null | undefined): number | undefined {
  const match = /(?:^|,)\s*app;[^,]*dur=([\d.]+)/.exec(value ?? '')
  if (!match?.[1]) return undefined
  const ms = Number(match[1])
  return Number.isFinite(ms) ? ms : undefined
}

export function parseIconMeta(headers: HeaderSource): IconMeta {
  return {
    domain: read(headers, 'x-icon-domain'),
    source: read(headers, 'x-icon-source'),
    style: read(headers, 'x-icon-style'),
    vector: read(headers, 'x-icon-vector'),
    monoSource: read(headers, 'x-icon-mono-source'),
    provenance: read(headers, 'x-icon-provenance'),
    license: read(headers, 'x-icon-license'),
    fallbackReason: read(headers, 'x-icon-fallback-reason'),
    blocked: read(headers, 'x-icon-blocked'),
    cache: read(headers, 'cdn-cache-control') ?? read(headers, 'cache-control'),
    serverMs: serverTiming(headers.get('server-timing')),
    palette: parsePalette(headers),
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toFixed(1)} KB`
}

export function formatMs(ms: number): string {
  return ms < 10 ? `${ms.toFixed(2)} ms` : `${Math.round(ms)} ms`
}

export interface MetaRow {
  readonly label: string
  readonly value?: string
}

export function responseRows(
  meta: IconMeta | null | undefined,
  palette: IconPalette | null | undefined,
): MetaRow[] {
  const move = offsetOf(palette, meta?.style)
  return [
    { label: 'provenance', value: meta?.provenance },
    { label: 'source', value: meta?.source },
    { label: 'vector', value: meta?.vector },
    { label: 'fill', value: palette?.fill },
    { label: 'offset', value: move && `${move.x} ${move.y}` },
    { label: 'fallback', value: meta?.fallbackReason },
    ...(meta?.license ? [{ label: 'license', value: meta.license }] : []),
  ]
}
