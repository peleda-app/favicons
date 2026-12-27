import { afterAll, afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'

import { render } from 'preact'
import { renderToString } from 'preact-render-to-string'
import { act } from 'preact/test-utils'

import { ONBOARDING_KEY } from '../src/data/onboarding.ts'
import { installWindow } from '../src/test-window.ts'
import { STATS_URL } from './counts.ts'
import { SitePage } from './page.tsx'
import { PROJECTS_URL } from './projects.ts'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M0 0h8v8z"/></svg>'
const view = installWindow('https://favicons.page/')
globalThis.matchMedia ??= (() => ({
  matches: true,
  addEventListener() {},
  removeEventListener() {},
})) as unknown as typeof matchMedia
const html = renderToString(<SitePage />)
const random = spyOn(Math, 'random')
let requests: string[] = []
let stats = async () => Response.json({ version: 1, icons_served: 1007, stars: 1290 })
const healthy = stats
const project = (name: string) => ({
  name,
  title: name,
  description: `About ${name}`,
  url: `https://${name}.example/`,
  icon: { light: `${name}/icon.svg`, dark: `${name}/icon.svg` },
  accent: { light: '#188649', dark: '#3ddc84' },
  numbers: { stars: 5 },
})
let projects = async () =>
  Response.json({ version: 1, projects: ['holtdroid', 'favicons', 'birdcount'].map(project) })
const healthyProjects = projects

const fetcher = async (input: string) => {
  requests.push(input)
  if (input === STATS_URL) return stats()
  if (input === PROJECTS_URL) return projects()
  const path = new URL(input).pathname
  if (path === '/catalogs.json') return Response.json({ catalogs: [] })
  return new Response(SVG, { headers: { 'content-type': 'image/svg+xml' } })
}

const app = () => document.getElementById('app')!
const text = (selector: string) => document.querySelector(selector)?.textContent ?? ''

const VARYING = new Set([
  'id',
  'for',
  'style',
  'value',
  'selected',
  'aria-labelledby',
  'aria-describedby',
])

function describeElement(element: Element): string {
  if (element.getAttribute('data-slot') === 'tile-note') return 'tile-note'
  const attributes = [...element.attributes]
    .filter(({ name }) => !VARYING.has(name))
    .map(({ name, value }) => `${name}=${value}`)
    .toSorted()
  const field = element.tagName === 'INPUT' ? (element as HTMLInputElement).value : ''
  const own = [...element.childNodes]
    .filter((node) => node.nodeType === 3)
    .map((n) => n.textContent)
  const children = [...element.children].map(describeElement)
  return [
    element.tagName,
    ...attributes,
    field,
    own.join('').replace(/[\d.]+ ms/, 'ms'),
    ...children,
  ].join('\n')
}

async function start() {
  await act(async () => render(<SitePage fetch={fetcher} />, app()))
  for (let i = 0; i < 8; i++) await act(async () => void (await Bun.sleep(0)))
}

beforeEach(() => {
  random.mockReturnValue(0.999)
  requests = []
  stats = healthy
  projects = healthyProjects
  localStorage.clear()
  localStorage.setItem(ONBOARDING_KEY, 'done')
  view.location.hash = ''
  document.body.innerHTML = `<div id="app">${html}</div>`
})

afterEach(async () => {
  await act(async () => render(null, app()))
})

afterAll(() => random.mockRestore())

describe('prerendered page', () => {
  test('has the content, but no styles or preloads of its own', () => {
    expect(html).toContain('Website icons, safely.')
    expect(html).toContain('The server runs on €0.40 a month.')
    expect(html).not.toMatch(/<(link|style|script)\b/)
  })

  test('starts on the prerendered elements instead of drawing them again', async () => {
    const header = document.querySelector('header')
    const tile = document.querySelector('[data-slot="variant-tile"]')
    await start()
    expect(header).not.toBeNull()
    expect(document.querySelector('header')).toBe(header)
    expect(document.querySelector('[data-slot="variant-tile"]')).toBe(tile)
    expect(document.querySelectorAll('header')).toHaveLength(1)
  })

  test('ends up the same as a page drawn from nothing', async () => {
    const shape = () => [...app().children].map(describeElement).join('\n')
    view.location.hash = '#/mono/github.com/rounded/dark'
    await start()
    const patched = shape()
    await act(async () => render(null, app()))
    app().innerHTML = ''
    await start()
    expect(patched).toContain('github.com')
    expect(patched).toBe(shape())
  })
})

describe('favicons.page edition', () => {
  test('links to the docs, the blog and the starred repository', async () => {
    await start()
    const links = [...document.querySelectorAll('header nav a')].map((a) => a.getAttribute('href'))
    expect(links).toEqual([
      'https://favicons.page/docs/',
      'https://favicons.page/blog/',
      'https://github.com/peleda-app/favicons?utm_source=favicons-page&utm_medium=web&utm_campaign=favicons',
    ])
    expect(text('[data-slot="star-count"]')).toContain('1.2k')
    expect(document.querySelector('[data-slot="studio-brand"] a')?.getAttribute('href')).toBe('/')
  })

  test('counts served icons above the sponsor link', async () => {
    await start()
    expect(text('[data-slot="served-banner"]')).toContain('1,007')
    const counter = document.querySelector('[data-slot="served-banner"]')?.parentElement
    expect(counter?.className).toContain('max-lg:hidden')
    const footer = document.querySelector('[data-slot="panel-scroll"] > [data-slot="panel-footer"]')
    expect(footer?.parentElement?.lastElementChild).toBe(footer)
    expect(footer?.lastElementChild?.getAttribute('data-slot')).toBe('sponsor-link')
    expect(footer?.lastElementChild?.getAttribute('href')).toBe(
      'https://stats.favicons.page/favicons/go/sponsor?utm_source=favicons-page&utm_medium=web&utm_campaign=favicons&metadata_source=favicons-page',
    )
    expect(text('[data-slot="sponsor-link"]')).toBe(
      'The server runs on €0.40 a month.I run on energy drinks.',
    )
  })

  test('has the same sponsor link in "Create icon", without the count', async () => {
    view.location.hash = '#/create/github.com'
    await start()
    const footer = document.querySelector('[data-slot="side-panel"] > [data-slot="panel-footer"]')
    expect(footer?.children).toHaveLength(1)
    expect(footer?.textContent).toBe('The server runs on €0.40 a month.I run on energy drinks.')
    expect(footer?.querySelector('a')?.getAttribute('href')).toStartWith(
      'https://stats.favicons.page/favicons/go/sponsor?utm_source=favicons-page',
    )
  })

  test('works without numbers when the counts are down, broken or of another version', async () => {
    for (const answer of [
      () => new Response('', { status: 503 }),
      () => new Response('<html>'),
      () => Response.json({ version: 2, icons_served: 1007, stars: 1290 }),
      () => Response.json({ total: 1000, instances: [{ id: 'a', count: 5 }], sources: {} }),
    ]) {
      stats = async () => answer()
      await start()
      expect(document.querySelector('[data-slot="served-banner"]')).toBeNull()
      expect(document.querySelector('[data-slot="star-count"]')).toBeNull()
      expect(document.querySelector('[data-slot="panel-footer"]')?.children).toHaveLength(1)
      expect(text('[data-slot="panel-footer"]')).toContain('I run on energy drinks.')
      await act(async () => render(null, app()))
      document.body.innerHTML = `<div id="app">${html}</div>`
    }
  })

  test('shows other projects only in the corner of the canvas, which phones do not have', async () => {
    const corner = () => document.querySelector('[data-slot="previews"] + [data-slot="board-end"]')
    expect(corner()?.querySelector('[data-slot="project-skeleton"]')).not.toBeNull()
    await start()
    expect(corner()?.firstElementChild?.getAttribute('data-slot')).toBe('more-projects')
    expect(corner()?.querySelectorAll('[data-slot="project-card"]')).toHaveLength(2)
    expect(document.querySelectorAll('[data-slot="more-projects"]')).toHaveLength(1)
    expect(corner()?.closest('.hidden')?.className).toMatch(/(^| )lg:(flex|block|contents)( |$)/)
  })

  test('shuffles the projects every time the page is opened', async () => {
    const order = () =>
      [...document.querySelectorAll('[data-slot="board-end"] [data-slot="project-card"]')].map(
        (card) => card.querySelector('img')?.src.split('/').at(-2),
      )
    await start()
    expect(order()).toEqual(['holtdroid', 'birdcount'])
    await act(async () => render(null, app()))
    document.body.innerHTML = `<div id="app">${html}</div>`
    let next = 0.9
    random.mockImplementation(() => (next -= 0.0001))
    await start()
    expect(order()).toEqual(['birdcount', 'holtdroid'])
  })

  test('has no block of projects when the list is down, broken or empty', async () => {
    for (const answer of [
      () => new Response('', { status: 503 }),
      () => new Response('<html>'),
      () => Response.json({ version: 2, projects: [project('holtdroid')] }),
      () => Response.json({ version: 1, projects: [project('favicons')] }),
    ]) {
      projects = async () => answer()
      await start()
      expect(document.querySelector('[data-slot="more-projects"]')).toBeNull()
      await act(async () => render(null, app()))
      document.body.innerHTML = `<div id="app">${html}</div>`
    }
  })

  test('asks nobody but the API and the published counts, once', async () => {
    await start()
    const hosts = new Set(requests.map((url) => new URL(url).host))
    expect([...hosts].toSorted()).toEqual(['favicons.page', 'stats.favicons.page'])
    expect(requests.filter((url) => url === STATS_URL)).toHaveLength(1)
    expect(requests.filter((url) => url === PROJECTS_URL)).toHaveLength(1)
    const pictures = [
      ...document.querySelectorAll<HTMLImageElement>(
        '[data-slot="board-end"] [data-slot="project-card"] img',
      ),
    ]
    expect(pictures.map((img) => img.getAttribute('src'))).toEqual([
      'https://stats.favicons.page/holtdroid/icon.svg',
      'https://stats.favicons.page/birdcount/icon.svg',
    ])
    expect(requests).not.toContain('https://favicons.page/stats')
  })
})
