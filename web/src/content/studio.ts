export const docsUrl = 'https://favicons.page/docs/'
export const blogUrl = 'https://favicons.page/blog/'
export const repoUrl = 'https://github.com/peleda-app/favicons'
export const npmUrl = 'https://www.npmjs.com/package/favicons.page'
export const sponsorUrl = 'https://github.com/sponsors/kriakiku'

const countedSponsorUrl = 'https://stats.favicons.page/favicons/go/sponsor'

export type Edition = 'favicons-page' | 'favicons-self-hosted' | 'favicons-docs'

function utm(edition: Edition): string {
  return `utm_source=${edition}&utm_medium=web&utm_campaign=favicons`
}

export function repoLink(edition: Edition): string {
  return `${repoUrl}?${utm(edition)}`
}

export function sponsorLink(edition: Edition): string {
  const url = edition === 'favicons-self-hosted' ? sponsorUrl : countedSponsorUrl
  return `${url}?${utm(edition)}&metadata_source=${edition}`
}

export const sponsorCopy = {
  fact: 'You run the server.',
  action: 'I run on energy drinks.',
}

export const machineLinks = [
  { href: npmUrl, label: 'npm', wide: true },
  { href: '/llms.txt', label: 'llms.txt', wide: true },
  { href: '/openapi.json', label: 'openapi.json', wide: true },
]

export function barLinks(edition: Edition) {
  return [
    { href: docsUrl, label: 'Docs' },
    ...machineLinks,
    { href: repoLink(edition), label: 'GitHub' },
  ]
}

export const canvasHeading = {
  lead: 'Website icons, safely.',
  text: 'Any site’s icon as a clean SVG with colours for every theme.',
}

export const shapeLabels = {
  none: 'No plate',
  square: 'Square',
  rounded: 'Rounded',
  superellipse: 'Superellipse',
  circle: 'Circle',
} as const

export const styleLabels = { color: 'Color', mono: 'Mono' } as const

export const themeLabels = { auto: 'Auto', light: 'Light', dark: 'Dark' } as const

export const canvasCopy = {
  board: 'Every variant of the icon',
  anyTheme: 'Any theme',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  fit: 'Fit to screen',
  downloadSvg: 'Download SVG',
  downloadPng: 'Download PNG',
  downloadWebp: 'Download WebP',
}

export const inspectorCopy = {
  design: 'Design',
  shape: 'Shape',
  style: 'Style',
  theme: 'Theme',
  themeAuto: 'Follows prefers-color-scheme inside the SVG.',
  themeBare: 'Without a plate the icon looks the same in every theme.',
  palette: 'Palette',
  response: 'Response',
  export: 'Export',
  copy: 'Copy',
  copied: 'Copied',
  download: 'Download SVG',
  downloadPng: 'PNG',
  downloadWebp: 'WebP',
  rasterSize: 'Raster size',
  rasterAutoHint: 'Pick Light or Dark for PNG or WebP — rasters do not follow the system theme.',
  rasterMonoHint: 'Downloads explicit light and dark rasters.',
  downloadAll: 'Download all (.zip)',
  downloadAllHint:
    'Every variant as SVG plus 16–512 px light and dark rasters, with README.md and LICENSE.md.',
  target: 'Target',
  source: 'Source',
  cssMode: 'CSS mode',
  embedding: 'Fetching the SVG to embed…',
  sourceHints: {
    hosted: (host: string) => `Loads the icon from ${host}, so it stays current.`,
    offline: (host: string) => `The SVG is embedded: no request to ${host} at all.`,
  },
  clientHint: 'Uses the favicons.page npm client: the icon loads at runtime, never baked in.',
  markdownPlainHint: 'Markdown links the plain icon: the tint needs HTML or CSS.',
  maskHint: 'A mask paints the mono glyph with currentColor; set --favicons-ink to change it.',
  ownPlateHint: (move: string) =>
    `On a plate of your own, move the icon by its visual centre: translate: ${move}. Plates from the server do it already.`,
  siteColorsHint:
    'This code loads the icon in the colors of the site. HTML and CSS can embed it in yours.',
  composedHint: 'Composed in your browser: the snippet adds the tint in CSS.',
  textOnPlate: 'Text on plate',
  monoOnPlate: 'Mono on plate',
  loading: 'Asking the server…',
  queued: 'Rendering, retrying shortly…',
  failed: 'The server did not answer.',
}

export const layersCopy = {
  panel: 'Icon list',
  inspector: 'Icon settings',
  layers: 'Example sites',
  catalogs: 'Catalogs',
  catalogsEmpty: 'This server has no icon catalogs.',
  catalogsFailed: 'Could not load the catalogs.',
  filter: 'Filter icons',
}

export const queryCopy = {
  label: 'Domain',
  fetch: 'Fetch',
  invalid: 'Enter a domain like github.com',
}

export interface WelcomeSlide {
  readonly kicker: string
  readonly title: string
  readonly text: string
  readonly stats: readonly { readonly value: string; readonly label: string }[]
  readonly cta: string
}

export const welcomeSlides: readonly WelcomeSlide[] = [
  {
    kicker: 'welcome',
    title: 'Website icons, safely.',
    text: 'Any site’s icon as a clean, compact SVG with colours for light, dark and mono. One URL, no key, CORS open.',
    stats: [],
    cta: 'Next',
  },
  {
    kicker: 'privacy',
    title: 'Your users never touch the site.',
    text: 'The server fetches each icon and serves a re-written SVG, so the site never sees who looked. Every image is decoded in a throw-away sandboxed process.',
    stats: [
      { value: '0', label: 'cookies set' },
      { value: '0', label: 'raw client IPs logged' },
      { value: 'no-referrer', label: 'referrer policy' },
    ],
    cta: 'Next',
  },
  {
    kicker: 'performance',
    title: 'Small enough for a thin client.',
    text: 'One Rust binary. Measured with wrk on cached icons, it serves a laptop’s worth of traffic and still keeps up on a Celeron N3160 next to the router.',
    stats: [
      { value: '170k rps', label: 'M3 Pro, p99 0.29 ms' },
      { value: '10.8k rps', label: 'Celeron N3160, p99 6.2 ms' },
      { value: '63 MB', label: 'memory on the N3160' },
    ],
    cta: 'Open the studio',
  },
]

export const welcomeCopy = {
  skip: 'Skip',
  step: 'Step',
}
