import { describe, expect, test } from 'bun:test'

import { fetchJson, parseCatalogItems, parseCatalogList } from './catalogs.ts'

describe('parsers', () => {
  test('catalog list drops bad rows', () => {
    expect(
      parseCatalogList([
        {
          id: 'selfhst',
          name: 'selfh.st icons',
          license: 'CC-BY-4.0',
          attribution: 'https://selfh.st/icons/',
          count: 3053,
        },
        { id: 'Bad Id', name: 'x', count: 1 },
        { id: 'noname', count: 1 },
        null,
        { id: 'twemoji', name: 'Twemoji', count: -5 },
      ]),
    ).toEqual([
      {
        id: 'selfhst',
        name: 'selfh.st icons',
        license: 'CC-BY-4.0',
        attribution: 'https://selfh.st/icons/',
        count: 3053,
      },
      { id: 'twemoji', name: 'Twemoji', license: undefined, attribution: undefined, count: 0 },
    ])
    expect(parseCatalogList({})).toEqual([])
  })
  test('catalog items keep slug, name, category and string tags', () => {
    expect(
      parseCatalogItems({
        items: [
          { slug: '1password', name: '1Password', category: 'Other', tags: ['Passwords', 3] },
          { slug: '', name: 'x' },
          { name: 'no slug' },
        ],
      }),
    ).toEqual([
      {
        slug: '1password',
        name: '1Password',
        category: 'Other',
        tags: ['Passwords'],
        license: undefined,
      },
    ])
    expect(parseCatalogItems(null)).toEqual([])
  })
})

describe('fetchJson', () => {
  test('retries server errors then succeeds', async () => {
    const statuses = [503, 500, 200]
    let i = 0
    const data = await fetchJson('u', {
      sleep: () => Promise.resolve(),
      fetch: () => {
        const status = statuses[i++] ?? 200
        return Promise.resolve(
          status === 200 ? Response.json({ ok: true }) : new Response('', { status }),
        )
      },
    })
    expect(data).toEqual({ ok: true })
    expect(i).toBe(3)
  })
  test('does not retry client errors', async () => {
    let calls = 0
    const error = await fetchJson('u', {
      sleep: () => Promise.resolve(),
      fetch: () => {
        calls++
        return Promise.resolve(new Response('', { status: 404 }))
      },
    }).catch((reason: unknown) => reason)
    expect(String(error)).toContain('404')
    expect(calls).toBe(1)
  })
})
