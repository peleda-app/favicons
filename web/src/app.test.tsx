import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { act } from 'preact/test-utils'
import type { ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { extendTailwindMerge } from 'tailwind-merge'

import { Studio } from './app.tsx'
import { CatalogsOffer } from './blocks/catalogs-offer.tsx'
import icons from './catalog-icons.svg' with { type: 'text' }
import { inspectorCopy, shapeLabels } from './content/studio.ts'
import { ONBOARDING_KEY } from './data/onboarding.ts'
import { snippetTargets } from './lib/export-snippets.ts'
import { installWindow } from './test-window.ts'

const ORIGIN = 'http://192.168.1.5:8080'
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M0 0h8v8z"/></svg>'

const merge = extendTailwindMerge({
  extend: {
    theme: {
      radius: ['control', 'field', 'dialog'],
      shadow: ['raised', 'overlay'],
      text: ['2xs', 'md'],
      ease: ['productive'],
    },
    classGroups: { duration: [{ duration: ['fast-02', 'moderate-01'] }] },
  },
})

const view = installWindow(`${ORIGIN}/`)
let root: Root
let requests: string[] = []

const palette = {
  'x-icon-light-plate': '#ffffff',
  'x-icon-light-text': '#111111',
  'x-icon-light-mono': '#111111',
  'x-icon-light-mono-plate': '#eeeeee',
  'x-icon-dark-plate': '#111111',
  'x-icon-dark-text': '#ffffff',
  'x-icon-dark-mono': '#ffffff',
  'x-icon-dark-mono-plate': '#222222',
  'x-icon-accent': '#5865f2',
}

let answer: (path: string) => Response | Promise<Response>

function serve(path: string): Response {
  if (path === '/catalogs.json') return Response.json({ catalogs: [] })
  return new Response(SVG, { headers: { 'content-type': 'image/svg+xml', ...palette } })
}

const fetcher = async (input: string) => {
  requests.push(input)
  return answer(new URL(input).pathname)
}

async function flush() {
  for (let i = 0; i < 8; i++) await act(async () => void (await Bun.sleep(0)))
}

async function mount(node: ReactNode) {
  await act(async () => root.render(node))
  await flush()
}

function all<T extends HTMLElement = HTMLElement>(selector: string): T[] {
  return [...document.querySelectorAll<T>(selector)]
}

function button(text: string): HTMLButtonElement {
  const found = all<HTMLButtonElement>('button').find((b) => b.textContent?.trim() === text)
  if (!found) throw new Error(`no button ${text}`)
  return found
}

function radio(text: string): HTMLButtonElement {
  const found = all<HTMLButtonElement>('[role="radio"]').find(
    (b) => b.textContent === text && !b.closest('[data-slot="icon-set"]'),
  )
  if (!found) throw new Error(`no option ${text}`)
  return found
}

async function openCode() {
  await click(
    document.querySelector<HTMLElement>('[data-slot="selection-bar"] [data-action="code"]')!,
  )
}

async function pick(target: string) {
  const select = document.querySelector<HTMLSelectElement>('select[aria-label="Target"]')!
  await act(async () => {
    select.value = snippetTargets.find(({ label }) => label === target)!.id
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await flush()
}

async function click(element: HTMLElement) {
  await act(async () => element.click())
  await flush()
}

function snippet(): string {
  return all('[data-slot="export-panel"] [data-slot="code-view"]')
    .map((pre) => [...pre.querySelectorAll('.block')].map((line) => line.textContent).join('\n'))
    .join('\n')
}

beforeEach(() => {
  answer = serve
  requests = []
  localStorage.setItem(ONBOARDING_KEY, 'done')
  view.location.hash = ''
  document.body.innerHTML = '<div id="app"></div>'
  root = createRoot(document.getElementById('app')!)
})

afterEach(async () => {
  await act(async () => root.unmount())
})

describe('Studio', () => {
  test('requests an international domain in punycode and names it in Unicode', async () => {
    view.location.hash = '#/color/пример.рф/superellipse'
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const icons = requests.filter((url) => url.includes('xn--e1afmkfd.xn--p1ai'))
    expect(icons.length).toBeGreaterThan(0)
    expect(requests.join()).not.toMatch(/%D0|рф/)
    expect(view.location.hash).toBe('#/color/xn--e1afmkfd.xn--p1ai/superellipse')
    expect(document.querySelector('[role="group"][aria-label$="Пример"]')).not.toBeNull()
    await openCode()
    expect(snippet()).toContain('alt="Пример"')
  })

  test('the link is the picture of the selected tile', async () => {
    view.location.hash = '#/mono/github.com/rounded/dark'
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const link = () => document.querySelector('[data-slot="export-link"]')?.textContent
    await openCode()
    expect(link()).toBe(`${ORIGIN}/mono/github.com/rounded/dark`)
    expect(document.body.textContent).not.toContain(inspectorCopy.linkPlain)
    await click(document.querySelector<HTMLElement>('dialog [data-export="mono-none-auto"]')!)
    expect(link()).toBe(`${ORIGIN}/mono/github.com`)
    expect(document.body.textContent).toContain(inspectorCopy.linkPlainColored)
    expect(snippet()).toContain('light-dark(#111111, #ffffff)')
    await pick('curl')
    expect(document.body.textContent).toContain(inspectorCopy.linkPlain)
    expect(document.body.textContent).not.toContain(inspectorCopy.linkPlainColored)
  })

  test('hosted and offline are offered only where there is a choice', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const offline = () => all('[role="radio"]').some((b) => b.textContent === 'Offline')
    expect(offline()).toBe(false)
    await openCode()
    expect(offline()).toBe(true)
    await click(radio('Offline'))
    expect(snippet()).toContain('data:image/svg+xml')
    await pick('React')
    expect(offline()).toBe(false)
    expect(snippet()).not.toContain('data:image/svg+xml')
    await pick('CSS')
    expect(offline()).toBe(true)
  })

  test('export on a tile opens the dialog with that icon and leaves the selection alone', async () => {
    view.location.hash = '#/color/github.com/rounded'
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const pressed = () =>
      all('dialog [data-export][aria-pressed="true"]').map((b) => b.getAttribute('data-export'))
    const open = (tile: string) =>
      click(document.querySelector<HTMLElement>(`[data-tile="${tile}"] [data-slot="tile-export"]`)!)
    await open('mono-circle-dark')
    expect(document.querySelector('dialog')?.open).toBe(true)
    expect(pressed()).toEqual(['mono-circle-dark'])
    expect(view.location.hash).toBe('#/color/github.com/rounded')
    await click(button('Cancel'))
    const bar = document.querySelector<HTMLElement>('[data-slot="selection-bar"]')!
    await click(bar.querySelector<HTMLElement>('[data-action="export"]')!)
    expect(pressed()).toEqual(['color-rounded-auto'])
    await click(button('Cancel'))
    await click(document.querySelector<HTMLElement>('[data-tile="mono-square-light"] button')!)
    expect(bar.getAttribute('aria-label')).toBe('Selected icon: Mono · Square · Light')
    await click(bar.querySelector<HTMLElement>('[data-action="export"]')!)
    expect(pressed()).toEqual(['mono-square-light'])
  })

  test('there is no right panel on wide screens, and the details are on the canvas', async () => {
    view.location.hash = '#/mono/github.com/rounded?mono-light=ff0000'
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    expect(view.location.hash).toBe('#/mono/github.com/rounded')
    expect(all('input[type="color"]')).toHaveLength(0)
    const titles = all('[data-slot="inspector-section"] h2, [data-slot="icon-set"] h2').map(
      (h) => h.textContent,
    )
    expect(titles).toEqual(['Look', 'Icon set'])
    expect(document.querySelector('[data-slot="inspector"]')?.className).toContain('lg:hidden')
    const group = document.querySelector('[data-slot="details-group"]')!
    expect(all('[data-slot="variant-board"] > section h2').map((h) => h.textContent)).toEqual([
      'Superellipse',
      'Circle',
      'Details',
      'Rounded',
      'Square',
      'No plate',
    ])
    expect(group.closest('[data-slot="pan-zoom-surface"]')).not.toBeNull()
    expect(group.textContent).toContain('#5865f2')
    expect(group.textContent).toContain('status200')
    const small = document.querySelector<HTMLDetailsElement>('[data-slot="inspector-details"]')!
    expect(small.open).toBe(false)
    expect(small.querySelector('summary')?.textContent).toContain('200')
    expect(small.textContent).toContain('#5865f2')
  })

  test('the previews on the canvas show every platform and follow the tile', async () => {
    view.location.hash = '#/color/github.com/rounded'
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const previews = document.querySelector('[data-slot="previews"]')!
    const tab = () =>
      new URL(
        previews.querySelector<HTMLImageElement>('[data-tile="preview-Browser tabs"] img')!.src,
      ).pathname
    expect([...previews.querySelectorAll('figcaption')].map((c) => c.textContent)).toEqual([
      'iPhone',
      'iPhone, dark',
      'Android',
      'Android, tint',
      'Browser tabs',
      'macOS',
      'Windows',
      'Linux',
    ])
    expect(document.querySelector('[data-slot="variant-board"]')!.firstElementChild).toBe(previews)
    expect(previews.className).toContain('col-span-2')
    expect(tab()).toBe('/color/github.com/rounded/light')
    await click(radio(shapeLabels.circle))
    expect(tab()).toBe('/color/github.com/circle/light')
  })

  test('narrow screens have the previews above the icon, not in the panel', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const strip = document.querySelector('[data-slot="preview-strip"]')!
    expect(strip.closest('main')).not.toBeNull()
    expect(strip.nextElementSibling).toBe(document.querySelector('[data-slot="icon-preview"]'))
    expect(document.querySelector('aside figure')).toBeNull()
  })

  test('a self-hosted page has no other projects and keeps their corner empty', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    expect(document.querySelector('[data-slot="more-projects"]')).toBeNull()
    const corner = document.querySelector('[data-slot="previews"]')!.nextElementSibling!
    expect(corner.getAttribute('data-slot')).toBe('board-end')
    expect(corner.childNodes).toHaveLength(0)
  })

  test('the heading of the canvas gives way to the board and comes back', async () => {
    const real = globalThis.ResizeObserver
    const seen: (() => void)[] = []
    globalThis.ResizeObserver = class {
      constructor(callback: () => void) {
        seen.push(callback)
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver
    const box = (selector: string, sizes: Record<string, number>) =>
      Object.defineProperties(
        document.querySelector(selector)!,
        Object.fromEntries(Object.entries(sizes).map(([key, value]) => [key, { value }])),
      )
    const covered = () =>
      document.querySelector('[data-slot="canvas-heading"]')!.classList.contains('lg:opacity-0')
    const scroll = (deltaY: number) =>
      act(async () => {
        const event = new view.WheelEvent('wheel', { deltaX: 0, deltaY, cancelable: true })
        document
          .querySelector('[data-slot="pan-zoom-surface"]')!
          .dispatchEvent(event as unknown as globalThis.Event)
      })
    try {
      await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
      expect(covered()).toBe(false)
      box('[data-slot="pan-zoom-surface"]', { clientWidth: 1200, clientHeight: 900 })
      box('[data-slot="pan-zoom-content"]', { offsetWidth: 1000, offsetHeight: 1000 })
      for (const tile of all('[data-slot="pan-zoom-content"] [data-tile]'))
        Object.defineProperties(tile, {
          offsetLeft: { value: 300 },
          offsetTop: { value: 300 },
          offsetWidth: { value: 200 },
          offsetHeight: { value: 200 },
        })
      await act(async () => seen.forEach((resize) => resize()))
      expect(covered()).toBe(false)
      await scroll(60)
      expect(covered()).toBe(true)
      await scroll(-60)
      expect(covered()).toBe(false)
    } finally {
      globalThis.ResizeObserver = real
    }
  })

  test('the sets are next to the previews and open their window', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const sets = (slot: string) =>
      all<HTMLButtonElement>(`[data-slot="${slot}"] [data-set]`).map((b) => b.textContent)
    expect(sets('preview-desktop')).toEqual(['Desktop icons'])
    expect(sets('preview-devices')).toEqual(['Website icons', 'Mobile icons'])
    const shown = document.querySelector('[data-slot="preview-devices"] [data-set]')!
    expect(shown.className).toContain('bg-transparent')
    expect(shown.parentElement!.className).toContain('ms-auto')
    expect(sets('icon-set')).toEqual(['Website', 'Mobile', 'Desktop'])
    await click(document.querySelector<HTMLElement>('[data-slot="previews"] [data-set="mobile"]')!)
    expect(document.querySelector('dialog')?.textContent).toContain('Your mobile icons')
    await click(button('Cancel'))
    expect(document.querySelector('dialog')).toBeNull()
  })

  test('the bar copies the link, and shows it when the browser cannot copy', async () => {
    let text = ''
    let works = true
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          if (!works) throw new Error('blocked')
          text = value
        },
      },
    })
    view.location.hash = '#/color/github.com/circle/dark'
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const link = document.querySelector<HTMLElement>('[data-action="link"]')!
    await click(link)
    expect(text).toBe(`${ORIGIN}/color/github.com/circle/dark`)
    expect(document.querySelector('dialog')).toBeNull()
    works = false
    await click(link)
    expect(document.querySelector('dialog [data-slot="export-link"]')?.textContent).toBe(text)
  })

  test('the bar says when the copied link has no tint', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => undefined },
    })
    view.location.hash = '#/mono/github.com'
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const notice = () => document.querySelector('[data-slot="bar-notice"]')?.textContent
    expect(notice()).toBeUndefined()
    await click(document.querySelector<HTMLElement>('[data-action="link"]')!)
    expect(notice()).toBe(inspectorCopy.linkPlain)
    await click(radio(shapeLabels.circle))
    expect(notice()).toBeUndefined()
  })

  test('picking an icon in the window changes its code, not the selection', async () => {
    view.location.hash = '#/color/github.com/rounded'
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    await openCode()
    await click(document.querySelector<HTMLElement>('dialog [data-export="color-circle-dark"]')!)
    expect(snippet()).toContain(`${ORIGIN}/color/github.com/circle/dark`)
    expect(view.location.hash).toBe('#/color/github.com/rounded')
    await click(button('Close'))
    await openCode()
    expect(snippet()).toContain(`${ORIGIN}/color/github.com/rounded`)
  })

  test('a failed download is reported above the bar until it is dismissed', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    await click(document.querySelector<HTMLElement>('[data-action="export"]')!)
    answer = () => new Response('', { status: 500 })
    await click(button('Download'))
    const alert = () => document.querySelector('[data-slot="selection-bar"] [role="alert"]')
    expect(document.querySelector('dialog [role="alert"]')).not.toBeNull()
    expect(alert()).toBeNull()
    await click(button('Done'))
    expect(alert()?.textContent).toBe('The download failed. Try again.')
    await click(document.querySelector<HTMLElement>('[aria-label="Dismiss"]')!)
    expect(alert()).toBeNull()
    expect(document.activeElement?.getAttribute('data-action')).toBe('code')
  })

  test('a tile under the bar is moved above it', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const at = () =>
      document.querySelector<HTMLElement>('[data-slot="pan-zoom-content"]')!.style.transform
    const surface = document.querySelector('[data-slot="pan-zoom-surface"]')!
    Object.defineProperties(surface, { clientWidth: { value: 800 }, clientHeight: { value: 600 } })
    const place = (key: string, y: number) =>
      Object.defineProperties(document.querySelector(`main [data-tile="${key}"]`)!, {
        offsetLeft: { value: 100 },
        offsetTop: { value: y },
        offsetWidth: { value: 200 },
        offsetHeight: { value: 200 },
      })
    place('color-circle-auto', 300)
    place('color-square-auto', 340)
    const before = at()
    await click(radio(shapeLabels.circle))
    await act(async () => void (await Bun.sleep(500)))
    expect(at()).toBe(before)
    await click(radio(shapeLabels.square))
    await act(async () => void (await Bun.sleep(500)))
    expect(at()).not.toBe(before)
  })

  test('the bar hands the icon to the editor', async () => {
    view.location.hash = '#/mono/github.com/circle'
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    await click(document.querySelector<HTMLElement>('[data-action="edit"]')!)
    expect(view.location.hash).toStartWith('#/create/github.com')
  })

  test('picking a tile while the canvas is hidden keeps its place', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const at = () =>
      document.querySelector<HTMLElement>('[data-slot="pan-zoom-content"]')!.style.transform
    const surface = document.querySelector('[data-slot="pan-zoom-surface"]')!
    await act(async () => {
      const event = new view.WheelEvent('wheel', { deltaX: 90, deltaY: 40, cancelable: true })
      surface.dispatchEvent(event as unknown as globalThis.Event)
    })
    const moved = at()
    expect(moved).toContain('-90px')
    await click(radio(shapeLabels.circle))
    await act(async () => void (await Bun.sleep(500)))
    expect(at()).toBe(moved)
  })

  test('a click on a colour copies it', async () => {
    let text = ''
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value: string) => void (text = value) },
    })
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const color = document.querySelector<HTMLElement>('[data-slot="details-group"] li button')!
    const value = /#[0-9a-f]{6}/.exec(color.textContent ?? '')?.[0]
    await click(color)
    expect(text).toBe(value ?? 'a colour')
    expect(color.textContent).toContain('Copied')
  })

  test('a server that does not answer is reported above the bar', async () => {
    answer = (path) => (path === '/catalogs.json' ? serve(path) : new Response('', { status: 404 }))
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const alert = document.querySelector('[data-slot="selection-bar"] [role="alert"]')
    expect(alert?.textContent).toBe(inspectorCopy.failed)
    expect(button('Open in editor').disabled).toBe(true)
  })

  test('hides a note above every tile, each with its own line', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const notes = all('[data-slot="tile-note"]')
    expect(notes).toHaveLength(all('[data-slot="variant-tile"]').length)
    expect(new Set(notes.map((note) => note.textContent)).size).toBe(notes.length)
    expect(notes.every((note) => note.getAttribute('aria-hidden') === 'true')).toBe(true)
  })

  test('talks only to its own origin', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    expect(requests.length).toBeGreaterThan(2)
    expect(requests.filter((url) => !url.startsWith(`${ORIGIN}/`))).toEqual([])
    const images = all<HTMLImageElement>('img').map((img) => img.getAttribute('src') ?? '')
    expect(images.length).toBeGreaterThan(20)
    expect(images.filter((src) => !src.startsWith(`${ORIGIN}/`))).toEqual([])
  })

  test('the request line and every snippet carry the scheme, host and port', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    expect(document.querySelector('[data-slot="query-field"]')?.textContent).toContain(
      `GET ${ORIGIN}/color/`,
    )
    await openCode()
    const targets = [
      'HTML',
      'CSS',
      'Markdown',
      'React',
      'Vue',
      'Svelte',
      'Web component',
      'JavaScript',
      'curl',
    ]
    for (const target of targets) {
      await pick(target)
      expect(snippet(), target).toContain(ORIGIN)
      expect(snippet(), target).not.toContain('https://favicons.page')
    }
    await pick('HTML')
    expect(document.body.textContent).toContain('Loads the icon from 192.168.1.5:8080')
  })

  test('the header has the name, the docs, the blog and the repository', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const links = all<HTMLAnchorElement>('header a').map((a) => [
      a.textContent?.trim(),
      a.getAttribute('href'),
    ])
    expect(links).toEqual([
      ['Docs', 'https://favicons.page/docs/'],
      ['Blog', 'https://favicons.page/blog/'],
      [
        'GitHub',
        'https://github.com/peleda-app/favicons?utm_source=favicons-self-hosted&utm_medium=web&utm_campaign=favicons',
      ],
    ])
    expect(document.querySelector('[data-slot="studio-brand"]')?.textContent).toBe('favicons.page')
    expect(document.body.textContent).not.toMatch(/icons served|peleda\.dev|All projects/)
  })

  test('example groups have a name and no number', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const titles = all('[data-slot="layer-group"] h3').map((h) => h.textContent)
    expect(titles).toContain('Dev tools')
    expect(titles.filter((title) => /\d/.test(title ?? ''))).toEqual([])
  })

  test('the side panel ends with the sponsor link and no counter', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const last = document.querySelector('[data-slot="panel-footer"]')?.lastElementChild
    expect(last?.getAttribute('href')).toBe(
      'https://github.com/sponsors/kriakiku?utm_source=favicons-self-hosted&utm_medium=web&utm_campaign=favicons&metadata_source=favicons-self-hosted',
    )
    expect(last?.textContent).toBe('You run the server.I run on energy drinks.')
    expect(requests.some((url) => url.endsWith('/stats'))).toBe(false)
  })

  test('a server without catalogs offers them in place of the empty list', async () => {
    const offer = () => document.querySelector('[data-slot="catalogs-offer"]')
    const headings = () => all('[data-slot="panel-heading"]').map((h) => h.textContent)
    const studio = <Studio origin={ORIGIN} fetch={fetcher} catalogsOffer={<CatalogsOffer />} />
    await mount(studio)
    expect(offer()?.getAttribute('href')).toBe(
      'https://favicons.page/docs/self-hosting/install#images',
    )
    expect(offer()?.querySelector('del')?.textContent).toBe('- image: favicons:latest')
    expect(offer()?.querySelector('ins')?.textContent).toBe('+ image: favicons:catalogs')
    expect(headings()).toEqual(['Example sites'])
    expect(all('[data-slot="panel-footer"]')).toHaveLength(1)
    expect(all('[data-slot="more-projects"]')).toHaveLength(0)
    expect(requests.every((url) => url.startsWith(ORIGIN))).toBe(true)
    for (const list of [
      () => Response.json([{ id: 'mine', name: 'Mine', count: 1 }]),
      () => new Response('', { status: 404 }),
    ]) {
      answer = (path) => (path === '/catalogs.json' ? list() : serve(path))
      await mount(null)
      await mount(studio)
      expect(offer()).toBeNull()
      expect(headings()).toEqual(['Example sites', 'Catalogs'])
      expect(all('[data-slot="panel-footer"]')).toHaveLength(1)
    }
  })

  test('the picture of the offer is small and loads nothing', () => {
    expect(icons.length).toBeLessThan(12 * 1024)
    expect(icons).not.toMatch(/<(script|style|image|a|foreignObject)\b|\bon\w+=|href="[^#]|url\(/)
  })

  test('tiles wait for the server before they ask for their picture', async () => {
    const gate = Promise.withResolvers<void>()
    answer = async (path) => {
      await gate.promise
      return serve(path)
    }
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const pictures = () => all('[data-slot="studio-icon"] img').length
    expect(pictures()).toBe(0)
    gate.resolve()
    await flush()
    expect(pictures()).toBeGreaterThan(8)
  })

  test('a list icon replaces its placeholder once the server has the real one', async () => {
    let calls = 0
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const picture = all<HTMLImageElement>('[data-slot="layer-row"] img')[1]!
    const path = new URL(picture.getAttribute('src')!).pathname
    answer = (asked) => {
      if (asked !== path) return serve(asked)
      return ++calls > 1
        ? serve(asked)
        : new Response(SVG, { headers: { 'x-icon-fallback-reason': 'queued' } })
    }
    await act(async () => void picture.dispatchEvent(new Event('load')))
    await act(async () => void (await Bun.sleep(3200)))
    expect(calls).toBe(2)
    expect(picture.getAttribute('src')).toStartWith('data:image/svg+xml')
  })

  test('arrow keys with a modifier stay with the browser', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const color = radio('Color')
    color.focus()
    const back = new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      altKey: true,
      bubbles: true,
      cancelable: true,
    })
    await act(async () => void color.dispatchEvent(back))
    expect(back.defaultPrevented).toBe(false)
    expect(color.getAttribute('aria-checked')).toBe('true')
  })

  test('choices move with the arrow keys and end up in the address', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const mono = radio('Mono')
    await click(mono)
    expect(mono.getAttribute('aria-checked')).toBe('true')
    mono.focus()
    await act(async () => {
      mono.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    await flush()
    expect(radio('Color').getAttribute('aria-checked')).toBe('true')
    await click(radio('Dark'))
    expect(view.location.hash).toBe('#/color/discord.com/superellipse/dark')
  })

  test('the first visit shows the welcome dialog once', async () => {
    localStorage.clear()
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    expect(document.querySelector('dialog')?.open).toBe(true)
    await click(button('Next'))
    await click(button('Next'))
    await click(button('Open the studio'))
    expect(document.querySelector('dialog')).toBeNull()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(localStorage.getItem(ONBOARDING_KEY)).toBe('done')
  })

  test('no element carries two utilities that fight each other', async () => {
    localStorage.clear()
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const clashes = new Set<string>()
    const collect = () => {
      for (const element of all('[class]')) {
        const value = element.getAttribute('class') ?? ''
        const merged = new Set(merge(value).split(' '))
        const lost = value.split(' ').filter((name) => name && !merged.has(name))
        if (lost.length) clashes.add(`${lost.join(' ')} in ${value}`)
      }
    }
    collect()
    await click(button('Next'))
    await click(button('Next'))
    collect()
    await click(button('Open the studio'))
    collect()
    await openCode()
    await pick('CSS')
    collect()
    await click(button('Close'))
    await click(document.querySelector<HTMLElement>('[data-slot="previews"] [data-set="website"]')!)
    collect()
    await click(button('Cancel'))
    await click(button('Export'))
    await click(button('PNG'))
    collect()
    await click(button('Cancel'))
    for (const name of ['Circle', 'Light', 'Mono', 'No plate']) {
      await click(radio(name))
      collect()
    }
    expect([...clashes]).toEqual([])
  })
})
