import { shuffled } from './studio.ts'

export interface CatalogSummary {
  readonly id: string
  readonly name: string
  readonly license?: string
  readonly attribution?: string
  readonly count: number
}

export interface CatalogItem {
  readonly slug: string
  readonly name: string
  readonly category?: string
  readonly tags?: readonly string[]
  readonly license?: string
}

const selfHosted = [
  'jellyfin',
  'home-assistant',
  'nextcloud',
  'immich',
  'vaultwarden',
  'plex',
  'grafana',
  'gitea',
  'forgejo',
  'portainer',
  'pi-hole',
  'adguard-home',
  'proxmox',
  'syncthing',
  'paperless-ngx',
  'uptime-kuma',
  'n8n',
  'traefik',
  'docker',
  'authentik',
]

const brands = [
  'github',
  'gitlab',
  'google',
  'apple',
  'spotify',
  'figma',
  'discord',
  'slack',
  'notion',
  'stripe',
  'netflix',
  'youtube',
  'telegram',
  'whatsapp',
  'reddit',
  'linear',
  'vercel',
  'cloudflare',
  'shopify',
  'dropbox',
]

const emoji = [
  'grinning-face',
  'face-with-tears-of-joy',
  'smiling-face-with-heart-eyes',
  'star-struck',
  'thinking-face',
  'partying-face',
  'red-heart',
  'fire',
  'sparkles',
  'party-popper',
  'rocket',
  'thumbs-up',
  'eyes',
  'ghost',
  'robot',
  'unicorn',
]

export const popularSlugs: Readonly<Record<string, readonly string[]>> = {
  selfhst: selfHosted,
  'dashboard-icons': selfHosted,
  'simple-icons': brands,
  thesvg: brands,
  'fluent-emoji': emoji,
  twemoji: emoji,
  noto: emoji,
  devicon: [
    'rust',
    'python',
    'javascript',
    'typescript',
    'go',
    'java',
    'kotlin',
    'swift',
    'react',
    'vuejs',
    'svelte',
    'nodejs',
    'docker',
    'kubernetes',
    'postgresql',
    'git',
  ],
}

export function normalizeQuery(query: string): string {
  return query.trim().toLocaleLowerCase('en')
}

function matches(item: CatalogItem, q: string): boolean {
  return (
    item.name.toLocaleLowerCase('en').includes(q) ||
    item.slug.includes(q) ||
    (item.tags ?? []).some((tag) => tag.toLocaleLowerCase('en').includes(q))
  )
}

function startsWith(item: CatalogItem, q: string): boolean {
  return item.slug.startsWith(q) || item.name.toLocaleLowerCase('en').startsWith(q)
}

export function filterCatalog(
  items: readonly CatalogItem[],
  query: string,
  popular: readonly string[] = [],
): CatalogItem[] {
  const q = normalizeQuery(query)
  if (!q) {
    const rank = new Map(popular.map((slug, i) => [slug, i]))
    const first = items
      .filter((item) => rank.has(item.slug))
      .toSorted((a, b) => (rank.get(a.slug) ?? 0) - (rank.get(b.slug) ?? 0))
    return [...first, ...items.filter((item) => !rank.has(item.slug))]
  }
  const found = items.filter((item) => matches(item, q))
  const head = found.filter((item) => startsWith(item, q))
  const tail = found.filter((item) => !startsWith(item, q))
  return [...head, ...tail]
}

export const SAMPLE_COUNT = 4

export function sampleSlugs(
  items: readonly CatalogItem[],
  popular: readonly string[] = [],
  random?: () => number,
): string[] {
  const known = items.filter((item) => popular.includes(item.slug))
  return shuffled(known.length < SAMPLE_COUNT ? items : known, random)
    .slice(0, SAMPLE_COUNT)
    .map((item) => item.slug)
}

export function catalogTotal(catalogs: readonly CatalogSummary[]): number {
  return catalogs.reduce((sum, catalog) => sum + catalog.count, 0)
}

export function pluralize(count: number, one: string, many: string): string {
  return `${count.toLocaleString('en')} ${count === 1 ? one : many}`
}
