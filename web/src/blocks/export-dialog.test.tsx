import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { act } from 'preact/test-utils'
import { useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { exportCopy as copy } from '../content/studio.ts'
import { gridVariants, previewUrl, tileKey } from '../lib/studio-grid.ts'
import type { StudioVariant } from '../lib/studio.ts'
import { installWindow } from '../test-window.ts'
import {
  defaultExport,
  ExportDialog,
  type ExportDialogProps,
  type ExportRequest,
  type ExportTab,
} from './export-dialog.tsx'

installWindow('https://icons.example/')

let root: Root
let asked: ExportRequest[] = []
let closed = 0

function Harness(props: Partial<ExportDialogProps>) {
  const [choice, setChoice] = useState(defaultExport)
  const [variant, setVariant] = useState<StudioVariant>({
    style: 'mono',
    shape: 'circle',
    theme: 'auto',
  })
  const [tab, setTab] = useState<ExportTab>('files')
  return (
    <ExportDialog
      file="discord.com"
      variant={variant}
      onVariant={setVariant}
      tab={tab}
      onTab={setTab}
      tiles={gridVariants()}
      labelOf={tileKey}
      preview={(variant, ground) => ({
        src: previewUrl('https://icons.example', 'discord.com', variant, ground),
      })}
      choice={choice}
      onChoice={setChoice}
      webp
      busy={false}
      failed={false}
      onDownload={(request) => asked.push(request)}
      onClose={() => closed++}
      {...props}
    />
  )
}

const draw = (props: Partial<ExportDialogProps> = {}) =>
  act(async () => root.render(<Harness {...props} />))
const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('dialog button')]
const named = (text: string) => buttons().find((b) => b.textContent?.trim() === text)!
const press = (text: string) => act(async () => named(text).click())
const pressed = () =>
  buttons()
    .filter((b) => b.dataset.export && b.getAttribute('aria-pressed') === 'true')
    .map((b) => b.dataset.export)
const footer = () => document.querySelector('dialog footer p')!.textContent

beforeEach(() => {
  asked = []
  closed = 0
  document.body.innerHTML = '<div id="app"></div>'
  root = createRoot(document.getElementById('app')!)
})
afterEach(async () => {
  await act(async () => root.unmount())
})

describe('export dialog', () => {
  test('opens with the given icon as one SVG', async () => {
    await draw()
    expect(pressed()).toEqual(['mono-circle-auto'])
    expect(footer()).toBe('discord.com-mono-circle.svg')
    expect(named('512').disabled).toBe(true)
    await press(copy.download)
    expect(asked).toEqual([
      {
        variant: { style: 'mono', shape: 'circle', theme: 'auto' },
        formats: ['svg'],
        sizes: [512],
      },
    ])
  })

  test('takes several formats and sizes, and says what comes out', async () => {
    await draw()
    await press('PNG')
    expect(document.body.textContent).toContain(copy.twice)
    await press('SVG')
    await press('32')
    expect(footer()).toBe('4 files in discord.com-mono-circle.zip')
    await press(copy.download)
    expect(asked[0]).toMatchObject({ formats: ['png'], sizes: [32, 512] })
  })

  test('another icon can be picked, and a fixed theme has one raster', async () => {
    await draw()
    await press('PNG')
    await press('SVG')
    await act(async () =>
      document.querySelector<HTMLElement>('[data-export="color-square-dark"]')!.click(),
    )
    expect(pressed()).toEqual(['color-square-dark'])
    expect(footer()).toBe('discord.com-color-square-dark-512.png')
    expect(document.body.textContent).not.toContain(copy.twice)
  })

  test('every icon has a tooltip with its name, kept inside the window', async () => {
    await draw()
    const tips = [...document.querySelectorAll<HTMLElement>('dialog [data-slot="tooltip"]')]
    expect(tips.map((tip) => tip.textContent)).toEqual(gridVariants().map(tileKey))
    expect(tips[0]!.className).toContain('start-0')
    expect(tips[1]!.className).toContain('left-1/2')
    expect(tips[5]!.className).toContain('end-0')
  })

  test('all icons go into one archive in the picked formats', async () => {
    await draw()
    await press(copy.all)
    expect(pressed()).toHaveLength(26)
    expect(footer()).toBe('26 files in discord-com.zip')
    await press('PNG')
    await press(copy.allSizes)
    expect(footer()).toBe(`${26 + 19 * 9} files in discord-com.zip`)
    await press(copy.oneSize)
    expect(footer()).toBe('45 files in discord-com.zip')
    await press(copy.download)
    expect(asked[0]).toEqual({ variant: null, formats: ['svg', 'png'], sizes: [512] })
    await act(async () =>
      document.querySelector<HTMLElement>('[data-export="color-circle-light"]')!.click(),
    )
    expect(pressed()).toEqual(['color-circle-light'])
  })

  test('without a format or a size there is nothing to download', async () => {
    await draw()
    await press('SVG')
    expect(footer()).toBe(copy.nothing)
    expect(named(copy.download).disabled).toBe(true)
    await press('PNG')
    expect(named(copy.download).disabled).toBe(false)
    await press('512')
    expect(named(copy.download).disabled).toBe(true)
  })

  test('WebP is offered only when the browser writes it', async () => {
    await draw({ webp: false, choice: { formats: ['webp'], sizes: [512] } })
    expect(named('WebP')).toBeUndefined()
    expect(named(copy.download).disabled).toBe(true)
  })

  test('tells how the download goes, and only about this one', async () => {
    await draw({ failed: true })
    expect(document.querySelector('dialog [role="alert"]')).toBeNull()
    await draw({ busy: true })
    expect(document.body.textContent).toContain(copy.waiting)
    await draw()
    await press(copy.download)
    await draw({ busy: true })
    expect(document.body.textContent).toContain(copy.making('discord.com-mono-circle.svg'))
    await draw({ failed: true })
    expect(document.querySelector('dialog [role="alert"]')?.textContent).toBe(copy.failed)
    await press(copy.retry)
    expect(asked).toHaveLength(2)
    await draw()
    expect(document.body.textContent).toContain(copy.started('discord.com-mono-circle.svg'))
    await press('PNG')
    expect(document.body.textContent).not.toContain('has started')
  })

  test('a change during a download does not hide how it ended', async () => {
    await draw()
    await press(copy.download)
    await draw({ busy: true })
    await press('PNG')
    expect(document.body.textContent).toContain(copy.making('discord.com-mono-circle.svg'))
    await draw({ failed: true })
    expect(document.querySelector('dialog [role="alert"]')?.textContent).toBe(copy.failed)
    await press('PNG')
    expect(document.querySelector('dialog [role="alert"]')).toBeNull()
  })

  test('opened during a download, it still reports a failure', async () => {
    await draw({ busy: true })
    await draw({ failed: true })
    expect(document.querySelector('dialog [role="alert"]')?.textContent).toBe(copy.failed)
  })

  test('a picture format without a size is not dropped in silence', async () => {
    await draw()
    await press('PNG')
    await press('512')
    expect(footer()).toBe(copy.nothing)
    expect(named(copy.download).disabled).toBe(true)
    expect(document.body.textContent).not.toContain(copy.twice)
  })

  test('waits for the icon', async () => {
    await draw({ ready: false })
    expect(named(copy.download).disabled).toBe(true)
  })

  test('an icon without a plate is drawn for the dark window', async () => {
    const grounds: string[] = []
    await draw({
      preview: (tile, ground) => {
        if (tile.shape === 'none') grounds.push(ground)
        return {}
      },
    })
    expect(new Set(grounds)).toEqual(new Set(['dark']))
  })

  test('without code there are no tabs', async () => {
    await draw()
    expect(named(copy.code)).toBeUndefined()
  })

  test('the code has its own tab, for one icon only, and is copied from the footer', async () => {
    let text = ''
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value: string) => void (text = value) },
    })
    const inert = () => document.querySelector('[data-code]')!.closest('[inert]') !== null
    await draw({ code: <i data-code />, codeText: '<img>' })
    expect(inert()).toBe(true)
    await press(copy.all)
    await press(copy.code)
    expect(inert()).toBe(false)
    expect(pressed()).toEqual(['mono-circle-auto'])
    expect(named(copy.all).disabled).toBe(true)
    expect(named(copy.download)).toBeUndefined()
    expect(footer()).toBe(copy.codeHint)
    await press(copy.copyCode)
    expect(text).toBe('<img>')
    await press(copy.files)
    expect(pressed()).toHaveLength(26)
    expect(named(copy.download).disabled).toBe(false)
  })

  test('on a narrow screen the code comes before the icons, also for the keyboard', async () => {
    const real = window.matchMedia
    const first = () =>
      document
        .querySelector('[data-code]')!
        .compareDocumentPosition(document.querySelector('[data-export]')!) &
      Node.DOCUMENT_POSITION_FOLLOWING
    await draw({ code: <i data-code /> })
    await press(copy.code)
    expect(first()).toBeFalsy()
    await press(copy.files)
    window.matchMedia = ((query: string) => ({ matches: query.includes('48rem') })) as never
    try {
      await press(copy.code)
      expect(first()).toBeTruthy()
      await press(copy.files)
      expect(first()).toBeFalsy()
    } finally {
      window.matchMedia = real
    }
  })

  test('code in several files has no single copy button', async () => {
    await draw({ code: <i data-code /> })
    await press(copy.code)
    expect(named(copy.copyCode)).toBeUndefined()
    await press(copy.close)
    expect(closed).toBe(1)
  })

  test('with a single icon there is nothing to choose from', async () => {
    await draw({ tiles: undefined, labelOf: undefined })
    expect(document.body.textContent).toContain(copy.titleOne)
    expect(named(copy.all)).toBeUndefined()
    await press(copy.cancel)
    expect(closed).toBe(1)
  })
})
