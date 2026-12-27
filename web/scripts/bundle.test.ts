import { describe, expect, test } from 'bun:test'

import { Glob } from 'bun'

import { bundle, root, withoutLegacyProperties } from './bundle.ts'

const NEEDS_RESET =
  /<(h[4-6]|ol|menu|table|hr|abbr|b|kbd|samp|small|sub|sup|progress|textarea|video|canvas|audio|iframe|embed|object)[\s>/]/g

describe('styles', () => {
  test('the reset covers every element the pages use', async () => {
    const found: string[] = []
    for await (const file of new Glob('{src,site}/**/*.tsx').scan(root)) {
      if (file.includes('.test.')) continue
      const text = await Bun.file(`${root}${file}`).text()
      for (const match of text.matchAll(NEEDS_RESET)) found.push(`${file}: <${match[1]}>`)
    }
    expect(found).toEqual([])
  })

  test.each(['src', 'site', 'docs'] as const)('%s ships no Tailwind leftovers', async (folder) => {
    const { css } = await bundle(folder)
    expect(css).not.toContain('@layer properties{')
    expect(css).not.toContain('progress{')
    expect(css).not.toMatch(
      /\.(?:blur|filter|inline|invisible|italic|outline|resize|table|transform|visible)\{/,
    )
    expect(css).toContain('@layer theme,base,utilities;')
    expect(css).toContain('-webkit-text-size-adjust:100%')
    expect(css).toContain('@property --tw-ring-shadow')
  })

  test('a hidden file of the download dialog keeps its place but is not drawn', async () => {
    const { css } = await bundle('src')
    expect(css).toMatch(/visibility:hidden/)
    expect(css).toMatch(/\[inert\]/)
  })

  test('only the fallback block is cut', () => {
    expect(
      withoutLegacyProperties('a{b:c}@layer properties{@supports (x:y){*{--z:0}}}d{e:f}'),
    ).toBe('a{b:c}d{e:f}')
    expect(() => withoutLegacyProperties('a{b:c}')).toThrow()
  })
})
