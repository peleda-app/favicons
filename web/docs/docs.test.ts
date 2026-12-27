import { describe, expect, test } from 'bun:test'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { Glob } from 'bun'

import { buildDocs, deadLinks } from '../scripts/docs.tsx'
import { highlight } from './highlight.ts'
import { plainMarkdown, render, resolveLink } from './markdown.ts'
import { docsDir, navOf, readNav } from './nav.ts'

const address = { page: 'guide/themes', base: '/docs/', asset: (path: string) => `/a/${path}` }
const page = (body: string) => `---\ntitle: Themes\ndescription: About themes\n---\n\n${body}`
const draw = (body: string) => render(page(body), address)

describe('menu', () => {
  test('comes from the lists of the home page', () => {
    const readme =
      '# T\n\n[no](./x.md)\n\n## Guide\n\n- [One](guide/one.md): a\n\n## API\n\n- [Two](api/two.md)\n'
    expect(navOf(readme)).toEqual([
      { text: 'Guide', items: [{ text: 'One', page: 'guide/one' }] },
      { text: 'API', items: [{ text: 'Two', page: 'api/two' }] },
    ])
  })

  test('names every page once', async () => {
    const listed = readNav().flatMap((group) => group.items.map((item) => `${item.page}.md`))
    const files = (await readdir(docsDir, { recursive: true })).filter(
      (name) => name.includes('/') && name.endsWith('.md') && !name.startsWith('brand/'),
    )
    expect(listed.toSorted()).toEqual(files.toSorted())
  })
})

describe('links', () => {
  test.each([
    ['./masks.md', '/docs/guide/masks'],
    ['../api/headers.md#cors', '/docs/api/headers#cors'],
    ['../README.md', '/docs/'],
    ['#top', '#top'],
    ['https://example.com/a.md', 'https://example.com/a.md'],
    ['../../LICENSE', 'https://github.com/peleda-app/favicons/blob/main/LICENSE'],
  ])('%s', (href, expected) => {
    expect(resolveLink(href, address)).toBe(expected)
  })

  test.each(['./script.js', 'javascript:alert(1)', '/docs/x'])('refuses %s', (href) => {
    expect(() => resolveLink(href, address)).toThrow()
  })

  test('a missing page or heading is reported', () => {
    const docs = new Map([
      ['guide/themes', draw('## Here\n\n[a](#here) [b](#gone) [c](./gone.md) [d](https://x.dev)')],
    ])
    expect(deadLinks(docs, '/docs/')).toEqual([
      'guide/themes: #gone',
      'guide/themes: /docs/guide/gone',
    ])
  })
})

describe('page', () => {
  test('the title and the description come from the frontmatter', () => {
    const doc = draw('# Themes\n\nText')
    expect(doc).toMatchObject({ title: 'Themes', description: 'About themes', headings: [] })
    expect(doc.html).toBe('<p>Text</p>')
    expect(() => render('# Themes', address)).toThrow('title')
    expect(render('---\ntitle: "A: b"\ndescription: c\n---\n', address).title).toBe('A: b')
  })

  test('headings make the outline', () => {
    const doc = draw('## One `two`\n\n### Three\n\n#### Four')
    expect(doc.headings).toEqual([
      { id: 'one-two', text: 'One two', level: 2 },
      { id: 'three', text: 'Three', level: 3 },
    ])
    expect(doc.html).toContain('<h2 id="one-two"><a href="#one-two">One <code>two</code></a></h2>')
  })

  test('HTML in the text stays text', () => {
    expect(draw('<script>alert(1)</script>\n\na <b onclick="x">b</b>').html).not.toMatch(
      /<script|<b /,
    )
  })

  test('code keeps its characters', () => {
    const code = `<a title="x" href='y'>&amp; && {{ z }}</a>`
    for (const language of ['html', 'vue', 'bash', 'json', 'toml', '']) {
      const { html } = draw(`\`\`\`${language}\n${code}\n\`\`\``)
      const text = html
        .replace(/<[^>]*>/g, '')
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
      expect(
        text.replaceAll('&quot;', '"').replaceAll('&#x27;', "'").replaceAll('&amp;', '&'),
      ).toBe(code)
    }
  })

  test('a link inside code is left alone', () => {
    const doc = draw('```html\n<a href="./nowhere.js">x</a>\n```')
    expect(doc.links).toEqual([])
  })

  test('notes and wide tables get a frame', () => {
    expect(draw('> [!WARNING]\n> Mind this.').html).toContain(
      'data-kind="warning">\n<p><strong>Warning.</strong> Mind this.',
    )
    expect(draw('| a |\n| - |\n| b |').html).toMatch(/^<div class="wide" [^>]*tabindex="0"><table>/)
  })
})

test('Markdown for agents has no frontmatter and full links to the repository', () => {
  expect(
    plainMarkdown(page('[L](../../LICENSE) [m](./masks.md) ![i](../brand/i.png)'), address),
  ).toBe(
    '[L](https://github.com/peleda-app/favicons/blob/main/LICENSE) [m](./masks.md) ![i](https://favicons.page/a/brand/i.png)',
  )
})

test('a component is coloured as script and as markup', () => {
  const html = highlight(
    '<script setup>\nconst a = "b"\n</script>\n\n<template>\n  <x />\n</template>',
    'vue',
  )
  expect(html).toContain('<span class="t-keyword">const</span>')
  expect(html.replace(/<[^>]*>/g, '').split('\n')).toHaveLength(7)
})

test('the build has everything the server needs', async () => {
  const out = await mkdtemp(join(tmpdir(), 'favicons-docs-'))
  try {
    const { docs } = await buildDocs(out)
    const files = await readdir(out, { recursive: true })
    const html = files.filter((name) => name.endsWith('.html'))
    expect(html).toHaveLength(docs.size + 1)
    expect(files).toContain('404.html')
    for (const name of html) {
      const text = await Bun.file(join(out, name)).text()
      expect(text.match(/<h1/g)).toHaveLength(1)
      expect(text).not.toMatch(
        /<script(?! type="(?:module" src="\/docs\/assets\/|application\/ld\+json"))/,
      )
      expect(text).not.toContain('="undefined"')
      for (const [, asset] of text.matchAll(/(?:src|href)="\/docs\/(assets\/[^"]+)"/g)) {
        expect(files).toContain(asset!)
      }
    }
    const root = join(docsDir, '..')
    const sources = [
      'README.md',
      'CHANGELOG.md',
      'docs/DOCKERHUB.md',
      'clients/js/README.md',
      'site/*',
      'src/{site,openapi,studio,catalogs}.rs',
      'web/src/**/*.{ts,tsx}',
      'web/site/**/*.{ts,tsx}',
    ].flatMap((pattern) => [...new Glob(pattern).scanSync(root)])
    const seen: string[] = []
    for (const file of sources) {
      const text = await Bun.file(join(root, file)).text()
      const links = text.matchAll(
        /(?:https:\/\/favicons\.page\/docs\/|\$\{docsUrl\})([a-z][\w/-]*)(?:#([\w-]+))?/g,
      )
      for (const [link, path, id] of links) {
        seen.push(link)
        const target = Bun.file(join(out, `${path}.html`))
        const found =
          (await target.exists()) && (!id || (await target.text()).includes(` id="${id}"`))
        if (!found && !files.includes(`${path}.md`) && !files.includes(`${path}.txt`)) {
          throw new Error(`${file}: ${link}`)
        }
      }
    }
    expect(seen.some((link) => link.includes('#moving-from'))).toBe(true)
    for (const name of files.filter((file) => file.endsWith('.md'))) {
      const text = await Bun.file(join(out, name)).text()
      for (const [, image] of text.matchAll(
        /!\[[^\]]*\]\(https:\/\/favicons\.page\/docs\/([^)]+)\)/g,
      )) {
        expect(files).toContain(image!)
      }
      expect(text).not.toMatch(/!\[[^\]]*\]\(\.\.?\//)
    }
    const home = await Bun.file(join(out, 'index.html')).text()
    expect(home).toContain('<link rel="canonical" href="https://favicons.page/docs/">')
    expect(home).toContain('<link rel="alternate" href="/docs/index.md" type="text/markdown"')
    const notFound = await Bun.file(join(out, '404.html')).text()
    expect(notFound).not.toContain('canonical')
    expect(notFound).not.toContain('ld+json')
    expect(home).toMatch(/<a data-slot="studio-return" href="\/"/)
    expect(home.match(/data-slot="star-count" data-loading="true"/g)).toHaveLength(1)
    const sponsors = home.match(/<a data-slot="sponsor-link"[^>]*>/g) ?? []
    expect(sponsors).toHaveLength(2)
    expect(sponsors[1]).toContain('lg:hidden')
    for (const link of sponsors) {
      expect(link).toContain(
        'href="https://stats.favicons.page/favicons/go/sponsor?utm_source=favicons-docs&amp;',
      )
    }
    const guide = await Bun.file(join(out, 'guide/get-favicon.html')).text()
    const url = 'https://favicons.page/docs/guide/get-favicon'
    expect(guide).toContain(`<meta property="og:url" content="${url}">`)
    const data = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(guide)![1]!)
    expect(data['@graph'][0]).toMatchObject({ '@type': 'TechArticle', url })
    expect(data['@graph'][1].itemListElement.at(-1)).toMatchObject({ position: 3, item: url })
    const list = await Bun.file(join(out, 'llms.txt')).text()
    for (const [, path] of list.matchAll(/favicons\.page\/docs\/([^)]+\.md)/g)) {
      expect(files).toContain(path!)
    }
  } finally {
    await rm(out, { recursive: true, force: true })
  }
})
