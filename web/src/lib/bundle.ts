import type { CatalogSummary } from './catalog-filter.ts'
import { iconClass, iconName, iconSlug } from './export-snippets.ts'
import type { IconPalette } from './icon-meta.ts'
import { iconUrl, targetOf } from './icon-url.ts'
import { canonicalVariant, gridVariants } from './studio-grid.ts'
import { fileName, isComposed, type StudioVariant, studioUrl } from './studio.ts'

export type RasterFormat = 'png' | 'webp'
export type BundleFormat = 'svg' | RasterFormat

export const RASTER_SIZES = [16, 32, 48, 64, 128, 180, 192, 256, 512] as const
export type RasterSize = (typeof RASTER_SIZES)[number]
export const DEFAULT_RASTER_SIZE: RasterSize = 512

const sizeUses: Record<RasterSize, string> = {
  16: 'Browser tab favicon',
  32: 'Retina favicon, taskbar',
  48: 'Windows icon, search results',
  64: 'High-DPI UI icon',
  128: 'Desktop launcher, web store',
  180: 'Apple touch icon',
  192: 'Android, PWA manifest',
  256: 'High-res desktop, ICO',
  512: 'PWA splash, large export',
}

export interface BundleFile {
  readonly path: string
  readonly tile: StudioVariant
  readonly format: BundleFormat
  readonly size?: RasterSize
  readonly pin?: 'light' | 'dark'
}

const shapeNames = {
  none: 'No plate',
  square: 'Square',
  rounded: 'Rounded',
  superellipse: 'Superellipse',
  circle: 'Circle',
} as const

const themeNames = { auto: 'Auto', light: 'Light', dark: 'Dark' } as const

export function bundleRoot(domain: string): string {
  return iconSlug(domain)
}

export function rasterVariants(tile: StudioVariant): StudioVariant[] {
  const v = canonicalVariant(tile)
  if (v.shape !== 'none') return v.theme === 'auto' ? [] : [v]
  if (v.style === 'mono')
    return [
      { ...v, theme: 'light' },
      { ...v, theme: 'dark' },
    ]
  return [v]
}

function pinOf(tile: StudioVariant): 'light' | 'dark' | undefined {
  return tile.shape === 'none' && tile.theme !== 'auto' ? tile.theme : undefined
}

export function exportFiles(
  file: string,
  variant: StudioVariant,
  formats: readonly BundleFormat[],
  sizes: readonly RasterSize[],
): BundleFile[] {
  const tile = canonicalVariant(variant)
  const drawn = rasterVariants(tile)
  const pictures: StudioVariant[] = drawn.length
    ? drawn
    : [
        { ...tile, theme: 'light' },
        { ...tile, theme: 'dark' },
      ]
  return formats.flatMap((format): BundleFile[] =>
    format === 'svg'
      ? [{ path: fileName(file, tile, 'svg'), tile, format }]
      : sizes.flatMap((size) =>
          pictures.map((picture) => ({
            path: fileName(file, picture, format, size),
            tile: picture,
            format,
            size,
            pin: pinOf(picture),
          })),
        ),
  )
}

export function exportName(
  file: string,
  variant: StudioVariant,
  files: readonly BundleFile[],
): string {
  const [only] = files
  if (files.length === 1 && only) return only.path
  return fileName(file, canonicalVariant(variant), 'svg').replace(/svg$/, 'zip')
}

export function bundleFiles(
  domain: string,
  rasters: readonly RasterFormat[],
  sizes: readonly RasterSize[] = RASTER_SIZES,
  svg = true,
): BundleFile[] {
  const root = bundleRoot(domain)
  const tiles = gridVariants()
  const svgs = (svg ? tiles : []).map((tile): BundleFile => ({
    path: `${root}/svg/${fileName(domain, tile, 'svg')}`,
    tile,
    format: 'svg',
  }))
  const variants = tiles.flatMap(rasterVariants)
  const raster = rasters.flatMap((format) =>
    sizes.flatMap((size) =>
      variants.map((tile): BundleFile => {
        const pin = pinOf(tile)
        return {
          path: `${root}/${format}/${size}/${fileName(domain, tile, format)}`,
          tile,
          format,
          size,
          pin,
        }
      }),
    ),
  )
  return [...svgs, ...raster]
}

export function md(value: string): string {
  return value.replace(/[\\`*_{}[\]<>|#]/g, (c) => `\\${c}`).replace(/[\r\n]+/g, ' ')
}

function color(value: string | undefined): string {
  return value && /^#[0-9a-f]{3,8}$/i.test(value) ? `\`${value.toLowerCase()}\`` : '—'
}

function relative(root: string, path: string): string {
  return path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path
}

export function tileSource(origin: string, domain: string, tile: StudioVariant): string {
  if (isComposed(tile)) {
    const bare = iconUrl(origin, targetOf(domain), {
      style: tile.style,
      shape: 'none',
      theme: 'auto',
    })
    return `composed in the browser from <${bare}>`
  }
  return `<${studioUrl(origin, domain, canonicalVariant(tile))}>`
}

export interface ReadmeInput {
  readonly origin: string
  readonly domain: string
  readonly palette?: IconPalette | null
  readonly files: readonly BundleFile[]
  readonly date: string
}

function formatList(values: readonly string[]): string {
  if (values.length <= 1) return values[0] ?? ''
  return `${values.slice(0, -1).join(', ')} and ${values.at(-1)}`
}

export function bundleReadme({ origin, domain, palette, files, date }: ReadmeInput): string {
  const root = bundleRoot(domain)
  const name = md(iconName(domain))
  const svgFiles = files.filter((f) => f.format === 'svg')
  const rasterFiles = files.filter((f) => f.format !== 'svg')
  const rasters = [...new Set(rasterFiles.map((f) => f.format))]
  const sizes = [
    ...new Set(rasterFiles.map((f) => f.size).filter((s): s is RasterSize => s !== undefined)),
  ]
  const firstSize = sizes[0]
  const svgRows = svgFiles.map((file) => {
    const v = canonicalVariant(file.tile)
    return `| \`${relative(root, file.path)}\` | ${v.style === 'mono' ? 'Mono' : 'Color'} | ${shapeNames[v.shape]} | ${themeNames[v.theme]} | ${tileSource(origin, domain, file.tile)} |`
  })
  const rasterRows =
    firstSize === undefined
      ? []
      : rasterFiles
          .filter((file) => file.size === firstSize)
          .map((file) => {
            const rel = relative(root, file.path).replace(
              `${file.format}/${firstSize}/`,
              `${file.format}/<size>/`,
            )
            const theme =
              file.tile.shape === 'none' && file.tile.style === 'color'
                ? 'Any'
                : themeNames[file.tile.theme]
            return `| \`${rel}\` | ${file.tile.style === 'mono' ? 'Mono' : 'Color'} | ${shapeNames[file.tile.shape]} | ${theme} | rendered from the vector |`
          })
  const sizeRows = sizes.map(
    (size) =>
      `| ${size}×${size} | ${rasters.map((f) => `\`${f}/${size}/\``).join(', ')} | ${sizeUses[size]} |`,
  )
  const scheme = (key: 'plate' | 'text' | 'mono' | 'monoPlate', label: string) =>
    `| ${label} | ${color(palette?.light[key])} | ${color(palette?.dark[key])} |`
  const vector = svgFiles.find(
    (file) =>
      file.tile.style === 'color' &&
      file.tile.shape === 'superellipse' &&
      file.tile.theme === 'auto',
  )
  const sampleRaster = rasterFiles.find(
    (file) =>
      file.format === rasters[0] &&
      file.size === (sizes.includes(32) ? 32 : firstSize) &&
      file.tile.style === 'color' &&
      file.tile.shape === 'superellipse' &&
      file.tile.theme === 'light',
  )
  const sample = vector ?? sampleRaster ?? files[0]
  const live = studioUrl(origin, domain, { style: 'color', shape: 'superellipse', theme: 'auto' })
  return [
    `# ${name} icons`,
    '',
    `Every variant of the ${name} icon from the favicons.page Studio, rendered on ${date}.`,
    '',
    ...(svgFiles.length
      ? [
          '- `svg/` holds the vector files. Auto files switch between their light and dark colours with `prefers-color-scheme`.',
        ]
      : []),
    ...(rasters.length && sizes.length
      ? [
          `- ${rasters.map((f) => `\`${f}/\``).join(' and ')} hold rasters rendered directly from each vector at ${formatList(sizes.map(String))} px, one folder per size${sampleRaster ? ` (for example \`${relative(root, sampleRaster.path)}\`)` : ''}. Rasters use explicit light and dark themes.`,
        ]
      : []),
    '- Licence and attribution are in `LICENSE.md`.',
    ...(sizeRows.length
      ? ['', '## Sizes', '', '| Size | Folder | Typical use |', '| --- | --- | --- |', ...sizeRows]
      : []),
    '',
    '## Files',
    '',
    '| File | Style | Shape | Theme | Source |',
    '| --- | --- | --- | --- | --- |',
    ...svgRows,
    ...rasterRows,
    '',
    '## Palette',
    '',
    '| | Light | Dark |',
    '| --- | --- | --- |',
    scheme('plate', 'Plate'),
    scheme('text', 'Text'),
    scheme('mono', 'Mono'),
    scheme('monoPlate', 'Mono plate'),
    '',
    `Accent: ${color(palette?.accent)}. Fill: ${palette?.fill ?? '—'}.`,
    '',
    '## Usage',
    '',
    '```html',
    `<img src="${sample ? relative(root, sample.path) : 'icon.svg'}" width="40" height="40" alt="${iconName(domain).replace(/[&"<]/g, '')}">`,
    '```',
    '',
    `To load the icon live instead of shipping the file, use <${live}> or the snippets in the Studio; the CSS snippets name this icon \`.${iconClass(domain)}\`.`,
    '',
  ].join('\n')
}

export interface LicenseInput {
  readonly domain: string
  readonly license?: string
  readonly catalog?: CatalogSummary | null
}

function spdx(value: string | undefined): string | undefined {
  return value && /^[A-Za-z0-9.+-]{1,64}( (AND|OR|WITH) [A-Za-z0-9.+-]{1,64}){0,4}$/.test(value)
    ? value
    : undefined
}

export function bundleLicense({ domain, license, catalog }: LicenseInput): string {
  const target = targetOf(domain)
  const icon =
    'catalog' in target
      ? (() => {
          const known = spdx(license) ?? spdx(catalog?.license)
          const from = catalog ? md(catalog.name) : `\`${md(target.catalog)}\``
          return [
            `The icon \`${md(target.slug)}\` comes from the ${from} catalog.`,
            '',
            known
              ? `Its authors publish it under the **${known}** licence (https://spdx.org/licenses/${known.split(' ')[0]}.html). Follow that licence when you use these files.`
              : 'The server did not receive a licence for this icon. Check the catalog before you reuse these files.',
            ...(catalog?.attribution ? ['', `Attribution: ${md(catalog.attribution)}`] : []),
            '',
            'A brand logo stays a trademark of its owner. A licence for the drawing does not grant any right to the brand.',
          ]
        })()
      : [
          `The icon is the website icon of ${md(target.domain)}, published by the owner of that site. It belongs to them, and favicons.page grants no rights to it.`,
          '',
          'Use it the way you would use the original favicon: to point to that site. Any other use needs the permission of its owner.',
        ]
  return [
    '# Licence',
    '',
    '## The icon',
    '',
    ...icon,
    '',
    '## The rendering',
    '',
    'The plates, shapes, mono versions and colours were produced by the favicons.page software, which is open source under the MIT License: https://github.com/peleda-app/favicons. That licence covers the software. favicons.page claims no rights of its own in these files, and the terms of the icon above apply to them.',
    '',
  ].join('\n')
}
