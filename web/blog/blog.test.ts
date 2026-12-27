import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { render } from '../docs/markdown.ts'
import { buildBlog, pageTitle } from '../scripts/blog.tsx'
import { dates, imageSize, readableDate, readingMinutes } from './posts.ts'

const article = (title: string, body: string, extra = '') =>
  `---\ntitle: ${title}\ndescription: What ${title} is about\ndate: 2026-12-27\nbanner: A small picture\n${extra}---\n\n# ${title}\n\n${body}\n`

const files: Record<string, string> = {
  'README.md':
    '---\ntitle: Favicon blog\ndescription: All about icons\n---\n\n# Blog\n\n## Basics\n\n- [Sizes](sizes.md)\n- [Formats](formats.md)\n\n## Security\n\n- [Hash & salt](hash.md)\n\n## License\n\nMIT\n',
  'sizes.md': article(
    'Sizes',
    '## Which\n\n![A chart](images/sizes-chart.svg)\n\n[Formats](./formats.md#ico) [Docs](https://favicons.page/docs/guide/start#one)\n\n## Why\n\nText',
    'updated: 2027-01-05\n',
  ),
  'formats.md': article('Formats', '## ICO\n\nText'),
  'hash.md': article('Hash & salt', 'Text'),
  'images/sizes-chart.svg':
    '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="300" viewBox="0 0 720 300"/>',
  ...Object.fromEntries(
    ['sizes', 'formats', 'hash'].flatMap((slug) => [
      [`images/${slug}.jpg`, `jpg ${slug}`],
      [`images/${slug}.webp`, `webp ${slug}`],
    ]),
  ),
}

const docs = new Map([
  [
    'guide/start',
    render('---\ntitle: Start\ndescription: Start\n---\n\n## One\n', {
      page: 'guide/start',
      base: '/docs/',
      asset: (path) => path,
    }),
  ],
])

let folder: string
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'blog-'))
})
afterAll(() => rm(folder, { recursive: true }))

async function build(changes: Record<string, string | null> = {}) {
  const source = await mkdtemp(join(folder, 'in-'))
  for (const [name, body] of Object.entries({ ...files, ...changes })) {
    if (body !== null) await Bun.write(join(source, name), body)
  }
  const out = await mkdtemp(join(folder, 'out-'))
  await buildBlog(source, out, docs)
  return out
}

describe('the built blog', () => {
  let out: string
  const read = (name: string) => Bun.file(join(out, name)).text()
  beforeAll(async () => {
    out = await build()
  })

  test('has every page and no file of the source that is not used', async () => {
    const names = (await readdir(out)).toSorted()
    expect(names).toEqual(
      [
        '404.html',
        'assets',
        'feed.xml',
        'index.html',
        'llms.txt',
        'sitemap.xml',
        ...['formats', 'hash', 'sizes'].flatMap((slug) => [`${slug}.html`, `${slug}.md`]),
      ].toSorted(),
    )
  })

  test('an article tells search engines what it is', async () => {
    const html = await read('sizes.html')
    expect(html).toContain('<title>Sizes · favicons.page</title>')
    expect(html).toContain('<link rel="canonical" href="https://favicons.page/blog/sizes">')
    expect(html).toContain('<meta property="article:modified_time" content="2027-01-05">')
    expect(html.match(/<h1/g)).toHaveLength(1)
    expect(html).toContain('rel="license"')
    const image = /property="og:image" content="([^"]+)"/.exec(html)?.[1]
    expect(image).toMatch(/^https:\/\/favicons\.page\/blog\/assets\/sizes\.[0-9a-f]{10}\.jpg$/)
    const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)![1]!)
    expect(data['@graph'][0]).toMatchObject({
      '@type': 'BlogPosting',
      headline: 'Sizes',
      datePublished: '2026-12-27',
      dateModified: '2027-01-05',
      articleSection: 'Basics',
      license: 'https://creativecommons.org/licenses/by/4.0/',
      image: { url: image, width: 1200, height: 630 },
    })
    expect(data['@graph'][1].itemListElement).toHaveLength(3)
  })

  test('every page has the way back to the Studio', async () => {
    for (const name of ['index.html', 'sizes.html', '404.html'])
      expect((await read(name)).match(/<a data-slot="studio-return" href="\/"/g)).toHaveLength(1)
  })

  test('only an article ends with the note about support', async () => {
    const html = await read('sizes.html')
    const note = /<aside data-slot="support-note".*?<\/aside>/s.exec(html)![0]
    expect(note).toContain(
      'href="https://stats.favicons.page/favicons/go/sponsor?utm_source=favicons-docs&amp;',
    )
    expect(html.indexOf(note)).toBeGreaterThan(html.indexOf('</article>'))
    expect(html.indexOf(note)).toBeLessThan(html.indexOf('id="related"'))
    for (const name of ['index.html', '404.html'])
      expect(await read(name)).not.toContain('support-note')
  })

  test('pictures keep their place while they load', async () => {
    const html = await read('sizes.html')
    expect(html).toMatch(
      /<img loading="lazy" width="720" height="300" src="\/blog\/assets\/sizes-chart\.[0-9a-f]{10}\.svg" alt="A chart"/,
    )
    expect(html).toContain('width="1200" height="630" alt="A small picture"')
  })

  test('the list, the feed, the sitemap and llms.txt name every article', async () => {
    for (const name of ['index.html', 'feed.xml', 'sitemap.xml', 'llms.txt']) {
      const text = await read(name)
      for (const slug of ['sizes', 'formats', 'hash']) expect(text).toContain(`/blog/${slug}`)
      expect(text).not.toContain('Hash & salt<')
    }
    expect(await read('sitemap.xml')).toContain(
      '<loc>https://favicons.page/blog/sizes</loc><lastmod>2027-01-05</lastmod>',
    )
    expect(await read('feed.xml')).toContain('<pubDate>Sun, 27 Dec 2026 00:00:00 GMT</pubDate>')
  })

  test('the missing page stays out of search results', async () => {
    expect(await read('404.html')).toContain('content="noindex"')
    expect(await read('index.html')).not.toContain('noindex')
  })
})

describe('a mistake stops the build', () => {
  test.each<[string, Record<string, string | null>, string]>([
    ['an unlisted article', { 'extra.md': article('Extra', 'Text') }, 'extra'],
    ['a dead link', { 'hash.md': article('Hash', '[x](./gone.md)') }, '/blog/gone'],
    ['a dead heading', { 'hash.md': article('Hash', '[x](./sizes.md#gone)') }, '#gone'],
    [
      'a dead link to the documentation',
      { 'hash.md': article('Hash', '[x](https://favicons.page/docs/gone)') },
      'docs/gone',
    ],
    ['a missing banner', { 'images/hash.jpg': null }, 'hash.jpg'],
    ['a long title', { 'hash.md': article('x'.repeat(61), 'Text') }, 'too long'],
    ['a picture without a description', { 'hash.md': article('H', '![](images/a.svg)') }, 'a.svg'],
  ])('%s', async (_, changes, message) => {
    await expect(build(changes)).rejects.toThrow(message)
  })
})

test('a long title goes without the name of the site', () => {
  expect(pageTitle('Favicon sizes')).toBe('Favicon sizes · favicons.page')
  expect(pageTitle('x'.repeat(50))).toBe('x'.repeat(50))
})

test('dates, reading time and picture sizes', () => {
  expect(dates('---\ndate: 2026-12-27\n---\n')).toEqual({
    date: '2026-12-27',
    updated: '2026-12-27',
  })
  expect(() => dates('---\ndate: 27.12.2026\n---\n')).toThrow('27.12.2026')
  expect(readableDate('2026-12-27')).toBe('27 December 2026')
  expect(readingMinutes('word '.repeat(1100))).toBe(5)
  expect(readingMinutes('word')).toBe(1)
  expect(() => imageSize('a.svg', new TextEncoder().encode('<svg viewBox="0 0 1 1"/>'))).toThrow(
    'a.svg',
  )
})
