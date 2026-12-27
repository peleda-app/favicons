import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { act } from 'preact/test-utils'
import { createRoot, type Root } from 'react-dom/client'
import { extendTailwindMerge } from 'tailwind-merge'

import { Studio } from './app.tsx'
import { snapAngle } from './blocks/create-edit.tsx'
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
let cutout: boolean
let hole: boolean

const headers = {
  'content-type': 'image/svg+xml',
  'x-icon-light-plate': '#ffffff',
  'x-icon-light-mono': '#111111',
  'x-icon-dark-plate': '#111111',
  'x-icon-dark-mono': '#ffffff',
}

const holeHeaders = {
  'x-icon-fill': 'bleed',
  'x-icon-cutout': '100 25 25 50 50',
  'x-icon-accent': '#e42f28',
  'x-icon-tile': '100 #00d632',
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
  return broken
    ? new Response('', { status: 404 })
    : new Response(SVG, {
        headers: {
          ...headers,
          ...(cutout ? { 'x-icon-mono-cutout': '80 25 25 50 50' } : {}),
          ...(hole ? holeHeaders : {}),
        },
      })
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
  cutout = false
  hole = false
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

describe('the sponsor link', () => {
  const last = () => document.querySelector('[data-slot="side-panel"]')?.lastElementChild
  const ends = () => {
    expect(last()?.getAttribute('data-slot')).toBe('panel-footer')
    expect(last()?.textContent).toBe('You run the server.I run on energy drinks.')
    expect(last()?.querySelector('a')?.getAttribute('href')).toContain(
      'utm_source=favicons-self-hosted',
    )
  }

  test('ends the left panel below the icon sets and the upload', async () => {
    await open('#/create')
    ends()
    await click(copy.upload)
    ends()
  })

  test('stays when the server has no icon sets', async () => {
    about = () => Response.json({ enabled: false, max_bytes: 1 })
    await open('#/create/github.com')
    expect(document.querySelector('[data-slot="sets-off"]')).not.toBeNull()
    ends()
  })
})

describe('an icon of a website', () => {
  const off = () => Response.json({ enabled: false, max_bytes: 1 })
  const card = () => document.querySelector('[data-slot="site-card"]')

  test('opens from the panel with its look and set, and Back returns to it', async () => {
    await open('#/mono/github.com/circle')
    await click('Desktop')
    await click('Open in editor')
    expect(view.location.hash).toStartWith(
      '#/create/github.com?name=Github&style=mono&shape=circle',
    )
    expect(card()?.textContent).toContain('From github.com')
    expect(artboard()).toContain('#111111')
    expect(button('Desktop').getAttribute('aria-checked')).toBe('true')
    expect(button('Edit').getAttribute('aria-checked')).toBe('true')
    await click('Website icons')
    expect(view.location.hash).toBe('#/mono/github.com/circle')
  })

  test('opened again it goes on where it was, another look starts anew', async () => {
    await open('#/mono/github.com/circle')
    await click('Open in editor')
    await type(copy.rotate, '30')
    await click('Website icons')
    await click('Open in editor')
    expect(view.location.hash).toContain('rotate=30')
    await click('Website icons')
    await click('Square')
    await click('Open in editor')
    expect(view.location.hash).not.toContain('rotate')
    expect(view.location.hash).toContain('shape=square')
    await click(copy.undo)
    await saved()
    expect(view.location.hash).toContain('rotate=30')
  })

  test('does not wipe the draft: Undo brings it back', async () => {
    await open('#/create')
    await type(copy.name, 'Draft')
    await saved()
    await act(async () => root.unmount())
    root = createRoot(document.getElementById('app')!)
    await open('#/color/github.com/circle')
    await click('Open in editor')
    expect(card()).not.toBeNull()
    await click(copy.undo)
    await saved()
    expect(view.location.hash).toContain('name=Draft')
  })

  test('works where creating icons is off, without sets and uploads', async () => {
    about = off
    sets = []
    await open('#/mono/github.com/circle')
    await click('Open in editor')
    expect(artboard()).toContain('<svg')
    expect(card()).not.toBeNull()
    expect(document.body.textContent).toContain(copy.onlySites)
    expect(document.querySelector('[data-slot="icon-grid"]')).toBeNull()
    await drop('logo.svg')
    expect(requests).not.toContain('POST /create')
    expect(card()).not.toBeNull()
    await click('Website icons')
    await click('Create icon')
    expect(document.querySelector('[data-slot="create-off"]')).toBeNull()
    view.history.replaceState(null, '', '#/create/lucide/cat')
    await act(async () => void view.dispatchEvent(new view.Event('popstate')))
    await flush()
    expect(document.querySelector('[data-slot="create-off"]')).not.toBeNull()
  })

  test('an icon of a set opens too where creating is off, but only from its page', async () => {
    about = off
    await open('#/color/lucide/cat/circle')
    await click('Open in editor')
    expect(view.location.hash).toStartWith('#/create/lucide/cat?')
    expect(artboard()).toContain('<svg')
  })

  test('Back returns to an icon of a set that was edited before another one', async () => {
    about = off
    await open('#/color/lucide/cat/circle')
    await click('Open in editor')
    const { hash } = view.location
    await click('Website icons')
    await act(async () => void (view.location.hash = '#/mono/github.com/circle'))
    await flush()
    await click('Open in editor')
    view.history.replaceState(null, '', hash)
    await act(async () => void view.dispatchEvent(new view.Event('popstate')))
    await flush()
    expect(document.querySelector('[data-slot="create-off"]')).toBeNull()
  })

  test('a saved icon of a website is found again where creating is off', async () => {
    about = off
    await open('#/mono/github.com/circle')
    await click('Open in editor')
    await type(copy.rotate, '30')
    await saved()
    await act(async () => root.unmount())
    root = createRoot(document.getElementById('app')!)
    await open('#/color/github.com/circle')
    await click('Create icon')
    expect(document.querySelector('[data-slot="create-off"]')).toBeNull()
    expect(artboard()).toContain('rotate(30)')
  })

  test('a name typed in the dialog is kept, and so is the edited icon', async () => {
    await open('#/mono/github.com/circle')
    await click('Download website icons (.zip)')
    await type('Site name', 'Acme')
    await click('Cancel')
    await click('Open in editor')
    await type(copy.rotate, '30')
    await click('Website icons')
    await click('Open in editor')
    expect(view.location.hash).toContain('name=Acme')
    expect(view.location.hash).toContain('rotate=30')
  })

  test('exports the icon on the canvas from its own dialog', async () => {
    await open('#/create/github.com')
    await click('Export SVG, PNG or WebP')
    const dialog = document.querySelector('dialog')!
    expect(dialog.open).toBe(true)
    expect(dialog.textContent).toContain('Export icon')
    expect(dialog.querySelector('[data-export]')).toBeNull()
    expect(dialog.textContent).not.toContain('All icons')
    await click('Cancel')
    expect(document.querySelector('dialog')).toBeNull()
    await act(async () =>
      document.querySelector<HTMLElement>('[data-slot="floating-export"]')!.click(),
    )
    expect(document.querySelector('dialog')?.open).toBe(true)
  })

  test('undo by keyboard waits until the dialog is closed', async () => {
    await open('#/create/github.com')
    await type(copy.rotate, '30')
    await click('Download website icons (.zip)')
    const undo = () =>
      act(async () => {
        const event = new view.Event('keydown', { bubbles: true })
        Object.assign(event, { key: 'z', code: 'KeyZ', ctrlKey: true })
        document.body.dispatchEvent(event as unknown as Event)
      })
    await undo()
    expect(artboard()).toContain('rotate(30)')
    await click('Cancel')
    await undo()
    expect(artboard()).not.toContain('rotate(30)')
  })

  test('a tile with holes is the background, and what shows through has its own colour', async () => {
    hole = true
    await open('#/color/github.com/square/light')
    await click('Open in editor')
    expect(artboard()).toMatch(/<path class="p-\w+" fill="#00d632"/)
    expect(artboard()).toMatch(/<rect class="w-\w+" fill="#ffffff" x="32" y="32"/)
    expect(all('input[aria-label="Icon color"]')).toHaveLength(1)
    expect(document.body.textContent).toContain(copy.covered)
    await type(copy.rotate, '45')
    expect(artboard()).toMatch(/<rect [^>]*rotate\(45\)/)
    expect(document.body.textContent).not.toContain(copy.covered)
  })

  test('a late answer of the server does not reset the editor', async () => {
    let answerNow = () => {}
    const held = new Promise<void>((resolve) => (answerNow = resolve))
    const ready = about
    about = (() => held.then(ready)) as unknown as typeof about
    await open('#/create/github.com?style=mono')
    await type(copy.size, '80')
    answerNow()
    await flush()
    expect(document.querySelector('[data-slot="icon-grid"]')).not.toBeNull()
    expect(artboard()).toContain('scale(0.8)')
  })

  test('that does not load can be asked for again', async () => {
    broken = true
    await open('#/create/github.com')
    expect(document.querySelector('[data-slot="artboard"]')?.textContent).toContain(copy.iconFailed)
    broken = false
    await click(copy.retry)
    expect(artboard()).toContain('<svg')
  })

  test('with the drawing cut out has no size and angle to change', async () => {
    cutout = true
    await open('#/mono/github.com/circle')
    await click('Open in editor')
    expect(document.body.textContent).toContain(copy.fixed)
    expect(all('label').some((l) => l.textContent === copy.rotate)).toBe(false)
    await click('None')
    await act(async () => {
      const input = document.querySelector<HTMLInputElement>('input[aria-label="Icon color"]')!
      expect(input.value).toBe('#111111')
      input.value = '#ff0000'
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(
      document.querySelector('[data-slot="artboard"] span[style]')?.getAttribute('style'),
    ).toMatch(/#ff0000|255, 0, 0/)
  })
})

test('the rotation is drawn, and Reset takes it back', async () => {
  await open('#/create')
  const before = artboard()
  await type(copy.rotate, '30')
  expect(artboard()).toContain('rotate(30)')
  expect(artboard()).toContain('#ec4899')
  await click(copy.resetPlace)
  expect(artboard()).toBe(before)
})

test('dragging sticks to eighths of a turn', () => {
  expect([43, 45, 48, 49, -2, -88, 178].map(snapAngle)).toEqual([45, 45, 45, 49, 0, -90, 180])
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

  test('has the same previews on the canvas as the websites, with the name', async () => {
    await open('#/create')
    const captions = () =>
      [...document.querySelectorAll('[data-slot="previews"] figcaption')].map((c) => c.textContent)
    const here = captions()
    expect(here).toHaveLength(8)
    const next = document.querySelector('[data-slot="previews"]')!.nextElementSibling!
    expect(next.querySelector('[data-slot="artboard"]')).not.toBeNull()
    await type(copy.name, 'Orbit')
    expect(document.querySelector('[data-slot="previews"]')!.textContent).toContain('Orbit')
    const strip = document.querySelector('[data-slot="preview-strip"]')!
    expect(strip.textContent).toContain('Orbit')
    expect(strip.nextElementSibling!.querySelector('[data-slot="artboard"]')).not.toBeNull()
    expect(document.querySelector('aside figure')).toBeNull()
    await click('Website icons')
    expect(captions()).toEqual([...here.slice(3), ...here.slice(0, 3)])
  })

  test('the canvas opens centred and goes to the previews when a set is picked', async () => {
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
    const at = () =>
      document.querySelector<HTMLElement>('[data-slot="pan-zoom-content"]')!.style.transform
    try {
      await open('#/create')
      box('[data-slot="pan-zoom-surface"]', { clientWidth: 1300, clientHeight: 900 })
      box('[data-slot="pan-zoom-content"]', { offsetWidth: 768, offsetHeight: 740 })
      box('[data-slot="preview-devices"]', {
        offsetLeft: 8,
        offsetTop: 8,
        offsetWidth: 752,
        offsetHeight: 340,
      })
      box('[data-tile="artboard"]', {
        offsetLeft: 224,
        offsetTop: 372,
        offsetWidth: 320,
        offsetHeight: 320,
      })
      await act(async () => seen.forEach((resize) => resize()))
      const start = at()
      const [x, y, scale] = start.match(/[\d.]+/g)!.map(Number)
      expect(x! + 384 * scale!).toBeCloseTo(650)
      expect(y! + 532 * scale!).toBeCloseTo(450)
      await act(async () => {
        const event = new view.WheelEvent('wheel', { deltaX: 0, deltaY: 300, cancelable: true })
        document
          .querySelector('[data-slot="pan-zoom-surface"]')!
          .dispatchEvent(event as unknown as globalThis.Event)
      })
      expect(at()).not.toBe(start)
      const away = at()
      await click('Mobile')
      await act(async () => void (await Bun.sleep(500)))
      expect(at()).not.toBe(away)
      const [, top, zoom] = at()
        .match(/[\d.]+/g)!
        .map(Number)
      expect(top! + 8 * zoom!).toBeCloseTo(64)
    } finally {
      globalThis.ResizeObserver = real
    }
  })

  test('the name goes into the manifest', async () => {
    await open('#/create')
    await type(copy.name, 'Orbit')
    await click('Download website icons (.zip)')
    expect(all('label').some((l) => l.textContent === 'Site name')).toBe(false)
    await click('site.webmanifest')
    const code = document.querySelector('dialog [aria-label="site.webmanifest"]')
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

describe('the safe zone', () => {
  test('is on at first and can be hidden', async () => {
    await open('#/create')
    await act(() => new Promise((done) => setTimeout(done, 20)))
    const zones = () => all('[data-slot="artboard"] [data-slot="safe-zone"]')
    expect(zones().length).toBeGreaterThan(0)
    for (const zone of zones()) expect(zone.querySelectorAll('path').length).toBeGreaterThan(0)
    await click(copy.safeZone)
    expect(zones()).toHaveLength(0)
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
