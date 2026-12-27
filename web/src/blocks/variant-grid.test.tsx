import { describe, expect, test } from 'bun:test'

import { renderToStaticMarkup } from 'react-dom/server'

import { SchemeSwap, TileExport, VariantGroup, VariantTile } from './variant-grid.tsx'

describe('VariantTile', () => {
  test('a selected tile is pressed and outlined in the accent, without corner handles', () => {
    const html = renderToStaticMarkup(
      <VariantTile
        title="Color · Auto"
        surface="checker"
        selected
        data-tile="color-rounded-auto"
      />,
    )
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('data-tile="color-rounded-auto"')
    expect(html).toContain('outline-accent')
    expect(html).toContain('outline-2')
    expect(html).not.toContain('selection-handles')
    expect(html).toContain('type="button"')
  })

  test('an unselected tile has no outline', () => {
    const html = renderToStaticMarkup(<VariantTile title="Mono · Dark" surface="dark" />)
    expect(html).toContain('aria-pressed="false"')
    expect(html).not.toContain('outline-accent')
  })

  test('light and dark surfaces switch the colour scheme, the checker keeps the page one', () => {
    expect(renderToStaticMarkup(<VariantTile title="L" surface="light" />)).toContain(
      'data-scheme="light"',
    )
    expect(renderToStaticMarkup(<VariantTile title="D" surface="dark" />)).toContain(
      'data-scheme="dark"',
    )
    const checker = renderToStaticMarkup(<VariantTile title="A" surface="checker" />)
    expect(checker).not.toContain('data-scheme')
    expect(checker).toContain('conic-gradient')
  })

  test('the caption is shown under the icon', () => {
    const html = renderToStaticMarkup(<VariantTile title="L" surface="light" caption="Discord" />)
    expect(html).toContain('Discord')
  })
})

describe('VariantGroup', () => {
  test('a heading and one fixed column per theme, with no column headers', () => {
    const html = renderToStaticMarkup(<VariantGroup title="Rounded" columns={3} />)
    expect(html).toContain('<h2')
    expect(html).toContain('Rounded')
    expect(html).toContain('repeat(3, 14rem)')
  })
})

describe('SchemeSwap', () => {
  test('renders both versions and lets the system scheme pick one', () => {
    const html = renderToStaticMarkup(<SchemeSwap light={<i>sun</i>} dark={<i>moon</i>} />)
    expect(html).toContain('sun')
    expect(html).toContain('moon')
    expect(html).toContain('[@media(prefers-color-scheme:dark)]:hidden')
    expect(html).toContain('hidden [@media(prefers-color-scheme:dark)]:contents')
  })
})

describe('TileExport', () => {
  test('sits above the tile hit area and outside the select button', () => {
    const html = renderToStaticMarkup(
      <VariantTile
        title="Mono · Dark"
        surface="dark"
        data-tile="mono-circle-dark"
        actions={<TileExport label="Export: Mono · Circle · Dark" onClick={() => undefined} />}
      />,
    )
    const select = /<button[^>]*aria-pressed[^>]*>.*?<\/button>/.exec(html)?.[0] ?? ''
    expect(select).toContain('Mono · Dark')
    expect(select).not.toContain('tile-export')
    expect(html).toContain('aria-label="Export: Mono · Circle · Dark"')
    expect(html).toContain('relative z-10 ms-auto')
    expect(html).toContain('group-focus-within/tile:opacity-100')
    expect(html).toContain('[@media(hover:none)]:opacity-100')
    expect(html.indexOf('tile-export')).toBeLessThan(html.indexOf('data-scheme'))
  })
})
