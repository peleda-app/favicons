import { useCallback, useEffect, useState } from 'react'

import {
  type BundleFile,
  bundleFiles,
  type BundleFormat,
  bundleLicense,
  bundleReadme,
  bundleRoot,
  DEFAULT_RASTER_SIZE,
  RASTER_SIZES,
  type RasterFormat,
  type RasterSize,
  exportFiles,
  exportName,
} from '../lib/bundle.ts'
import type { CatalogSummary } from '../lib/catalog-filter.ts'
import { sizeSvg, tintSvg } from '../lib/compose-svg.ts'
import { type CustomColors, customPalette, customSvg, isCustomPlate } from '../lib/custom-colors.ts'
import type { IconPalette } from '../lib/icon-meta.ts'
import { DEFAULT_ORIGIN, iconUrl, targetOf, trimOrigin } from '../lib/icon-url.ts'
import { canonicalVariant, tileKey } from '../lib/studio-grid.ts'
import { fileName, isComposed, type StudioVariant, studioUrl, tintOf } from '../lib/studio.ts'
import { zipArchive, type ZipEntry } from '../lib/zip.ts'
import { fetchJson, parseCatalogList } from './catalogs.ts'
import { type Fetcher, fetchIcon } from './probe.ts'

export interface VariantSource {
  readonly domain: string
  readonly variant: StudioVariant
  readonly palette?: IconPalette | null
  readonly colors?: CustomColors | null
  readonly file?: string
}

export type BundleSource = Pick<VariantSource, 'domain' | 'palette'>

export async function variantSvg(
  source: VariantSource,
  { origin = DEFAULT_ORIGIN, fetch }: { origin?: string; fetch?: Fetcher } = {},
  pin?: 'light' | 'dark',
): Promise<string> {
  const { domain, colors = null } = source
  const base = canonicalVariant(source.variant)
  const variant = pin && base.theme === 'auto' ? { ...base, theme: pin } : base
  const custom = isCustomPlate(variant, source.palette ?? null, colors)
  if (!isComposed(variant) && !custom) {
    return (await fetchIcon(studioUrl(origin, domain, variant), { fetch })).svg
  }
  const bare = await fetchIcon(
    iconUrl(origin, targetOf(domain), { style: variant.style, shape: 'none', theme: 'auto' }),
    { fetch },
  )
  const palette = source.palette ?? bare.meta.palette
  if (custom && !isCustomPlate(variant, palette, colors)) {
    return (await fetchIcon(studioUrl(origin, domain, variant), { fetch })).svg
  }
  if (custom) {
    const svg = customSvg(bare.svg, variant, palette, colors)
    if (!svg) throw new Error('The server returned something that is not an SVG')
    return svg
  }
  const tint = tintOf(customPalette(palette, colors), variant)
  if (!tint) return bare.svg
  const composed = tintSvg(bare.svg, tint)
  if (!composed) throw new Error('The server returned something that is not an SVG')
  return composed
}

export function save(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.rel = 'noopener'
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export type DownloadFormat = BundleFormat

const rasterTypes = { png: 'image/png', webp: 'image/webp' } as const

export const WEBP_QUALITY = 1

export interface CanvasLike {
  width: number
  height: number
  toBlob(callback: (blob: Blob | null) => void, type?: string, quality?: number): void
}

export function detectWebp(
  make: () => CanvasLike = () => document.createElement('canvas'),
): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const canvas = make()
      canvas.width = 1
      canvas.height = 1
      canvas.toBlob((blob) => resolve(blob?.type === 'image/webp'), 'image/webp', WEBP_QUALITY)
    } catch {
      resolve(false)
    }
  })
}

export function useWebpSupport(make?: () => CanvasLike): boolean {
  const [supported, setSupported] = useState(false)
  useEffect(() => {
    let live = true
    const run = async () => {
      const value = await detectWebp(make)
      if (live) setSupported(value)
    }
    void run()
    return () => {
      live = false
    }
  }, [make])
  return supported
}

export async function svgImage(svg: string, size: number): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([sizeSvg(svg, size)], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.width = size
    image.height = size
    image.decoding = 'async'
    image.src = url
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

export type Rasterize = (svg: string, size: number, format: RasterFormat) => Promise<Uint8Array>
export type Deflate = (data: Uint8Array<ArrayBuffer>) => Promise<Uint8Array | undefined>

export async function rasterBytes(
  svg: string,
  size: number,
  format: RasterFormat,
): Promise<Uint8Array<ArrayBuffer>> {
  const image = await svgImage(svg, size)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No canvas')
  context.drawImage(image, 0, 0, size, size)
  const type = rasterTypes[format]
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (made) => (made && made.type === type ? resolve(made) : reject(new Error('No raster'))),
      type,
      format === 'webp' ? WEBP_QUALITY : undefined,
    ),
  )
  return new Uint8Array(await blob.arrayBuffer())
}

export async function compress(
  data: Uint8Array<ArrayBuffer>,
  format: CompressionFormat,
): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream(format))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function deflateRaw(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array | undefined> {
  if (typeof CompressionStream === 'undefined') return undefined
  try {
    return await compress(data, 'deflate-raw')
  } catch {
    return undefined
  }
}

export interface DrawOptions {
  readonly origin?: string
  readonly fetch?: Fetcher
  readonly rasterize?: Rasterize
  readonly deflate?: Deflate
}

async function textEntry(name: string, value: string, deflate: Deflate): Promise<ZipEntry> {
  const data = new TextEncoder().encode(value)
  return { name, data, deflated: await deflate(data) }
}

export async function drawFiles(
  source: Omit<VariantSource, 'variant'>,
  files: readonly BundleFile[],
  { origin, fetch, rasterize = rasterBytes, deflate = deflateRaw }: DrawOptions,
): Promise<ZipEntry[]> {
  const svgs = new Map<string, string>()
  const entries: ZipEntry[] = []
  for (const file of files) {
    const key = `${tileKey(file.tile)}:${file.pin ?? ''}`
    const svg =
      svgs.get(key) ??
      (await variantSvg({ ...source, variant: file.tile }, { origin, fetch }, file.pin))
    svgs.set(key, svg)
    entries.push(
      file.format === 'svg'
        ? await textEntry(file.path, svg, deflate)
        : {
            name: file.path,
            data: await rasterize(svg, file.size ?? DEFAULT_RASTER_SIZE, file.format),
          },
    )
  }
  return entries
}

function zipDate(now: Date) {
  return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1, day: now.getUTCDate() }
}

export interface ExportedFile {
  readonly name: string
  readonly blob: Blob
}

export async function exportIcon(
  source: VariantSource,
  formats: readonly DownloadFormat[],
  sizes: readonly RasterSize[],
  options: DrawOptions & { readonly now: Date },
): Promise<ExportedFile> {
  const file = source.file ?? source.domain
  const files = exportFiles(file, source.variant, formats, sizes)
  const entries = await drawFiles(source, files, options)
  const [only] = files
  const [entry] = entries
  if (!only || !entry) throw new Error('Nothing to export')
  const name = exportName(file, source.variant, files)
  if (files.length > 1) {
    return {
      name,
      blob: new Blob([zipArchive(entries, zipDate(options.now))], { type: 'application/zip' }),
    }
  }
  const type = only.format === 'svg' ? 'image/svg+xml' : rasterTypes[only.format]
  return { name, blob: new Blob([new Uint8Array(entry.data)], { type }) }
}

export interface BundleOptions {
  readonly origin?: string
  readonly fetch?: Fetcher
  readonly rasters: readonly RasterFormat[]
  readonly svg?: boolean
  readonly sizes?: readonly RasterSize[]
  readonly now: Date
  readonly rasterize?: Rasterize
  readonly deflate?: Deflate
}

export async function catalogSummary(
  origin: string,
  domain: string,
  fetch: Fetcher | undefined,
): Promise<CatalogSummary | null> {
  const target = targetOf(domain)
  if (!('catalog' in target)) return null
  try {
    const list = parseCatalogList(
      await fetchJson(`${trimOrigin(origin)}/catalogs.json`, { fetch, attempts: 1 }),
    )
    return list.find((entry) => entry.id === target.catalog) ?? null
  } catch {
    return null
  }
}

export async function buildBundle(
  source: BundleSource,
  {
    origin = DEFAULT_ORIGIN,
    fetch,
    rasters,
    svg = true,
    sizes = RASTER_SIZES,
    now,
    rasterize = rasterBytes,
    deflate = deflateRaw,
  }: BundleOptions,
): Promise<Uint8Array<ArrayBuffer>> {
  const { domain } = source
  const bare = await fetchIcon(
    iconUrl(origin, targetOf(domain), { style: 'color', shape: 'none', theme: 'auto' }),
    { fetch },
  )
  const palette = source.palette ?? bare.meta.palette
  const files = bundleFiles(domain, rasters, sizes, svg)
  const entries = await drawFiles({ domain, palette }, files, {
    origin,
    fetch,
    rasterize,
    deflate,
  })
  const root = bundleRoot(domain)
  const date = now.toISOString().slice(0, 10)
  const catalog = await catalogSummary(origin, domain, fetch)
  entries.push(
    await textEntry(
      `${root}/README.md`,
      bundleReadme({ origin, domain, palette, files, date }),
      deflate,
    ),
    await textEntry(
      `${root}/LICENSE.md`,
      bundleLicense({ domain, license: bare.meta.license, catalog }),
      deflate,
    ),
  )
  return zipArchive(entries, zipDate(now))
}

export interface UseDownload {
  readonly busy: boolean
  readonly failed: boolean
  readonly dismiss: () => void
  readonly download: (
    source: VariantSource,
    formats: readonly DownloadFormat[],
    sizes: readonly RasterSize[],
  ) => Promise<void>
  readonly downloadAll: (
    source: BundleSource,
    formats: readonly DownloadFormat[],
    sizes: readonly RasterSize[],
  ) => Promise<void>
  readonly downloadZip: (
    name: string,
    build: () => Promise<Uint8Array<ArrayBuffer>>,
  ) => Promise<void>
}

export function useDownload({
  origin,
  fetch,
}: { origin?: string; fetch?: Fetcher } = {}): UseDownload {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const run = useCallback(async (task: () => Promise<void>) => {
    setBusy(true)
    setFailed(false)
    try {
      await task()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }, [])
  const download = useCallback(
    (source: VariantSource, formats: readonly DownloadFormat[], sizes: readonly RasterSize[]) =>
      run(async () => {
        const made = await exportIcon(source, formats, sizes, { origin, fetch, now: new Date() })
        save(made.blob, made.name)
      }),
    [origin, fetch, run],
  )
  const downloadZip = useCallback(
    (name: string, build: () => Promise<Uint8Array<ArrayBuffer>>) =>
      run(async () => save(new Blob([await build()], { type: 'application/zip' }), `${name}.zip`)),
    [run],
  )
  const downloadAll = useCallback(
    (source: BundleSource, formats: readonly DownloadFormat[], sizes: readonly RasterSize[]) =>
      downloadZip(bundleRoot(source.domain), () =>
        buildBundle(source, {
          origin,
          fetch,
          rasters: formats.filter((format) => format !== 'svg'),
          svg: formats.includes('svg'),
          sizes,
          now: new Date(),
        }),
      ),
    [origin, fetch, downloadZip],
  )
  const dismiss = useCallback(() => setFailed(false), [])
  return { busy, failed, dismiss, download, downloadAll, downloadZip }
}
