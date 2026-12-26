import { describe, expect, test } from 'bun:test'

import { formatCount, parseStats, shortCount } from './counts.ts'

const published = {
  version: 1,
  generated_at: '2026-12-26T00:00:00Z',
  icons_served: 225542,
  from_cache: 185024,
  from_servers: 40518,
  stars: 42,
}

describe('published stats', () => {
  test('both numbers come from the one file', () => {
    expect(parseStats(published)).toEqual({ served: 225542, stars: 42 })
  })

  test('another version gives no numbers', () => {
    for (const version of [undefined, 0, 2, '1', null]) {
      expect(parseStats({ ...published, version })).toBeNull()
    }
    expect(parseStats({ total: 5, instances: [], sources: {} })).toBeNull()
  })

  test('rejects anything but an object', () => {
    for (const value of [null, undefined, 1, 'x', [], {}]) expect(parseStats(value)).toBeNull()
  })

  test('a broken number is missing on its own and never huge or negative', () => {
    for (const icons_served of [-1, '7', null, Number.NaN, Number.POSITIVE_INFINITY, undefined]) {
      expect(parseStats({ ...published, icons_served })).toEqual({ served: null, stars: 42 })
    }
    expect(parseStats({ ...published, stars: 2.9, icons_served: 1e300 })).toEqual({
      served: Number.MAX_SAFE_INTEGER,
      stars: 2,
    })
  })
})

describe('formatting', () => {
  test('full counts group thousands without depending on the locale', () => {
    expect(formatCount(0)).toBe('0')
    expect(formatCount(999)).toBe('999')
    expect(formatCount(225542)).toBe('225,542')
    expect(formatCount(1234567.9)).toBe('1,234,567')
  })

  test('short counts for the star badge', () => {
    expect(shortCount(7)).toBe('7')
    expect(shortCount(1000)).toBe('1k')
    expect(shortCount(1290)).toBe('1.2k')
    expect(shortCount(12_600)).toBe('13k')
    expect(shortCount(-3)).toBe('0')
  })
})
