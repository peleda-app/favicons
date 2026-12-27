import { bundleLicense } from '../lib/bundle.ts'
import { fillHole } from '../lib/compose-svg.ts'
import { type Fill, fillEnds, fillLine } from '../lib/custom-colors.ts'
import {
  icnsTypes,
  type IconSetInput,
  type Layer,
  type Picture,
  setFiles,
  setRoot,
} from '../lib/icon-set.ts'
import { DEFAULT_ORIGIN, iconUrl, plainColor, targetOf } from '../lib/icon-url.ts'
import { icnsFile, icnsSizes, icoFile, opaquePng } from '../lib/image-files.ts'
import { zipArchive, type ZipEntry } from '../lib/zip.ts'
import {
  catalogSummary,
  compress,
  type Deflate,
  deflateRaw,
  svgImage,
  variantSvg,
} from './download.ts'
import { type Fetcher, fetchIcon } from './probe.ts'

export interface Drawing {
  readonly glyph?: Pick<Layer, 'scale' | 'move'> & { readonly svg: string }
  readonly ground?: Fill
  readonly groundSpan?: number
}

export type Draw = (drawing: Drawing, size: number) => Promise<Uint8Array>

function paintGround(
  context: CanvasRenderingContext2D,
  fill: Fill,
  size: number,
  span: number,
): void {
  const { x1, y1, x2, y2 } = fillLine(fill.angle)
  const at = (value: number) => size * (0.5 + (value - 0.5) * span)
  const paint = context.createLinearGradient(at(x1), at(y1), at(x2), at(y2))
  fillEnds(fill).forEach((color, i) => paint.addColorStop(i, color))
  context.fillStyle = paint
  context.fillRect(0, 0, size, size)
}

export async function drawPng(
  { glyph, ground, groundSpan = 1 }: Drawing,
  size: number,
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No canvas')
  if (ground) paintGround(context, ground, size, groundSpan)
  if (glyph) {
    const drawn = size * glyph.scale
    const image = await svgImage(glyph.svg, Math.ceil(drawn))
    const at = (percent = 0) => (size - drawn) / 2 + (drawn * percent) / 100
    context.drawImage(image, at(glyph.move?.x), at(glyph.move?.y), drawn, drawn)
  }
  if (ground) {
    return opaquePng(context.getImageData(0, 0, size, size).data, size, (data) =>
      compress(data, 'deflate'),
    )
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('No raster')
  return new Uint8Array(await blob.arrayBuffer())
}

export interface IconSetOptions {
  readonly origin?: string
  readonly fetch?: Fetcher
  readonly now: Date
  readonly draw?: Draw
  readonly deflate?: Deflate
}

export async function iconSetEntries(
  input: IconSetInput,
  { origin = DEFAULT_ORIGIN, fetch, draw = drawPng, deflate = deflateRaw }: IconSetOptions,
): Promise<ZipEntry[]> {
  const { domain, set, colors } = input
  const color = await fetchIcon(iconUrl(origin, targetOf(domain), plainColor), { fetch })
  const palette = input.palette ?? color.meta.palette
  const made = new Map<string, Promise<unknown>>()
  const once = <T>(key: string, make: () => Promise<T>): Promise<T> => {
    const known = made.get(key) as Promise<T> | undefined
    const result = known ?? make()
    made.set(key, result)
    return result
  }
  const svgOf = ({ variant, ink, hole }: Layer) =>
    once(JSON.stringify([variant, ink, hole]), async () => {
      const svg = await variantSvg(
        ink
          ? { domain, variant, palette: { light: { mono: ink }, dark: {} } }
          : { domain, variant, palette, colors },
        { origin, fetch },
        'light',
      )
      return hole && palette?.hole ? fillHole(svg, palette.hole, hole, palette.rotate) : svg
    })
  const pngOf = ({ layer, ground, groundSpan }: Picture, size: number) =>
    once(JSON.stringify([layer, ground, size]), async () =>
      draw(
        {
          glyph: layer && { svg: await svgOf(layer), scale: layer.scale, move: layer.move },
          ground,
          groundSpan,
        },
        size,
      ),
    )
  const root = setRoot(input.file ?? domain, set)
  const entries: ZipEntry[] = []
  const add = (path: string, data: Uint8Array) => entries.push({ name: `${root}/${path}`, data })
  const text = async (path: string, value: string) => {
    const data = new TextEncoder().encode(value)
    entries.push({ name: `${root}/${path}`, data, deflated: await deflate(data) })
  }
  for (const file of setFiles({ ...input, palette })) {
    if (file.kind === 'text') await text(file.path, file.text)
    else if (file.kind === 'svg') {
      await text(
        file.path,
        await variantSvg({ domain, variant: file.variant, palette, colors }, { origin, fetch }),
      )
    } else if (file.kind === 'png') add(file.path, await pngOf(file.picture, file.size))
    else if (file.kind === 'ico') {
      const images = []
      for (const size of file.sizes) images.push({ size, png: await pngOf(file.picture, size) })
      add(file.path, icoFile(images))
    } else {
      const images = []
      for (const type of icnsTypes) {
        images.push({ type, png: await pngOf(file.picture, icnsSizes[type]) })
      }
      add(file.path, icnsFile(images))
    }
  }
  if (!input.own) {
    const catalog = await catalogSummary(origin, domain, fetch)
    await text('LICENSE.md', bundleLicense({ domain, license: color.meta.license, catalog }))
  }
  return entries
}

export async function buildIconSet(
  input: IconSetInput,
  options: IconSetOptions,
): Promise<Uint8Array<ArrayBuffer>> {
  const { now } = options
  return zipArchive(await iconSetEntries(input, options), {
    year: now.getUTCFullYear(),
    month: now.getUTCMonth() + 1,
    day: now.getUTCDate(),
  })
}
