import { describe, expect, test } from 'bun:test'
import { deflateSync, inflateSync } from 'node:zlib'

import { icnsFile, icnsSizes, icoFile, opaquePng } from './image-files.ts'
import { crc32 } from './zip.ts'

const png = (length: number, fill: number) => new Uint8Array(length).fill(fill)
const view = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength)
const text = (data: Uint8Array, at: number) => String.fromCharCode(...data.subarray(at, at + 4))

describe('icoFile', () => {
  test('lists every image with its size, length and place', () => {
    const ico = icoFile([
      { size: 16, png: png(5, 1) },
      { size: 256, png: png(7, 2) },
    ])
    const data = view(ico)
    expect([0, 2, 4].map((at) => data.getUint16(at, true))).toEqual([0, 1, 2])
    expect([ico[6], ico[7], ico[22], ico[23]]).toEqual([16, 16, 0, 0])
    expect(data.getUint16(12, true)).toBe(32)
    expect([data.getUint32(14, true), data.getUint32(18, true)]).toEqual([5, 38])
    expect([data.getUint32(30, true), data.getUint32(34, true)]).toEqual([7, 43])
    expect([...ico.subarray(38)]).toEqual([1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2])
  })

  test('refuses a size the format cannot hold', () => {
    expect(() => icoFile([{ size: 512, png: png(1, 1) }])).toThrow()
  })
})

describe('icnsFile', () => {
  test('holds every entry with a length that counts its header', () => {
    const icns = icnsFile([
      { type: 'ic11', png: png(3, 1) },
      { type: 'ic10', png: png(4, 2) },
    ])
    const data = view(icns)
    expect(text(icns, 0)).toBe('icns')
    expect(data.getUint32(4)).toBe(icns.length)
    expect([text(icns, 8), data.getUint32(12)]).toEqual(['ic11', 11])
    expect([text(icns, 19), data.getUint32(23)]).toEqual(['ic10', 12])
  })

  test('goes up to 1024 px', () => {
    expect(Math.max(...Object.values(icnsSizes))).toBe(1024)
  })
})

describe('opaquePng', () => {
  test('writes RGB rows without an alpha channel', async () => {
    const rgba = Uint8ClampedArray.of(1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255, 10, 11, 12, 255)
    const file = await opaquePng(rgba, 2, async (data) => deflateSync(data))
    const data = view(file)
    expect([...file.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
    expect([data.getUint32(8), text(file, 12)]).toEqual([13, 'IHDR'])
    expect([data.getUint32(16), data.getUint32(20)]).toEqual([2, 2])
    expect([file[24], file[25]]).toEqual([8, 2])
    expect(data.getUint32(29)).toBe(crc32(file.subarray(12, 29)))
    const length = data.getUint32(33)
    expect(text(file, 37)).toBe('IDAT')
    expect([...inflateSync(file.subarray(41, 41 + length))]).toEqual([
      0, 1, 2, 3, 4, 5, 6, 0, 7, 8, 9, 10, 11, 12,
    ])
    expect(text(file, file.length - 8)).toBe('IEND')
  })
})
