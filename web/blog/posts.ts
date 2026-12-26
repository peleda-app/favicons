import { type Doc, field, optionalField, type Size } from '../docs/markdown.ts'

export interface Post {
  readonly slug: string
  readonly group: string
  readonly doc: Doc
  readonly date: string
  readonly updated: string
  readonly minutes: number
  readonly banner: string
  readonly thumbnail: string
  readonly bannerAlt: string
}

export const licenseUrl = 'https://creativecommons.org/licenses/by/4.0/'
const WORDS_A_MINUTE = 220
export const BANNER: Size = { width: 1200, height: 630 }
export const THUMBNAIL: Size = { width: 480, height: 252 }

export function dates(source: string): Pick<Post, 'date' | 'updated'> {
  const date = field(source, 'date')
  const updated = optionalField(source, 'updated') ?? date
  for (const day of [date, updated]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) {
      throw new Error(`${day} is not a date such as 2026-01-31`)
    }
  }
  return { date, updated }
}

export function readingMinutes(source: string): number {
  return Math.max(1, Math.round(source.split(/\s+/).length / WORDS_A_MINUTE))
}

export function related(post: Post, posts: readonly Post[], count = 3): Post[] {
  const at = posts.indexOf(post)
  const rest = [...posts.slice(at + 1), ...posts.slice(0, at)]
  return rest
    .toSorted((a, b) => Number(b.group === post.group) - Number(a.group === post.group))
    .slice(0, count)
}

export function readableDate(date: string): string {
  return new Date(date).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function imageSize(name: string, bytes: Uint8Array): Size {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (name.endsWith('.png')) return { width: view.getUint32(16), height: view.getUint32(20) }
  if (name.endsWith('.svg')) {
    const tag = /<svg[^>]*>/.exec(new TextDecoder().decode(bytes))?.[0] ?? ''
    const side = (key: string) => Number(new RegExp(` ${key}="([\\d.]+)"`).exec(tag)?.[1])
    const size = { width: side('width'), height: side('height') }
    if (size.width > 0 && size.height > 0) return size
  }
  throw new Error(`${name}: cannot read the size of the picture`)
}
