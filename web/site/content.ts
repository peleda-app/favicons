import { docsUrl } from '../src/content/studio.ts'

export const siteOrigin = 'https://favicons.page'

export const selfHostUrl = `${docsUrl}self-hosting/install`

export const servedCopy = {
  label: 'icons served',
  live: 'Live',
  loading: 'Counting served icons',
}

export const starsCopy = { label: 'stars on GitHub', loading: 'Loading stars' }

export const projectsCopy = {
  title: 'More projects',
  previous: 'Previous project',
  next: 'Next project',
  pause: 'Pause',
  play: 'Play',
  position: (index: number, total: number) => `${index} of ${total}`,
}

export const sponsorFact = 'The server runs on €0.40 a month.'

export const servedDomains: readonly string[] = [
  'discord.com',
  'github.com',
  'spotify.com',
  'figma.com',
  'youtube.com',
  'twitch.tv',
  'slack.com',
  'reddit.com',
  'airbnb.com',
  'telegram.org',
]

export { docsUrl }
