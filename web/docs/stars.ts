import { parseStats, readJson, shortCount, STATS_URL } from '../site/counts.ts'
import type { Fetcher } from '../src/data/probe.ts'

export async function showStars(badge: HTMLElement, fetcher: Fetcher): Promise<void> {
  const stats = await readJson(fetcher, STATS_URL)
    .then(parseStats)
    .catch(() => null)
  const stars = stats?.stars ?? null
  if (stars === null) {
    badge.remove()
    return
  }
  const number = document.createElement('span')
  number.dir = 'ltr'
  number.className = 'min-w-[3ch] text-center'
  const label = document.createElement('span')
  label.className = 'sr-only'
  label.textContent = ` ${badge.dataset.label}`
  number.append(shortCount(stars), label)
  badge.replaceChildren(...badge.querySelectorAll('svg'), number)
  delete badge.dataset.loading
}
