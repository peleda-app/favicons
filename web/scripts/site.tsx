import { existsSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

import { renderToString } from 'preact-render-to-string'

import { SitePage } from '../site/page.tsx'
import { blogDir, buildBlog } from './blog.tsx'
import { brotli, bundle, fill, kb, root } from './bundle.ts'
import { buildDocs } from './docs.tsx'

const out = `${root}dist-site`

await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })
const { js, css } = await bundle('site')
const html = await fill('site/index.html', { css, js, html: renderToString(<SitePage />) })
await Bun.write(`${out}/index.html`, html)

const size = brotli(html).length
console.log(
  `site: ${kb(html.length)} html (js ${kb(js.length)}, css ${kb(css.length)}), ${kb(size)} brotli`,
)

const LIMIT = 128 * 1024
if (size > LIMIT) throw new Error(`the page is over ${kb(LIMIT)} of brotli`)

const docs = await buildDocs(`${out}/docs`)
console.log(`docs: ${docs.docs.size} pages, css ${kb(docs.css)}, js ${kb(docs.js)}`)

if (existsSync(join(blogDir, 'README.md'))) {
  const blog = await buildBlog(blogDir, `${out}/blog`, docs.docs)
  console.log(`blog: ${blog.posts} articles, css ${kb(blog.css)}, ${kb(blog.bytes)} in all`)
} else {
  console.log('blog: none, check out the blog branch into blog/ to build it')
}
