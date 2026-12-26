import { describe, expect, test } from 'bun:test'

import {
  targetOf,
  allVariants,
  catalogVariants,
  iconPath,
  iconUrl,
  isPlateTheme,
  isShape,
  isStyle,
  listPlate,
  plateSuffix,
  trimOrigin,
  variantKey,
  variantLabel,
} from './icon-url.ts'

describe('icon URLs', () => {
  test('list icons sit on a superellipse plate that follows the page theme', () => {
    expect(iconPath({ domain: 'discord.com' }, listPlate)).toBe('/color/discord.com/superellipse')
    expect(iconPath({ catalog: 'selfhst', slug: 'jellyfin' }, listPlate)).toBe(
      '/color/selfhst/jellyfin/superellipse',
    )
  })

  test('plain, shaped and themed paths', () => {
    expect(iconPath({ domain: 'discord.com' })).toBe('/color/discord.com')
    expect(
      iconPath({ domain: 'discord.com' }, { style: 'mono', shape: 'rounded', theme: 'auto' }),
    ).toBe('/mono/discord.com/rounded')
    expect(
      iconPath({ domain: 'discord.com' }, { style: 'color', shape: 'superellipse', theme: 'dark' }),
    ).toBe('/color/discord.com/superellipse/dark')
    expect(
      iconPath({ domain: 'discord.com' }, { style: 'color', shape: 'none', theme: 'dark' }),
    ).toBe('/color/discord.com')
  })
  test('catalog targets', () => {
    expect(iconPath({ catalog: 'selfhst', slug: 'home-assistant' })).toBe(
      '/color/selfhst/home-assistant',
    )
  })
  test('origin is trimmed', () => {
    expect(trimOrigin(' https://icons.example.org/// ')).toBe('https://icons.example.org')
    expect(iconUrl('https://icons.example.org/', { domain: 'a.com' })).toBe(
      'https://icons.example.org/color/a.com',
    )
  })
  test('suffix', () => {
    expect(plateSuffix('none', 'light')).toBe('')
    expect(plateSuffix('square', 'dark')).toBe('/square/dark')
    expect(plateSuffix('rounded', 'auto')).toBe('/rounded')
    expect(plateSuffix('rounded', 'light')).toBe('/rounded/light')
  })
})

describe('variants', () => {
  test('all variants cover style × shape × theme', () => {
    const list = allVariants()
    expect(list).toHaveLength(26)
    expect(new Set(list.map(variantKey)).size).toBe(26)
    expect(list.filter((v) => v.shape === 'none')).toHaveLength(2)
  })
  test('catalog variants pin a theme', () => {
    const list = catalogVariants()
    expect(list).toHaveLength(18)
    expect(list.some((v) => v.shape !== 'none' && v.theme === 'auto')).toBe(false)
    expect(variantKey(list[1] ?? list[0]!)).toBe('color/square/light')
  })
  test('labels', () => {
    expect(variantLabel({ style: 'mono', shape: 'none', theme: 'auto' })).toBe('mono · transparent')
    expect(variantLabel({ style: 'color', shape: 'rounded', theme: 'auto' })).toBe(
      'color · rounded · system theme',
    )
  })
  test('guards', () => {
    expect(isStyle('mono')).toBe(true)
    expect(isStyle('x')).toBe(false)
    expect(isShape('superellipse')).toBe(true)
    expect(isShape(null)).toBe(false)
    expect(isPlateTheme('auto')).toBe(true)
  })
})

describe('targetOf', () => {
  test('domains and catalog paths', () => {
    expect(targetOf('github.com')).toEqual({ domain: 'github.com' })
    expect(targetOf('selfhst/jellyfin')).toEqual({ catalog: 'selfhst', slug: 'jellyfin' })
    expect(targetOf('github.com/x/y')).toEqual({ domain: 'github.com/x/y' })
  })
})
