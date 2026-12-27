import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test'

import { render } from 'preact'
import { act } from 'preact/test-utils'

import { installWindow } from '../src/test-window.ts'
import { MoreProjects, RETRY_MS, ROTATE_MS, SETTLE_MS } from './more-projects.tsx'
import type { Project } from './projects.ts'

installWindow('https://favicons.page/')

const project = (name: string, change: Partial<Project> = {}): Project => ({
  name,
  title: name.toUpperCase(),
  description: `About ${name}`,
  url: `https://${name}.example/`,
  icon: `https://stats.favicons.page/${name}/icon.svg`,
  accent: '#3ddc84',
  glow: [],
  stars: 0,
  ...change,
})
const three = [project('a', { stars: 1290 }), project('b', { icon: null }), project('c')]
const STEP = 300

let reduced = false
let hidden = false
let scrolled: ScrollToOptions[] = []
const saved = globalThis.matchMedia

const root = () => document.getElementById('app')!
const block = () => document.querySelector<HTMLElement>('[data-slot="more-projects"]')
const track = () => document.querySelector<HTMLElement>('[data-slot="project-track"]')!
const slides = () => [...track().children] as HTMLElement[]
const shown = () => slides().findIndex((slide) => !slide.hasAttribute('inert') && !slide.inert)
const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
const click = (label: string) => act(() => button(label)!.click())
const pass = (ms: number) => act(() => void jest.advanceTimersByTime(ms))
const send = (target: Element, type: string, init: object = {}) =>
  act(() => void target.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), init)))

async function draw(projects: readonly Project[] | undefined) {
  await act(() => render(<MoreProjects projects={projects} />, root()))
  if (!document.querySelector('[data-slot="project-track"]')) return
  slides().forEach((slide, i) =>
    Object.defineProperty(slide, 'offsetLeft', { value: i * STEP, configurable: true }),
  )
  track().scrollTo = ((options: ScrollToOptions) => {
    scrolled.push(options)
    track().scrollLeft = options.left ?? 0
  }) as typeof HTMLElement.prototype.scrollTo
}

beforeEach(() => {
  jest.useFakeTimers()
  reduced = false
  hidden = false
  scrolled = []
  globalThis.matchMedia = (() => ({
    matches: reduced,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof matchMedia
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => (hidden ? 'hidden' : 'visible'),
  })
  document.body.innerHTML = '<div id="app"></div>'
})

afterEach(async () => {
  await act(() => render(null, root()))
  jest.useRealTimers()
  globalThis.matchMedia = saved
  Reflect.deleteProperty(document, 'visibilityState')
})

describe('cards', () => {
  test('on the canvas the block keeps its height when the projects arrive', async () => {
    const heading = () => block()!.querySelector('h2')!.parentElement!.className
    await act(() => render(<MoreProjects projects={undefined} board />, root()))
    const before = heading()
    const skeleton = document.querySelector('[data-slot="project-skeleton"]')!.className
    await act(() => render(<MoreProjects projects={three} board />, root()))
    expect(before).toContain('min-h-6')
    expect(heading()).toBe(before)
    const [caption, tile] = block()!.querySelector('a')!.children
    expect(caption!.className).toContain('min-h-6')
    for (const box of [skeleton, tile!.className]) expect(box).toContain('h-26')
  })

  test('on the canvas they are tiles with the title as the caption', async () => {
    await act(() => render(<MoreProjects projects={three} board />, root()))
    expect(block()!.querySelector('h2')!.className).toContain('text-sm')
    expect(slides()).toHaveLength(3)
    const [caption, tile] = block()!.querySelector('a')!.children
    expect(caption!.textContent).toBe('A1.2k stars on GitHub')
    expect(tile!.textContent).toBe('About a')
    expect(tile!.getAttribute('style')).toBe('--project: #3ddc84;')
    expect(tile!.className).toContain('var(--project)')
    expect(tile!.className).toContain('ring-border')
  })

  test('a skeleton while loading, nothing when the list is empty', async () => {
    await draw(undefined)
    expect(document.querySelector('[data-slot="project-skeleton"]')).not.toBeNull()
    expect(document.querySelectorAll('button, a')).toHaveLength(0)
    await draw([])
    expect(block()).toBeNull()
  })

  test('the card is a link with stars only above zero', async () => {
    await draw(three)
    const [first, second] = slides().map((slide) => slide.querySelector('a')!)
    expect(first!.getAttribute('href')).toBe('https://a.example/')
    expect(first!.getAttribute('target')).toBe('_blank')
    expect(first!.getAttribute('rel')).toBe('noopener')
    expect(first!.textContent).toContain('1.2k')
    expect(second!.textContent).not.toContain('stars')
    expect(second!.querySelector('img')).toBeNull()
  })

  test('names the carousel and the place of every card', async () => {
    await draw(three)
    expect(block()!.getAttribute('aria-roledescription')).toBe('carousel')
    expect(block()!.getAttribute('aria-label')).toBe('More projects')
    expect(slides().map((slide) => slide.getAttribute('aria-label'))).toEqual([
      '1 of 3',
      '2 of 3',
      '3 of 3',
    ])
  })

  test('hidden text of a card stays inside the track and does not widen the panel', async () => {
    await draw(three)
    const texts = [...track().querySelectorAll('.sr-only')]
    expect(texts.length).toBeGreaterThan(0)
    for (const text of texts) expect(track().contains(text.closest('.relative'))).toBe(true)
  })

  test('one card needs no buttons and does not move', async () => {
    await draw([project('a')])
    await pass(ROTATE_MS * 3)
    expect(document.querySelectorAll('button')).toHaveLength(0)
    expect(scrolled).toEqual([])
  })
})

describe('icons', () => {
  const image = () => slides()[0]!.querySelector('img')
  const plate = () => slides()[0]!.querySelector('[data-slot="project-plate"]')
  const fail = () => send(image()!, 'error')
  const icon = 'https://stats.favicons.page/a/icon.svg'

  test('an icon that failed is loaded twice more before the letter', async () => {
    await draw([project('a')])
    expect(image()!.src).toBe(icon)
    for (const [i, delay] of RETRY_MS.entries()) {
      await fail()
      expect(image()).toBeNull()
      expect(plate()!.textContent).toBe('')
      await pass(delay - 1)
      expect(image()).toBeNull()
      await pass(1)
      expect(plate()).toBeNull()
      expect(image()!.src).toBe(`${icon}?retry=${i + 1}`)
    }
    await fail()
    expect(plate()!.textContent).toBe('A')
    await pass(60_000)
    expect(image()).toBeNull()
  })

  test('waits 2 and then 10 seconds', () => {
    expect(RETRY_MS).toEqual([2000, 10_000])
  })

  test('an icon that loads on a retry stays', async () => {
    await draw([project('a')])
    await fail()
    await pass(RETRY_MS[0])
    await send(image()!, 'load')
    await pass(60_000)
    expect(image()!.src).toBe(`${icon}?retry=1`)
  })

  test('one failed icon leaves the others alone', async () => {
    await draw(three)
    await fail()
    expect(slides()[2]!.querySelector('img')!.src).toBe('https://stats.favicons.page/c/icon.svg')
  })

  test('a project without an icon has its letter at once', async () => {
    await draw([project('a', { icon: null })])
    expect(plate()!.textContent).toBe('A')
  })
})

describe('buttons', () => {
  test('turn one card and go round', async () => {
    await draw(three)
    expect(shown()).toBe(0)
    await click('Next project')
    expect(shown()).toBe(1)
    await click('Next project')
    await click('Next project')
    expect(shown()).toBe(0)
    await click('Previous project')
    expect(shown()).toBe(2)
    expect(scrolled.map(({ left }) => left)).toEqual([STEP, 2 * STEP, 0, 2 * STEP])
  })

  test('count from the card on screen right after a swipe', async () => {
    await draw(three)
    track().scrollLeft = STEP
    await send(track(), 'scroll')
    await click('Next project')
    expect(shown()).toBe(2)
    await send(track(), 'pointerdown')
    track().scrollLeft = STEP
    await send(track(), 'scroll')
    await click('Previous project')
    expect(shown()).toBe(0)
  })

  test('scrolling with the keyboard keeps the focus in the carousel', async () => {
    await draw(three)
    await act(() => slides()[0]!.querySelector('a')!.focus())
    track().scrollLeft = STEP
    await send(track(), 'scroll')
    await pass(SETTLE_MS)
    expect(document.activeElement).toBe(slides()[1]!.querySelector('a'))
  })

  test('stop the rotation for good', async () => {
    await draw(three)
    await click('Next project')
    await pass(ROTATE_MS * 3)
    expect(shown()).toBe(1)
    expect(button('Play')).not.toBeNull()
  })
})

describe('rotation', () => {
  test('shows the next card, silently', async () => {
    await draw(three)
    expect(track().getAttribute('aria-live')).toBe('off')
    await pass(ROTATE_MS)
    expect(shown()).toBe(1)
    await send(track(), 'scroll')
    await pass(SETTLE_MS)
    await pass(ROTATE_MS * 2)
    expect(shown()).toBe(0)
  })

  test('has a pause button', async () => {
    await draw(three)
    await click('Pause')
    await pass(ROTATE_MS * 2)
    expect(shown()).toBe(0)
    expect(track().getAttribute('aria-live')).toBe('polite')
    await click('Play')
    await pass(ROTATE_MS)
    expect(shown()).toBe(1)
  })

  test('waits while the pointer, a finger or the focus is inside', async () => {
    await draw(three)
    const link = slides()[0]!.querySelector('a')!
    for (const [target, on, off] of [
      [block()!, 'pointerenter', 'pointerleave'],
      [link, 'touchstart', 'touchend'],
      [link, 'focusin', 'focusout'],
    ] as const) {
      const before = shown()
      await send(target, on, { pointerType: 'mouse' })
      await pass(ROTATE_MS * 2)
      expect(shown()).toBe(before)
      await send(target, off)
      await pass(ROTATE_MS)
      expect(shown()).toBe((before + 1) % 3)
    }
  })

  test('waits when the window loses the focus and the card keeps it', async () => {
    await draw(three)
    const link = slides()[0]!.querySelector('a')!
    await act(() => link.focus())
    await send(link, 'focusin')
    await send(link, 'focusout')
    await pass(ROTATE_MS * 2)
    expect(shown()).toBe(0)
  })

  test('waits in a hidden tab', async () => {
    await draw(three)
    hidden = true
    await pass(ROTATE_MS * 3)
    expect(shown()).toBe(0)
    hidden = false
    await pass(ROTATE_MS)
    expect(shown()).toBe(1)
  })

  test('ends when somebody scrolls by hand', async () => {
    await draw(three)
    track().scrollLeft = 2 * STEP
    await send(track(), 'scroll')
    await pass(SETTLE_MS)
    expect(shown()).toBe(2)
    await pass(ROTATE_MS * 3)
    expect(shown()).toBe(2)
    expect(scrolled).toEqual([])
  })

  test('goes on after the browser stopped drawing in the middle of a turn', async () => {
    await draw(three)
    const jump = track().scrollTo
    track().scrollTo = (() => void (track().scrollLeft = 100)) as typeof jump
    await pass(ROTATE_MS)
    hidden = true
    await send(track(), 'scroll')
    await pass(SETTLE_MS * 3)
    expect(shown()).toBe(1)
    hidden = false
    track().scrollTo = jump
    await pass(SETTLE_MS)
    expect(track().scrollLeft).toBe(STEP)
    await send(track(), 'scroll')
    await pass(SETTLE_MS)
    expect(button('Pause')).not.toBeNull()
    await pass(ROTATE_MS)
    expect(shown()).toBe(2)
  })

  test('a swipe during a turn wins over it', async () => {
    await draw(three)
    await pass(ROTATE_MS)
    await send(track(), 'pointerdown')
    track().scrollLeft = 2 * STEP
    await send(track(), 'scroll')
    await pass(SETTLE_MS)
    expect(shown()).toBe(2)
    expect(button('Play')).not.toBeNull()
  })

  test('does not exist with reduced motion', async () => {
    reduced = true
    await draw(three)
    await pass(ROTATE_MS * 3)
    expect(shown()).toBe(0)
    expect(button('Pause')).toBeNull()
    await click('Next project')
    expect(scrolled).toEqual([{ left: STEP, behavior: 'auto' }])
  })
})
