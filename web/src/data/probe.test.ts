import { describe, expect, test } from 'bun:test'

import {
  type Fetcher,
  fetchIcon,
  IconFetchError,
  pendingDelay,
  svgDataUri,
  throttleDelay,
} from './probe.ts'

function respond(status: number, headers: Record<string, string> = {}, body = '<svg/>'): Response {
  return new Response(status === 204 ? null : body, { status, headers })
}

function sequence(responses: Response[]): { fetch: Fetcher; calls: RequestInit[] } {
  const calls: RequestInit[] = []
  let i = 0
  return {
    calls,
    fetch: (_input, init) => {
      calls.push(init ?? {})
      const next = responses[Math.min(i++, responses.length - 1)]
      return Promise.resolve(next ? next.clone() : respond(500))
    },
  }
}

const noSleep = () => Promise.resolve()

describe('fetchIcon', () => {
  test('returns svg, bytes, meta and timing', async () => {
    let t = 0
    const { fetch } = sequence([respond(200, { 'x-icon-domain': 'a.com' }, '<svg>é</svg>')])
    const result = await fetchIcon('https://x/color/a.com', {
      fetch,
      sleep: noSleep,
      now: () => (t += 5),
    })
    expect(result.svg).toBe('<svg>é</svg>')
    expect(result.bytes).toBe(13)
    expect(result.meta.domain).toBe('a.com')
    expect(result.ms).toBe(5)
    expect(result.attempts).toBe(1)
  })
  test('retries while queued and reports each attempt', async () => {
    const queued = { 'x-icon-fallback': 'true', 'x-icon-fallback-reason': 'queued' }
    const { fetch, calls } = sequence([
      respond(200, queued),
      respond(200, queued),
      respond(200, {}),
    ])
    const pending: number[] = []
    const delays: number[] = []
    const result = await fetchIcon('u', {
      fetch,
      sleep: (ms) => {
        delays.push(ms)
        return Promise.resolve()
      },
      onPending: (attempt) => pending.push(attempt),
    })
    expect(result.attempts).toBe(3)
    expect(pending).toEqual([1, 2])
    expect(delays).toEqual([pendingDelay(0), pendingDelay(1)])
    expect(calls.map((c) => c.cache)).toEqual(['default', 'reload', 'reload'])
  })
  test('gives up queuing after max attempts and returns the fallback', async () => {
    const queued = { 'x-icon-fallback-reason': 'overloaded' }
    const { fetch } = sequence([respond(200, queued)])
    const result = await fetchIcon('u', { fetch, sleep: noSleep, maxAttempts: 3 })
    expect(result.attempts).toBe(3)
    expect(result.meta.fallbackReason).toBe('overloaded')
  })
  test('honours retry-after on 429 and 503', async () => {
    const { fetch } = sequence([respond(429, { 'retry-after': '2' }), respond(503), respond(200)])
    const delays: number[] = []
    await fetchIcon('u', {
      fetch,
      sleep: (ms) => {
        delays.push(ms)
        return Promise.resolve()
      },
    })
    expect(delays).toEqual([throttleDelay(0, '2'), throttleDelay(1, null)])
    expect(throttleDelay(0, '2')).toBe(2000)
    expect(throttleDelay(1, 'soon')).toBe(1400)
  })
  test('throws on errors and exhausted throttling', async () => {
    const missing = await fetchIcon('u', {
      fetch: sequence([respond(404)]).fetch,
      sleep: noSleep,
    }).catch((error: unknown) => error)
    expect(missing).toBeInstanceOf(IconFetchError)
    const throttled = await fetchIcon('u', {
      fetch: sequence([respond(429)]).fetch,
      sleep: noSleep,
      maxAttempts: 2,
    }).catch((error: unknown) => error)
    expect(throttled).toMatchObject({ status: 429 })
  })
  test('HEAD skips the body', async () => {
    const { fetch, calls } = sequence([respond(200, { 'x-icon-light-plate': '#fff' })])
    const result = await fetchIcon('u', { fetch, sleep: noSleep, method: 'HEAD' })
    expect(result.svg).toBe('')
    expect(calls[0]?.method).toBe('HEAD')
  })
})

describe('svgDataUri', () => {
  test('encodes the markup', () => {
    expect(svgDataUri('<svg a="#1"/>')).toBe(
      'data:image/svg+xml;charset=utf-8,%3Csvg%20a%3D%22%231%22%2F%3E',
    )
  })
})
