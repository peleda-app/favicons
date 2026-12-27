import { describe, expect, test } from 'bun:test'

import { readJson } from './counts.ts'

describe('readJson', () => {
  test('asks without credentials or referrer and returns the body', async () => {
    let seen: RequestInit | undefined
    const body = await readJson(
      async (_url, init) => {
        seen = init
        return Response.json({ ok: 1 })
      },
      'https://stats.example/stats.json',
      new AbortController().signal,
    )
    expect(body).toEqual({ ok: 1 })
    expect(seen?.credentials).toBe('omit')
    expect(seen?.referrerPolicy).toBe('no-referrer')
  })

  test('an error status throws instead of parsing', async () => {
    const down = readJson(
      async () => Response.json({ version: 1 }, { status: 503 }),
      'https://stats.example/stats.json',
      new AbortController().signal,
    )
    expect(down).rejects.toThrow('status 503')
  })
})
