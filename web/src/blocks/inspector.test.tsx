import { describe, expect, test } from 'bun:test'

import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { ExportPanel, ResponseDetails } from './inspector.tsx'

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
