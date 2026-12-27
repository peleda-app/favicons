import { describe, expect, test } from 'bun:test'

import {
  bareUrl,
  cssModes,
  hostedUrl,
  iconClass,
  iconSlug,
  resolveSource,
  type SnippetFile,
  type SnippetRequest,
  snippetFiles,
  snippetHint,
  snippetSources,
  snippetSvgUrls,
  snippetTargets,
  sourcesFor,
  svgDataUri,
} from './export-snippets.ts'
import type { IconPalette } from './icon-meta.ts'
import { gridVariants, tileKey } from './studio-grid.ts'
import type { StudioVariant } from './studio.ts'

const palette: IconPalette = {
  fill: 'inset',
  light: { plate: '#eff0f8', text: '#5a67f2', mono: '#5a67f2', monoPlate: '#ededf8' },
  dark: { plate: '#191b2e', text: '#6b77f3', mono: '#7a85f5', monoPlate: '#20223c' },
}

const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">\n  <path fill="#5865f2" d="M0 0h24v24z"/>\n</svg>'

const base: SnippetRequest = {
  origin: 'https://favicons.page',
  domain: 'discord.com',
  variant: { style: 'color', shape: 'superellipse', theme: 'auto' },
  palette,
  target: 'html',
  source: 'hosted',
  cssMode: 'icon',
  svg: () => svg,
}

function files(request: Partial<SnippetRequest>): readonly SnippetFile[] {
  const result = snippetFiles({ ...base, ...request })
  if (result.kind !== 'files') throw new Error(`pending: ${result.urls.join(', ')}`)
  return result.files
}

function all(request: Partial<SnippetRequest>): string {
  return files(request)
    .map((file) => file.code)
    .join('\n')
}

const bareMono: StudioVariant = { style: 'mono', shape: 'none', theme: 'auto' }
const clientTargets = ['react', 'vue', 'svelte', 'element', 'js'] as const

describe('class names', () => {
  test('domains and catalog paths become one safe class', () => {
    expect(iconClass('discord.com')).toBe('favicons--discord-com')
    expect(iconClass('selfhst/jellyfin')).toBe('favicons--selfhst-jellyfin')
    expect(iconSlug('GitHub.COM')).toBe('github-com')
  })

  test('IDN domains are written as punycode', () => {
    expect(iconSlug('bücher.example')).toBe('xn-bcher-kva-example')
    expect(iconSlug('xn--bcher-kva.example')).toBe('xn-bcher-kva-example')
  })

  test('hostile input never escapes the class', () => {
    const hostile = [
      'a"><script>alert(1)</script>.com',
      'selfhst/a"b{}c',
      '../../etc/passwd',
      '---',
      '',
      '   ',
      '\u0000‮.com',
      'x'.repeat(500),
      'a{color:red}',
    ]
    for (const value of hostile) {
      const name = iconClass(value)
      expect(name).toMatch(/^favicons--[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(name.length).toBeLessThanOrEqual('favicons--'.length + 64)
    }
    expect(iconSlug('---')).toBe('icon')
  })
})

describe('sources', () => {
  test('HTML and CSS offer Hosted and Offline; Markdown, frameworks and curl only Hosted', () => {
    expect(snippetSources.map((s) => s.id)).toEqual(['hosted', 'offline'])
    expect(sourcesFor('html')).toEqual(['hosted', 'offline'])
    expect(sourcesFor('css')).toEqual(['hosted', 'offline'])
    for (const target of [...clientTargets, 'markdown', 'curl'] as const)
      expect(sourcesFor(target)).toEqual(['hosted'])
  })

  test('a source the target does not offer falls back to the first one it does', () => {
    expect(resolveSource('react', 'offline')).toBe('hosted')
    expect(resolveSource('markdown', 'offline')).toBe('hosted')
    expect(resolveSource('css', 'offline')).toBe('offline')
  })
})

describe('every target, source, mode and tile', () => {
  test('gives files, with the icon class in HTML and CSS', () => {
    for (const variant of gridVariants())
      for (const { id: target } of snippetTargets)
        for (const { id: source } of snippetSources)
          for (const { id: cssMode } of cssModes) {
            const out = files({ variant, target, source, cssMode })
            expect(out.length).toBeGreaterThan(0)
            for (const file of out) {
              expect(file.code.trim()).not.toBe('')
              expect(file.code).not.toContain('undefined')
              expect(file.code).not.toContain('null')
            }
            const names = out.map((f) => f.name)
            expect(new Set(names).size).toBe(names.length)
          }
  })

  test('HTML and CSS never use inline styles', () => {
    for (const variant of gridVariants())
      for (const target of ['html', 'css'] as const)
        for (const { id: source } of snippetSources)
          for (const { id: cssMode } of cssModes) {
            const code = all({ variant, target, source, cssMode })
            expect(code).not.toMatch(/\sstyle=/)
          }
  })

  test('framework snippets load the icon through the client, never a baked response', () => {
    for (const variant of gridVariants())
      for (const target of clientTargets) {
        const code = all({ variant, target, source: 'offline' })
        expect(code).toContain('favicons.page')
        expect(code).not.toContain('<svg')
        expect(code).not.toContain('data:image')
        expect(code).not.toContain('https://favicons.page/color/')
        expect(code).not.toContain('https://favicons.page/mono/')
      }
  })

  test('each tile gets its own snippet', () => {
    for (const target of ['html', 'css', 'react'] as const) {
      const seen = new Map<string, string>()
      for (const variant of gridVariants()) {
        const code = all({ variant, target })
        const other = [...seen.entries()].find(([, value]) => value === code)
        expect(other?.[0]).toBeUndefined()
        seen.set(tileKey(variant), code)
      }
    }
  })
})

const servedPlates = gridVariants().filter((variant) => variant.shape !== 'none')

describe('hosted plates the API serves', () => {
  test('HTML is exactly one image of the API URL, with no CSS', () => {
    for (const variant of servedPlates) {
      const out = files({ variant, target: 'html' })
      expect(out).toHaveLength(1)
      expect(out[0]?.code).toBe(
        `<img src="${hostedUrl({ ...base, variant })}" width="40" height="40" alt="Discord">`,
      )
    }
  })

  test('CSS is one rule on the API URL', () => {
    for (const variant of servedPlates) {
      const css = files({ variant, target: 'css' })[0]?.code ?? ''
      expect(css.match(/\{/g)).toHaveLength(1)
      expect(css).toContain(`url("${hostedUrl({ ...base, variant })}")`)
      expect(css).not.toMatch(/--favicons|::after|mask|light-dark/)
    }
  })

  test('Markdown is one image link', () => {
    for (const variant of servedPlates)
      expect(all({ variant, target: 'markdown' })).toBe(
        `![Discord](${hostedUrl({ ...base, variant })})`,
      )
  })

  test('framework components pass shape and theme and need no CSS file', () => {
    for (const variant of servedPlates)
      for (const target of clientTargets) {
        const out = files({ variant, target })
        expect(out).toHaveLength(1)
        expect(out[0]?.code).not.toContain('favicons-tint')
        expect(out[0]?.code).toContain(variant.shape)
        if (variant.theme !== 'auto') expect(out[0]?.code).toContain(variant.theme)
      }
  })
})

describe('HTML', () => {
  test('a hosted plated icon is one image tag', () => {
    const [file] = files({ variant: { ...base.variant, theme: 'dark' } })
    expect(file).toEqual({
      name: 'index.html',
      language: 'html',
      code: '<img src="https://favicons.page/color/discord.com/superellipse/dark" width="40" height="40" alt="Discord">',
    })
  })

  test('offline embeds the SVG as a data URI', () => {
    const code = all({ source: 'offline' })
    expect(code).toStartWith('<img src="data:image/svg+xml,')
    expect(code).not.toContain('https://favicons.page')
  })

  test('an offline mono icon embeds the tinted SVG', () => {
    const code = decodeURIComponent(all({ variant: bareMono, source: 'offline' }))
    expect(code).toContain('fill:#5a67f2!important')
    expect(code).toContain('fill:#7a85f5!important')
  })

  test('a hosted mono icon uses a class with shared CSS', () => {
    const out = files({ variant: bareMono })
    expect(out.map((f) => f.name)).toEqual(['favicons.css', 'index.html'])
    expect(out[1]?.code).toBe(
      '<span class="favicons favicons--discord-com" role="img" aria-label="Discord"></span>',
    )
    expect(out[0]?.code).toContain('--favicons-ink: light-dark(#5a67f2, #7a85f5);')
  })
})

describe('CSS', () => {
  test('a plate the API serves is one self-contained rule, no shared CSS', () => {
    const [css, usage] = files({ target: 'css' })
    expect(css?.code).toBe(
      [
        '.favicons--discord-com {',
        '  display: inline-block;',
        '  inline-size: 40px;',
        '  block-size: 40px;',
        '  vertical-align: middle;',
        '  background-position: center;',
        '  background-size: contain;',
        '  background-repeat: no-repeat;',
        '  background-image: url("https://favicons.page/color/discord.com/superellipse");',
        '}',
      ].join('\n'),
    )
    expect(usage?.code).toBe(
      '<span class="favicons--discord-com" role="img" aria-label="Discord"></span>',
    )
  })

  test('a tinted mono icon keeps the shared rule that draws it', () => {
    const css = all({ target: 'css', variant: bareMono })
    expect(css).toContain('.favicons::after {')
    expect(css).toContain('class="favicons favicons--discord-com"')
  })

  test('offline uses the data URI', () => {
    const offline = all({ target: 'css', source: 'offline' })
    expect(offline).toContain('background-image: url("data:image/svg+xml,')
    expect(offline).not.toContain('https://favicons.page/color')
    expect(offline).not.toContain('::after')
    const monoOffline = all({ target: 'css', source: 'offline', variant: bareMono })
    expect(monoOffline).toContain('--favicons-icon: url("data:image/svg+xml,')
    expect(monoOffline).not.toContain('https://favicons.page/')
  })

  test('a bare mono icon is tinted with the palette mono colours', () => {
    const code = all({ target: 'css', variant: bareMono })
    expect(code).toContain('--favicons-ink: light-dark(#5a67f2, #7a85f5);')
    expect(code).toContain('mask-image: var(--favicons-icon);')
    expect(code).toContain('url("https://favicons.page/mono/discord.com")')
  })

  test('mask mode uses the bare mono glyph and the theme mono colour', () => {
    const auto = all({ target: 'css', cssMode: 'mask' })
    expect(auto).toContain('.favicons-mask {')
    expect(auto).toContain('url("https://favicons.page/mono/discord.com")')
    expect(auto).toContain('--favicons-ink: light-dark(#5a67f2, #7a85f5);')
    expect(auto).toContain('color-scheme: light dark;')
    const dark = all({
      target: 'css',
      cssMode: 'mask',
      variant: { style: 'color', shape: 'rounded', theme: 'dark' },
    })
    expect(dark).toContain('--favicons-ink: #7a85f5;')
    expect(dark).not.toContain('light-dark')
  })

  test('without a palette the mask follows currentColor', () => {
    const code = all({ target: 'css', cssMode: 'mask', palette: null })
    expect(code).toContain('background-color: var(--favicons-ink, currentColor);')
    expect(code).not.toContain('--favicons-ink:')
  })
})

describe('frameworks', () => {
  test('React passes the variant to the component', () => {
    const [file] = files({
      target: 'react',
      variant: { style: 'mono', shape: 'rounded', theme: 'dark' },
    })
    expect(file?.code).toContain(
      '<Favicon domain="discord.com" mono shape="rounded" theme="dark" size={40} alt="Discord" />',
    )
  })

  test('a bare mono icon is wrapped in a tint that follows the scheme', () => {
    const out = files({ target: 'react', variant: bareMono })
    expect(out.map((f) => f.name)).toEqual(['SiteIcon.jsx', 'favicons.css'])
    expect(out[0]?.code).toContain('className="favicons-tint favicons--discord-com"')
    expect(out[0]?.code).toContain('size={32}')
    expect(out[1]?.code).toContain('color: light-dark(#5a67f2, #7a85f5);')
  })

  test('catalog icons pass catalog and slug, never the path as a domain', () => {
    for (const target of clientTargets) {
      const code = all({ target, domain: 'selfhst/jellyfin' })
      expect(code).not.toContain('domain="selfhst/jellyfin"')
      expect(code).not.toContain('"selfhst/jellyfin"')
      expect(code).toMatch(/catalog[=:]\s*"selfhst"/)
    }
  })

  test('a self-hosted origin gets baseUrl', () => {
    const origin = 'https://icons.example.com'
    expect(all({ target: 'react', origin })).toContain(`baseUrl="${origin}"`)
    expect(all({ target: 'vue', origin })).toContain(`base-url="${origin}"`)
    expect(all({ target: 'svelte', origin })).toContain(`baseUrl: "${origin}"`)
    expect(all({ target: 'element', origin })).toContain(`baseUrl: "${origin}"`)
    expect(all({ target: 'js', origin })).toContain(`createFavicons({ baseUrl: "${origin}" })`)
    expect(all({ target: 'react' })).not.toContain('baseUrl')
    expect(all({ target: 'html', origin })).toContain(`${origin}/color/discord.com/superellipse`)
  })

  test('hostile catalog slugs are escaped in attributes and strings', () => {
    const domain = 'selfhst/a"b<c'
    expect(all({ target: 'react', domain })).toContain('slug="a&quot;b&lt;c"')
    expect(all({ target: 'js', domain })).toContain('slug: "a\\"b<c"')
    expect(all({ target: 'css', domain })).toContain('selfhst/a%22b%3Cc')
  })
})

describe('visual centre', () => {
  const moved: IconPalette = { ...palette, offset: { x: 0, y: 7.5 }, monoOffset: { x: -2, y: 0 } }
  const bare: StudioVariant = { style: 'color', shape: 'none', theme: 'auto' }

  const css = (change: Partial<SnippetRequest>) => all({ target: 'css', palette: moved, ...change })

  test('the picture is the last line of its rule, so a long data URI hides nothing', () => {
    for (const change of [{ variant: bare }, { variant: bareMono }, { cssMode: 'mask' as const }]) {
      const code = css({ ...change, source: 'offline' })
      const at = code.indexOf('url("data:')
      expect(at).toBeGreaterThan(0)
      expect(code.indexOf('translate:')).toBeGreaterThan(0)
      expect(code.indexOf('translate:')).toBeLessThan(at)
      expect(code.slice(code.indexOf('\n', at)).trimStart()).toStartWith('}')
      if (code.includes('--favicons-ink:')) expect(code.indexOf('--favicons-ink:')).toBeLessThan(at)
    }
  })

  test('CSS of a bare icon tells how to move it on an own plate', () => {
    expect(css({ variant: bare })).toContain('/* on a plate of your own: translate: 0% 7.5%; */')
    expect(css({ variant: bareMono })).toContain('translate: -2% 0%;')
    expect(css({ cssMode: 'mask' })).toContain('translate: -2% 0%;')
    expect(css({})).not.toContain('translate')
    expect(css({ variant: bare, palette })).not.toContain('translate')
  })

  test('JavaScript builds the plate of a bare icon with the client', () => {
    const code = all({ target: 'js', palette: moved, variant: bareMono })
    expect(code).toContain('import { badgeStyles, getIcon, maskCss } from "favicons.page";')
    expect(code).toContain('style: "mono" });')
    expect(code).not.toContain('innerHTML')
    expect(all({ target: 'js', variant: bare })).toContain('element.firstElementChild.style')
    expect(all({ target: 'js' })).not.toContain('badgeStyles')
  })
})

describe('Markdown and curl', () => {
  test('Markdown is one image link to favicons.page and never embeds anything', () => {
    for (const variant of gridVariants())
      for (const { id: source } of snippetSources) {
        const code = all({ target: 'markdown', variant, source })
        expect(code).toMatch(/^!\[Discord\]\(https:\/\/favicons\.page\/[a-z/.]+\)$/)
        expect(code).not.toMatch(/data:|<|style/)
      }
    expect(snippetSvgUrls({ ...base, target: 'markdown', source: 'offline' })).toEqual([])
  })

  test('Markdown links the plain icon where the tint is composed', () => {
    expect(all({ target: 'markdown', variant: bareMono })).toBe(
      '![Discord](https://favicons.page/mono/discord.com)',
    )
  })

  test('curl fetches the bare icon for a composed variant and says so', () => {
    const code = all({ target: 'curl', variant: bareMono })
    expect(code).toContain('# composed in the browser')
    expect(code).toContain(bareUrl(base, 'mono'))
    expect(all({ target: 'curl' })).toBe(`curl -sD - -o discord-com.svg ${hostedUrl(base)}`)
  })
})

describe('embedding', () => {
  test('offline waits for the SVG and names what it needs', () => {
    const request = { ...base, svg: undefined, source: 'offline' as const }
    expect(snippetFiles(request)).toEqual({ kind: 'pending', urls: [hostedUrl(base)] })
    expect(snippetSvgUrls(request)).toEqual([hostedUrl(base)])
    expect(snippetSvgUrls({ ...request, variant: bareMono })).toEqual([bareUrl(base, 'mono')])
    expect(snippetSvgUrls({ ...request, target: 'css', cssMode: 'mask' })).toEqual([
      bareUrl(base, 'mono'),
    ])
  })

  test('hosted and framework snippets need nothing fetched', () => {
    expect(snippetSvgUrls({ ...base, svg: undefined })).toEqual([])
    expect(snippetSvgUrls({ ...base, target: 'react', source: 'offline' })).toEqual([])
  })

  test('data URIs survive CSS strings and HTML attributes', () => {
    const uri = svgDataUri(svg)
    expect(uri).not.toMatch(/["#<>\n]/)
    expect(decodeURIComponent(uri.slice('data:image/svg+xml,'.length))).toBe(
      svg.replace(/\n\s*/g, ' ').replace(/"/g, "'"),
    )
  })
})

describe('hints', () => {
  test('frameworks explain the client, the mask explains its colour', () => {
    expect(snippetHint('react', 'hosted', 'icon')).toBe('client')
    expect(snippetHint('css', 'offline', 'mask')).toBe('mask')
    expect(snippetHint('css', 'hosted', 'icon')).toBe('hosted')
    expect(snippetHint('html', 'offline', 'mask')).toBe('offline')
    expect(snippetHint('curl', 'hosted', 'icon')).toBeNull()
  })

  test('Markdown says when the tint is left out', () => {
    expect(snippetHint('markdown', 'hosted', 'icon', bareMono)).toBe('markdownPlain')
    expect(snippetHint('markdown', 'hosted', 'icon', base.variant)).toBe('hosted')
  })
})

test.each([
  'web/src/lib/export-snippets.ts',
  'clients/js/README.md',
  'docs/clients/web-component.md',
])('%s loads the current major version of the client from the CDN', async (file) => {
  const root = new URL('../../../', import.meta.url)
  const { version } = await Bun.file(new URL('clients/js/package.json', root)).json()
  const text = await Bun.file(new URL(file, root)).text()
  const used = [...text.matchAll(/npm\/favicons\.page@(\d+)/g)].map(([, major]) => major)
  expect(used).toEqual([version.split('.')[0]])
})
