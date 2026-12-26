import { describe, expect, test } from 'bun:test'

import { catalogTotal, filterCatalog, pluralize, sampleSlugs } from './catalog-filter.ts'

const items = [
  { slug: 'actual-budget', name: 'Actual Budget', tags: ['Finance'] },
  { slug: 'grafana', name: 'Grafana' },
  { slug: 'home-assistant', name: 'Home Assistant', tags: ['Smart Home'] },
  { slug: 'jellyfin', name: 'Jellyfin', tags: ['Media'] },
  { slug: 'plex', name: 'Plex', tags: ['Media'] },
]

describe('filterCatalog', () => {
  test('puts popular slugs first without a query', () => {
    expect(filterCatalog(items, '', ['plex', 'jellyfin', 'missing']).map((i) => i.slug)).toEqual([
      'plex',
      'jellyfin',
      'actual-budget',
      'grafana',
      'home-assistant',
    ])
  })
  test('matches name, slug and tags, prefixes first', () => {
    expect(filterCatalog(items, ' MEDIA ').map((i) => i.slug)).toEqual(['jellyfin', 'plex'])
    expect(filterCatalog(items, 'a').map((i) => i.slug)).toEqual([
      'actual-budget',
      'grafana',
      'home-assistant',
      'jellyfin',
      'plex',
    ])
    expect(filterCatalog(items, 'home').map((i) => i.slug)).toEqual(['home-assistant'])
    expect(filterCatalog(items, 'zzz')).toEqual([])
  })
})

describe('helpers', () => {
  test('totals and plurals', () => {
    expect(
      catalogTotal([
        { id: 'a', name: 'A', count: 3053 },
        { id: 'b', name: 'B', count: 7 },
      ]),
    ).toBe(3060)
    expect(pluralize(1, 'icon', 'icons')).toBe('1 icon')
    expect(pluralize(3053, 'icon', 'icons')).toBe('3,053 icons')
  })
})

describe('sampleSlugs', () => {
  const popular = ['plex', 'jellyfin', 'grafana', 'home-assistant', 'missing']
  test('picks four different icons, only popular ones when there are enough', () => {
    for (let i = 0; i < 20; i++)
      expect(sampleSlugs(items, popular).toSorted()).toEqual([
        'grafana',
        'home-assistant',
        'jellyfin',
        'plex',
      ])
  })
  test('falls back to the whole catalog', () => {
    expect(sampleSlugs(items, ['plex'], () => 0)).toEqual([
      'actual-budget',
      'grafana',
      'home-assistant',
      'jellyfin',
    ])
    expect(sampleSlugs(items.slice(0, 2))).toHaveLength(2)
    expect(sampleSlugs([])).toEqual([])
  })
})
