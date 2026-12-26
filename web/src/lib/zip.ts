export interface ZipEntry {
  readonly name: string
  readonly data: Uint8Array
  readonly deflated?: Uint8Array
}

export interface ZipDate {
  readonly year: number
  readonly month: number
  readonly day: number
}

export const MAX_ZIP_ENTRIES = 512
export const MAX_ZIP_BYTES = 256 * 1024 * 1024

const table = (() => {
  const out = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    out[n] = c >>> 0
  }
  return out
})()

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const byte of bytes) c = (table[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export function dosDate({ year, month, day }: ZipDate): number {
  const y = Math.min(Math.max(year, 1980), 2107) - 1980
  const m = Math.min(Math.max(month, 1), 12)
  const d = Math.min(Math.max(day, 1), 31)
  return (y << 9) | (m << 5) | d
}

function unsafeChar(c: string): boolean {
  const code = c.codePointAt(0) ?? 0
  return code < 0x20 || code === 0x7f || ':*?"<>|'.includes(c)
}

export function safeEntryName(name: string): string {
  const parts = name
    .replace(/\\/g, '/')
    .split('/')
    .map((part) => part.replace(/[\s\S]/gu, (c) => (unsafeChar(c) ? '-' : c)).trim())
    .filter((part) => part !== '' && part !== '.' && part !== '..')
  return parts.join('/').slice(0, 200) || 'file'
}

class Writer {
  private readonly chunks: Uint8Array[] = []
  size = 0

  bytes(data: Uint8Array): void {
    this.chunks.push(data)
    this.size += data.length
  }

  u16(value: number): void {
    this.bytes(new Uint8Array([value & 0xff, (value >>> 8) & 0xff]))
  }

  u32(value: number): void {
    this.bytes(
      new Uint8Array([
        value & 0xff,
        (value >>> 8) & 0xff,
        (value >>> 16) & 0xff,
        (value >>> 24) & 0xff,
      ]),
    )
  }

  done(): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(this.size)
    let at = 0
    for (const chunk of this.chunks) {
      out.set(chunk, at)
      at += chunk.length
    }
    return out
  }
}

const UTF8_FLAG = 0x0800

export function zipArchive(entries: readonly ZipEntry[], date: ZipDate): Uint8Array<ArrayBuffer> {
  if (entries.length > MAX_ZIP_ENTRIES) throw new Error('Too many files for one archive')
  const encoder = new TextEncoder()
  const day = dosDate(date)
  const out = new Writer()
  const central = new Writer()
  const seen = new Set<string>()
  let total = 0
  for (const entry of entries) {
    const name = safeEntryName(entry.name)
    if (seen.has(name)) throw new Error('Duplicate file name in archive')
    seen.add(name)
    const nameBytes = encoder.encode(name)
    const deflate = entry.deflated !== undefined && entry.deflated.length < entry.data.length
    const body = deflate && entry.deflated ? entry.deflated : entry.data
    total += body.length
    if (total > MAX_ZIP_BYTES) throw new Error('Archive too large')
    const crc = crc32(entry.data)
    const offset = out.size
    const method = deflate ? 8 : 0
    out.u32(0x04034b50)
    out.u16(20)
    out.u16(UTF8_FLAG)
    out.u16(method)
    out.u16(0)
    out.u16(day)
    out.u32(crc)
    out.u32(body.length)
    out.u32(entry.data.length)
    out.u16(nameBytes.length)
    out.u16(0)
    out.bytes(nameBytes)
    out.bytes(body)
    central.u32(0x02014b50)
    central.u16(20)
    central.u16(20)
    central.u16(UTF8_FLAG)
    central.u16(method)
    central.u16(0)
    central.u16(day)
    central.u32(crc)
    central.u32(body.length)
    central.u32(entry.data.length)
    central.u16(nameBytes.length)
    central.u16(0)
    central.u16(0)
    central.u16(0)
    central.u16(0)
    central.u32(0)
    central.u32(offset)
    central.bytes(nameBytes)
  }
  const start = out.size
  const directory = central.done()
  out.bytes(directory)
  out.u32(0x06054b50)
  out.u16(0)
  out.u16(0)
  out.u16(seen.size)
  out.u16(seen.size)
  out.u32(directory.length)
  out.u32(start)
  out.u16(0)
  return out.done()
}
