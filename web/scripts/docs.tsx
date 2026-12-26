import { mkdir, readdir } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'

import { renderToString } from 'preact-render-to-string'

import { type Doc, plainMarkdown, render } from '../docs/markdown.ts'
import { docsDir, readNav } from '../docs/nav.ts'
import { DocsPage } from '../docs/page.tsx'
import { docsUrl } from '../src/content/studio.ts'
import { bundle, digest, fill } from './bundle.ts'

const base = new URL(docsUrl).pathname
const TITLE = 'favicons.page docs'
const DESCRIPTION = 'The HTTP API, the JavaScript client, self-hosting and the security model'

const missing: Doc = {
  title: 'Page not found',
  description: 'This address has no page. The menu lists all of them.',
  html: '',
  headings: [],
  links: [],
}

export function deadLinks(docs: ReadonlyMap<string, Doc>, base: string): string[] {
  const dead: string[] = []
  for (const [page, doc] of docs) {
    for (const link of doc.links) {
      if (/^[a-z]+:/.test(link)) continue
      const [path = '', id] = link.split('#')
      const target = docs.get(path === '' ? page : path.slice(base.length))
      if (!target || (id && !target.headings.some((heading) => heading.id === id))) {
        dead.push(`${page || 'README'}: ${link}`)
      }
    }
  }
  return dead
}

export type Keep = (name: string, body: Uint8Array | string) => string

export function assetsOf(base: string): { assets: Map<string, Uint8Array | string>; keep: Keep } {
  const assets = new Map<string, Uint8Array | string>()
  const keep: Keep = (name, body) => {
    const file = `assets/${basename(name, extname(name))}.${digest(body, 'hex').slice(0, 10)}${extname(name)}`
    assets.set(file, body)
    return `${base}${file}`
  }
  return { assets, keep }
}

export const jsonLd = (value: unknown) =>
  `<script type="application/ld+json">${JSON.stringify(value).replaceAll('<', '\\u003c')}</script>`

function structuredData(page: string, doc: Doc): string {
  const url = `${docsUrl}${page}`
  const trail = [
    { name: 'favicons.page', item: new URL('/', docsUrl).href },
    { name: 'Docs', item: docsUrl },
    ...(page ? [{ name: doc.title, item: url }] : []),
  ]
  return jsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'TechArticle', headline: doc.title, description: doc.description, url },
      {
        '@type': 'BreadcrumbList',
        itemListElement: trail.map((step, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          ...step,
        })),
      },
    ],
  })
}

export interface BuiltDocs {
  readonly docs: ReadonlyMap<string, Doc>
  readonly css: number
  readonly js: number
}

export async function buildDocs(out: string): Promise<BuiltDocs> {
  const nav = readNav()
  const { assets, keep } = assetsOf(base)
  const code = await bundle('docs')
  const css = keep('docs.css', code.css)
  const js = keep('docs.js', code.js)

  const images = new Map<string, string>()
  for (const name of await readdir(join(docsDir, 'brand'))) {
    if (/\.(?:png|svg)$/.test(name)) {
      images.set(`brand/${name}`, join(docsDir, 'brand', name))
    }
  }
  const pages = ['', ...nav.flatMap((group) => group.items.map((item) => item.page))]
  const docs = new Map<string, Doc>()
  const plain = new Map<string, string>()
  for (const page of pages) {
    const file = page || 'README'
    const source = await Bun.file(join(docsDir, `${file}.md`)).text()
    const used = new Map<string, string>()
    for (const [, src] of source.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
      const path = join(dirname(file), src!)
      const image = images.get(path)
      if (!image) throw new Error(`${file}: no image ${src}`)
      used.set(path, keep(basename(path), await Bun.file(image).bytes()))
    }
    const address = { page: file, base, asset: (path: string) => used.get(path)! }
    plain.set(page, plainMarkdown(source, address))
    docs.set(page, render(source, address))
  }
  const dead = deadLinks(docs, base)
  if (dead.length > 0) throw new Error(`dead links in the documentation:\n${dead.join('\n')}`)

  const write = async (name: string, body: Uint8Array | string) => {
    await mkdir(dirname(join(out, name)), { recursive: true })
    await Bun.write(join(out, name), body)
  }
  const html = (page: string, doc: Doc, canonical: string, data: string, markdown: string) =>
    fill('docs/index.html', {
      title: Bun.escapeHTML(page === '' ? TITLE : `${doc.title} · ${TITLE}`),
      description: Bun.escapeHTML(doc.description),
      canonical,
      data,
      markdown,
      css,
      js,
      html: renderToString(<DocsPage page={page} base={base} nav={nav} doc={doc} />),
    })
  for (const [page, doc] of docs) {
    const canonical = `<link rel="canonical" href="${docsUrl}${page}"><meta property="og:url" content="${docsUrl}${page}">`
    const alternate = `<link rel="alternate" href="${base}${page || 'index'}.md" type="text/markdown" title="This page as Markdown">`
    await write(
      `${page || 'index'}.html`,
      await html(page, doc, canonical, structuredData(page, doc), alternate),
    )
    await write(`${page || 'index'}.md`, plain.get(page)!)
  }
  await write('404.html', await html('404', missing, '', '', ''))
  for (const [name, body] of assets) await write(name, body)

  const list = [...docs].map(
    ([page, doc]) => `- [${doc.title}](${docsUrl}${page || 'index'}.md): ${doc.description}`,
  )
  await write('llms.txt', `# ${TITLE}\n\n> ${DESCRIPTION}\n\n## Pages\n\n${list.join('\n')}\n`)
  const urls = pages.map((page) => `<url><loc>${docsUrl}${page}</loc></url>`)
  await write(
    'sitemap.xml',
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>\n`,
  )
  return { docs, css: code.css.length, js: code.js.length }
}
