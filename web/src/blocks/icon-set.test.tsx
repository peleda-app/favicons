import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { act } from 'preact/test-utils'
import { createRoot, type Root } from 'react-dom/client'

import type { IconPalette } from '../lib/icon-meta.ts'
import type { IconSetInput } from '../lib/icon-set.ts'
import { previewUrl } from '../lib/studio-grid.ts'
import { installWindow } from '../test-window.ts'
import { IconSetSection, type IconSetSectionProps } from './icon-set.tsx'

installWindow('https://icons.example/')

const palette: IconPalette = {
  fill: 'inset',
  light: { plate: '#f4f3f3', mono: '#181717', monoPlate: '#f3f2f2' },
  dark: { plate: '#ffffff', mono: '#d4d4d8', monoPlate: '#2f2d2d' },
}
let root: Root
let downloads: IconSetInput[] = []

async function draw(change: Partial<IconSetSectionProps> = {}) {
  await act(async () =>
    root.render(
      <IconSetSection
        preview={(variant, ground) => ({
          src: previewUrl('https://icons.example', 'github.com', variant, ground),
        })}
        colors={null}
        domain="github.com"
        variant={{ style: 'color', shape: 'rounded', theme: 'auto' }}
        palette={palette}
        ready
        onDownload={(input) => downloads.push(input)}
        {...change}
      />,
    ),
  )
}

const page = () => document.body.textContent ?? ''
const press = (text: string) =>
  act(async () =>
    [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!.click(),
  )
const type = (label: string, value: string) =>
  act(async () => {
    const id = [...document.querySelectorAll('label')].find((l) => l.textContent === label)!.htmlFor
    const field = document.getElementById(id) as HTMLInputElement
    field.value = value
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
const pictures = () => [...document.querySelectorAll('img')].map((img) => new URL(img.src).pathname)

beforeEach(() => {
  downloads = []
  document.body.innerHTML = '<div id="app"></div>'
  root = createRoot(document.getElementById('app')!)
})
afterEach(async () => {
  await act(async () => root.unmount())
})

describe('icon set', () => {
  test('starts with the website and shows it in tabs and on phones', async () => {
    await draw()
    expect(pictures()).toEqual([
      '/color/github.com/rounded/light',
      '/color/github.com/rounded/dark',
      '/color/github.com/square/light',
      '/color/github.com/square/light',
    ])
    expect(page()).toContain('href="/favicon.ico"')
  })

  test('the name and the folder go into the code and the download', async () => {
    await draw()
    await type('Site name', 'My site')
    await type('Folder', 'static')
    expect(page()).toContain('href="/static/icon.svg"')
    await press('Manifest')
    expect(page()).toContain('"My site"')
    await press('Download website icons (.zip)')
    expect(downloads).toMatchObject([{ set: 'website', name: 'My site', folder: 'static' }])
  })

  test('another icon brings its own name back, the folder stays', async () => {
    await draw()
    await type('Site name', '')
    await type('Folder', '/static')
    await press('Manifest')
    expect(page()).toContain('"Github"')
    await type('Site name', 'My site')
    await draw({ domain: 'discord.com' })
    expect(page()).toContain('"Discord"')
    expect(page()).toContain('/static/icon-192.png')
  })

  test('mobile shows the dark and the themed icon and needs no code', async () => {
    await draw()
    await press('Mobile')
    expect(pictures()).toContain('/mono/github.com/square/dark')
    expect(page()).toContain('Assets.xcassets')
    expect(document.querySelector('[data-slot="code-view"]')).toBeNull()
    await press('Download mobile icons (.zip)')
    expect(downloads[0]?.set).toBe('mobile')
  })

  test('desktop has settings for Tauri and Electron', async () => {
    await draw()
    await press('Desktop')
    expect(pictures()).toContain('/color/github.com/superellipse/light')
    expect(page()).toContain('tauri.conf.json')
    await press('Electron')
    expect(page()).toContain('build/icons/icon.icns')
  })

  test('warns when the icon is lost on its background or was traced', async () => {
    await draw({ traced: true })
    expect(page()).not.toContain('Hard to see')
    expect(page()).not.toContain('traced')
    await draw({ traced: true, variant: { style: 'color', shape: 'none', theme: 'auto' } })
    expect(page()).toContain('Hard to see on a dark background')
    await press('Desktop')
    expect(page()).toContain('traced')
  })

  test('waits for the icon and reports a failure', async () => {
    await draw({ ready: false, error: 'The server did not answer.' })
    expect(pictures()).toEqual([])
    expect(document.querySelector('[data-slot="code-view"]')).toBeNull()
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('did not answer')
    await press('Download website icons (.zip)')
    expect(downloads).toEqual([])
  })
})
