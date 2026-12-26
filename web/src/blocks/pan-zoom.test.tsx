import { describe, expect, test } from 'bun:test'

import { renderToStaticMarkup } from 'react-dom/server'

import { PanZoomSurface, ZoomControls } from './pan-zoom.tsx'

const noop = () => undefined

describe('PanZoomSurface', () => {
  test('the content carries the view as a transform from the top-left corner', () => {
    const html = renderToStaticMarkup(
      <PanZoomSurface view={{ x: 10, y: -5, scale: 0.5 }} onViewChange={noop}>
        <span>tile</span>
      </PanZoomSurface>,
    )
    expect(html).toContain('transform:translate(10px, -5px) scale(0.5)')
    expect(html).toContain('transform-origin:0 0')
    expect(html).toContain('data-ready="true"')
  })

  test('content stays invisible until it has been fitted', () => {
    const html = renderToStaticMarkup(
      <PanZoomSurface view={{ x: 0, y: 0, scale: 1 }} ready={false} onViewChange={noop} />,
    )
    expect(html).toContain('opacity-0')
    expect(html).not.toContain('data-ready')
  })
})

describe('ZoomControls', () => {
  test('shows the percentage and names every button', () => {
    const html = renderToStaticMarkup(
      <ZoomControls
        scale={1.25}
        onZoomIn={noop}
        onZoomOut={noop}
        onFit={noop}
        canZoomIn={false}
        zoomInLabel="Bigger"
      />,
    )
    expect(html).toContain('125%')
    expect(html).toContain('aria-label="Bigger"')
    expect(html).toContain('aria-label="Zoom out"')
    expect(html).toContain('aria-label="Fit to screen"')
    expect(html).toMatch(/aria-label="Bigger"[^>]*disabled|disabled[^>]*aria-label="Bigger"/)
  })
})
