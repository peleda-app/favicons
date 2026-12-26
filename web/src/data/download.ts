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
  rasterVariants,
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

function save(blob: Blob, name: string): void {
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

async function svgToRaster(svg: string, size: number, format: RasterFormat): Promise<Blob> {
  const image = await svgImage(svg, size)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No canvas')
  context.drawImage(image, 0, 0, size, size)
  const type = rasterTypes[format]
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob && blob.type === type ? resolve(blob) : reject(new Error('No raster'))),
      type,
      format === 'webp' ? WEBP_QUALITY : undefined,
    ),
  )
}

export interface RasterDownloadItem {
  readonly name: string
  readonly variant: StudioVariant
  readonly pin?: 'light' | 'dark'
}

export function rasterDownloadPlan(
  domain: string,
  variant: StudioVariant,
  format: RasterFormat,
  size: RasterSize,
): RasterDownloadItem[] {
  return rasterVariants(variant).map((target) => ({
    name: fileName(domain, target, format, size),
    variant: target,
    pin: target.shape === 'none' && target.theme !== 'auto' ? target.theme : undefined,
  }))
}

export type Rasterize = (svg: string, size: number, format: RasterFormat) => Promise<Uint8Array>
export type Deflate = (data: Uint8Array<ArrayBuffer>) => Promise<Uint8Array | undefined>

async function rasterBytes(
  svg: string,
  size: number,
  format: RasterFormat,
): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await (await svgToRaster(svg, size, format)).arrayBuffer())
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

export interface BundleOptions {
  readonly origin?: string
  readonly fetch?: Fetcher
  readonly rasters: readonly RasterFormat[]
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
  source: Omit<VariantSource, 'variant'>,
  {
    origin = DEFAULT_ORIGIN,
    fetch,
    rasters,
    sizes = RASTER_SIZES,
    now,
    rasterize = rasterBytes,
    deflate = deflateRaw,
  }: BundleOptions,
): Promise<Uint8Array<ArrayBuffer>> {
  const { domain, colors } = source
  const bare = await fetchIcon(
    iconUrl(origin, targetOf(domain), { style: 'color', shape: 'none', theme: 'auto' }),
    { fetch },
  )
  const palette = source.palette ?? bare.meta.palette
  const files = bundleFiles(domain, rasters, sizes)
  const encoder = new TextEncoder()
  const svgs = new Map<string, string>()
  const svgFor = async (file: BundleFile): Promise<string> => {
    const key = `${tileKey(file.tile)}:${file.pin ?? ''}`
    const cached = svgs.get(key)
    if (cached !== undefined) return cached
    const svg = await variantSvg(
      { domain, variant: file.tile, palette, colors },
      { origin, fetch },
      file.pin,
    )
    svgs.set(key, svg)
    return svg
  }
  const text = async (name: string, value: string): Promise<ZipEntry> => {
    const data = encoder.encode(value)
    return { name, data, deflated: await deflate(data) }
  }
  const entries: ZipEntry[] = []
  for (const file of files) {
    const svg = await svgFor(file)
    entries.push(
      file.format === 'svg'
        ? await text(file.path, svg)
        : {
            name: file.path,
            data: await rasterize(svg, file.size ?? DEFAULT_RASTER_SIZE, file.format),
          },
    )
  }
  const root = bundleRoot(domain)
  const date = now.toISOString().slice(0, 10)
  const catalog = await catalogSummary(origin, domain, fetch)
  entries.push(
    await text(`${root}/README.md`, bundleReadme({ origin, domain, palette, colors, files, date })),
    await text(
      `${root}/LICENSE.md`,
      bundleLicense({ domain, license: bare.meta.license, catalog }),
    ),
  )
  return zipArchive(entries, {
    year: now.getUTCFullYear(),
    month: now.getUTCMonth() + 1,
    day: now.getUTCDate(),
  })
}

export interface UseDownload {
  readonly busy: boolean
  readonly failed: boolean
  readonly download: (
    source: VariantSource,
    format?: DownloadFormat,
    size?: RasterSize,
  ) => Promise<void>
  readonly downloadAll: (
    source: Omit<VariantSource, 'variant'>,
    rasters: readonly RasterFormat[],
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
    (
      source: VariantSource,
      format: DownloadFormat = 'svg',
      size: RasterSize = DEFAULT_RASTER_SIZE,
    ) =>
      run(async () => {
        if (format === 'svg') {
          const name = fileName(
            source.file ?? source.domain,
            canonicalVariant(source.variant),
            'svg',
          )
          save(
            new Blob([await variantSvg(source, { origin, fetch })], { type: 'image/svg+xml' }),
            name,
          )
          return
        }
        const items = rasterDownloadPlan(source.file ?? source.domain, source.variant, format, size)
        for (const item of items) {
          const svg = await variantSvg(
            { ...source, variant: item.variant },
            { origin, fetch },
            item.pin,
          )
          save(await svgToRaster(svg, size, format), item.name)
        }
      }),
    [origin, fetch, run],
  )
  const downloadZip = useCallback(
    (name: string, build: () => Promise<Uint8Array<ArrayBuffer>>) =>
      run(async () => save(new Blob([await build()], { type: 'application/zip' }), `${name}.zip`)),
    [run],
  )
  const downloadAll = useCallback(
    (source: Omit<VariantSource, 'variant'>, rasters: readonly RasterFormat[]) =>
      downloadZip(bundleRoot(source.domain), () =>
        buildBundle(source, { origin, fetch, rasters, now: new Date() }),
      ),
    [origin, fetch, downloadZip],
  )
  return { busy, failed, download, downloadAll, downloadZip }
}
