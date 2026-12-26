export interface LayerGroupContent {
  readonly id: string
  readonly name: string
  readonly domains: readonly string[]
}

export const layerGroups: readonly LayerGroupContent[] = [
  {
    id: 'popular',
    name: 'Popular',
    domains: [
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
      'netflix.com',
      'no-such-site-zq.com',
    ],
  },
  {
    id: 'blogs',
    name: 'Tech blogs',
    domains: [
      'selfh.st',
      'news.ycombinator.com',
      'theverge.com',
      'smashingmagazine.com',
      'css-tricks.com',
      'hashnode.com',
      'dev.to',
      'stratechery.com',
      'substack.com',
      'techcrunch.com',
      'lobste.rs',
      'engadget.com',
    ],
  },
  {
    id: 'self-hosted',
    name: 'Self-hosted',
    domains: [
      'home-assistant.io',
      'nextcloud.com',
      'grafana.com',
      'proxmox.com',
      'forgejo.org',
      'plausible.io',
      'navidrome.org',
      'mealie.io',
      'homarr.dev',
      'paperless-ngx.com',
      'syncthing.net',
      'portainer.io',
    ],
  },
  {
    id: 'dev-tools',
    name: 'Dev tools',
    domains: [
      'holtdroid.dev',
      'cloudflare.com',
      'supabase.com',
      'linear.app',
      'sentry.io',
      'docker.com',
      'rust-lang.org',
      'bun.sh',
      'postgresql.org',
      'tailscale.com',
      'svelte.dev',
      'tailwindcss.com',
    ],
  },
]

export const marqueeDomains: readonly string[] = layerGroups
  .flatMap((group) => group.domains)
  .filter((domain) => !domain.startsWith('no-such-site'))
