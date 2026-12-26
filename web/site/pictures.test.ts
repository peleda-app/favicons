import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '../..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')
const all = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((m) => m[1])

const card = ['icon-dark.svg', 'icon.svg', 'project.yaml']

describe('project card', () => {
  const read = (name: string) => readFileSync(join(root, '.birdcount', name), 'utf8')

  test('keeps to the format of birdcount', () => {
    const { title, description, url, accent, glow, ...rest } = Bun.YAML.parse(
      read('project.yaml'),
    ) as Record<string, any>
    expect(rest).toEqual({})
    expect(url).toBe('https://favicons.page/')
    expect(title).toMatch(/^.{1,60}$/)
    expect(description).toMatch(/^.{1,200}$/)
    expect(Object.keys(accent)).toEqual(['light', 'dark'])
    expect(glow.length).toBeLessThanOrEqual(3)
    for (const color of [accent.light, accent.dark, ...glow]) expect(color).toMatch(/^#[\da-f]{6}$/)
  })

  test.each(['icon.svg', 'icon-dark.svg'])('%s is a square without links', (name) => {
    const svg = read(name)
    expect(svg).toMatch(/^<svg [^>]*width="256" height="256"/)
    expect(svg).not.toMatch(/href|url\((?!#)|<script|<style/)
  })
})

describe('social pictures', () => {
  const sizes = { 'banner.svg': [1280, 640], 'og.svg': [1200, 630] }

  test('has one template per published picture', () => {
    const pictures = readdirSync(join(root, '.birdcount')).filter((name) => !card.includes(name))
    expect(pictures.toSorted()).toEqual(Object.keys(sizes))
  })

  for (const [name, [width, height]] of Object.entries(sizes)) {
    test(`${name} follows the rules of birdcount`, () => {
      const svg = read(`.birdcount/${name}`)
      expect(svg).toStartWith(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
      )
      expect(all(svg, /\{\{([^}]*)\}\}/g)).toEqual(['stars:short', 'icons_served'])
      expect(new Set(all(svg, /data-if="([^"]*)"/g))).toEqual(new Set(['stars', 'icons_served']))
      expect(new Set(all(svg, /font-family="([^"]*)"/g))).toEqual(new Set(['Inter']))
      expect(all(svg, /href="([^"]*)"/g).filter((url) => !/^(#|data:)/.test(url ?? ''))).toEqual([])
      expect(svg).toMatch(/data-row="20" data-x="\d+"/)
      expect(svg).toMatch(/<g data-if="stars"><text [^>]*data-if="icons_served">\/<\/text><\/g>/)
      expect(svg).toContain('id="cup"')
      const row = svg.indexOf('data-row')
      expect(svg.slice(0, row).split('<g').length - 2).toBe(
        svg.slice(0, row).split('</g>').length - 1,
      )
    })
  }

  test('the page names the picture and its size', () => {
    const head = read('web/site/index.html')
    const url = 'https://stats.favicons.page/favicons/og.png'
    for (const tag of [
      `property="og:image" content="${url}"`,
      'property="og:image:type" content="image/png"',
      'property="og:image:width" content="1200"',
      'property="og:image:height" content="630"',
      'property="og:image:alt" content="favicons.page: ',
      'name="twitter:card" content="summary_large_image"',
      `name="twitter:image" content="${url}"`,
      'name="twitter:image:alt" content="favicons.page: ',
    ]) {
      expect(head).toContain(`<meta ${tag}`)
    }
  })
})
