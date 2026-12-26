import { targetOf } from './icon-url.ts'

export const MAX_DOMAIN_LENGTH = 253

export interface DomainName {
  readonly ascii: string
  readonly unicode: string
}

export type DomainError = 'empty' | 'invalid' | 'too-long'

export type DomainResult =
  | { readonly ok: true; readonly domain: DomainName }
  | { readonly ok: false; readonly error: DomainError }

const BASE = 36
const T_MIN = 1
const T_MAX = 26
const SKEW = 38
const DAMP = 700
const INITIAL_BIAS = 72
const INITIAL_N = 128

function adapt(delta: number, points: number, first: boolean): number {
  let d = first ? Math.floor(delta / DAMP) : delta >> 1
  d += Math.floor(d / points)
  let k = 0
  while (d > ((BASE - T_MIN) * T_MAX) >> 1) {
    d = Math.floor(d / (BASE - T_MIN))
    k += BASE
  }
  return k + Math.floor(((BASE - T_MIN + 1) * d) / (d + SKEW))
}

function digit(code: number): number {
  if (code >= 48 && code <= 57) return code - 22
  if (code >= 65 && code <= 90) return code - 65
  if (code >= 97 && code <= 122) return code - 97
  return BASE
}

export function decodePunycode(input: string): string | null {
  const output: number[] = []
  const split = input.lastIndexOf('-')
  for (let j = 0; j < Math.max(0, split); j++) {
    const code = input.charCodeAt(j)
    if (code >= 0x80) return null
    output.push(code)
  }
  let n = INITIAL_N
  let bias = INITIAL_BIAS
  let i = 0
  for (let index = split > 0 ? split + 1 : 0; index < input.length;) {
    const old = i
    for (let w = 1, k = BASE; ; k += BASE) {
      if (index >= input.length) return null
      const d = digit(input.charCodeAt(index++))
      if (d >= BASE) return null
      i += d * w
      const t = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias
      if (d < t) break
      w *= BASE - t
      if (w > 0x7fffffff) return null
    }
    const points = output.length + 1
    bias = adapt(i - old, points, old === 0)
    n += Math.floor(i / points)
    i %= points
    if (n > 0x10ffff) return null
    output.splice(i++, 0, n)
  }
  return String.fromCodePoint(...output)
}

export function toUnicode(ascii: string): string {
  return ascii
    .split('.')
    .map((label) => {
      if (!label.startsWith('xn--')) return label
      return decodePunycode(label.slice(4)) ?? label
    })
    .join('.')
}

export function stripToHost(raw: string): string {
  return (
    raw
      .trim()
      .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
      .replace(/^[^/?#@]*@/, '')
      .split(/[/?#\s\\]/)[0] ?? ''
  )
}

export function parseDomain(raw: string): DomainResult {
  const host = stripToHost(raw)
  if (!host) return { ok: false, error: 'empty' }
  if (host.startsWith('[')) return { ok: false, error: 'invalid' }
  let hostname: string
  try {
    hostname = new URL(`http://${host}`).hostname
  } catch {
    return { ok: false, error: 'invalid' }
  }
  const ascii = hostname.replace(/\.+$/, '').replace(/^www\./, '')
  if (!ascii || ascii.startsWith('.') || ascii.includes('..'))
    return { ok: false, error: 'invalid' }
  if (!/^[a-z0-9.-]+$/.test(ascii) || !ascii.includes('.')) return { ok: false, error: 'invalid' }
  if (ascii.length > MAX_DOMAIN_LENGTH) return { ok: false, error: 'too-long' }
  return { ok: true, domain: { ascii, unicode: toUnicode(ascii) } }
}

export function normalizeTarget(value: string): string {
  if ('catalog' in targetOf(value)) return value
  const parsed = parseDomain(value)
  return parsed.ok ? parsed.domain.ascii : value
}

export function displayName(domain: string): string {
  const first = toUnicode(domain).split('.')[0] || domain
  return first.charAt(0).toLocaleUpperCase('en') + first.slice(1)
}

export const MAX_BATCH = 48

export interface DomainList {
  readonly domains: readonly DomainName[]
  readonly invalid: readonly string[]
  readonly duplicates: number
  readonly dropped: number
}

export function parseDomainList(text: string, max = MAX_BATCH): DomainList {
  const seen = new Set<string>()
  const domains: DomainName[] = []
  const invalid: string[] = []
  let duplicates = 0
  let dropped = 0
  for (const token of text.split(/[\s,;]+/)) {
    if (!token) continue
    const parsed = parseDomain(token)
    if (!parsed.ok) {
      if (parsed.error !== 'empty') invalid.push(token)
      continue
    }
    if (seen.has(parsed.domain.ascii)) {
      duplicates++
      continue
    }
    seen.add(parsed.domain.ascii)
    if (domains.length >= max) {
      dropped++
      continue
    }
    domains.push(parsed.domain)
  }
  return { domains, invalid, duplicates, dropped }
}
