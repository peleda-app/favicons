import { LIGHT_INK } from './contrast.ts'
import {
  type CustomColors,
  DEFAULT_ANGLE,
  type Fill,
  GLYPH_SCALE,
  readScheme,
  type Scheme,
  type SchemeColors,
  writeScheme,
} from './custom-colors.ts'
import { type IconMeta, type IconPalette, offsetOf, parseIconMeta } from './icon-meta.ts'
import { type IconStyle, isStyle } from './icon-url.ts'
import { isStudioShape, type StudioShape, type StudioVariant } from './studio.ts'

export type PlateShape = Exclude<StudioShape, 'none'>

export interface SchemeLook {
  readonly ink: string
  readonly plate: Fill
}

export interface UploadedIcon {
  readonly color: string
  readonly mono: string
  readonly headers: Readonly<Record<string, string>>
  readonly traced: boolean
  readonly file: string
}

export interface Project {
  readonly name: string
  readonly icon: string | null
  readonly upload: UploadedIcon | null
  readonly style: IconStyle
  readonly shape: PlateShape
  readonly plate: boolean
  readonly size: number | null
  readonly move: readonly [x: number, y: number] | null
  readonly light: SchemeLook
  readonly dark: SchemeLook | null
}

export interface IconSource {
  readonly color: string
  readonly mono: string
  readonly meta: IconMeta
}

export interface LibrarySet {
  readonly id: string
  readonly mono: boolean
  readonly styles?: readonly { readonly suffix: string; readonly label: string }[]
}

export const librarySets: readonly LibrarySet[] = [
  {
    id: 'phosphor',
    mono: true,
    styles: [
      { suffix: '-fill', label: 'Fill' },
      { suffix: '-duotone', label: 'Duotone' },
      { suffix: '-bold', label: 'Bold' },
    ],
  },
  { id: 'lucide', mono: true },
  { id: 'fluent-emoji', mono: false },
  { id: 'fluent-color', mono: false },
  { id: 'noto', mono: false },
]

export const MIN_SIZE = 20
export const MAX_SIZE = 100
export const MAX_MOVE = 40
export const MAX_NAME = 60
export const UPLOAD = 'upload'

export const FIRST_ICON = 'phosphor/rocket-launch-fill'

const firstPlate: Fill = { from: '#6366f1', to: '#ec4899', angle: DEFAULT_ANGLE }

export const defaultProject: Project = {
  name: 'My app',
  icon: FIRST_ICON,
  upload: null,
  style: 'mono',
  shape: 'superellipse',
  plate: true,
  size: null,
  move: null,
  light: { ink: LIGHT_INK, plate: firstPlate },
  dark: null,
}

export function setOf(icon: string | null): LibrarySet | undefined {
  return librarySets.find(({ id }) => icon?.startsWith(`${id}/`))
}

export function pickIcon(project: Project, icon: string): Project {
  const set = setOf(icon)
  const same = set !== undefined && set === setOf(project.icon)
  return {
    ...project,
    icon,
    upload: null,
    style: set?.mono ? 'mono' : same ? project.style : 'color',
    size: same ? project.size : null,
    move: null,
  }
}

export function withUpload(project: Project, upload: UploadedIcon): Project {
  return { ...project, icon: null, upload, style: 'color', size: null, move: null }
}

export function lookOf(project: Project, scheme: Scheme): SchemeLook {
  return (scheme === 'dark' ? project.dark : null) ?? project.light
}

export function changeLook(project: Project, scheme: Scheme, change: Partial<SchemeLook>): Project {
  return { ...project, [scheme]: { ...lookOf(project, scheme), ...change } }
}

export function sourceOf(upload: UploadedIcon): IconSource {
  return {
    color: upload.color,
    mono: upload.mono,
    meta: parseIconMeta(new Headers({ ...upload.headers })),
  }
}

export function autoSize(palette: IconPalette | null, style: IconStyle): number {
  const full =
    style === 'color'
      ? palette?.fill === 'bleed' || palette?.cutout !== undefined
      : palette?.monoCutout !== undefined
  return full ? MAX_SIZE : Math.round(GLYPH_SCALE * 100)
}

export interface Placed {
  readonly size: number
  readonly x: number
  readonly y: number
}

const tenth = (value: number) => Math.round(value * 10) / 10

export function placed(project: Project, palette: IconPalette | null): Placed {
  const size = project.size ?? autoSize(palette, project.style)
  if (project.move) return { size, x: project.move[0], y: project.move[1] }
  const centre = offsetOf(palette, project.style)
  return {
    size,
    x: tenth(((centre?.x ?? 0) * size) / 100),
    y: tenth(((centre?.y ?? 0) * size) / 100),
  }
}

export interface Look {
  readonly variant: StudioVariant
  readonly palette: IconPalette
  readonly colors: CustomColors
}

export function lookFor(project: Project, site: IconPalette | null): Look {
  const { style } = project
  const { size, x, y } = placed(project, site)
  const scale = size / 100
  const monoScale = style === 'mono' ? scale : Math.min(GLYPH_SCALE, scale)
  const at = { x: x / scale, y: y / scale }
  const scheme = (name: Scheme): SchemeColors => {
    const { ink, plate } = lookOf(project, name)
    return style === 'mono' ? { ink, plate } : { plate }
  }
  const own = project.move !== null || style === 'mono'
  return {
    variant: {
      style,
      shape: project.plate ? project.shape : 'none',
      theme: project.dark || !project.plate ? 'auto' : 'light',
    },
    palette: {
      light: site?.light ?? {},
      dark: site?.dark ?? {},
      offset: at,
      monoOffset: own ? { x: x / monoScale, y: y / monoScale } : offsetOf(site, 'mono'),
      scale,
      monoScale,
    },
    colors: { [style]: { light: scheme('light'), dark: scheme('dark') } },
  }
}

export function fileSlug(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
  return slug.replace(/[^a-z0-9-]/g, '').replace(/^-+|-+$/g, '') || 'my-icon'
}

export function isCreateHash(hash: string): boolean {
  return /^#\/create(?:[/?]|$)/.test(hash)
}

const ICON = /^[a-z0-9-]{1,32}\/[a-z0-9][a-z0-9._-]{0,99}$/

const within = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

function readNumber(value: string | null | undefined, min: number, max: number): number | null {
  return value && /^-?\d{1,3}(?:\.\d)?$/.test(value) ? within(Number(value), min, max) : null
}

function readLook(value: string | null, fallback: SchemeLook): SchemeLook | null {
  const { ink, plate } = readScheme(value)
  return ink || plate ? { ink: ink ?? fallback.ink, plate: plate ?? fallback.plate } : null
}

const wellFormed = (text: string) => text.replace(/\p{Cs}/gu, '')

export function parseProject(hash: string): Project | null {
  const [path = '', search = ''] = hash.split('?', 2)
  if (!isCreateHash(path)) return null
  const icon = path.replace(/^#\/create\/?/, '')
  if (!ICON.test(icon) || !setOf(icon)) return null
  const params = new URLSearchParams(search)
  const base = pickIcon(defaultProject, icon)
  const style = params.get('style')
  const shape = params.get('shape')
  const [x, y] = (params.get('move') ?? '').split(',')
  const [left, top] = [readNumber(x, -MAX_MOVE, MAX_MOVE), readNumber(y, -MAX_MOVE, MAX_MOVE)]
  const light = readLook(params.get('light'), base.light) ?? base.light
  return {
    ...base,
    name: wellFormed(params.get('name')?.slice(0, MAX_NAME) ?? '') || base.name,
    style: isStyle(style) && !setOf(icon)?.mono ? style : base.style,
    shape: isStudioShape(shape) && shape !== 'none' ? shape : base.shape,
    plate: params.get('plate') !== 'none',
    size: readNumber(params.get('size'), MIN_SIZE, MAX_SIZE),
    move: left !== null && top !== null ? [left, top] : null,
    light,
    dark: readLook(params.get('dark'), light),
  }
}

export function writeProject(project: Project): string {
  if (!project.icon) return '#/create'
  const { icon, name, style, shape, plate, size, move, light, dark } = project
  const parts = [
    ['name', encodeURIComponent(wellFormed(name))],
    ['style', setOf(icon)?.mono ? '' : style],
    ['shape', shape],
    ['plate', plate ? '' : 'none'],
    ['size', size === null ? '' : String(size)],
    ['move', move ? move.join(',') : ''],
    ['light', writeScheme(light)],
    ['dark', dark ? writeScheme(dark) : ''],
  ]
  const search = parts.filter(([, value]) => value).map(([key, value]) => `${key}=${value}`)
  return `#/create/${icon}?${search.join('&')}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function parseUpload(value: unknown, file: string): UploadedIcon | null {
  if (!isRecord(value)) return null
  const { color, mono, headers } = value
  if (typeof color !== 'string' || typeof mono !== 'string' || !isRecord(headers)) return null
  if (!color.startsWith('<svg') || !mono.startsWith('<svg')) return null
  const texts = Object.entries(headers).filter(
    (entry): entry is [string, string] =>
      /^x-icon-[a-z-]+$/.test(entry[0]) &&
      typeof entry[1] === 'string' &&
      /^[\x20-\x7e]*$/.test(entry[1]),
  )
  return {
    color,
    mono,
    headers: Object.fromEntries(texts),
    traced: value.vector === 'traced' || value.traced === true,
    file: file.slice(0, 120),
  }
}

export const STORED_VERSION = 1

export function storeProject(project: Project): string {
  return JSON.stringify({
    version: STORED_VERSION,
    hash: writeProject({ ...project, icon: project.icon ?? defaultProject.icon }),
    style: project.style,
    uploaded: project.upload !== null,
  })
}

function parseJson(text: string | null): unknown {
  try {
    return JSON.parse(text ?? '')
  } catch {
    return null
  }
}

export function restoreUpload(text: string | null): UploadedIcon | null {
  const data = parseJson(text)
  return isRecord(data) && typeof data.file === 'string' ? parseUpload(data, data.file) : null
}

export function restoreProject(text: string | null, upload: UploadedIcon | null): Project | null {
  const data = parseJson(text)
  if (!isRecord(data) || data.version !== STORED_VERSION || typeof data.hash !== 'string')
    return null
  const project = parseProject(data.hash)
  if (!project || data.uploaded !== true || !upload) return project
  return { ...project, icon: null, upload, style: isStyle(data.style) ? data.style : 'color' }
}
