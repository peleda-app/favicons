import { mkdir, rm } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'

import { brotli, bundle, digest, fill, kb, root } from './bundle.ts'

const out = `${root}dist`

await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })
const { js, css } = await bundle('src')

const html = Buffer.from(
  await fill('index.html', {
    css,
    js,
  }),
)
const small = brotli(html)
const gzip = gzipSync(html, { level: 9 })
await Bun.write(`${out}/index.html.br`, small)
await Bun.write(`${out}/index.html.gz`, gzip)
await Bun.write(`${out}/script.sha256`, digest(js, 'base64'))

console.log(
  `studio: ${kb(html.length)} html (js ${kb(js.length)}, css ${kb(css.length)}), ${kb(gzip.length)} gzip, ${kb(small.length)} brotli`,
)

const LIMIT = 128 * 1024
if (small.length > LIMIT) throw new Error(`the page is over ${kb(LIMIT)} of brotli`)
