import { describe, expect, test } from 'bun:test'

import { parseProjects } from './projects.ts'

const good = {
  name: 'holtdroid',
  title: 'Holtdroid',
  description: 'Android in a tab',
  url: 'https://holtdroid.dev/',
  repository: 'https://github.com/holtdroid/holtdroid',
  icon: { light: 'holtdroid/icon.svg', dark: 'holtdroid/icon-dark.svg' },
  accent: { light: '#188649', dark: '#3ddc84' },
  glow: ['#14b8a6', '#a3e635'],
  numbers: { stars: 5 },
}
const parse = (...projects: unknown[]) => parseProjects({ version: 1, projects })

describe('parseProjects', () => {
  test('reads a card with the colours and the icon of the dark theme', () => {
    expect(parse(good)).toEqual([
      {
        name: 'holtdroid',
        title: 'Holtdroid',
        description: 'Android in a tab',
        url: 'https://holtdroid.dev/',
        icon: 'https://stats.favicons.page/holtdroid/icon-dark.svg',
        accent: '#3ddc84',
        glow: ['#14b8a6', '#a3e635'],
        stars: 5,
      },
    ])
  })

  test('an icon, stars and a glow are optional', () => {
    const { icon: _icon, numbers: _numbers, ...rest } = good
    expect(parse({ ...rest, glow: [] })).toMatchObject([{ icon: null, stars: 0, glow: [] }])
    expect(parse({ ...good, numbers: {} })).toMatchObject([{ stars: 0 }])
    expect(parse({ ...good, numbers: { stars: -4 } })).toMatchObject([{ stars: 0 }])
  })

  test('leaves out this project and repeated names', () => {
    expect(parse({ ...good, name: 'favicons' }, good, good)).toHaveLength(1)
  })

  test.each([
    ['another version', { version: 2, projects: [good] }],
    ['no version', { projects: [good] }],
    ['no list', { version: 1 }],
    ['a list of another kind', { version: 1, projects: { 0: good } }],
    ['null', null],
    ['text', 'projects'],
  ])('%s has no projects', (_, value) => {
    expect(parseProjects(value)).toEqual([])
  })

  test.each([
    ['script url', { url: 'javascript:alert(1)' }],
    ['http url', { url: 'http://holtdroid.dev/' }],
    ['relative url', { url: '/x' }],
    ['no url', { url: undefined }],
    ['named colour', { accent: { light: '#188649', dark: 'red' } }],
    ['short colour', { accent: { light: '#188649', dark: '#fff' } }],
    ['css in a colour', { accent: { light: '#188649', dark: '#3ddc84;x:url(//a)' } }],
    ['no accent', { accent: undefined }],
    ['bad glow', { glow: ['#14b8a6', 'url(//a)'] }],
    ['long glow', { glow: ['#111111', '#222222', '#333333', '#444444'] }],
    ['icon of another host', { icon: { light: 'a.svg', dark: 'https://evil.example/a.svg' } }],
    ['icon without a scheme', { icon: { light: 'a.svg', dark: '//evil.example/a.svg' } }],
    ['data icon', { icon: { light: 'a.svg', dark: 'data:image/svg+xml,x' } }],
    ['no title', { title: ' ' }],
    ['long title', { title: 'x'.repeat(61) }],
    ['long description', { description: 'x'.repeat(201) }],
  ])('skips a card with a %s and keeps the rest', (_, change) => {
    const other = { ...good, name: 'other' }
    expect(parse({ ...good, ...change }, null, other).map((project) => project.name)).toEqual([
      'other',
    ])
  })
})
