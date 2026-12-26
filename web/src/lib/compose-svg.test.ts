import { describe, expect, test } from 'bun:test'

import { innerSvg, sizeSvg, tintSvg } from './compose-svg.ts'

const icon =
  '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128"><path d="M0 0h128v128z" fill="#000"/></svg>'

describe('innerSvg', () => {
  test('places the icon and drops its own size', () => {
    const inner = innerSvg(icon, 48)
    expect(inner).toContain('width="48" height="48"')
    expect(inner).not.toContain('width="128"')
    expect(inner).toContain('viewBox="0 0 128 128"')
  })
  test('rejects non-SVG', () => {
    expect(innerSvg('<html></html>', 10)).toBeNull()
  })
})

describe('tintSvg', () => {
  test('paints the icon in one colour', () => {
    const svg = tintSvg(icon, { light: '#0d99ff' })
    expect(svg).toMatch(/\.c\w+i \[fill\]:not\(\[fill="none"\]\)/)
    expect(svg).toContain('{fill:#0d99ff!important}')
    expect(svg).toContain('viewBox="0 0 64 64" width="64" height="64"')
    expect(svg).not.toContain('prefers-color-scheme')
  })
  test('auto carries a colour per scheme', () => {
    const svg = tintSvg(icon, { light: '#17a349', dark: '#1ed760' }, 32)
    expect(svg).toContain('{fill:#17a349!important}')
    expect(svg).toMatch(/@media \(prefers-color-scheme:dark\)\{.*\{fill:#1ed760!important\}\}/)
    expect(svg).toContain('width="32" height="32"')
  })
  test('ignores colours that are not hex', () => {
    expect(tintSvg(icon, { light: 'red;}*{x' })).not.toContain('red')
  })
  test('rejects non-SVG', () => {
    expect(tintSvg('<html></html>', {})).toBeNull()
  })
})

describe('sizeSvg', () => {
  test('rewrites width and height to the target size while preserving viewBox', () => {
    const sized = sizeSvg(icon, 16)
    expect(sized).toContain('viewBox="0 0 128 128"')
    expect(sized).toContain('width="16" height="16"')
    expect(sized).not.toContain('width="128"')
  })

  test('adds width and height to a viewBox-only SVG', () => {
    const sized = sizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24v24z"/></svg>',
      32,
    )
    expect(sized).toContain('viewBox="0 0 24 24" width="32" height="32"')
  })

  test('synthesizes viewBox from numeric dimensions when missing', () => {
    const sized = sizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="32"/></svg>',
      16,
    )
    expect(sized).toContain('viewBox="0 0 64 64" width="16" height="16"')
    expect(sized).not.toContain('width="64"')
  })

  test('keeps self-closing root tags valid', () => {
    expect(sizeSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"/>', 48)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="48" height="48"/>',
    )
  })
})

describe('innerSvg sanitizing', () => {
  test('drops scripts, handlers, foreignObject and external links', () => {
    const inner = innerSvg(
      '<svg viewBox="0 0 8 8" onload="x()"><script>x()</script><foreignObject><p/></foreignObject><use href="https://a.b/c"/><use href="#k"/></svg>',
      8,
    )
    expect(inner).not.toMatch(/onload|script|foreignObject|https:/)
    expect(inner).toContain('href="#k"')
  })
})
