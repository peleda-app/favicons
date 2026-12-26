import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { act } from 'preact/test-utils'
import { createRoot, type Root } from 'react-dom/client'

import { useCatalogList } from '../data/catalogs.ts'
import { installWindow } from '../test-window.ts'
import { CatalogLayersLive, type CatalogLayersLiveProps } from './catalog-layers-live.tsx'
import { LayerList } from './layers-panel.tsx'

const ORIGIN = 'http://192.168.1.5:8080'
installWindow(`${ORIGIN}/`)

const lists: Record<string, string[]> = {
  selfhst: ['jellyfin', 'plex', 'immich', 'gitea', 'grafana', 'zzz-obscure'],
  own: ['one', 'two'],
  other: ['three'],
  'simple-icons': ['github', 'figma', 'discord', 'spotify'],
}
const names: Record<string, string> = {
  selfhst: 'selfh.st icons',
  own: 'Own icons',
  other: 'Other icons',
  'simple-icons': 'Simple Icons',
}
let requests: string[] = []
let broken: string | null = null
let root: Root

const fetcher = async (input: string) => {
  const path = new URL(input).pathname
  requests.push(path)
  if (path === '/catalogs.json')
    return Response.json(
      Object.entries(lists).map(([id, slugs]) => ({ id, name: names[id], count: slugs.length })),
    )
  const id = path.slice('/catalogs/'.length, -'.json'.length)
  if (id === broken) return new Response('', { status: 404 })
  return Response.json({ items: lists[id]?.map((slug) => ({ slug, name: slug })) })
}

async function flush() {
  for (let i = 0; i < 8; i++) await act(async () => void (await Bun.sleep(0)))
}

const picker = () => document.querySelector<HTMLButtonElement>('[role="combobox"]')!
const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')]
const active = () =>
  document.getElementById(picker().getAttribute('aria-activedescendant') ?? '')?.textContent
const stack = (node: Element) =>
  [...node.querySelectorAll('img')].map((image) => new URL(image.src).pathname)
const rows = () =>
  [...document.querySelectorAll('[data-slot="layer-row"]')].map((row) => row.textContent)

async function press(...keys: (string | KeyboardEventInit)[]) {
  for (const key of keys)
    await act(async () => {
      picker().dispatchEvent(
        new KeyboardEvent('keydown', {
          ...(typeof key === 'string' ? { key } : key),
          bubbles: true,
          cancelable: true,
        }),
      )
    })
  await flush()
}

async function click(node: HTMLElement) {
  await act(async () => node.click())
  await flush()
}

function Live(props: Omit<CatalogLayersLiveProps, 'list'>) {
  return <CatalogLayersLive {...props} list={useCatalogList(props)} />
}

beforeEach(async () => {
  requests = []
  broken = null
  document.body.innerHTML = '<div id="app"></div>'
  root = createRoot(document.getElementById('app')!)
  await act(async () =>
    root.render(
      <LayerList>
        <Live
          origin={ORIGIN}
          fetch={fetcher}
          selected=""
          onSelect={() => undefined}
          copy={{
            catalogs: 'Catalogs',
            filter: 'Filter',
            empty: '',
            failed: 'Failed',
            loading: '',
          }}
        />
      </LayerList>,
    ),
  )
  await flush()
})

afterEach(async () => {
  await act(async () => root.unmount())
})

describe('catalog picker', () => {
  test('closed, it shows four well-known icons of the current catalog in circles', () => {
    const shown = stack(picker())
    expect(shown).toHaveLength(4)
    expect(new Set(shown).size).toBe(4)
    for (const path of shown) expect(path).toMatch(/^\/color\/selfhst\/[a-z]+\/circle$/)
    expect(shown.join()).not.toContain('obscure')
    expect(picker().getAttribute('aria-expanded')).toBe('false')
    expect(options()).toHaveLength(0)
  })

  test('other catalogs are fetched on the first opening and only once', async () => {
    expect(requests).toEqual(['/catalogs.json', '/catalogs/selfhst.json'])
    await click(picker())
    expect(requests.toSorted()).toEqual([
      '/catalogs.json',
      '/catalogs/other.json',
      '/catalogs/own.json',
      '/catalogs/selfhst.json',
      '/catalogs/simple-icons.json',
    ])
    expect(options().map((option) => stack(option).length)).toEqual([4, 2, 1, 4])
    const before = options().map(stack)
    await click(picker())
    expect(options()).toHaveLength(0)
    await click(picker())
    expect(options().map(stack)).toEqual(before)
    await click(options()[3]!)
    expect(requests).toHaveLength(5)
  })

  test('a click chooses the catalog, closes the list and keeps the icons', async () => {
    await click(picker())
    const shown = stack(options()[3]!)
    await click(options()[3]!)
    expect(options()).toHaveLength(0)
    expect(picker().textContent).toBe('Simple Icons')
    expect(stack(picker())).toEqual(shown)
    expect(rows()).toContain('github')
  })

  test('a catalog that fails to load says so and is fetched again on the next opening', async () => {
    broken = 'own'
    await click(picker())
    expect(options()[1]?.querySelector('[data-slot="icon-stack"]')).toBeNull()
    await click(options()[1]!)
    expect(document.body.textContent).toContain('Failed')
    broken = null
    await click(picker())
    expect(rows()).toEqual(['one', 'two'])
    expect(stack(picker())).toHaveLength(2)
  })

  test('arrows, Home and End move inside the list and Enter chooses', async () => {
    await press('ArrowDown')
    expect(active()).toStartWith('selfh.st icons')
    await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown')
    expect(active()).toStartWith('Simple Icons')
    await press('Home')
    expect(active()).toStartWith('selfh.st icons')
    await press('End', 'ArrowUp', 'Enter')
    expect(picker().textContent).toBe('Other icons')
    expect(document.activeElement).toBe(picker())
  })

  test('typing jumps to a name', async () => {
    await press('s')
    expect(active()).toStartWith('Simple Icons')
    await press('Escape', 'o')
    expect(active()).toStartWith('Own icons')
  })

  test('typing on searches for more letters and the same letter cycles', async () => {
    await press('o', 't')
    expect(active()).toStartWith('Other icons')
    await press('Escape', 'o')
    expect(active()).toStartWith('Own icons')
    await press('o')
    expect(active()).toStartWith('Other icons')
    await press('o')
    expect(active()).toStartWith('Own icons')
  })

  test('Space chooses once the typing has paused', async () => {
    await press('ArrowDown', 'o')
    await Bun.sleep(550)
    await press(' ')
    expect(picker().textContent).toBe('Own icons')
  })

  test('Alt with an arrow opens the list and never moves to the icon rows', async () => {
    await press({ key: 'ArrowDown', altKey: true })
    expect(options()).toHaveLength(4)
    await press({ key: 'End', ctrlKey: true })
    expect(document.activeElement).toBe(picker())
  })

  test('a press outside closes it even when the focus stays', async () => {
    await click(picker())
    await act(async () => {
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    })
    expect(options()).toHaveLength(0)
  })

  test('the icon rows can be reached with Tab after every change of the catalog', async () => {
    const reachable = () => document.querySelectorAll('[data-slot="layer-row"][tabindex="0"]')
    expect(reachable()).toHaveLength(1)
    await click(picker())
    await click(options()[3]!)
    expect(reachable()).toHaveLength(1)
    expect(rows()[0]).toBe('github')
  })

  test('Escape and leaving the field close it without a change', async () => {
    await press('ArrowDown', 'End', 'Escape')
    expect(options()).toHaveLength(0)
    await click(picker())
    await act(async () => picker().blur())
    expect(options()).toHaveLength(0)
    expect(picker().textContent).toBe('selfh.st icons')
  })

  test('names the field and marks the chosen option for screen readers', async () => {
    const label = picker()
      .getAttribute('aria-labelledby')
      ?.split(' ')
      .map((id) => document.getElementById(id)?.textContent)
    expect(label).toEqual(['Catalogs', 'selfh.st icons'])
    await press('Enter')
    expect(options().map((option) => option.getAttribute('aria-selected'))).toEqual([
      'true',
      'false',
      'false',
      'false',
    ])
  })
})
