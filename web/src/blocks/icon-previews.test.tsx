import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { act } from 'preact/test-utils'
import { createRoot, type Root } from 'react-dom/client'

import { previewUrl } from '../lib/studio-grid.ts'
import { installWindow } from '../test-window.ts'
import { noPreview, PreviewBoard, type PreviewProps, PreviewStrip } from './icon-previews.tsx'

installWindow('https://icons.example/')

let root: Root
const props: PreviewProps = {
  preview: (variant, ground) => ({
    src: previewUrl('https://icons.example', 'github.com', variant, ground),
  }),
  variant: { style: 'color', shape: 'rounded', theme: 'auto' },
  palette: {
    fill: 'inset',
    light: { plate: '#f4f3f3', mono: '#181717', monoPlate: '#f3f2f2' },
    dark: { plate: '#ffffff', mono: '#d4d4d8', monoPlate: '#2f2d2d' },
  },
  colors: null,
  name: 'Github',
}
const pictures = () =>
  Object.fromEntries(
    [...document.querySelectorAll('figure')].map((scene) => [
      scene.querySelector('figcaption')!.textContent,
      [...scene.querySelectorAll('img')].map((img) => new URL(img.src).pathname),
    ]),
  )
const everywhere = {
  'Browser tabs': ['/color/github.com/rounded/light', '/color/github.com/rounded/dark'],
  iPhone: ['/color/github.com/square/light'],
  'iPhone, dark': ['/mono/github.com/square/dark'],
  Android: ['/color/github.com/square/light'],
  'Android, tint': [],
  macOS: ['/color/github.com/superellipse/light'],
  Windows: ['/color/github.com/rounded/light'],
  Linux: ['/color/github.com/rounded/light'],
}

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>'
  root = createRoot(document.getElementById('app')!)
})
afterEach(async () => {
  await act(async () => root.unmount())
})

describe('icon previews', () => {
  test('the board and the strip draw the same pictures', async () => {
    await act(async () => root.render(<PreviewBoard {...props} />))
    expect(pictures()).toEqual(everywhere)
    await act(async () => root.render(<PreviewStrip {...props} />))
    expect(pictures()).toEqual(everywhere)
  })

  test('the strip is for narrow screens and scrolls with the keyboard', async () => {
    await act(async () => root.render(<PreviewStrip {...props} />))
    const strip = document.querySelector<HTMLElement>('[data-slot="preview-strip"]')!
    expect(strip.className.split(' ')).toEqual(
      expect.arrayContaining(['lg:hidden', 'overflow-x-auto']),
    )
    expect(strip.tabIndex).toBe(0)
    expect(strip.getAttribute('aria-label')).toBe('Previews')
  })

  test('has no pictures before the icon is there', async () => {
    await act(async () => root.render(<PreviewStrip {...props} preview={noPreview} />))
    expect(document.querySelectorAll('img')).toHaveLength(0)
    expect(document.querySelectorAll('figure')).toHaveLength(8)
  })
})
