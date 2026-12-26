import { describe, expect, test } from 'bun:test'

import { renderToStaticMarkup } from 'react-dom/server'

import { StudioIcon } from './studio-icon.tsx'

const src = 'https://favicons.example/color/example.com'

function imgClass(html: string): string {
  return /<img[^>]*class="([^"]*)"/.exec(html)?.[1] ?? ''
}

describe('StudioIcon', () => {
  test('an image that has not loaded yet is hidden behind a spinner', () => {
    const html = renderToStaticMarkup(<StudioIcon src={src} loadingLabel="Fetching" />)
    expect(html).toContain('data-slot="spinner"')
    expect(html).toContain('aria-label="Fetching"')
    expect(imgClass(html)).toContain('opacity-0')
  })

  test('busy shows the spinner even without a source', () => {
    expect(renderToStaticMarkup(<StudioIcon busy />)).toContain('data-slot="spinner"')
    expect(renderToStaticMarkup(<StudioIcon />)).not.toContain('data-slot="spinner"')
  })

  test('a tinted icon paints through the mask and keeps a hidden image to watch loading', () => {
    const html = renderToStaticMarkup(<StudioIcon src={src} ink="#123456" />)
    expect(html).toContain('mask:url(')
    expect(imgClass(html)).toContain('hidden')
  })
})
