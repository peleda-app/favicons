import { useCallback, useEffect, useState } from 'react'

import { isCreateHash } from '../lib/create.ts'
import { type CustomColors, parseColors, writeColors } from '../lib/custom-colors.ts'
import { normalizeTarget } from '../lib/domain.ts'
import { type IconStyle, isStyle, type PlateTheme, targetOf } from '../lib/icon-url.ts'
import { isStudioShape, type StudioShape } from '../lib/studio.ts'
import { FLUSH, type StudioSession } from './mode.ts'

export interface ProbeQuery {
  readonly domain: string
  readonly style: IconStyle
  readonly shape: StudioShape
  readonly theme: PlateTheme
  readonly colors?: CustomColors | null
}

export const defaultProbeQuery: ProbeQuery = {
  domain: 'discord.com',
  style: 'color',
  shape: 'superellipse',
  theme: 'auto',
}

const MAX_QUERY_DOMAIN = 512

export const COLORS_DELAY_MS = 250

const CATALOG = /^[a-z0-9-]+$/

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment)
  } catch {
    return null
  }
}

function pathSegments(fragment: string): string[] | null {
  const body = fragment.replace(/^#/, '')
  const path = body.startsWith('/') ? body.slice(1) : body
  const first = path.split('/', 1)[0] ?? ''
  if (!body.startsWith('/') && !isStyle(first)) return null
  const segments = path
    .slice(0, MAX_QUERY_DOMAIN * 2)
    .split('/')
    .slice(0, 6)
    .map(decodeSegment)
  return segments.every((segment): segment is string => segment !== null) ? segments : []
}

function pathQuery(segments: readonly string[], defaults: ProbeQuery): ProbeQuery {
  const [style, first, ...rest] = segments
  const target = first?.trim() ?? ''
  if (!isStyle(style) || !target) return defaults
  const catalog = CATALOG.test(target) && rest[0] ? `${target}/${rest[0]}` : null
  const domain = normalizeTarget((catalog ?? target).slice(0, MAX_QUERY_DOMAIN))
  const [shape, theme] = catalog ? rest.slice(1) : rest
  if (!isStudioShape(shape) || shape === 'none') {
    return { domain, style, shape: 'none', theme: 'auto' }
  }
  return { domain, style, shape, theme: theme === 'light' || theme === 'dark' ? theme : 'auto' }
}

export function parseProbeQuery(
  fragment: string,
  defaults: ProbeQuery = defaultProbeQuery,
): ProbeQuery {
  const [path = '', search = ''] = fragment.split('?', 2)
  const segments = pathSegments(path)
  const query = segments ? pathQuery(segments, defaults) : defaults
  const colors = parseColors(search)
  return colors ? { ...query, colors } : query
}

function pathSegment(value: string): string {
  return value.replace(/[%#?&/\\\s]/g, (char) => encodeURIComponent(char))
}

export function probePath(query: ProbeQuery): string {
  const target = targetOf(query.domain)
  const parts: string[] = [query.style]
  if ('catalog' in target) parts.push(pathSegment(target.catalog), pathSegment(target.slug))
  else parts.push(pathSegment(target.domain))
  if (query.shape !== 'none') {
    parts.push(query.shape)
    if (query.theme !== 'auto') parts.push(query.theme)
  }
  return `/${parts.join('/')}`
}

export function writeProbeQuery(
  query: ProbeQuery,
  defaults: ProbeQuery = defaultProbeQuery,
): string {
  if (sameQuery(query, defaults)) return ''
  const colors = writeColors(query.colors)
  return `#${probePath(query)}${colors && `?${colors}`}`
}

export function sameQuery(a: ProbeQuery, b: ProbeQuery): boolean {
  return (
    a.domain === b.domain &&
    a.style === b.style &&
    a.shape === b.shape &&
    a.theme === b.theme &&
    writeColors(a.colors) === writeColors(b.colors)
  )
}

export interface UseProbeQueryOptions {
  readonly defaults?: ProbeQuery
  readonly sync?: boolean
  readonly session?: StudioSession
}

export function useProbeQuery({
  defaults = defaultProbeQuery,
  sync = true,
  session,
}: UseProbeQueryOptions = {}): readonly [ProbeQuery, (next: Partial<ProbeQuery>) => void] {
  const [query, setQuery] = useState(defaults)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    if (sync) {
      const read = () => {
        if (isCreateHash(window.location.hash)) return
        const next = parseProbeQuery(window.location.hash, defaults)
        setQuery((current) => (sameQuery(current, next) ? current : next))
      }
      read()
      window.addEventListener('hashchange', read)
      window.addEventListener('popstate', read)
      setMounted(true)
      return () => {
        window.removeEventListener('hashchange', read)
        window.removeEventListener('popstate', read)
      }
    }
    setMounted(true)
    return undefined
  }, [sync, defaults])

  useEffect(() => {
    if (!sync || !mounted) return undefined
    const nextHash = writeProbeQuery(query, defaults)
    if (session) session.hashes.sites = nextHash
    const write = () => {
      const { pathname, search, hash } = window.location
      if (isCreateHash(hash)) return
      if (nextHash !== hash)
        window.history.replaceState(window.history.state, '', `${pathname}${search}${nextHash}`)
    }
    if (nextHash.split('?')[1] === window.location.hash.split('?')[1]) {
      write()
      return undefined
    }
    const timer = setTimeout(write, COLORS_DELAY_MS)
    window.addEventListener(FLUSH, write)
    return () => {
      clearTimeout(timer)
      window.removeEventListener(FLUSH, write)
    }
  }, [sync, mounted, query, defaults, session])

  const update = useCallback((next: Partial<ProbeQuery>) => {
    setQuery((current) => {
      const merged = { ...current, ...next }
      return sameQuery(current, merged) ? current : merged
    })
  }, [])

  return [query, update] as const
}
