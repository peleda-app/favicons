import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { act } from 'preact/test-utils'
import { createRoot, type Root } from 'react-dom/client'
import { extendTailwindMerge } from 'tailwind-merge'

import { Studio } from './app.tsx'
import { createCopy as copy, offCopy, uploadProblems } from './content/create.ts'
import { SAVE_DELAY_MS, UPLOAD_KEY } from './data/create.ts'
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
let about: () => Response
let upload: () => Response | Promise<Response>
let sets: string[]
let requests: string[]
let broken: boolean
let more: string[]

const headers = {
  'content-type': 'image/svg+xml',
  'x-icon-light-plate': '#ffffff',
  'x-icon-light-mono': '#111111',
  'x-icon-dark-plate': '#111111',
  'x-icon-dark-mono': '#ffffff',
}

const fetcher = async (input: string, init?: RequestInit) => {
  const { pathname } = new URL(input)
  requests.push(`${init?.method ?? 'GET'} ${pathname}`)
  if (pathname === '/create') return init?.method === 'POST' ? upload() : about()
  if (pathname === '/catalogs.json')
    return Response.json(sets.map((id) => ({ id, name: id, license: 'MIT', count: 3 })))
  if (pathname.startsWith('/catalogs/')) {
    const slugs = pathname.includes('phosphor')
      ? ['rocket-launch-fill', 'rocket-launch-bold', 'cat-fill']
      : ['rocket', 'cat', ...more]
    return Response.json({ items: slugs.map((slug) => ({ slug, name: slug })) })
  }
  return broken ? new Response('', { status: 404 }) : new Response(SVG, { headers })
}

async function flush() {
  for (let i = 0; i < 8; i++) await act(async () => void (await Bun.sleep(0)))
}

async function open(hash: string) {
  view.location.hash = hash
  await act(async () => root.render(<Studio origin={ORIGIN} fetch={fetcher} />))
  await flush()
}

const all = <T extends HTMLElement = HTMLElement>(selector: string) => [
  ...document.querySelectorAll<T>(selector),
]

function button(text: string): HTMLButtonElement {
  const found = all<HTMLButtonElement>('button').find(
    (b) => b.textContent?.trim() === text || b.getAttribute('aria-label') === text,
  )
  if (!found) throw new Error(`no button ${text}`)
  return found
}

async function click(text: string) {
  await act(async () => button(text).click())
  await flush()
}

async function type(label: string, value: string) {
  const id = all<HTMLLabelElement>('label').find((l) => l.textContent === label)?.htmlFor
  const input = document.getElementById(id ?? '') as HTMLInputElement
  await act(async () => {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function saved() {
  await act(async () => void (await Bun.sleep(SAVE_DELAY_MS + 30)))
}

async function drop(name: string, content = SVG) {
  const event = new view.Event('drop', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'dataTransfer', {
    value: { files: [new File([content], name)], types: ['Files'] },
  })
  await act(async () => {
    document
      .querySelector('[data-slot="artboard"]')!
      .dispatchEvent(event as unknown as globalThis.Event)
  })
  await flush()
}

const artboard = () =>
  decodeURIComponent(document.querySelector<HTMLImageElement>('[data-slot="artboard"] img')!.src)

beforeEach(() => {
  about = () => Response.json({ enabled: true, max_bytes: 1048576 })
  upload = () => Response.json({ color: SVG, mono: SVG, vector: 'traced', headers })
  sets = ['phosphor', 'lucide', 'fluent-emoji', 'simple-icons']
  requests = []
  broken = false
  more = []
  localStorage.clear()
  localStorage.setItem(ONBOARDING_KEY, 'done')
  document.body.innerHTML = '<div id="app"></div>'
  root = createRoot(document.getElementById('app')!)
})

afterEach(async () => {
  await act(async () => root.unmount())
})

describe('switching', () => {
  test('goes to the editor and back to the same site', async () => {
    await open('#/mono/github.com/circle')
    await click('Create icon')
    expect(view.location.hash).toStartWith('#/create')
    expect(document.querySelector('[data-slot="artboard"]')).not.toBeNull()
    await saved()
    expect(view.location.hash).toStartWith('#/create/phosphor/rocket-launch-fill?')
    await click('Website icons')
    expect(view.location.hash).toBe('#/mono/github.com/circle')
    expect(document.querySelector('[data-slot="variant-board"]')).not.toBeNull()
  })

  test('a change right before the switch is not lost', async () => {
    await open('#/create')
    await type(copy.name, 'Orbit')
    await click('Website icons')
    await click('Create icon')
    expect(document.querySelector<HTMLInputElement>('input[placeholder="My app"]')?.value).toBe(
      'Orbit',
    )
    expect(view.location.hash).toContain('name=Orbit')
  })

  const back = async (hash: string) => {
    view.history.replaceState(null, '', hash)
    await act(async () => void view.dispatchEvent(new view.Event('popstate')))
    await flush()
  }

  test('after Back each mode is found as it was left', async () => {
    await open('#/create')
    await type(copy.name, 'Second')
    await back('#/mono/github.com/circle')
    await click('Create icon')
    expect(view.location.hash).toContain('name=Second')
    await back('#/create/lucide/cat')
    await click('Website icons')
    expect(view.location.hash).toBe('#/mono/github.com/circle')
  })

  test('an upload the browser cannot store survives the switch', async () => {
    const own = Object.getOwnPropertyDescriptor(window, 'localStorage')
    const full = {
      getItem: (key: string) => (key === ONBOARDING_KEY ? 'done' : null),
      removeItem: () => undefined,
      setItem: () => {
        throw new Error('full')
      },
    }
    Object.defineProperty(window, 'localStorage', { value: full, configurable: true })
    try {
      await open('#/create')
      await drop('logo.svg')
      expect(document.body.textContent).toContain(copy.notKept)
      await click('Website icons')
      await click('Create icon')
      expect(document.body.textContent).toContain('logo.svg')
      expect(document.body.textContent).toContain(copy.notKept)
      expect(button(copy.undo).disabled).toBe(false)
    } finally {
      if (own) Object.defineProperty(window, 'localStorage', own)
      else Reflect.deleteProperty(window, 'localStorage')
    }
  })

  test('Back from a linked icon returns to the upload', async () => {
    await open('#/create')
    await drop('logo.svg')
    await back('#/create/lucide/cat')
    await back('#/create')
    await click('Upload')
    expect(document.body.textContent).toContain(copy.replace)
  })

  test('a linked icon survives a switch before the server has answered', async () => {
    about = () => new Response('', { status: 503 })
    await open('#/create/lucide/cat?name=Linked')
    await click('Website icons')
    await click('Create icon')
    expect(view.location.hash).toBe('#/create/lucide/cat?name=Linked')
  })

  test('an empty name stays empty, and what was undone stays at hand', async () => {
    await open('#/create')
    await type(copy.name, '')
    await type(copy.size, '80')
    await click(copy.undo)
    await click('Website icons')
    await click('Create icon')
    expect(document.querySelector<HTMLInputElement>('input[placeholder="My app"]')?.value).toBe('')
    expect(button(copy.redo).disabled).toBe(false)
  })

  test('Back finds the upload after a switch, but not one that was removed', async () => {
    await open('#/create')
    await drop('logo.svg')
    await back('#/color/github.com')
    await back('#/create/lucide/cat')
    await back('#/color/github.com')
    await back('#/create')
    await click('Upload')
    expect(document.body.textContent).toContain(copy.replace)
    await back('#/create/lucide/cat')
    await click(copy.remove)
    await back('#/create')
    await saved()
    expect(localStorage.getItem(UPLOAD_KEY)).toBeNull()
    expect(document.body.textContent).toContain(copy.drop)
  })

  test('a change right before a reload is kept', async () => {
    await open('#/create')
    await saved()
    await type(copy.name, 'Orbit')
    await act(async () => void view.dispatchEvent(new view.Event('pagehide')))
    expect(view.location.hash).toContain('name=Orbit')
  })

  test('an upload on its way does not replace an icon opened with Back', async () => {
    await open('#/create')
    let answer = (_: Response) => {}
    const made = await upload()
    upload = () => new Promise<Response>((resolve) => void (answer = resolve))
    await drop('logo.svg')
    await back('#/create/lucide/cat')
    answer(made)
    await flush()
    await saved()
    expect(view.location.hash).toStartWith('#/create/lucide/cat')
  })

  test('keeps the focus on the switch', async () => {
    await open('#/create')
    await click('Website icons')
    expect(document.activeElement?.textContent).toBe('Website icons')
    await click('Create icon')
    expect(document.activeElement?.textContent).toBe('Create icon')
  })

  test('the back button of the browser changes the mode', async () => {
    await open('#/create')
    view.location.hash = '#/color/github.com'
    await act(async () => void view.dispatchEvent(new view.Event('hashchange')))
    await flush()
    expect(document.querySelector('[data-slot="variant-board"]')).not.toBeNull()
  })
})

describe('when it is turned off', () => {
  test('says how to turn it on and leads back', async () => {
    about = () => Response.json({ enabled: false, max_bytes: 1 })
    await open('#/create')
    const notice = document.querySelector('[data-slot="create-off"]')!
    expect(notice.textContent).toContain(offCopy.title)
    expect(notice.textContent).toContain('FAVICONS_CREATE__ENABLED: "true"')
    await click('config.toml')
    expect(notice.textContent).toContain('[create]')
    await click(offCopy.back)
    expect(document.querySelector('[data-slot="variant-board"]')).not.toBeNull()
  })

  test('an older server counts as off, a silent one can be asked again', async () => {
    about = () => new Response('', { status: 404 })
    await open('#/create')
    expect(document.querySelector('[data-slot="create-off"]')).not.toBeNull()
    await click('Website icons')
    about = () => new Response('', { status: 503 })
    await click('Create icon')
    expect(document.body.textContent).toContain(copy.serverFailed)
    about = () => Response.json({ enabled: true, max_bytes: 10 })
    await click(copy.retry)
    expect(document.querySelector('[data-slot="artboard"]')).not.toBeNull()
  })

  test('an upload finds out that it was turned off meanwhile', async () => {
    await open('#/create')
    upload = () => new Response('', { status: 404 })
    await drop('logo.svg')
    expect(document.querySelector('[data-slot="create-off"]')).not.toBeNull()
  })
})

describe('the editor', () => {
  test('offers only icon sets, and only one style of a set at a time', async () => {
    await open('#/create')
    const chips = all('[aria-label="Icon sets"][role="group"] button').map((b) => b.textContent)
    expect(chips).toEqual(['phosphor', 'lucide', 'fluent-emoji'])
    const cells = () => all('[data-slot="icon-grid"] button').map((b) => b.title)
    expect(cells()).toEqual(['rocket-launch-fill', 'cat-fill'])
    await click('Bold')
    expect(cells()).toEqual(['rocket-launch-bold'])
    await click('Fill')
    await type(copy.search, 'cat')
    expect(cells()).toEqual(['cat-fill'])
    await click('cat-fill')
    await saved()
    expect(view.location.hash).toStartWith('#/create/phosphor/cat-fill?')
  })

  test('draws a change, undoes it and brings it back', async () => {
    await open('#/create')
    const before = artboard()
    expect(before).toContain('#ec4899')
    await type(copy.size, '80')
    expect(artboard()).toContain('scale(0.8)')
    await click(copy.undo)
    expect(artboard()).toBe(before)
    await click(copy.redo)
    expect(artboard()).toContain('scale(0.8)')
    expect(button(copy.redo).disabled).toBe(true)
  })

  test('picking what is already picked is not a step', async () => {
    await open('#/create')
    await type(copy.size, '80')
    await click(copy.undo)
    await click(copy.gradient)
    await click('Superellipse')
    expect(button(copy.redo).disabled).toBe(false)
  })

  test('dark gets its own colors only when they are changed', async () => {
    await open('#/create')
    expect(artboard()).not.toContain('prefers-color-scheme')
    await click('Dark')
    expect(document.body.textContent).toContain(copy.themeSame)
    await click('Solid')
    expect(document.body.textContent).toContain(copy.themeReset)
    await click(copy.themeReset)
    expect(document.body.textContent).toContain(copy.themeSame)
  })

  test('the name goes into the manifest', async () => {
    await open('#/create')
    await type(copy.name, 'Orbit')
    await click('Manifest')
    const code = document.querySelector('[data-slot="icon-set"] [data-slot="code-view"]')
    expect(code?.textContent).toContain('"name": "Orbit"')
  })

  test('an icon that does not load can be asked for again', async () => {
    broken = true
    await open('#/create/lucide/cat')
    expect(document.querySelector('[data-slot="artboard"]')?.textContent).toContain(copy.iconFailed)
    broken = false
    await click(copy.retry)
    expect(artboard()).toContain('<svg')
  })

  test('an icon of a set this server does not have is no error', async () => {
    broken = true
    await open('#/create/noto/cat')
    const board = document.querySelector('[data-slot="artboard"]')!
    expect(board.textContent).toContain(copy.noIcon)
    expect(board.getAttribute('role')).toBeNull()
    expect(document.querySelector('[role="alert"]')).toBeNull()
  })

  test('scrolling to the end of the icons shows more of them', async () => {
    const watching = new Set<() => void>()
    class Observer {
      seen: () => void
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        this.seen = () => callback([{ isIntersecting: true }])
      }
      observe() {
        watching.add(this.seen)
      }
      disconnect() {
        watching.delete(this.seen)
      }
    }
    const own = Object.getOwnPropertyDescriptor(globalThis, 'IntersectionObserver')
    Object.defineProperty(globalThis, 'IntersectionObserver', {
      value: Observer,
      configurable: true,
    })
    const scroll = async () => {
      expect(watching.size).toBe(1)
      await act(async () => [...watching][0]!())
      await flush()
    }
    try {
      more = Array.from({ length: 298 }, (_, i) => `shape-${i}`)
      await open('#/create/lucide/cat')
      const cells = () => all('[data-slot="icon-grid"] button').length
      expect(cells()).toBe(120)
      await scroll()
      expect(cells()).toBe(240)
      await scroll()
      expect(cells()).toBe(300)
      expect(watching.size).toBe(0)
      expect(all('button').some((b) => b.textContent === copy.more)).toBe(false)
      await type(copy.search, 'shape')
      await flush()
      expect(cells()).toBe(120)
      await click(copy.more)
      expect(cells()).toBe(240)
    } finally {
      if (own) Object.defineProperty(globalThis, 'IntersectionObserver', own)
      else Reflect.deleteProperty(globalThis, 'IntersectionObserver')
    }
  })

  test('one icon of the grid is always reachable with the keyboard', async () => {
    await open('#/create')
    const cells = () => all<HTMLButtonElement>('[data-slot="icon-grid"] button')
    cells()[0]!.focus()
    await act(async () => {
      const event = new view.KeyboardEvent('keydown', { key: 'End', bubbles: true })
      cells()[0]!.dispatchEvent(event as unknown as globalThis.Event)
    })
    expect(cells().map((cell) => cell.tabIndex)).toEqual([-1, 0])
    await type(copy.search, 'rocket')
    expect(cells().map((cell) => cell.tabIndex)).toEqual([0])
    await type(copy.search, '')
    expect(cells().filter((cell) => cell.tabIndex === 0)).toHaveLength(1)
  })

  test('undo works on a keyboard with another alphabet', async () => {
    await open('#/create')
    const before = artboard()
    await type(copy.size, '80')
    expect(artboard()).not.toBe(before)
    await act(async () => {
      const init = { key: 'я', code: 'KeyZ', metaKey: true, bubbles: true }
      view.dispatchEvent(new view.KeyboardEvent('keydown', init))
    })
    expect(artboard()).toBe(before)
  })

  test('without icon sets it starts with the upload', async () => {
    sets = []
    await open('#/create')
    expect(document.body.textContent).toContain(copy.drop)
    expect(document.querySelector('[data-slot="artboard"]')?.textContent).toContain(copy.empty)
  })

  test('no element carries two utilities that fight each other', async () => {
    const clashes = new Set<string>()
    const collect = () => {
      for (const element of all('[class]')) {
        const value = element.getAttribute('class') ?? ''
        const merged = new Set(merge(value).split(' '))
        const lost = value.split(' ').filter((name) => name && !merged.has(name))
        if (lost.length) clashes.add(`${lost.join(' ')} in ${value}`)
      }
    }
    await open('#/create')
    for (const name of ['Edit', 'Export', 'Source', copy.safeZone, 'None', 'Upload']) {
      await click(name)
      collect()
    }
    await drop('logo.svg')
    collect()
    upload = () => new Response('', { status: 404 })
    await drop('logo.svg')
    collect()
    expect([...clashes]).toEqual([])
  })
})

describe('an uploaded file', () => {
  test('replaces the icon, is remembered and can be removed', async () => {
    await open('#/create')
    await drop('logo.svg')
    expect(requests).toContain('POST /create')
    expect(document.body.textContent).toContain('logo.svg')
    expect(document.body.textContent).toContain(copy.traced)
    await saved()
    expect(view.location.hash).toBe('#/create')
    expect(localStorage.getItem(UPLOAD_KEY)).toContain('logo.svg')
    await act(async () => root.unmount())
    root = createRoot(document.getElementById('app')!)
    await open('#/create')
    expect(document.body.textContent).toContain('logo.svg')
    await click(copy.remove)
    await saved()
    expect(view.location.hash).toStartWith('#/create/phosphor/')
    expect(localStorage.getItem(UPLOAD_KEY)).toBeNull()
  })

  test('stays at hand after another icon is picked', async () => {
    await open('#/create')
    await drop('logo.svg')
    await click('Icon sets')
    await click('cat-fill')
    await saved()
    await act(async () => root.unmount())
    root = createRoot(document.getElementById('app')!)
    await open('#/create/lucide/cat')
    await click('Upload')
    expect(document.body.textContent).toContain('logo.svg')
    await click(copy.reuse)
    await saved()
    expect(view.location.hash).toBe('#/create')
    expect(document.body.textContent).toContain(copy.replace)
  })

  test('removed at once comes back with Undo, and an old error goes away', async () => {
    await open('#/create')
    await drop('logo.svg')
    upload = () => new Response('', { status: 422 })
    await drop('other.svg')
    expect(document.querySelector('[role="alert"]')).not.toBeNull()
    await click(copy.remove)
    expect(document.querySelector('[role="alert"]')).toBeNull()
    await click(copy.undo)
    expect(document.body.textContent).toContain(copy.replace)
    expect(document.querySelector('[role="alert"]')).toBeNull()
  })

  test('that is still on its way does not replace an icon picked meanwhile', async () => {
    await open('#/create')
    let answer = (_: Response) => {}
    const made = await upload()
    upload = () => new Promise<Response>((resolve) => void (answer = resolve))
    await drop('logo.svg')
    await click('Icon sets')
    await click('cat-fill')
    answer(made)
    await flush()
    await saved()
    expect(view.location.hash).toStartWith('#/create/phosphor/cat-fill?')
    await click('Upload')
    expect(document.body.textContent).toContain(copy.drop)
  })

  test('that cannot be read leaves the icon as it was', async () => {
    await open('#/create')
    const before = artboard()
    upload = () => new Response('', { status: 422 })
    await drop('logo.svg')
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      uploadProblems.unreadable('1 MB'),
    )
    expect(artboard()).toBe(before)
  })
})
