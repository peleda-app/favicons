import { describe, expect, test } from 'bun:test'

import type { Fetcher } from './probe.ts'
import { createSettle } from './settled-icons.tsx'

const icon = (svg: string, reason?: string) =>
  new Response(svg, { headers: reason ? { 'x-icon-fallback-reason': reason } : {} })
const instantly = async () => undefined

describe('createSettle', () => {
  test('waits out the queue and returns the real icon', async () => {
    let calls = 0
    const settle = createSettle({
      sleep: instantly,
      fetch: async () => (++calls < 3 ? icon('<svg id="stub"/>', 'queued') : icon('<svg/>')),
    })
    expect(await settle('/a')).toBe('data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E')
    expect(calls).toBe(3)
  })

  test('asks once per address and leaves a settled picture alone', async () => {
    let calls = 0
    const settle = createSettle({
      sleep: instantly,
      fetch: async () => {
        calls++
        return icon('<svg/>', 'not-found')
      },
    })
    expect(await Promise.all([settle('/a'), settle('/a')])).toEqual([undefined, undefined])
    expect(calls).toBe(1)
  })

  test('never runs more than two requests at a time, failures included', async () => {
    let running = 0
    let most = 0
    const fetch: Fetcher = async (url) => {
      most = Math.max(most, ++running)
      await Bun.sleep(1)
      running--
      if (url === '/2') throw new TypeError('network')
      return icon('<svg/>')
    }
    const settle = createSettle({ sleep: instantly, fetch })
    await Promise.all(Array.from({ length: 9 }, (_, i) => settle(`/${i}`)))
    expect(most).toBe(2)
    expect(running).toBe(0)
  })

  test('gives up on a server that never answers with an icon', async () => {
    let calls = 0
    const settle = createSettle({
      sleep: instantly,
      fetch: async () => {
        calls++
        return new Response('', { status: 503 })
      },
    })
    expect(await settle('/a')).toBeUndefined()
    expect(calls).toBe(12)
  })
})
