import { describe, expect, test } from 'bun:test'

import { renderToStaticMarkup } from 'react-dom/server'

import { IconPreview } from './studio-canvas.tsx'

describe('IconPreview', () => {
  test('renders the active icon on light, dark and checker surfaces without pan/zoom controls', () => {
    const light = renderToStaticMarkup(
      <IconPreview title="Color · Superellipse · Light" surface="light" caption="Discord">
        <i>icon</i>
      </IconPreview>,
    )
    expect(light).toContain('data-slot="icon-preview"')
    expect(light).toContain('data-scheme="light"')
    expect(light).toContain('Color · Superellipse · Light')
    expect(light).toContain('Discord')
    expect(light).toContain('<i>icon</i>')
    expect(light).not.toContain('zoom-controls')

    const dark = renderToStaticMarkup(
      <IconPreview title="Mono · Circle · Dark" surface="dark">
        <i>icon</i>
      </IconPreview>,
    )
    expect(dark).toContain('data-scheme="dark"')

    const checker = renderToStaticMarkup(
      <IconPreview title="Color · Superellipse · Auto" surface="checker">
        <i>icon</i>
      </IconPreview>,
    )
    expect(checker).not.toContain('data-scheme')
    expect(checker).toContain('conic-gradient')
  })
})
