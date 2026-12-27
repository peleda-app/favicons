import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { act } from 'preact/test-utils'
import { createRoot, type Root } from 'react-dom/client'

import { Studio } from '../app.tsx'
import { defaultProject, writeProject } from '../lib/create.ts'
import { installWindow } from '../test-window.ts'
import {
  type AgentApi,
  applyEdit,
  createAgentApi,
  type EditOptions,
  type OpenOptions,
} from './agent-api.ts'
import { newSession } from './mode.ts'
import { ONBOARDING_KEY } from './onboarding.ts'

const ORIGIN = 'http://192.168.1.5:8080'
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M0 0h8v8z"/></svg>'
const headers = {
  'content-type': 'image/svg+xml',
  'x-icon-light-plate': '#ffffff',
  'x-icon-light-mono': '#111111',
  'x-icon-light-mono-plate': '#eeeeee',
  'x-icon-dark-plate': '#111111',
  'x-icon-dark-mono': '#ffffff',
  'x-icon-dark-mono-plate': '#222222',
}

const view = installWindow(`${ORIGIN}/`)
let root: Root
let enabled: boolean
let answer: (() => Promise<Response>) | null

const fetcher = async (input: string, init?: RequestInit) => {
  const { pathname } = new URL(input)
  if (pathname === '/create') {
    if (answer && init?.method !== 'POST') return answer()
    return init?.method === 'POST'
      ? Response.json({ color: SVG, mono: SVG, vector: 'original', headers })
      : Response.json({ enabled, max_bytes: 1048576 })
  }
  if (pathname === '/catalogs.json')
    return Response.json([{ id: 'lucide', name: 'Lucide', license: 'ISC', count: 2 }])
  if (pathname === '/catalogs/lucide.json')
    return Response.json({
      items: [
        { slug: 'cat', name: 'Cat' },
        { slug: 'leaf', name: 'Leaf', tags: ['plant'] },
      ],
    })
  if (pathname.includes('missing')) return new Response('', { status: 404 })
  return new Response(SVG, { headers })
}

const api = (): AgentApi => {
  const found = window.favicons
  if (!found) throw new Error('no window.favicons')
  return found
}

async function run<T>(task: (favicons: AgentApi) => Promise<T>): Promise<T> {
  try {
    return await task(api())
  } finally {
    for (let i = 0; i < 6; i++) await act(async () => void (await Bun.sleep(2)))
  }
}

async function start(hash = '') {
  view.location.hash = hash
  await act(async () => root.render(<Studio origin={ORIGIN} fetch={fetcher} />))
  await act(async () => void (await Bun.sleep(5)))
}

async function artboard(): Promise<string> {
  for (let left = 100; left > 0; left--) {
    const image = document.querySelector<HTMLImageElement>('[data-slot="artboard"] img')
    if (image) return decodeURIComponent(image.src)
    await act(async () => void (await Bun.sleep(10)))
  }
  throw new Error('no picture')
}

beforeEach(() => {
  enabled = true
  answer = null
  localStorage.clear()
  localStorage.setItem(ONBOARDING_KEY, 'done')
  document.body.innerHTML = '<div id="app"></div>'
  root = createRoot(document.getElementById('app')!)
})

afterEach(async () => {
  await act(async () => root.unmount())
  expect(window.favicons).toBeUndefined()
})

describe('icons of websites', () => {
  test('opens one, and the page shows it', async () => {
    await start()
    const state = await run((f) =>
      f.open({ icon: 'https://GitHub.com/', style: 'mono', shape: 'circle', theme: 'dark' }),
    )
    expect(state).toMatchObject({
      mode: 'site',
      address: `${ORIGIN}/#/mono/github.com/circle/dark`,
      icon: 'github.com',
      url: `${ORIGIN}/mono/github.com/circle/dark`,
      generated: null,
      palette: { light: { mono: '#111111' } },
    })
    expect(document.querySelector('[data-action="link"]')?.getAttribute('title')).toBe(
      `${ORIGIN}/mono/github.com/circle/dark`,
    )
    expect(await run((f) => f.open({ shape: 'square' }))).toMatchObject({
      icon: 'github.com',
      style: 'mono',
      theme: 'dark',
    })
  })

  test('gives the code of every target', async () => {
    await start('#/color/github.com/rounded')
    const [html] = await run((f) => f.code('html'))
    expect(html?.code).toContain(`src="${ORIGIN}/color/github.com/rounded"`)
    const [css] = await run((f) => f.code('css', { source: 'offline' }))
    expect(css?.code).toContain('data:image/svg+xml')
    expect((await run((f) => f.code('react'))).map(({ code }) => code).join()).toContain(
      'favicons.page/react',
    )
    await expect(run((f) => f.code('angular'))).rejects.toThrow('target: expected html, css')
  })

  test('gives the picture as text', async () => {
    await start('#/mono/github.com')
    const picture = await run((f) => f.picture({ theme: 'dark' }))
    expect(picture).toMatchObject({ type: 'image/svg+xml' })
    expect('text' in picture && picture.text).toContain('#ffffff')
    await expect(run((f) => f.picture({ format: 'gif' }))).rejects.toThrow('format: expected svg')
    await expect(run((f) => f.picture({ size: 9999 }))).rejects.toThrow('size: expected 16 to 1024')
  })

  test('refuses what does not exist, and leaves the page alone', async () => {
    await start('#/color/github.com/rounded')
    for (const [options, message] of [
      [{ icon: 'not a domain' }, 'icon: expected'],
      [{ icon: 'lucide/missing' }, 'Could not load lucide/missing: 404'],
      [{ shape: 'star' }, 'shape: expected'],
      [{ theme: 'blue' }, 'theme: expected'],
      [{ color: 'red' }, 'Unknown option color'],
    ] as const) {
      await expect(run((f) => f.open(options as OpenOptions))).rejects.toThrow(message)
    }
    expect(view.location.hash).toBe('#/color/github.com/rounded')
  })

  test('a wrong option is never ignored', async () => {
    await start('#/color/github.com')
    for (const [task, message] of [
      [(f) => f.picture({ width: 512 } as object), 'Unknown option width'],
      [(f) => f.code('html', { sauce: 'offline' } as object), 'Unknown option sauce'],
      [(f) => f.code('react', { source: 'offline' }), 'source: expected hosted'],
      [(f) => f.code('html', { mode: 'mask' }), 'mode: only for css'],
      [(f) => f.open({ shape: 'none', theme: 'dark' }), 'theme: expected auto'],
      [(f) => f.download('gif'), 'expected website'],
    ] as [(f: AgentApi) => Promise<unknown>, string][]) {
      await expect(run(task)).rejects.toThrow(message)
    }
  })

  test('finds symbols', async () => {
    await start()
    expect(await run((f) => f.search('lucide', 'plant'))).toEqual([
      { icon: 'lucide/leaf', name: 'Leaf' },
    ])
    expect(await run((f) => f.search())).toMatchObject([{ id: 'lucide', license: 'ISC' }])
  })
})

describe('the editor', () => {
  test('makes an icon from nothing and changes it step by step', async () => {
    await start()
    const made = await run((f) =>
      f.edit({ icon: 'lucide/leaf', name: 'Fern', light: '#FFFFFF, #14532D', shape: 'circle' }),
    )
    expect(made).toMatchObject({
      mode: 'create',
      icon: 'lucide/leaf',
      name: 'Fern',
      light: 'ffffff,14532d',
      dark: null,
      size: null,
    })
    expect(await artboard()).toContain('#14532d')
    const turned = await run((f) => f.edit({ rotate: 30, size: 80, move: [5, -5] }))
    expect(turned).toMatchObject({ name: 'Fern', rotate: 30, size: 80, move: [5, -5] })
    expect(await artboard()).toContain('rotate(30)')
    expect(await run((f) => f.edit({ rotate: 0, size: null, plate: false }))).toMatchObject({
      rotate: 0,
      size: null,
      plate: false,
    })
    expect(await run((f) => f.state())).toMatchObject({ plate: false, move: [5, -5] })
  })

  test('the address opens the same icon', async () => {
    await start()
    const { address } = await run((f) => f.edit({ icon: 'lucide/cat', rotate: -45 }))
    await act(async () => root.unmount())
    root = createRoot(document.getElementById('app')!)
    await start(new URL(address ?? '').hash)
    expect(await run((f) => f.state())).toMatchObject({ icon: 'lucide/cat', rotate: -45 })
  })

  test('takes the icon of the website on the page', async () => {
    await start('#/mono/github.com/circle')
    expect(await run((f) => f.edit({ size: 80 }))).toMatchObject({
      icon: 'github.com',
      style: 'mono',
      shape: 'circle',
      light: '111111,eeeeee',
      size: 80,
    })
    expect(await run((f) => f.open())).toMatchObject({ mode: 'site', shape: 'circle' })
  })

  test('uploads a logo and edits it', async () => {
    await start()
    const state = await run((f) => f.upload(SVG, 'logo.svg'))
    expect(state).toMatchObject({ mode: 'create', icon: null, upload: 'logo.svg', style: 'color' })
    expect(await run((f) => f.edit({ size: 90, style: 'mono' }))).toMatchObject({
      upload: 'logo.svg',
      size: 90,
      style: 'mono',
    })
    expect(state).toMatchObject({ address: null })
    await run((f) => f.upload(`data:image/svg+xml,${encodeURIComponent(SVG)}`))
    await expect(run((f) => f.upload('data:image/png;base64,***'))).rejects.toThrow('is broken')
    await expect(run((f) => f.upload(42))).rejects.toThrow('upload: expected')
  })

  test('waits for a slow server instead of taking another icon', async () => {
    answer = async () => {
      await Bun.sleep(150)
      return Response.json({ enabled: true, max_bytes: 1048576 })
    }
    await start('#/create/lucide/cat?name=Fern&shape=circle&rotate=20')
    expect(await run((f) => f.edit({ size: 80 }))).toMatchObject({
      icon: 'lucide/cat',
      name: 'Fern',
      rotate: 20,
      size: 80,
    })
  })

  test('calls made at once happen one after another', async () => {
    await start('#/create/lucide/cat')
    await run((f) => Promise.all([f.edit({ rotate: 10 }), f.edit({ size: 80 })]))
    expect(await run((f) => f.state())).toMatchObject({ rotate: 10, size: 80 })
  })

  test('keeps what the person typed meanwhile', async () => {
    await start('#/create/lucide/cat')
    const change = run((f) => f.edit({ icon: 'lucide/leaf' }))
    const input = document.querySelector<HTMLInputElement>('input[maxlength="60"]')!
    input.value = 'Typed'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    expect(await change).toMatchObject({ icon: 'lucide/leaf', name: 'Typed' })
  })

  test('an answer that failed is not called turned off', async () => {
    await start()
    answer = async () => new Response('', { status: 503 })
    await expect(run((f) => f.edit({ icon: 'lucide/cat' }))).rejects.toThrow('did not answer')
  })

  test('a link to a symbol gives the reason where creating icons is off', async () => {
    enabled = false
    await start('#/create/lucide/cat')
    await expect(run((f) => f.picture())).rejects.toThrow('turned off')
    await expect(run((f) => f.edit({ size: 80 }))).rejects.toThrow('turned off')
    expect(await run((f) => f.edit({ icon: 'github.com' }))).toMatchObject({ icon: 'github.com' })
  })

  test('works for websites only where creating icons is off', async () => {
    enabled = false
    await start()
    await expect(run((f) => f.edit({ icon: 'lucide/cat' }))).rejects.toThrow('turned off')
    await expect(run((f) => f.upload(SVG))).rejects.toThrow('turned off')
    expect(await run((f) => f.edit({ icon: 'github.com', rotate: 10 }))).toMatchObject({
      icon: 'github.com',
      rotate: 10,
    })
  })

  test.each([
    [{ size: 500 }, 'size: expected 20 to 100'],
    [{ rotate: 'left' }, 'rotate: expected'],
    [{ light: 'red,blue' }, 'light: expected'],
    [{ light: 'ffffff"/><script>' }, 'light: expected'],
    [{ move: [1] }, 'move: expected'],
    [{ plate: 'transparent' }, 'plate: expected true or false'],
    [{ shape: 'none' }, 'shape: expected'],
    [{ style: 'color' }, 'style: expected'],
    [{ name: 'x'.repeat(61) }, 'name: expected'],
    [{ colour: 'red' }, 'Unknown option colour'],
  ])('%p is refused', (change, message) => {
    expect(() => applyEdit(defaultProject, change as EditOptions)).toThrow(message)
  })

  test('what state gives can be sent back', () => {
    const changed = applyEdit(defaultProject, { style: 'mono', shape: 'circle', rotate: 5 })
    expect(changed).toMatchObject({ style: 'mono', shape: 'circle', rotate: 5 })
  })

  test('a website brings its own colours, whatever was open before', async () => {
    await start()
    await run((f) => f.edit({ icon: 'lucide/cat', name: 'Orbit', rotate: 30 }))
    const site = { icon: 'github.com', name: 'Github', light: '111111,ffffff', rotate: 0 }
    expect(await run((f) => f.edit({ icon: 'github.com' }))).toMatchObject(site)
    expect(await run((f) => f.edit({ icon: 'github.com', rotate: 10 }))).toMatchObject({
      ...site,
      rotate: 10,
    })
  })

  test('an empty value brings the default back', () => {
    const changed = applyEdit(defaultProject, { size: 90, dark: 'ffffff,000000', plate: 'none' })
    expect(writeProject(applyEdit(changed, { size: null, dark: null, plate: true }))).toBe(
      writeProject(defaultProject),
    )
  })
})

test('an icon set lists its files, with text inside and pictures on request', async () => {
  view.location.hash = '#/color/github.com/rounded'
  const favicons = createAgentApi({
    origin: ORIGIN,
    fetch: fetcher,
    session: newSession(),
    draw: async () => new Uint8Array([1, 2, 3]),
  })
  const set = await favicons.iconSet('website', { name: 'Orbit', folder: '/static' })
  expect(set.name).toBe('github-com-website.zip')
  expect(set.html).toContain('href="/static/icon.svg"')
  const file = (path: string) => set.files.find((entry) => entry.path === path)
  expect(file('site.webmanifest')).toMatchObject({ text: expect.stringContaining('"Orbit"') })
  expect(file('icon-192.png')).toEqual({ path: 'icon-192.png', bytes: 3 })
  const full = await favicons.iconSet('website', { data: true })
  expect(full.files.find(({ path }) => path === 'icon-192.png')).toMatchObject({ base64: 'AQID' })
  expect(JSON.parse(JSON.stringify(full))).toEqual(full)
  await expect(favicons.iconSet('watch' as 'website')).rejects.toThrow('set: expected website')
})
