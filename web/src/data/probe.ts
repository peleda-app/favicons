import { useEffect, useRef, useState } from 'react'

import { type IconMeta, PENDING_REASONS, parseIconMeta } from '../lib/icon-meta.ts'
import {
  DEFAULT_ORIGIN,
  type IconVariant,
  iconUrl,
  plainColor,
  targetOf,
  variantKey,
} from '../lib/icon-url.ts'

export type Fetcher = (input: string, init?: RequestInit) => Promise<Response>
export type Sleeper = (ms: number, signal?: AbortSignal) => Promise<void>

export interface IconResponse {
  readonly url: string
  readonly status: number
  readonly meta: IconMeta
  readonly svg: string
  readonly bytes: number
  readonly ms: number
  readonly attempts: number
}

export interface FetchIconOptions {
  readonly fetch?: Fetcher
  readonly sleep?: Sleeper
  readonly now?: () => number
  readonly signal?: AbortSignal
  readonly method?: 'GET' | 'HEAD'
  readonly maxAttempts?: number
  readonly onPending?: (attempt: number, reason: string) => void
}

export class IconFetchError extends Error {
  readonly status?: number
  constructor(message: string, status?: number) {
    super(message)
    this.name = 'IconFetchError'
    this.status = status
  }
}

export const sleep: Sleeper = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason)
      return
    }
    const timer = setTimeout(done, ms)
    function done() {
      signal?.removeEventListener('abort', abort)
      resolve()
    }
    function abort() {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    signal?.addEventListener('abort', abort, { once: true })
  })

export function pendingDelay(attempt: number): number {
  return 600 + attempt * 200
}

export function throttleDelay(attempt: number, retryAfter: string | null): number {
  const seconds = Number(retryAfter)
  const base = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 1000
  return base + attempt * 400
}

export async function fetchIcon(
  url: string,
  options: FetchIconOptions = {},
): Promise<IconResponse> {
  const fetcher = options.fetch ?? ((input, init) => globalThis.fetch(input, init))
  const wait = options.sleep ?? sleep
  const now = options.now ?? (() => performance.now())
  const maxAttempts = options.maxAttempts ?? 20
  const method = options.method ?? 'GET'
  for (let attempt = 0; ; attempt++) {
    const started = now()
    const response = await fetcher(url, {
      method,
      signal: options.signal,
      cache: attempt > 0 ? 'reload' : 'default',
      credentials: 'same-origin',
      referrerPolicy: 'no-referrer',
    })
    const last = attempt + 1 >= maxAttempts
    if (response.status === 429 || response.status === 503) {
      if (last) throw new IconFetchError(`${response.status} for ${url}`, response.status)
      options.onPending?.(attempt + 1, response.status === 429 ? 'throttled' : 'overloaded')
      await wait(throttleDelay(attempt, response.headers.get('retry-after')), options.signal)
      continue
    }
    if (!response.ok) throw new IconFetchError(`${response.status} for ${url}`, response.status)
    const meta = parseIconMeta(response.headers)
    const reason = meta.fallbackReason
    if (!last && reason !== undefined && PENDING_REASONS.has(reason)) {
      await response.body?.cancel()
      options.onPending?.(attempt + 1, reason)
      await wait(pendingDelay(attempt), options.signal)
      continue
    }
    const svg = method === 'HEAD' ? '' : await response.text()
    return {
      url,
      status: response.status,
      meta,
      svg,
      bytes: new TextEncoder().encode(svg).length,
      ms: now() - started,
      attempts: attempt + 1,
    }
  }
}

export function svgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export type ProbeState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'loading'; readonly domain: string }
  | {
      readonly phase: 'queued'
      readonly domain: string
      readonly attempt: number
      readonly reason: string
    }
  | {
      readonly phase: 'ready'
      readonly domain: string
      readonly color: IconResponse
      readonly mono: IconResponse | null
      readonly variant: IconResponse | null
      readonly variantLoading: boolean
    }
  | { readonly phase: 'error'; readonly domain: string; readonly message: string }

export interface UseProbeOptions {
  readonly origin?: string
  readonly domain: string | null
  readonly variant: IconVariant
  readonly fetch?: Fetcher
}

export function useProbe({
  origin = DEFAULT_ORIGIN,
  domain,
  variant,
  fetch,
}: UseProbeOptions): ProbeState {
  const [state, setState] = useState<ProbeState>({ phase: 'idle' })
  const cache = useRef(new Map<string, IconResponse>())
  const fetchRef = useRef(fetch)
  fetchRef.current = fetch

  useEffect(() => {
    cache.current.clear()
  }, [origin])

  const { style, shape, theme } = variant

  useEffect(() => {
    if (!domain) {
      setState({ phase: 'idle' })
      return undefined
    }
    const wanted: IconVariant = { style, shape, theme }
    const controller = new AbortController()
    const plainMono: IconVariant = { style: 'mono', shape: 'none', theme: 'auto' }
    const key = (v: IconVariant) => `${domain}|${variantKey(v)}`
    const load = async (v: IconVariant, onPending?: FetchIconOptions['onPending']) => {
      const hit = cache.current.get(key(v))
      if (hit) return hit
      const result = await fetchIcon(iconUrl(origin, targetOf(domain), v), {
        fetch: fetchRef.current,
        signal: controller.signal,
        onPending,
      })
      cache.current.set(key(v), result)
      return result
    }
    const run = async () => {
      if (!cache.current.has(key(plainColor))) setState({ phase: 'loading', domain })
      const color = await load(plainColor, (attempt, reason) => {
        if (!controller.signal.aborted) setState({ phase: 'queued', domain, attempt, reason })
      })
      if (controller.signal.aborted) return
      if (!cache.current.has(key(wanted)) || !cache.current.has(key(plainMono))) {
        setState((previous) =>
          previous.phase === 'ready' && previous.domain === domain
            ? { ...previous, variantLoading: true }
            : { phase: 'ready', domain, color, mono: null, variant: null, variantLoading: true },
        )
      }
      const [mono, shown] = await Promise.all([load(plainMono), load(wanted)])
      if (controller.signal.aborted) return
      setState({ phase: 'ready', domain, color, mono, variant: shown, variantLoading: false })
    }
    run().catch((error: unknown) => {
      if (controller.signal.aborted) return
      setState({
        phase: 'error',
        domain,
        message: error instanceof IconFetchError ? error.message : 'Could not reach the API',
      })
    })
    return () => controller.abort()
  }, [origin, domain, style, shape, theme])

  return state
}
