import { describe, expect, test } from 'bun:test'

import {
  decodePunycode,
  displayName,
  parseDomain,
  parseDomainList,
  stripToHost,
  toUnicode,
} from './domain.ts'

describe('stripToHost', () => {
  test('drops scheme, credentials, path, query and hash', () => {
    expect(stripToHost('  https://user:pw@Example.com:8080/a/b?c#d ')).toBe('Example.com:8080')
    expect(stripToHost('example.com/path')).toBe('example.com')
    expect(stripToHost('ftp://files.example.org')).toBe('files.example.org')
  })
})

describe('parseDomain', () => {
  test('normalizes to the registrable host', () => {
    expect(parseDomain('https://www.GitHub.com/peleda-app')).toEqual({
      ok: true,
      domain: { ascii: 'github.com', unicode: 'github.com' },
    })
    expect(parseDomain('discord.com.')).toMatchObject({
      ok: true,
      domain: { ascii: 'discord.com' },
    })
  })
  test('turns IDN into punycode and keeps the Unicode name', () => {
    expect(parseDomain('München.de')).toEqual({
      ok: true,
      domain: { ascii: 'xn--mnchen-3ya.de', unicode: 'münchen.de' },
    })
    expect(parseDomain('пример.рф')).toEqual({
      ok: true,
      domain: { ascii: 'xn--e1afmkfd.xn--p1ai', unicode: 'пример.рф' },
    })
    expect(parseDomain('xn--mnchen-3ya.de')).toMatchObject({ domain: { unicode: 'münchen.de' } })
  })
  test('reports errors', () => {
    expect(parseDomain('   ')).toEqual({ ok: false, error: 'empty' })
    expect(parseDomain('https://')).toEqual({ ok: false, error: 'empty' })
    expect(parseDomain('[::1]')).toEqual({ ok: false, error: 'invalid' })
    expect(parseDomain('a..b')).toEqual({ ok: false, error: 'invalid' })
    expect(parseDomain('exa mple.com')).toEqual({ ok: false, error: 'invalid' })
    expect(parseDomain('localhost')).toEqual({ ok: false, error: 'invalid' })
    const long = `${Array.from({ length: 5 }, () => 'a'.repeat(60)).join('.')}.com`
    expect(parseDomain(long)).toEqual({ ok: false, error: 'too-long' })
  })
})

describe('punycode', () => {
  test('decodes known labels', () => {
    expect(decodePunycode('mnchen-3ya')).toBe('münchen')
    expect(decodePunycode('e1afmkfd')).toBe('пример')
    expect(decodePunycode('wgv71a119e')).toBe('日本語')
    expect(toUnicode('xn--wgv71a119e.jp')).toBe('日本語.jp')
  })
  test('leaves broken labels alone', () => {
    expect(decodePunycode('!!')).toBeNull()
    expect(toUnicode('xn--!!.com')).toBe('xn--!!.com')
  })
})

describe('displayName', () => {
  test('capitalizes the first label', () => {
    expect(displayName('discord.com')).toBe('Discord')
    expect(displayName('xn--mnchen-3ya.de')).toBe('München')
  })
})

describe('parseDomainList', () => {
  test('splits, dedupes and reports', () => {
    const list = parseDomainList(
      'discord.com, spotify.com\nhttps://www.discord.com/x  [::1]\tfigma.com;github.com',
    )
    expect(list.domains.map((d) => d.ascii)).toEqual([
      'discord.com',
      'spotify.com',
      'figma.com',
      'github.com',
    ])
    expect(list.duplicates).toBe(1)
    expect(list.invalid).toEqual(['[::1]'])
    expect(list.dropped).toBe(0)
  })
  test('caps at the maximum', () => {
    const text = Array.from({ length: 60 }, (_, i) => `s${i}.example`).join(' ')
    const list = parseDomainList(text)
    expect(list.domains).toHaveLength(48)
    expect(list.dropped).toBe(12)
    expect(parseDomainList(text, 5).domains).toHaveLength(5)
  })
  test('empty input', () => {
    expect(parseDomainList('  \n ,, ')).toEqual({
      domains: [],
      invalid: [],
      duplicates: 0,
      dropped: 0,
    })
  })
})
