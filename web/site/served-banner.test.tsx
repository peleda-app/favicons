import { describe, expect, test } from 'bun:test'

import { renderToStaticMarkup } from 'react-dom/server'

import { ServedBanner } from './served-banner.tsx'
import { StarCount } from './star-count.tsx'

describe('ServedBanner', () => {
  test('shows the grouped count as data', () => {
    const html = renderToStaticMarkup(
      <ServedBanner count={225542} label="icons served" liveLabel="Live" />,
    )
    expect(html).toContain('value="225542"')
    expect(html).toContain('225,542')
    expect(html).toContain('icons served')
    expect(html).not.toContain('data-loading')
    expect(html).not.toContain('<a')
  })

  test('reserves the number with a placeholder while loading', () => {
    const html = renderToStaticMarkup(
      <ServedBanner
        count={undefined}
        label="icons served"
        liveLabel="Live"
        loadingLabel="Counting"
      />,
    )
    expect(html).toContain('data-loading="true"')
    expect(html).toContain('animate-pulse')
    expect(html).toContain('Counting')
  })

  test('fills the widest panel twice for a seamless loop and hides the icons from screen readers', () => {
    const html = renderToStaticMarkup(
      <ServedBanner count={1} label="icons served" liveLabel="Live" icons={['/a', '/b']} />,
    )
    const half = (html.match(/<img /g)?.length ?? 0) / 2
    expect(half * 30).toBeGreaterThanOrEqual(1024)
    expect(half % 2).toBe(0)
    expect(html).toContain(`marquee-start ${half * 4}s`)
    expect(html).toMatch(/data-slot="served-icons"[^>]*aria-hidden="true"/)
  })

  test('drops the strip without icons and shrinks a huge number', () => {
    const html = renderToStaticMarkup(
      <ServedBanner count={9_007_199_254_740_991} label="icons served" liveLabel="Live" />,
    )
    expect(html).not.toContain('served-icons')
    expect(html).toContain('text-lg')
    expect(html).not.toContain('text-3xl')
  })
})

describe('StarCount', () => {
  test('shows a short count with a spoken label', () => {
    const html = renderToStaticMarkup(<StarCount stars={1290} label="stars on GitHub" />)
    expect(html).toContain('1.2k')
    expect(html).toContain('stars on GitHub')
  })

  test('keeps its place with a placeholder while loading', () => {
    const html = renderToStaticMarkup(<StarCount stars={undefined} />)
    expect(html).toContain('data-loading="true"')
    expect(html).toContain('w-[3ch]')
  })

  test('disappears when the count is unavailable', () => {
    expect(renderToStaticMarkup(<StarCount stars={null} />)).toBe('')
  })
})
