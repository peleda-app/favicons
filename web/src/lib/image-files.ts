import { crc32 } from './zip.ts'

export interface SizedPng {
  readonly size: number
  readonly png: Uint8Array
}

export type IcnsType = 'ic07' | 'ic08' | 'ic09' | 'ic10' | 'ic11' | 'ic12' | 'ic13' | 'ic14'

export const icnsSizes: Readonly<Record<IcnsType, number>> = {
  ic11: 32,
  ic12: 64,
  ic07: 128,
  ic13: 256,
  ic08: 256,
  ic14: 512,
  ic09: 512,
  ic10: 1024,
}

function join(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (c) => c.charCodeAt(0))
}

function u32(value: number): Uint8Array {
  const out = new Uint8Array(4)
  new DataView(out.buffer).setUint32(0, value)
  return out
}

export function icoFile(images: readonly SizedPng[]): Uint8Array<ArrayBuffer> {
  const head = new Uint8Array(6 + 16 * images.length)
  const view = new DataView(head.buffer)
  view.setUint16(2, 1, true)
  view.setUint16(4, images.length, true)
  let offset = head.length
  images.forEach(({ size, png }, i) => {
    if (size > 256) throw new Error('An ICO image is at most 256 px')
    const at = 6 + 16 * i
    head[at] = size % 256
    head[at + 1] = size % 256
    view.setUint16(at + 4, 1, true)
    view.setUint16(at + 6, 32, true)
    view.setUint32(at + 8, png.length, true)
    view.setUint32(at + 12, offset, true)
    offset += png.length
  })
  return join([head, ...images.map(({ png }) => png)])
}

export function icnsFile(
  images: readonly { readonly type: IcnsType; readonly png: Uint8Array }[],
): Uint8Array<ArrayBuffer> {
  const body = join(images.flatMap(({ type, png }) => [ascii(type), u32(png.length + 8), png]))
  return join([ascii('icns'), u32(body.length + 8), body])
}

export type Zlib = (data: Uint8Array<ArrayBuffer>) => Promise<Uint8Array>

export async function opaquePng(
  rgba: Uint8ClampedArray,
  size: number,
  zlib: Zlib,
): Promise<Uint8Array<ArrayBuffer>> {
  const row = size * 3 + 1
  const rows = new Uint8Array(row * size)
  for (let i = 0; i < size * size; i++) {
    const to = Math.floor(i / size) * row + 1 + (i % size) * 3
    rows.set(rgba.subarray(i * 4, i * 4 + 3), to)
  }
  const chunk = (type: string, data: Uint8Array) => {
    const body = join([ascii(type), data])
    return join([u32(data.length), body, u32(crc32(body))])
  }
  return join([
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk('IHDR', join([u32(size), u32(size), Uint8Array.of(8, 2, 0, 0, 0)])),
    chunk('IDAT', await zlib(rows)),
    chunk('IEND', new Uint8Array()),
  ])
}
