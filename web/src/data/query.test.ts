import { describe, expect, test } from 'bun:test'

import { iconStyles, plateThemes } from '../lib/icon-url.ts'
import { studioShapes } from '../lib/studio.ts'
import {
  defaultProbeQuery,
  parseProbeQuery,
  type ProbeQuery,
  probePath,
  sameQuery,
  writeProbeQuery,
} from './query.ts'

const q = (over: Partial<ProbeQuery>): ProbeQuery => ({ ...defaultProbeQuery, ...over })

describe('path fragments', () => {
  test('mirror the API path', () => {
    expect(parseProbeQuery('#/color/discord.com/superellipse/dark')).toEqual({
      domain: 'discord.com',
      style: 'color',
      shape: 'superellipse',
      theme: 'dark',
    })
    expect(parseProbeQuery('#/mono/github.com/rounded')).toEqual({
      domain: 'github.com',
      style: 'mono',
      shape: 'rounded',
      theme: 'auto',
    })
    expect(parseProbeQuery('#/color/github.com')).toEqual({
      domain: 'github.com',
      style: 'color',
      shape: 'none',
      theme: 'auto',
    })
  })

  test('read catalog icons as two segments', () => {
    expect(parseProbeQuery('#/mono/selfhst/jellyfin')).toEqual({
      domain: 'selfhst/jellyfin',
      style: 'mono',
      shape: 'none',
      theme: 'auto',
    })
    expect(parseProbeQuery('#/mono/selfhst/jellyfin/circle/dark')).toEqual({
      domain: 'selfhst/jellyfin',
      style: 'mono',
      shape: 'circle',
      theme: 'dark',
    })
  })

  test('accept the form without the leading slash', () => {
    expect(parseProbeQuery('#mono/selfhst/jellyfin')).toEqual(
      parseProbeQuery('#/mono/selfhst/jellyfin'),
    )
  })

  test('a catalog icon may be called like a shape', () => {
    expect(parseProbeQuery('#/color/simple-icons/square')).toMatchObject({
      domain: 'simple-icons/square',
      shape: 'none',
    })
    expect(parseProbeQuery('#/color/simple-icons/square/square/dark')).toMatchObject({
      domain: 'simple-icons/square',
      shape: 'square',
      theme: 'dark',
    })
  })

  test('circle is a path segment like the API shapes', () => {
    expect(parseProbeQuery('#/color/figma.com/circle')).toMatchObject({ shape: 'circle' })
  })

  test('turn percent-encoded and Unicode domains into punycode', () => {
    expect(parseProbeQuery('#/color/m%C3%BCnchen.de').domain).toBe('xn--mnchen-3ya.de')
    expect(parseProbeQuery('#/color/münchen.de').domain).toBe('xn--mnchen-3ya.de')
  })

  test('an unknown shape gives the bare icon, an unknown theme follows the system', () => {
    expect(parseProbeQuery('#/color/github.com/star/dark')).toMatchObject({
      domain: 'github.com',
      shape: 'none',
      theme: 'auto',
    })
    expect(parseProbeQuery('#/color/github.com/rounded/sepia')).toMatchObject({
      shape: 'rounded',
      theme: 'auto',
    })
    expect(parseProbeQuery('#/color/github.com/none/dark')).toMatchObject({
      shape: 'none',
      theme: 'auto',
    })
  })

  test('garbage falls back to the defaults', () => {
    for (const fragment of [
      '#/',
      '#//',
      '#/neon/github.com',
      '#/color',
      '#/color/',
      '#/color/%20',
      '#/color/%E0%A4%A',
      '#/%E0%A4%A/github.com',
      '',
      '#mono',
      '#github.com',
      '#github.com&style=mono&shape=rounded',
      '#d=github.com',
      `#/${'/'.repeat(5000)}`,
    ]) {
      expect(parseProbeQuery(fragment)).toEqual(defaultProbeQuery)
    }
  })

  test('extra segments are ignored', () => {
    expect(parseProbeQuery('#/color/github.com/rounded/dark/x/y/z')).toEqual({
      domain: 'github.com',
      style: 'color',
      shape: 'rounded',
      theme: 'dark',
    })
  })

  test('very long input is capped', () => {
    expect(parseProbeQuery(`#/color/${'a'.repeat(5000)}`).domain.length).toBeLessThanOrEqual(512)
  })

  test('script-looking input stays inert text', () => {
    const parsed = parseProbeQuery('#/color/%3Cscript%3Ealert(1)%3C%2Fscript%3E')
    expect(parsed.domain).toBe('<script>alert(1)</script>')
    expect(parsed.shape).toBe('none')
  })
})

describe('writeProbeQuery', () => {
  test('the default state is an empty fragment', () => {
    expect(writeProbeQuery(defaultProbeQuery)).toBe('')
  })

  test('writes the API path without encoding', () => {
    expect(writeProbeQuery(q({ domain: 'discord.com', theme: 'dark' }))).toBe(
      '#/color/discord.com/superellipse/dark',
    )
    expect(writeProbeQuery(q({ domain: 'github.com', style: 'mono', shape: 'rounded' }))).toBe(
      '#/mono/github.com/rounded',
    )
    expect(writeProbeQuery(q({ domain: 'github.com', shape: 'none' }))).toBe('#/color/github.com')
    expect(writeProbeQuery(q({ domain: 'selfhst/jellyfin', style: 'mono', shape: 'none' }))).toBe(
      '#/mono/selfhst/jellyfin',
    )
    expect(writeProbeQuery(q({ domain: 'figma.com', shape: 'circle', theme: 'light' }))).toBe(
      '#/color/figma.com/circle/light',
    )
  })

  test('a non-default state that differs only in style is still written', () => {
    expect(writeProbeQuery(q({ style: 'mono' }))).toBe('#/mono/discord.com/superellipse')
  })

  test('a bare icon has no theme in its path', () => {
    expect(writeProbeQuery(q({ shape: 'none', theme: 'dark' }))).toBe('#/color/discord.com')
  })

  test('characters that would break the path are escaped', () => {
    expect(probePath(q({ domain: 'a b#c?d&e%f', shape: 'none' }))).toBe(
      '/color/a%20b%23c%3Fd%26e%25f',
    )
    expect(parseProbeQuery(`#${probePath(q({ domain: 'a b#c', shape: 'none' }))}`).domain).toBe(
      'a b#c',
    )
  })

  test('every state round trips, with a bare icon losing only its theme', () => {
    for (const domain of ['github.com', 'xn--mnchen-3ya.de', 'selfhst/jellyfin', 'discord.com'])
      for (const style of iconStyles)
        for (const shape of studioShapes)
          for (const theme of plateThemes) {
            const state = { domain, style, shape, theme }
            const back = parseProbeQuery(writeProbeQuery(state))
            expect(back).toEqual(shape === 'none' ? { ...state, theme: 'auto' } : state)
          }
  })

  test('sameQuery', () => {
    expect(sameQuery(defaultProbeQuery, { ...defaultProbeQuery })).toBe(true)
    expect(sameQuery(defaultProbeQuery, { ...defaultProbeQuery, style: 'mono' })).toBe(false)
  })
})

describe('international domains', () => {
  const ascii = 'xn--e1afmkfd.xn--p1ai'

  test.each([
    '#/color/пример.рф/superellipse',
    '#/color/%D0%BF%D1%80%D0%B8%D0%BC%D0%B5%D1%80.%D1%80%D1%84/superellipse',
    `#/color/${ascii}/superellipse`,
  ])('%s opens the punycode domain', (link) => {
    const query = parseProbeQuery(link)
    expect(query.domain).toBe(ascii)
    expect(probePath(query)).toBe(`/color/${ascii}/superellipse`)
  })

  test('catalog names stay as they are', () => {
    expect(parseProbeQuery('#/mono/selfhst/jellyfin').domain).toBe('selfhst/jellyfin')
  })
})

describe('own colours', () => {
  const colors = {
    mono: {
      light: { ink: '#ffffff', plate: { from: '#6366f1', to: '#ec4899', angle: 90 } },
      dark: {},
    },
  }

  test('follow the path and come back from it', () => {
    const query = q({ domain: 'github.com', style: 'mono', shape: 'rounded', colors })
    const hash = writeProbeQuery(query)
    expect(hash).toBe('#/mono/github.com/rounded?mono-light=ffffff,6366f1,ec4899,90')
    expect(parseProbeQuery(hash)).toEqual(query)
  })

  test('are written even for the default icon', () => {
    const hash = writeProbeQuery(q({ colors }))
    expect(parseProbeQuery(hash)).toEqual(q({ colors }))
    expect(sameQuery(q({ colors }), q({}))).toBe(false)
  })

  test('nonsense after the path is ignored', () => {
    expect(parseProbeQuery('#/mono/github.com/rounded?mono-light=<b>')).toEqual(
      parseProbeQuery('#/mono/github.com/rounded'),
    )
  })
})
