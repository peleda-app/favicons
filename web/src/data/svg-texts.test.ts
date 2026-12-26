import { describe, expect, test } from 'bun:test'

import { keepLatest, MAX_SVG_TEXTS } from './svg-texts.ts'

describe('embedded SVG cache', () => {
  test('keeps the newest entries up to its cap', () => {
    let map: ReadonlyMap<string, string> = new Map()
    for (let i = 0; i < MAX_SVG_TEXTS + 5; i++) map = keepLatest(map, [[`u${i}`, `s${i}`]])
    expect(map.size).toBe(MAX_SVG_TEXTS)
    expect(map.has('u0')).toBe(false)
    expect(map.get(`u${MAX_SVG_TEXTS + 4}`)).toBe(`s${MAX_SVG_TEXTS + 4}`)
  })

  test('a refreshed entry moves to the end instead of being evicted first', () => {
    const map = keepLatest(
      new Map([
        ['a', '1'],
        ['b', '2'],
      ]),
      [['a', '3']],
      2,
    )
    expect([...map]).toEqual([
      ['b', '2'],
      ['a', '3'],
    ])
    expect(keepLatest(map, [['c', '4']], 2).has('b')).toBe(false)
  })
})
