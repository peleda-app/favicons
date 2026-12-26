import { existsSync, watch } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import { $ } from 'bun'

import { siteOrigin } from '../site/content.ts'
import { STATS_URL } from '../site/counts.ts'
import { PROJECTS_URL } from '../site/projects.ts'
import { root } from './bundle.ts'

const site = process.argv.includes('--site')
const api = (process.env.FAVICONS_API ?? 'https://favicons.page').replace(/\/+$/, '')
const stats = process.env.FAVICONS_STATS
const projects = process.env.FAVICONS_PROJECTS
const script = `${root}scripts/${site ? 'site.tsx' : 'build.ts'}`
const dist = site ? `${root}dist-site` : `${root}dist`

let building = Promise.resolve()
let timer: Timer | undefined

function build() {
  building = building.then(async () => void (await $`bun ${script}`.cwd(root).nothrow()))
}

function changed() {
  clearTimeout(timer)
  timer = setTimeout(build, 100)
}

async function page(origin: string) {
  await building
  if (site) {
    const html = await Bun.file(`${dist}/index.html`).text()
    const local = process.env.FAVICONS_API ? html.replaceAll(siteOrigin, origin) : html
    const counted = stats ? local.replaceAll(STATS_URL, stats) : local
    return projects ? counted.replaceAll(PROJECTS_URL, `${origin}/projects/projects.json`) : counted
  }
  return gunzipSync(await Bun.file(`${dist}/index.html.gz`).bytes())
}

async function builtFile(folder: string, path: string) {
  for (const name of path === '' ? ['index.html'] : [path, `${path}.html`]) {
    const file = Bun.file(`${dist}/${folder}/${name}`)
    if (await file.exists()) return new Response(file, { headers: { 'cache-control': 'no-store' } })
  }
}

build()
await building
const watched = site ? ['src', 'site', 'docs', 'blog', '../docs', '../blog'] : ['src', 'index.html']
for (const path of watched) {
  if (existsSync(`${root}${path}`)) watch(`${root}${path}`, { recursive: true }, changed)
}

const server = Bun.serve({
  hostname: '127.0.0.1',
  port: Number(process.env.PORT ?? 5184),
  async fetch(request) {
    const { origin, pathname, search } = new URL(request.url)
    if (pathname === '/') {
      return new Response(await page(origin), { headers: { 'content-type': 'text/html' } })
    }
    if (projects && pathname.startsWith('/projects/')) {
      return new Response(Bun.file(`${projects}${pathname.slice('/projects'.length)}`))
    }
    const [, folder, path] = /^\/(docs|blog)\/(.*)$/.exec(pathname) ?? []
    if (site && folder) {
      await building
      const file = await builtFile(folder, path ?? '')
      return file ?? new Response(Bun.file(`${dist}/${folder}/404.html`), { status: 404 })
    }
    const answer = await fetch(`${api}${pathname}${search}`, {
      method: request.method,
      headers: request.method === 'POST' ? { origin: new URL(api).origin } : {},
      body: request.method === 'POST' ? await request.arrayBuffer() : undefined,
    })
    const headers = new Headers(answer.headers)
    headers.delete('content-encoding')
    headers.delete('content-length')
    headers.set('cache-control', 'no-store')
    return new Response(answer.body, { status: answer.status, headers })
  },
})

console.log(`${site ? 'site' : 'studio'}: ${server.url} with the API of ${api}`)
