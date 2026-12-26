import { posix } from 'node:path'

import { docsUrl, repoUrl } from '../src/content/studio.ts'
import { highlight } from './highlight.ts'

const frontmatter = /^---\n([\s\S]*?)\n---\n+/
const alert = /<blockquote>\n<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\n?/g

export interface Heading {
  readonly id: string
  readonly text: string
  readonly level: number
}

export interface Doc {
  readonly title: string
  readonly description: string
  readonly html: string
  readonly headings: readonly Heading[]
  readonly links: readonly string[]
}

export interface Size {
  readonly width: number
  readonly height: number
}

export interface Address {
  readonly page: string
  readonly base: string
  readonly asset: (path: string) => string
  readonly size?: (path: string) => Size | undefined
}

export function optionalField(source: string, name: string): string | undefined {
  const block = frontmatter.exec(source)?.[1] ?? ''
  const value = new RegExp(`^${name}: (.+)$`, 'm').exec(block)?.[1]?.trim()
  return value?.replace(/^"(.*)"$/, '$1')
}

export function field(source: string, name: string): string {
  const value = optionalField(source, name)
  if (!value) throw new Error(`the frontmatter has no ${name}`)
  return value
}

export function repoLink(href: string): string {
  return href.startsWith('../../') ? `${repoUrl}/blob/main/${href.slice(6)}` : href
}

export function plainMarkdown(source: string, { page, asset }: Address): string {
  return source
    .replace(frontmatter, '')
    .replace(
      /(!\[[^\]]*\])\(([^)]+)\)/g,
      (_, label: string, src: string) =>
        `${label}(${new URL(asset(posix.join(posix.dirname(page), src)), docsUrl)})`,
    )
    .replace(/\]\((\.\.\/\.\.\/[^)]+)\)/g, (_, href: string) => `](${repoLink(href)})`)
}

export function resolveLink(href: string, { page, base }: Address): string {
  if (/^(?:https?:|mailto:)/.test(href)) return href
  if (href.startsWith('#')) return href
  if (href.startsWith('../../')) return repoLink(href)
  const [path = '', hash] = href.split('#')
  if (!path.endsWith('.md'))
    throw new Error(`${page}: ${href} is neither a page nor a file of the repository`)
  const target = posix.join(posix.dirname(page), path).replace(/\.md$/, '')
  const clean = target === 'README' ? '' : target
  return `${base}${clean}${hash ? `#${hash}` : ''}`
}

const text = (html: string) => html.replace(/<[^>]*>/g, '')

export function render(source: string, address: Address): Doc {
  const headings: Heading[] = []
  const links: string[] = []
  const title = field(source, 'title')
  const description = field(source, 'description')
  const html = Bun.markdown
    .html(source.replace(frontmatter, ''), {
      headings: { ids: true },
      noHtmlBlocks: true,
      noHtmlSpans: true,
    })
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>\n?/, '')
    .replace(
      /<pre><code(?: class="language-(\w+)")?>([\s\S]*?)\n?<\/code><\/pre>/g,
      (_, language: string | undefined, code: string) =>
        `<div class="code"><pre tabindex="0"><code>${highlight(unescape(code), language ?? '')}</code></pre></div>`,
    )
    .replace(
      /<h([23]) id="([^"]*)">([\s\S]*?)<\/h\1>/g,
      (_, level: string, id: string, body: string) => {
        headings.push({ id, level: Number(level), text: text(body) })
        return `<h${level} id="${id}"><a href="#${id}">${body}</a></h${level}>`
      },
    )
    .replace(/<a href="([^"]*)"/g, (_, href: string) => {
      const target = Bun.escapeHTML(resolveLink(unescape(href), address))
      links.push(target)
      return `<a href="${target}"`
    })
    .replace(/<img src="([^"]*)"/g, (_, src: string) => {
      const path = posix.join(posix.dirname(address.page), src)
      const size = address.size?.(path)
      const box = size ? ` width="${size.width}" height="${size.height}"` : ''
      return `<img loading="lazy"${box} src="${address.asset(path)}"`
    })
    .replace(
      /<table>([\s\S]*?)<\/table>/g,
      '<div class="wide" role="region" aria-label="Table" tabindex="0"><table>$1</table></div>',
    )
    .replace(alert, (_, kind: string) => {
      const name = kind[0] + kind.slice(1).toLowerCase()
      return `<blockquote class="note" data-kind="${kind.toLowerCase()}">\n<p><strong>${name}.</strong> `
    })
  return { title, description, html: html.trim(), headings, links }
}

function unescape(html: string): string {
  return html
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(?:39|x27);/g, "'")
    .replace(/&amp;/g, '&')
}
