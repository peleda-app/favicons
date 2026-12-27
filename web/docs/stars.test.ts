import { beforeEach, describe, expect, test } from 'bun:test'

import { STATS_URL } from '../site/counts.ts'
import { installWindow } from '../src/test-window.ts'
import { showStars } from './stars.ts'

installWindow('https://favicons.page/docs/')

const badge = () => document.querySelector<HTMLElement>('[data-slot="star-count"]')
const answer =
  (body: unknown, status = 200) =>
  async () =>
    Response.json(body, { status })

beforeEach(() => {
  document.body.innerHTML =
    '<a>GitHub<span data-slot="star-count" data-loading="true" data-label="stars on GitHub"><svg></svg><i></i><span>Loading stars</span></span></a>'
})

describe('stars in the docs and the blog', () => {
  test('the number takes the place of the skeleton', async () => {
    const asked: string[] = []
    await showStars(badge()!, async (url) => {
      asked.push(url)
      return Response.json({ version: 1, icons_served: 5, stars: 1290 })
    })
    expect(asked).toEqual([STATS_URL])
    expect(badge()!.textContent).toBe('1.2k stars on GitHub')
    expect(badge()!.querySelector('svg')).not.toBeNull()
    expect(badge()!.querySelector('i')).toBeNull()
    expect(badge()!.hasAttribute('data-loading')).toBe(false)
  })

  test.each([
    ['down', answer({}, 503)],
    ['broken', async () => new Response('<html>')],
    ['of another version', answer({ version: 2, stars: 5 })],
    ['without stars', answer({ version: 1, stars: '<img>' })],
    [
      'out of reach',
      async () => {
        throw new TypeError('offline')
      },
    ],
  ])('there is no badge when the counts are %s', async (_, fetcher) => {
    await showStars(badge()!, fetcher)
    expect(badge()).toBeNull()
    expect(document.querySelector('a')!.textContent).toBe('GitHub')
  })
})
