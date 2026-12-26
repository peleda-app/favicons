import { describe, expect, test } from 'bun:test'
import { deflateRawSync, inflateRawSync } from 'node:zlib'

import { crc32, dosDate, MAX_ZIP_ENTRIES, safeEntryName, zipArchive } from './zip.ts'

const date = { year: 2026, month: 12, day: 5 }
const text = (value: string) => new TextEncoder().encode(value)

interface ZipListing {
  readonly name: string
  readonly method: number
  readonly crc: number
  readonly size: number
  readonly data: Uint8Array
}

function readZip(archive: Uint8Array): ZipListing[] {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength)
  const end = archive.length - 22
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50) throw new Error('No end of directory')
  const count = view.getUint16(end + 10, true)
  let at = view.getUint32(end + 16, true)
  const decoder = new TextDecoder()
  const out: ZipListing[] = []
  for (let i = 0; i < count; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('Bad directory entry')
    const method = view.getUint16(at + 10, true)
    const crc = view.getUint32(at + 16, true)
    const compressed = view.getUint32(at + 20, true)
    const size = view.getUint32(at + 24, true)
    const nameLength = view.getUint16(at + 28, true)
    const extra = view.getUint16(at + 30, true)
    const comment = view.getUint16(at + 32, true)
    const offset = view.getUint32(at + 42, true)
    const name = decoder.decode(archive.subarray(at + 46, at + 46 + nameLength))
    if (view.getUint32(offset, true) !== 0x04034b50) throw new Error('Bad local header')
    const localName = view.getUint16(offset + 26, true)
    const localExtra = view.getUint16(offset + 28, true)
    const dataAt = offset + 30 + localName + localExtra
    out.push({ name, method, crc, size, data: archive.subarray(dataAt, dataAt + compressed) })
    at += 46 + nameLength + extra + comment
  }
  return out
}

describe('crc32', () => {
  test('matches the reference values', () => {
    expect(crc32(new Uint8Array())).toBe(0)
    expect(crc32(text('123456789'))).toBe(0xcbf43926)
    expect(crc32(text('The quick brown fox jumps over the lazy dog'))).toBe(0x414fa339)
  })
})

describe('archive', () => {
  test('stores files with names, sizes and checksums a reader accepts', () => {
    const files = [
      { name: 'a/README.md', data: text('# Hi\n') },
      { name: 'a/svg/ü.svg', data: text('<svg/>') },
      { name: 'a/png/x.png', data: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) },
    ]
    const listing = readZip(zipArchive(files, date))
    expect(listing.map((entry) => entry.name)).toEqual(files.map((f) => f.name))
    listing.forEach((entry, i) => {
      const data = files[i]!.data
      expect(entry.method).toBe(0)
      expect(entry.size).toBe(data.length)
      expect(entry.crc).toBe(crc32(data))
      expect([...entry.data]).toEqual([...data])
    })
  })

  test('deflated entries inflate back to the original', () => {
    const data = text('<svg>'.repeat(200))
    const [entry] = readZip(
      zipArchive([{ name: 'x.svg', data, deflated: deflateRawSync(data) }], date),
    )
    expect(entry?.method).toBe(8)
    expect(entry?.crc).toBe(crc32(data))
    expect(new TextDecoder().decode(inflateRawSync(entry!.data))).toBe('<svg>'.repeat(200))
  })

  test('keeps the stored copy when deflate does not help', () => {
    const data = new Uint8Array([1, 2, 3])
    const [entry] = readZip(
      zipArchive([{ name: 'x.bin', data, deflated: new Uint8Array(10) }], date),
    )
    expect(entry?.method).toBe(0)
  })

  test('the same input gives the same bytes', () => {
    const files = [{ name: 'a.txt', data: text('a') }]
    expect([...zipArchive(files, date)]).toEqual([...zipArchive(files, date)])
  })

  test('names are UTF-8 flagged and dated', () => {
    const archive = zipArchive([{ name: 'ü.txt', data: text('x') }], date)
    const view = new DataView(archive.buffer)
    expect(view.getUint16(6, true) & 0x0800).toBe(0x0800)
    expect(view.getUint16(12, true)).toBe(dosDate(date))
  })

  test('refuses duplicates and too many files', () => {
    const one = { name: 'a.txt', data: text('a') }
    expect(() => zipArchive([one, { ...one, name: './a.txt' }], date)).toThrow()
    const many = Array.from({ length: MAX_ZIP_ENTRIES + 1 }, (_, i) => ({
      name: `${i}.txt`,
      data: text('x'),
    }))
    expect(() => zipArchive(many, date)).toThrow()
  })
})

describe('entry names', () => {
  test('never climb out of the archive or carry control characters', () => {
    expect(safeEntryName('../../etc/passwd')).toBe('etc/passwd')
    expect(safeEntryName('/abs/x.svg')).toBe('abs/x.svg')
    expect(safeEntryName('a\\..\\b.svg')).toBe('a/b.svg')
    expect(safeEntryName('a\u0000b:c?.svg')).toBe('a-b-c-.svg')
    expect(safeEntryName('..')).toBe('file')
    expect(safeEntryName('x'.repeat(500))).toHaveLength(200)
  })

  test('DOS dates clamp to the representable range', () => {
    expect(dosDate({ year: 1970, month: 0, day: 0 })).toBe((0 << 9) | (1 << 5) | 1)
    expect(dosDate({ year: 2026, month: 12, day: 5 })).toBe((46 << 9) | (12 << 5) | 5)
  })
})
