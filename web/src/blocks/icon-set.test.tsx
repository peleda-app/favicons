import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { act } from 'preact/test-utils'
import { createRoot, type Root } from 'react-dom/client'

import type { IconPalette } from '../lib/icon-meta.ts'
import type { IconSetInput } from '../lib/icon-set.ts'
import { previewUrl } from '../lib/studio-grid.ts'
import { installWindow } from '../test-window.ts'
import { ExportSection, type ExportSectionProps } from './icon-set.tsx'

installWindow('https://icons.example/')

const palette: IconPalette = {
  fill: 'inset',
  light: { plate: '#f4f3f3', mono: '#181717', monoPlate: '#f3f2f2' },
  dark: { plate: '#ffffff', mono: '#d4d4d8', monoPlate: '#2f2d2d' },
}
let root: Root
let downloads: IconSetInput[] = []
let pictures = 0

async function draw(change: Partial<ExportSectionProps> = {}) {
  await act(async () =>
    root.render(
      <ExportSection
        preview={(variant, ground) => ({
          src: previewUrl('https://icons.example', 'github.com', variant, ground),
        })}
        colors={null}
        domain="github.com"
        variant={{ style: 'color', shape: 'rounded', theme: 'auto' }}
        palette={palette}
        ready
        onDownload={(input) => downloads.push(input)}
        onPicture={() => pictures++}
        {...change}
      />,
    ),
  )
}

const page = () => document.body.textContent ?? ''
const press = (text: string) =>
  act(async () =>
    [...document.querySelectorAll('button')]
      .find((b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === text)!
      .click(),
  )
const type = (label: string, value: string) =>
  act(async () => {
    const id = [...document.querySelectorAll('label')].find((l) => l.textContent === label)!.htmlFor
    const field = document.getElementById(id) as HTMLInputElement
    field.value = value
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
const drawn = () => [...document.querySelectorAll('img')].map((img) => new URL(img.src).pathname)

beforeEach(() => {
  downloads = []
  pictures = 0
  document.body.innerHTML = '<div id="app"></div>'
  root = createRoot(document.getElementById('app')!)
})
afterEach(async () => {
  await act(async () => root.unmount())
})

describe('icon set', () => {
  test('lists every export in one block and leaves the previews to the canvas', async () => {
    await draw()
    const rows = [...document.querySelectorAll('ul [data-slot="export-row"]')]
    expect(
      rows.map((row) => [...row.querySelectorAll('span > span')].map((s) => s.textContent)),
    ).toEqual([
      ['Website', 'Browsers and home screens'],
      ['Mobile', 'iOS, Android'],
      ['Desktop', 'macOS, Windows, Linux'],
      ['Single picture', 'SVG, PNG or WebP'],
    ])
    expect(document.querySelectorAll('h2')).toHaveLength(1)
    expect(drawn()).toEqual([])
    expect(document.querySelector('dialog')).toBeNull()
  })

  test('a single picture is left to its own window', async () => {
    await draw()
    await act(async () =>
      [...document.querySelectorAll<HTMLElement>('[data-slot="export-row"]')].at(-1)!.click(),
    )
    expect(pictures).toBe(1)
    expect(document.querySelector('dialog')).toBeNull()
  })

  test('tells once that a download failed, whichever it was', async () => {
    const alerts = () => [...document.querySelectorAll('[role="alert"]')].map((a) => a.textContent)
    await draw({ pictureError: 'The download failed.' })
    expect(alerts()).toEqual(['The download failed.'])
    await draw({ error: 'The download failed.', pictureError: 'The download failed.' })
    expect(alerts()).toEqual(['The download failed.'])
  })

  test('the button opens the dialog, and the download waits for the settings', async () => {
    await draw()
    await press('Download website icons (.zip)')
    expect(downloads).toEqual([])
    expect(document.querySelector('dialog')?.open).toBe(true)
    expect(page()).toContain('Your website icons')
    expect(page()).not.toContain('are ready')
    expect(page()).toContain('href="/favicon.ico"')
    expect(page()).toContain('icon-maskable-512.png')
    await type('Site name', 'My site')
    await type('Folder', 'static')
    await press('Download (.zip)')
    expect(downloads).toMatchObject([{ set: 'website', name: 'My site', folder: 'static' }])
    expect(page()).toContain('Your website icons are ready')
    expect(page()).toContain('github-com-website.zip')
    await press('Done')
    expect(document.querySelector('dialog')).toBeNull()
  })

  test('cancel closes it without a download', async () => {
    await draw()
    await press('Download website icons (.zip)')
    await press('Cancel')
    expect(document.querySelector('dialog')).toBeNull()
    expect(downloads).toEqual([])
  })

  test('both files keep their place, so switching does not change the height', async () => {
    await draw()
    await press('Download website icons (.zip)')
    const views = () =>
      [...document.querySelectorAll('dialog [data-slot="code-view"]')].map((view) => [
        view.getAttribute('aria-label'),
        view.closest('[inert]') === null,
      ])
    expect(views()).toEqual([
      ['index.html', true],
      ['site.webmanifest', false],
    ])
    await press('site.webmanifest')
    expect(views()).toEqual([
      ['index.html', false],
      ['site.webmanifest', true],
    ])
  })

  test('a new name or folder changes the code and asks for another download', async () => {
    const changed = 'The name or the folder has changed'
    await draw()
    await press('Download website icons (.zip)')
    await press('Download (.zip)')
    expect(page()).not.toContain(changed)
    await type('Site name', 'My site')
    await type('Folder', 'static')
    expect(page()).toContain('href="/static/icon.svg"')
    expect(page()).toContain(changed)
    await press('site.webmanifest')
    expect(page()).toContain('"My site"')
    await press('Download again')
    expect(downloads[1]).toMatchObject({ name: 'My site', folder: 'static' })
    expect(page()).not.toContain(changed)
  })

  test('says that it is busy, and a failure can be tried again', async () => {
    await draw()
    await press('Download website icons (.zip)')
    await press('Download (.zip)')
    await draw({ busy: true })
    expect(page()).toContain('Making github-com-website.zip')
    expect(page()).not.toContain('are ready')
    await draw({ error: 'The download failed.' })
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(1)
    expect(page()).not.toContain('are ready')
    await press('Try again')
    expect(downloads).toHaveLength(2)
  })

  test('is outside the panel, so a hidden panel cannot hide it', async () => {
    await draw()
    await press('Download website icons (.zip)')
    expect(document.querySelector('dialog')?.parentElement).toBe(document.body)
  })

  test('the dialog opened again during a download still tells how it ended', async () => {
    await draw()
    await press('Download website icons (.zip)')
    await press('Download (.zip)')
    await press('Done')
    await draw({ busy: true })
    await press('Download website icons (.zip)')
    await draw({ error: 'The download failed.' })
    expect(document.querySelector('dialog [role="alert"]')?.textContent).toBe(
      'The download failed.',
    )
  })

  test('a running download of another set is not taken for this one', async () => {
    await draw()
    await press('Download mobile icons (.zip)')
    await press('Download (.zip)')
    await draw({ busy: true })
    await press('Done')
    await press('Download desktop icons (.zip)')
    expect(page()).toContain('Finishing the previous download')
    expect(page()).not.toContain('desktop.zip')
    await draw({ busy: false })
    expect(page()).not.toContain('are ready')
    await press('Download (.zip)')
    expect(downloads.map(({ set }) => set)).toEqual(['mobile', 'desktop'])
    expect(page()).toContain('github-com-desktop.zip')
  })

  test('the start of a download keeps the focus in the dialog', async () => {
    await draw()
    await press('Download website icons (.zip)')
    document.querySelector<HTMLElement>('dialog input')!.focus()
    await press('Download (.zip)')
    expect(document.activeElement?.tagName).toBe('H2')
  })

  test('asks for the name only where it can be set', async () => {
    await draw({ title: 'Orbit' })
    await press('Download website icons (.zip)')
    expect(page()).toContain('Set the folder, then download.')
    expect(page()).not.toContain('Site name')
  })

  test('a file dropped on it does not replace the page, a dropped text is kept', async () => {
    await draw()
    await press('Download website icons (.zip)')
    const prevented = (types: string[]) => {
      const event = new Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', { value: { types } })
      document.querySelector('dialog input')!.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(prevented(['Files'])).toBe(true)
    expect(prevented(['text/plain'])).toBe(false)
  })

  test('selecting text does not close it, a click beside it does', async () => {
    await draw()
    await press('Download website icons (.zip)')
    const dialog = document.querySelector('dialog')!
    const drag = (from: Element) =>
      act(async () => {
        from.dispatchEvent(new Event('pointerdown', { bubbles: true }))
        dialog.dispatchEvent(new Event('click', { bubbles: true }))
      })
    await drag(dialog.querySelector('pre, h2')!)
    expect(document.querySelector('dialog')).not.toBeNull()
    await drag(dialog)
    expect(document.querySelector('dialog')).toBeNull()
  })

  test('another icon brings its own name back, the folder stays', async () => {
    await draw()
    await press('Download website icons (.zip)')
    await type('Site name', '')
    await type('Folder', '/static')
    await press('site.webmanifest')
    expect(page()).toContain('"Github"')
    await type('Site name', 'My site')
    await draw({ domain: 'discord.com' })
    expect(page()).toContain('"Discord"')
    expect(page()).toContain('/static/icon-192.png')
  })

  test('mobile shows the dark and the themed icon and needs no code', async () => {
    await draw()
    await press('Download mobile icons (.zip)')
    await press('Download (.zip)')
    expect(downloads[0]?.set).toBe('mobile')
    expect(page()).toContain('Assets.xcassets')
    expect(document.querySelector('[data-slot="code-view"]')).toBeNull()
  })

  test('desktop has settings for Tauri and Electron', async () => {
    await draw()
    await press('Download desktop icons (.zip)')
    expect(page()).toContain('tauri.conf.json')
    await press('Electron')
    expect(page()).toContain('build/icons/icon.icns')
  })

  test('warns when the icon is lost on its background or was traced', async () => {
    await draw({ traced: true })
    expect(page()).not.toContain('Hard to see')
    expect(page()).not.toContain('traced')
    await draw({ traced: true, variant: { style: 'color', shape: 'none', theme: 'auto' } })
    expect(page().split('Hard to see on a dark background')).toHaveLength(2)
    expect(page()).not.toContain('traced')
    await press('Download desktop icons (.zip)')
    const dialog = document.querySelector('dialog')?.textContent
    expect(dialog).toContain('Hard to see on a dark background')
    expect(dialog).toContain('traced')
  })

  test('waits for the icon and reports a failure', async () => {
    await draw({ ready: false, error: 'The server did not answer.' })
    expect(drawn()).toEqual([])
    expect(document.querySelector('[data-slot="code-view"]')).toBeNull()
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('did not answer')
    for (const row of document.querySelectorAll<HTMLButtonElement>('[data-slot="export-row"]'))
      expect(row.disabled).toBe(true)
    expect(downloads).toEqual([])
  })
})
