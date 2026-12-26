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
    expect(document.body.textContent).toContain('alt="Пример"')
  })

  const OWN = '#/mono/github.com/rounded?mono-light=ffffff,6366f1'
  const pickSite = (domain: string) =>
    click(all('button').find((b) => b.textContent?.trim() === domain)!)
  const recolor = (value: string) =>
    act(async () => {
      const input = document.querySelector<HTMLInputElement>('input[aria-label="Icon color"]')!
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  const afterDelay = async () => {
    await act(async () => void (await Bun.sleep(300)))
    await flush()
  }

  test('the code waits for the icon instead of showing the colours of the site', async () => {
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    answer = async (path) => {
      if (path === '/mono/github.com') await held
      return serve(path)
    }
    view.location.hash = OWN
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    await click(radio('HTML'))
    expect(snippet()).not.toContain('<img')
    release()
    await flush()
    expect(snippet()).toContain('data:image/svg+xml')
  })

  test('the code says when the icon for own colours did not load', async () => {
    answer = (path) => (path === '/catalogs.json' ? serve(path) : new Response('', { status: 404 }))
    view.location.hash = OWN
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    await click(radio('HTML'))
    expect(snippet()).not.toContain('<img')
    expect(document.querySelector('[data-slot="export-panel"]')?.textContent).toContain(
      inspectorCopy.failed,
    )
  })

  test('without a plate the code has both inks, whatever theme was picked before', async () => {
    view.location.hash = '#/mono/github.com/rounded/dark?mono-light=ff0000'
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    await click(radio(shapeLabels.none))
    await click(radio('HTML'))
    expect(snippet()).toContain('light-dark(#ff0000, #ffffff)')
    expect(document.body.textContent).not.toContain('in the colors of the site')
    await click(radio('JavaScript'))
    expect(document.body.textContent).toContain('in the colors of the site')
    await click(radio('React'))
    expect(document.body.textContent).not.toContain('in the colors of the site')
  })

  test('an edit that is not in the address yet does not overwrite a new address', async () => {
    view.location.hash = OWN
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    await recolor('#ff0000')
    view.location.hash = '#/mono/discord.com/circle'
    await act(async () => void view.dispatchEvent(new view.Event('hashchange')))
    await afterDelay()
    expect(view.location.hash).toBe('#/mono/discord.com/circle')
  })

  test('an edit goes along when the site is switched right after it', async () => {
    view.location.hash = OWN
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    await recolor('#ff0000')
    await pickSite('discord.com')
    await afterDelay()
    expect(view.location.hash).toBe('#/mono/discord.com/rounded?mono-light=ff0000,6366f1')
  })

  test('own colours reach the canvas and the code, and stay for the next site', async () => {
    view.location.hash = '#/mono/github.com/rounded?mono-light=ffffff,6366f1,ec4899,90'
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const drawn = () =>
      all<HTMLImageElement>('[data-tile^="mono-rounded-light"] img').map((img) =>
        decodeURIComponent(img.src),
      )
    expect(drawn()[0]).toStartWith('data:image/svg+xml')
    expect(drawn()[0]).toContain('#ec4899')
    expect(all<HTMLImageElement>('[data-tile="mono-rounded-dark"] img')[0]?.src).toStartWith(ORIGIN)
    expect(all<HTMLImageElement>('[data-tile="color-rounded-light"] img')[0]?.src).toStartWith(
      ORIGIN,
    )
    await click(radio('HTML'))
    expect(snippet()).toContain('data:image/svg+xml')
    expect(radio('Hosted').disabled).toBe(true)
    await click(radio('React'))
    expect(document.body.textContent).toContain('in the colors of the site')
    await click(all('button').find((b) => b.textContent?.trim() === 'discord.com')!)
    expect(view.location.hash).toBe('#/mono/discord.com/rounded?mono-light=ffffff,6366f1,ec4899,90')
    expect(drawn()[0]).toContain('#ec4899')
    await click(button('Back to site colors'))
    await act(async () => void (await Bun.sleep(300)))
    expect(view.location.hash).toBe('#/mono/discord.com/rounded')
    expect(drawn()[0]).toStartWith(ORIGIN)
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
    const targets = [
      'HTML',
      'CSS',
      'Markdown',
      'React',
      'Vue',
      'Svelte',
      'Web comp.',
      'JavaScript',
      'curl',
    ]
    for (const target of targets) {
      await click(radio(target))
      expect(snippet(), target).toContain(ORIGIN)
      expect(snippet(), target).not.toContain('https://favicons.page')
    }
    await click(radio('HTML'))
    expect(document.body.textContent).toContain('Loads the icon from 192.168.1.5:8080')
  })

  test('the header has the name, the docs, the files for machines and the repository', async () => {
    await mount(<Studio origin={ORIGIN} fetch={fetcher} />)
    const links = all<HTMLAnchorElement>('header a').map((a) => [
      a.textContent?.trim(),
      a.getAttribute('href'),
    ])
    expect(links).toEqual([
      ['Docs', 'https://favicons.page/docs/'],
      ['npm', 'https://www.npmjs.com/package/favicons.page'],
      ['llms.txt', '/llms.txt'],
      ['openapi.json', '/openapi.json'],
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
    for (const name of ['CSS', 'Circle', 'Light', 'Mono', 'No plate']) {
      await click(radio(name))
      collect()
    }
    expect([...clashes]).toEqual([])
  })
})
