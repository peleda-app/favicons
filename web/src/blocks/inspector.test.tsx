import { describe, expect, test } from 'bun:test'

import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { DownloadActions, ExportPanel, ResponseDetails } from './inspector.tsx'

const noop = () => undefined

function render(node: ReactNode): string {
  return renderToStaticMarkup(<>{node}</>)
}

const LINK = 'https://favicons.page/color/discord.com'

const targets = [
  { id: 'html', label: 'HTML', group: 'Markup' },
  { id: 'css', label: 'CSS', group: 'Markup' },
  { id: 'react', label: 'React', group: 'Components' },
] as const

const sources = [
  { id: 'hosted', label: 'Hosted' },
  { id: 'offline', label: 'Offline' },
] as const

const modes = [
  { id: 'icon', label: 'Icon' },
  { id: 'mask', label: 'Mask' },
] as const

describe('ExportPanel', () => {
  test('shows every file with its name, code and its own copy button', () => {
    const html = render(
      <ExportPanel
        link={LINK}
        targets={targets}
        target="css"
        onTargetChange={noop}
        sources={sources}
        source="hosted"
        onSourceChange={noop}
        modes={modes}
        mode="icon"
        onModeChange={noop}
        hint="Loads the icon from favicons.page."
        files={[
          { name: 'favicons.css', language: 'css', code: '.favicons {}' },
          { name: 'usage.html', language: 'html', code: '<span></span>' },
        ]}
        copyLabel="Copy"
      />,
    )
    expect(html.match(/data-slot="export-file"/g)).toHaveLength(2)
    expect(html).toContain('favicons.css')
    expect(html).toContain('usage.html')
    expect(html).toContain('aria-label="Copy favicons.css"')
    expect(html).toContain('aria-label="Copy usage.html"')
    expect(html).toContain('aria-label="Mode"')
    expect(html).toContain('Loads the icon from favicons.page.')
  })

  test('starts with the link and groups the languages', () => {
    const html = render(
      <ExportPanel
        link={LINK}
        targets={targets}
        target="react"
        onTargetChange={noop}
        sources={sources.slice(0, 1)}
        source="hosted"
        onSourceChange={noop}
        files={[]}
      />,
    )
    expect(html).toContain(`>${LINK}<`)
    expect(html).toContain('aria-label="Copy link"')
    expect(html.match(/<optgroup/g)).toHaveLength(2)
  })

  test('a choice of one source is not shown', () => {
    const html = render(
      <ExportPanel
        link={LINK}
        targets={targets}
        target="react"
        onTargetChange={noop}
        sources={sources.slice(0, 1)}
        source="hosted"
        onSourceChange={noop}
        files={[]}
      />,
    )
    expect(html).not.toContain('Hosted')
    expect(html).not.toContain('aria-label="Mode"')
  })

  test('says it is fetching while the SVG to embed is on its way, and reports a failure', () => {
    const props = {
      link: LINK,
      targets,
      target: 'html' as const,
      onTargetChange: noop,
      sources,
      source: 'hosted' as const,
      onSourceChange: noop,
      files: null,
    }
    const pending = render(<ExportPanel {...props} pendingLabel="Fetching" />)
    expect(pending).toContain('role="status"')
    expect(pending).toContain('Fetching')
    const failed = render(<ExportPanel {...props} error="Failed" />)
    expect(failed).toContain('role="alert"')
    expect(failed).not.toContain('Fetching')
  })
})

describe('DownloadActions', () => {
  test('WebP and the archive appear only when offered', () => {
    const plain = render(<DownloadActions onDownload={noop} />)
    expect(plain).not.toContain('WebP')
    expect(plain).not.toContain('.zip')
    const full = render(
      <DownloadActions webp onDownload={noop} onDownloadAll={noop} zipHint="Every variant" />,
    )
    expect(full).toContain('>WebP<')
    expect(full).toContain('Download all (.zip)')
    expect(full).toContain('Every variant')
  })

  test('shows raster size picker and disables raster controls with a hint for auto tiles', () => {
    const html = render(
      <DownloadActions
        webp
        sizes={[16, 32, 512]}
        size={32}
        onSizeChange={noop}
        rasterDisabled
        rasterHint="Pick Light or Dark for PNG or WebP."
        onDownload={noop}
      />,
    )
    expect(html).toContain('aria-label="Raster size"')
    expect(html).toContain('32 px')
    expect(html).toContain('Pick Light or Dark for PNG or WebP.')
    const svgButton = /<button(?:(?!<button).)*?Download SVG/.exec(html)?.[0] ?? ''
    expect(svgButton).not.toBe('')
    expect(svgButton).not.toMatch(/ disabled[ >]/)
    const pngButton = /<button(?:(?!<button).)*?PNG/.exec(html)?.[0] ?? ''
    expect(pngButton).toMatch(/ disabled[ >]/)
    const webpButton = /<button(?:(?!<button).)*?WebP/.exec(html)?.[0] ?? ''
    expect(webpButton).toMatch(/ disabled[ >]/)
    const sizeButton = /<select[^>]*aria-label="Raster size"[^>]*>/.exec(html)?.[0] ?? ''
    expect(sizeButton).toMatch(/ disabled[ >]/)
  })

  test('everything is disabled while a download runs', () => {
    const html = render(
      <DownloadActions
        busy
        webp
        sizes={[16, 512]}
        size={512}
        onSizeChange={noop}
        onDownload={noop}
        onDownloadAll={noop}
      />,
    )
    expect(html.match(/ disabled[ >]/g)?.length).toBeGreaterThanOrEqual(4)
  })
})

describe('ResponseDetails', () => {
  test('renders license row when provided', () => {
    const html = render(
      <ResponseDetails
        status={200}
        rows={[
          { label: 'provenance', value: 'catalog' },
          { label: 'license', value: 'CC0-1.0' },
        ]}
      />,
    )
    expect(html).toContain('>license<')
    expect(html).toContain('>CC0-1.0<')
  })
})
