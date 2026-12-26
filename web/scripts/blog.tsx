import { mkdir, readdir } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

import { renderToString } from 'preact-render-to-string'

import { BlogIndex, BlogMissing, BlogPost } from '../blog/page.tsx'
import {
  BANNER,
  dates,
  imageSize,
  licenseUrl,
  type Post,
  readingMinutes,
  readableDate,
} from '../blog/posts.ts'
import { type Doc, field, plainMarkdown, render, type Size } from '../docs/markdown.ts'
import { navOf } from '../docs/nav.ts'
import { blogUrl, docsUrl } from '../src/content/studio.ts'
import { bundle, fill, root } from './bundle.ts'
import { assetsOf, deadLinks, jsonLd } from './docs.tsx'

export const blogDir = join(root, '../blog')

const base = new URL(blogUrl).pathname
const home = new URL('/', blogUrl).href
const SITE = 'favicons.page'
const TITLE_LIMIT = 60
const DESCRIPTION_LIMIT = 160

export function pageTitle(title: string): string {
  const full = `${title} · ${SITE}`
  return full.length <= TITLE_LIMIT ? full : title
}

const publisher = {
  '@type': 'Organization',
  name: SITE,
  url: home,
  logo: { '@type': 'ImageObject', url: `${home}color/${SITE}/superellipse/light` },
}

const breadcrumbs = (trail: readonly { name: string; item: string }[]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: trail.map((step, i) => ({ '@type': 'ListItem', position: i + 1, ...step })),
})

const absolute = (path: string) => new URL(path, blogUrl).href

export function postData(post: Post): string {
  const url = `${blogUrl}${post.slug}`
  return jsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BlogPosting',
        headline: post.doc.title,
        description: post.doc.description,
        url,
        mainEntityOfPage: url,
        image: { '@type': 'ImageObject', url: absolute(post.banner), ...BANNER },
        datePublished: post.date,
        dateModified: post.updated,
        articleSection: post.group,
        inLanguage: 'en',
        license: licenseUrl,
        author: { '@type': 'Organization', name: SITE, url: home },
        publisher,
        isPartOf: { '@type': 'Blog', name: `${SITE} blog`, url: blogUrl },
      },
      breadcrumbs([
        { name: SITE, item: home },
        { name: 'Blog', item: blogUrl },
        { name: post.doc.title, item: url },
      ]),
    ],
  })
}

function indexData(doc: Doc, posts: readonly Post[]): string {
  return jsonLd({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Blog',
        name: doc.title,
        description: doc.description,
        url: blogUrl,
        inLanguage: 'en',
        publisher,
        blogPost: posts.map((post) => ({
          '@type': 'BlogPosting',
          headline: post.doc.title,
          url: `${blogUrl}${post.slug}`,
          datePublished: post.date,
        })),
      },
      breadcrumbs([
        { name: SITE, item: home },
        { name: 'Blog', item: blogUrl },
      ]),
    ],
  })
}

const newest = (posts: readonly Post[]) =>
  posts.reduce((last, post) => (post.updated > last ? post.updated : last), '')

export function feed(doc: Doc, posts: readonly Post[]): string {
  const day = (date: string) => new Date(date).toUTCString()
  const items = posts
    .toSorted((a, b) => b.date.localeCompare(a.date))
    .map((post) => {
      const url = `${blogUrl}${post.slug}`
      return `<item><title>${Bun.escapeHTML(post.doc.title)}</title><link>${url}</link><guid>${url}</guid><pubDate>${day(post.date)}</pubDate><category>${Bun.escapeHTML(post.group)}</category><description>${Bun.escapeHTML(post.doc.description)}</description></item>`
    })
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${Bun.escapeHTML(doc.title)}</title><link>${blogUrl}</link><atom:link href="${blogUrl}feed.xml" rel="self" type="application/rss+xml"/><description>${Bun.escapeHTML(doc.description)}</description><language>en</language><lastBuildDate>${day(newest(posts))}</lastBuildDate>${items.join('')}</channel></rss>\n`
}

export function sitemap(posts: readonly Post[]): string {
  const urls = posts.map(
    (post) =>
      `<url><loc>${blogUrl}${post.slug}</loc><lastmod>${post.updated}</lastmod><image:image><image:loc>${absolute(post.banner)}</image:loc></image:image></url>`,
  )
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"><url><loc>${blogUrl}</loc><lastmod>${newest(posts)}</lastmod></url>${urls.join('')}</urlset>\n`
}

export async function buildBlog(
  source: string,
  out: string,
  docs: ReadonlyMap<string, Doc>,
): Promise<{ posts: number; css: number; bytes: number }> {
  const { assets, keep } = assetsOf(base)
  const code = await bundle('blog')
  const css = keep('blog.css', code.css)
  const js = keep('blog.js', code.js)
  const read = (name: string) => Bun.file(join(source, name)).text()

  const readme = await read('README.md')
  const nav = navOf(readme).filter((group) => group.items.length > 0)
  const listed = nav.flatMap((group) => group.items.map((item) => item.page))
  const files = (await readdir(source)).filter((name) => /\.md$/.test(name) && name !== 'README.md')
  const unlisted = files.map((name) => name.slice(0, -3)).filter((name) => !listed.includes(name))
  if (unlisted.length > 0) throw new Error(`README.md does not list ${unlisted.join(', ')}`)

  const posts: Post[] = []
  const plain = new Map<string, string>()
  const pages = new Map<string, Doc>()
  for (const { text: group, items } of nav) {
    for (const { page: slug } of items) {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug === 'index' || slug === '404') {
        throw new Error(`${slug} cannot be the address of an article`)
      }
      const markdown = await read(`${slug}.md`)
      const used = new Map<string, { url: string; size: Size }>()
      for (const [, src] of markdown.matchAll(/!\[[^\]]+\]\((images\/[^)]+)\)/g)) {
        const bytes = await Bun.file(join(source, src!)).bytes()
        used.set(src!, { url: keep(basename(src!), bytes), size: imageSize(src!, bytes) })
      }
      const image = (path: string) => {
        const found = used.get(path)
        if (!found) throw new Error(`${slug}: ${path} is not in images/ or has no description`)
        return found
      }
      const address = {
        page: slug,
        base,
        asset: (path: string) => image(path).url,
        size: (path: string) => image(path).size,
      }
      const doc = render(markdown, address)
      if (doc.title.length > TITLE_LIMIT || doc.description.length > DESCRIPTION_LIMIT) {
        throw new Error(`${slug}: the title or the description is too long for a search result`)
      }
      const picture = async (name: string) =>
        keep(name, await Bun.file(join(source, 'images', name)).bytes())
      posts.push({
        slug,
        group,
        doc,
        ...dates(markdown),
        minutes: readingMinutes(markdown),
        banner: await picture(`${slug}.jpg`),
        thumbnail: await picture(`${slug}.webp`),
        bannerAlt: field(markdown, 'banner'),
      })
      pages.set(slug, doc)
      plain.set(slug, plainMarkdown(markdown, address))
    }
  }
  const index: Doc = {
    title: field(readme, 'title'),
    description: field(readme, 'description'),
    html: '',
    headings: [],
    links: [],
  }
  pages.set('', index)

  const toDocs = [...pages].map(([page, doc]): [string, Doc] => [
    page,
    { ...doc, links: doc.links.filter((link) => link.startsWith(docsUrl)) },
  ])
  const dead = [
    ...deadLinks(pages, base),
    ...toDocs.flatMap(([page, doc]) =>
      doc.links
        .filter((link) => {
          const [path = '', id] = link.slice(docsUrl.length).split('#')
          const target = docs.get(path)
          return !target || (id && !target.headings.some((heading) => heading.id === id))
        })
        .map((link) => `${page}: ${link}`),
    ),
  ]
  if (dead.length > 0) throw new Error(`dead links in the blog:\n${dead.join('\n')}`)

  let bytes = 0
  const write = async (name: string, body: Uint8Array | string) => {
    await mkdir(dirname(join(out, name)), { recursive: true })
    bytes += await Bun.write(join(out, name), body)
  }
  const page = (values: Record<string, string>) => fill('blog/index.html', { css, js, ...values })
  const canonical = (url: string) =>
    `<link rel="canonical" href="${url}"><meta property="og:url" content="${url}">`

  const cover = posts[0]
  if (!cover) throw new Error('the blog has no articles')
  await write(
    'index.html',
    await page({
      title: Bun.escapeHTML(pageTitle(index.title)),
      heading: Bun.escapeHTML(index.title),
      description: Bun.escapeHTML(index.description),
      head: `${canonical(blogUrl)}<meta property="og:type" content="website">${indexData(index, posts)}`,
      image: absolute(cover.banner),
      imageAlt: Bun.escapeHTML(cover.bannerAlt),
      html: renderToString(<BlogIndex base={base} doc={index} posts={posts} />),
    }),
  )
  for (const post of posts) {
    const url = `${blogUrl}${post.slug}`
    const head = [
      canonical(url),
      '<meta property="og:type" content="article">',
      `<meta property="article:published_time" content="${post.date}">`,
      `<meta property="article:modified_time" content="${post.updated}">`,
      `<meta property="article:section" content="${Bun.escapeHTML(post.group)}">`,
      '<meta name="robots" content="max-image-preview:large">',
      `<link rel="alternate" href="${base}${post.slug}.md" type="text/markdown" title="This article as Markdown">`,
      postData(post),
    ]
    await write(
      `${post.slug}.html`,
      await page({
        title: Bun.escapeHTML(pageTitle(post.doc.title)),
        heading: Bun.escapeHTML(post.doc.title),
        description: Bun.escapeHTML(post.doc.description),
        head: head.join(''),
        image: absolute(post.banner),
        imageAlt: Bun.escapeHTML(post.bannerAlt),
        html: renderToString(<BlogPost base={base} post={post} posts={posts} />),
      }),
    )
    await write(`${post.slug}.md`, plain.get(post.slug)!)
  }
  await write(
    '404.html',
    await page({
      title: `Page not found · ${SITE}`,
      heading: 'Page not found',
      description: 'This address has no article.',
      head: '<meta name="robots" content="noindex">',
      image: absolute(cover.banner),
      imageAlt: Bun.escapeHTML(cover.bannerAlt),
      html: renderToString(<BlogMissing base={base} />),
    }),
  )
  const list = posts.map(
    (post) =>
      `- [${post.doc.title}](${blogUrl}${post.slug}.md): ${post.doc.description} (${readableDate(post.updated)})`,
  )
  await write(
    'llms.txt',
    `# ${index.title}\n\n> ${index.description}\n\nLicense: CC BY 4.0, name favicons.page and link to the article.\n\n## Articles\n\n${list.join('\n')}\n`,
  )
  await write('feed.xml', feed(index, posts))
  await write('sitemap.xml', sitemap(posts))
  for (const [name, body] of assets) await write(name, body)
  return { posts: posts.length, css: code.css.length, bytes }
}
