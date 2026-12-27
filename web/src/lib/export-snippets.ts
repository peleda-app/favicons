import type { CodeLanguage } from './code-tokens.ts'
import { tintSvg } from './compose-svg.ts'
import { displayName, parseDomain } from './domain.ts'
import { type IconPalette, offsetOf } from './icon-meta.ts'
import { DEFAULT_ORIGIN, iconUrl, targetOf, trimOrigin } from './icon-url.ts'
import { isComposed, type StudioVariant, studioUrl, type Tint, tintOf } from './studio.ts'

export const snippetTargets = [
  { id: 'html', label: 'HTML', group: 'Markup' },
  { id: 'css', label: 'CSS', group: 'Markup' },
  { id: 'markdown', label: 'Markdown', group: 'Markup' },
  { id: 'react', label: 'React', group: 'Components' },
  { id: 'vue', label: 'Vue', group: 'Components' },
  { id: 'svelte', label: 'Svelte', group: 'Components' },
  { id: 'element', label: 'Web component', group: 'Components' },
  { id: 'js', label: 'JavaScript', group: 'Code' },
  { id: 'curl', label: 'curl', group: 'Code' },
] as const

export type SnippetTarget = (typeof snippetTargets)[number]['id']

export const snippetSources = [
  { id: 'hosted', label: 'Hosted' },
  { id: 'offline', label: 'Offline' },
] as const

export type SnippetSource = (typeof snippetSources)[number]['id']

export const cssModes = [
  { id: 'icon', label: 'Icon' },
  { id: 'mask', label: 'Mask' },
] as const

export type CssMode = (typeof cssModes)[number]['id']

export interface SnippetInput {
  readonly origin: string
  readonly domain: string
  readonly variant: StudioVariant
  readonly palette?: IconPalette | null
}

export interface SnippetRequest extends SnippetInput {
  readonly target: SnippetTarget
  readonly source: SnippetSource
  readonly cssMode: CssMode
  readonly svg?: (url: string) => string | undefined
}

export interface SnippetFile {
  readonly name: string
  readonly language: CodeLanguage
  readonly code: string
}

export type SnippetResult =
  | { readonly kind: 'files'; readonly files: readonly SnippetFile[] }
  | { readonly kind: 'pending'; readonly urls: readonly string[] }

const MAX_CLASS = 64

export function iconSlug(domain: string): string {
  const target = targetOf(domain.trim())
  const raw =
    'catalog' in target
      ? `${target.catalog}-${target.slug}`
      : (() => {
          const parsed = parseDomain(target.domain)
          return parsed.ok ? parsed.domain.ascii : target.domain
        })()
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_CLASS)
    .replace(/-+$/, '')
  return slug || 'icon'
}

export function iconClass(domain: string): string {
  return `favicons--${iconSlug(domain)}`
}

export function iconName(domain: string): string {
  const target = targetOf(domain)
  return 'catalog' in target ? displayName(target.slug) : displayName(domain)
}

export function fileStem(domain: string): string {
  return iconSlug(domain)
}

export function svgDataUri(svg: string): string {
  const compact = svg
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/"/g, "'")
    .trim()
  return `data:image/svg+xml,${compact.replace(/[%#<>{}|\\^`]/g, (c) => encodeURIComponent(c))}`
}

function attr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

function cssString(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n]/g, ' ')
}

function js(value: string): string {
  return JSON.stringify(value)
}

function isOwnOrigin(origin: string): boolean {
  return trimOrigin(origin) !== DEFAULT_ORIGIN
}

function pixels(variant: StudioVariant): number {
  return variant.shape === 'none' ? 32 : 40
}

export function hostedUrl(input: SnippetInput): string {
  return studioUrl(input.origin, input.domain, input.variant)
}

export function bareUrl(input: SnippetInput, style = input.variant.style): string {
  return iconUrl(input.origin, targetOf(input.domain), { style, shape: 'none', theme: 'auto' })
}

export function ownPlateMove(input: SnippetInput, style = input.variant.style): string | null {
  const move = offsetOf(input.palette, style)
  return move && (move.x !== 0 || move.y !== 0) ? `${move.x}% ${move.y}%` : null
}

function ownPlateNote(input: SnippetInput, style = input.variant.style): string | null {
  const move = ownPlateMove(input, style)
  return move && `/* on a plate of your own: translate: ${move}; */`
}

function plan(input: SnippetInput): Tint | null {
  return tintOf(input.palette, input.variant)
}

function iconImageUrl(input: SnippetInput): string {
  return plan(input) ? bareUrl(input) : hostedUrl(input)
}

export function sourcesFor(target: SnippetTarget): SnippetSource[] {
  if (target === 'html' || target === 'css') return ['hosted', 'offline']
  return ['hosted']
}

export function resolveSource(target: SnippetTarget, wanted: SnippetSource): SnippetSource {
  const allowed = sourcesFor(target)
  return allowed.includes(wanted) ? wanted : (allowed[0] ?? 'hosted')
}

function neededUrls(request: SnippetRequest, source: SnippetSource): string[] {
  if (source === 'hosted') return []
  if (request.target === 'css' && request.cssMode === 'mask') return [bareUrl(request, 'mono')]
  if (request.target === 'html' && source === 'offline') {
    return [plan(request) ? bareUrl(request) : hostedUrl(request)]
  }
  return [iconImageUrl(request)]
}

function inkValue({ light, dark }: Tint): { value: string; scheme: boolean } | null {
  if (light && dark && light !== dark)
    return { value: `light-dark(${light}, ${dark})`, scheme: true }
  const one = light ?? dark
  return one ? { value: one, scheme: false } : null
}

function rule(selector: string, lines: readonly (string | false | null | undefined)[]): string {
  const body = lines.filter((line): line is string => Boolean(line))
  return `${selector} {\n${body.map((line) => `  ${line}`).join('\n')}\n}`
}

function cssUrlValue(url: string): string {
  return `url("${cssString(url)}")`
}

const iconBase = [
  rule('.favicons', [
    'position: relative;',
    'display: inline-block;',
    'inline-size: var(--favicons-size, 40px);',
    'block-size: var(--favicons-size, 40px);',
    'vertical-align: middle;',
  ]),
  rule('.favicons::after', [
    'content: "";',
    'position: absolute;',
    'inset: 0;',
    'background-image: var(--favicons-icon);',
    'background-position: center;',
    'background-size: contain;',
    'background-repeat: no-repeat;',
  ]),
].join('\n\n')

const maskBase = rule('.favicons-mask', [
  'display: inline-block;',
  'inline-size: var(--favicons-size, 1em);',
  'block-size: var(--favicons-size, 1em);',
  'vertical-align: -0.125em;',
  'background-color: var(--favicons-ink, currentColor);',
  'mask-image: var(--favicons-icon);',
  'mask-position: center;',
  'mask-size: contain;',
  'mask-repeat: no-repeat;',
])

function iconRules(input: SnippetInput, url: string): string {
  const selector = `.${iconClass(input.domain)}`
  const composed = plan(input)
  if (!composed) return imageRule(input, url)
  const ink = inkValue(composed)
  const own = rule(selector, [
    `--favicons-size: ${pixels(input.variant)}px;`,
    ink && `--favicons-ink: ${ink.value};`,
    ink?.scheme && 'color-scheme: light dark;',
    ownPlateNote(input),
    `--favicons-icon: ${cssUrlValue(url)};`,
  ])
  if (!ink) return own
  const tinted = rule(`${selector}::after`, [
    'background-image: none;',
    'background-color: var(--favicons-ink);',
    'mask-image: var(--favicons-icon);',
    'mask-position: center;',
    'mask-size: contain;',
    'mask-repeat: no-repeat;',
  ])
  return `${own}\n\n${tinted}`
}

function maskRules(input: SnippetInput, url: string): string {
  const palette = input.palette
  const theme = input.variant.shape === 'none' ? 'auto' : input.variant.theme
  const light = palette?.light.mono
  const dark = palette?.dark.mono
  let ink: string | undefined
  let scheme = false
  if (theme === 'light') ink = light
  else if (theme === 'dark') ink = dark ?? light
  else if (light && dark && light !== dark) {
    ink = `light-dark(${light}, ${dark})`
    scheme = true
  } else ink = light ?? dark
  return rule(`.${iconClass(input.domain)}`, [
    ink && `--favicons-ink: ${ink};`,
    scheme && 'color-scheme: light dark;',
    ownPlateNote(input, 'mono'),
    `--favicons-icon: ${cssUrlValue(url)};`,
  ])
}

function spanUsage(input: SnippetInput, base: string): string {
  return `<span class="${base} ${iconClass(input.domain)}" role="img" aria-label="${attr(iconName(input.domain))}"></span>`
}

function cssUrl(
  source: SnippetSource,
  hosted: string,
  embedded: () => string | undefined,
): string | null {
  if (source === 'hosted') return hosted
  return embedded() ?? null
}

function embeddedFor(request: SnippetRequest, url: string): () => string | undefined {
  return () => {
    const svg = request.svg?.(url)
    return svg ? svgDataUri(svg) : undefined
  }
}

function imageRule(input: SnippetInput, url: string): string {
  const size = pixels(input.variant)
  return rule(`.${iconClass(input.domain)}`, [
    'display: inline-block;',
    `inline-size: ${size}px;`,
    `block-size: ${size}px;`,
    'vertical-align: middle;',
    'background-position: center;',
    'background-size: contain;',
    'background-repeat: no-repeat;',
    input.variant.shape === 'none' && ownPlateNote(input),
    `background-image: ${cssUrlValue(url)};`,
  ])
}

function imageUsage(input: SnippetInput): string {
  return `<span class="${iconClass(input.domain)}" role="img" aria-label="${attr(iconName(input.domain))}"></span>`
}

function cssFiles(request: SnippetRequest, source: SnippetSource): SnippetFile[] | null {
  if (request.cssMode === 'mask') {
    const hosted = bareUrl(request, 'mono')
    const url = cssUrl(source, hosted, embeddedFor(request, hosted))
    if (!url) return null
    return [
      { name: 'favicons.css', language: 'css', code: `${maskBase}\n\n${maskRules(request, url)}` },
      { name: 'usage.html', language: 'html', code: spanUsage(request, 'favicons-mask') },
    ]
  }
  const hosted = iconImageUrl(request)
  const url = cssUrl(source, hosted, embeddedFor(request, hosted))
  if (!url) return null
  if (!plan(request)) {
    return [
      { name: 'favicons.css', language: 'css', code: imageRule(request, url) },
      { name: 'usage.html', language: 'html', code: imageUsage(request) },
    ]
  }
  return [
    { name: 'favicons.css', language: 'css', code: `${iconBase}\n\n${iconRules(request, url)}` },
    { name: 'usage.html', language: 'html', code: spanUsage(request, 'favicons') },
  ]
}

function composedSvg(request: SnippetRequest): string | undefined {
  const composed = plan(request)
  const bare = request.svg?.(bareUrl(request))
  if (!composed || !bare) return undefined
  return tintSvg(bare, composed, pixels(request.variant)) ?? undefined
}

function offlineImage(request: SnippetRequest): string | undefined {
  if (plan(request)) {
    const svg = composedSvg(request)
    return svg ? svgDataUri(svg) : undefined
  }
  const svg = request.svg?.(hostedUrl(request))
  return svg ? svgDataUri(svg) : undefined
}

function img(src: string, request: SnippetRequest): string {
  const px = pixels(request.variant)
  return `<img src="${attr(src)}" width="${px}" height="${px}" alt="${attr(iconName(request.domain))}">`
}

function htmlFiles(request: SnippetRequest, source: SnippetSource): SnippetFile[] | null {
  if (source === 'offline') {
    const data = offlineImage(request)
    return data ? [{ name: 'index.html', language: 'html', code: img(data, request) }] : null
  }
  if (source === 'hosted' && !plan(request)) {
    return [{ name: 'index.html', language: 'html', code: img(hostedUrl(request), request) }]
  }
  const files = cssFiles({ ...request, cssMode: 'icon' }, source)
  if (!files) return null
  return files.map((file) => (file.language === 'html' ? { ...file, name: 'index.html' } : file))
}

function markdownFiles(request: SnippetRequest): SnippetFile[] {
  const url = plan(request) ? bareUrl(request) : hostedUrl(request)
  return [{ name: 'README.md', language: 'sh', code: `![${iconName(request.domain)}](${url})` }]
}

function targetAttrs(domain: string): string {
  const target = targetOf(domain)
  return 'catalog' in target
    ? `catalog="${attr(target.catalog)}" slug="${attr(target.slug)}"`
    : `domain="${attr(domain)}"`
}

function targetArg(domain: string): string {
  const target = targetOf(domain)
  return 'catalog' in target
    ? `{ catalog: ${js(target.catalog)}, slug: ${js(target.slug)} }`
    : js(domain)
}

function targetParams(domain: string): string[] {
  const target = targetOf(domain)
  return 'catalog' in target
    ? [`catalog: ${js(target.catalog)}`, `slug: ${js(target.slug)}`]
    : [`domain: ${js(domain)}`]
}

interface ComponentShape {
  readonly mono: boolean
  readonly shape?: string
  readonly theme?: string
  readonly size: number
  readonly wrapped: boolean
}

function componentShape(request: SnippetRequest): ComponentShape {
  const { variant } = request
  const composed = plan(request)
  if (composed) return { mono: true, size: 32, wrapped: true }
  const shaped = variant.shape !== 'none'
  return {
    mono: variant.style === 'mono',
    shape: shaped ? variant.shape : undefined,
    theme: shaped && variant.theme !== 'auto' ? variant.theme : undefined,
    size: pixels(variant),
    wrapped: false,
  }
}

function componentProps(request: SnippetRequest, size: string, extra: string[] = []): string {
  const shape = componentShape(request)
  return [
    targetAttrs(request.domain),
    shape.mono && 'mono',
    shape.shape && `shape="${shape.shape}"`,
    shape.theme && `theme="${shape.theme}"`,
    size,
    `alt="${attr(iconName(request.domain))}"`,
    ...extra,
  ]
    .filter(Boolean)
    .join(' ')
}

function tintCss(request: SnippetRequest): string {
  const composed = plan(request)
  const selector = `.favicons-tint.${iconClass(request.domain)}`
  const base = rule('.favicons-tint', [
    'display: inline-grid;',
    'place-items: center;',
    'inline-size: 32px;',
    'block-size: 32px;',
  ])
  if (!composed) return base
  const ink = inkValue(composed)
  if (!ink) return base
  const own = rule(selector, [`color: ${ink.value};`, ink.scheme && 'color-scheme: light dark;'])
  return `${base}\n\n${own}`
}

function wrap(request: SnippetRequest, inner: string, classAttr: 'class' | 'className'): string {
  if (!componentShape(request).wrapped) return inner
  return `<span ${classAttr}="favicons-tint ${iconClass(request.domain)}">\n  ${inner}\n</span>`
}

function withTint(request: SnippetRequest, file: SnippetFile): SnippetFile[] {
  if (!componentShape(request).wrapped) return [file]
  return [file, { name: 'favicons.css', language: 'css', code: tintCss(request) }]
}

function indent(text: string, spaces: number): string {
  const pad = ' '.repeat(spaces)
  return text
    .split('\n')
    .map((line) => `${pad}${line}`)
    .join('\n')
}

function reactFiles(request: SnippetRequest): SnippetFile[] {
  const origin = trimOrigin(request.origin)
  const shape = componentShape(request)
  const base = isOwnOrigin(origin) ? [`baseUrl="${attr(origin)}"`] : []
  const tag = `<Favicon ${componentProps(request, `size={${shape.size}}`, base)} />`
  const body = wrap(request, tag, 'className')
  const code = `import { Favicon } from "favicons.page/react";\n\nexport function SiteIcon() {\n  return (\n${indent(body, 4)}\n  );\n}`
  return withTint(request, { name: 'SiteIcon.jsx', language: 'jsx', code })
}

function vueFiles(request: SnippetRequest): SnippetFile[] {
  const origin = trimOrigin(request.origin)
  const shape = componentShape(request)
  const base = isOwnOrigin(origin) ? [`base-url="${attr(origin)}"`] : []
  const tag = `<Favicon ${componentProps(request, `:size="${shape.size}"`, base)} />`
  const code = `<script setup>\nimport { Favicon } from "favicons.page/vue";\n</script>\n\n<template>\n${indent(wrap(request, tag, 'class'), 2)}\n</template>`
  return withTint(request, { name: 'SiteIcon.vue', language: 'html', code })
}

function svelteFiles(request: SnippetRequest): SnippetFile[] {
  const origin = trimOrigin(request.origin)
  const shape = componentShape(request)
  const params = [
    ...targetParams(request.domain),
    shape.mono && 'mono: true',
    shape.shape && `shape: ${js(shape.shape)}`,
    shape.theme && `theme: ${js(shape.theme)}`,
    `size: ${shape.size}`,
    isOwnOrigin(origin) && `baseUrl: ${js(origin)}`,
  ]
    .filter(Boolean)
    .join(', ')
  const tag = `<img use:favicon={{ ${params} }} alt="${attr(iconName(request.domain))}" />`
  const code = `<script>\n  import { favicon } from "favicons.page/svelte";\n</script>\n\n${wrap(request, tag, 'class')}`
  return withTint(request, { name: 'SiteIcon.svelte', language: 'html', code })
}

function elementFiles(request: SnippetRequest): SnippetFile[] {
  const origin = trimOrigin(request.origin)
  const shape = componentShape(request)
  const define = isOwnOrigin(origin)
    ? `defineFaviconElement("favicon-icon", { baseUrl: ${js(origin)} });`
    : 'defineFaviconElement();'
  const tag = `<favicon-icon ${componentProps(request, `size="${shape.size}"`)}></favicon-icon>`
  const code = `<script type="module">\n  import { defineFaviconElement } from "https://cdn.jsdelivr.net/npm/favicons.page@1/element.js";\n  ${define}\n</script>\n\n${wrap(request, tag, 'class')}`
  return withTint(request, { name: 'index.html', language: 'html', code })
}

function clientOptions(request: SnippetRequest): string {
  const shape = componentShape(request)
  const parts = [
    shape.mono && `style: "mono"`,
    shape.shape && `shape: ${js(shape.shape)}`,
    shape.theme && `theme: ${js(shape.theme)}`,
  ].filter(Boolean)
  return parts.length ? `, { ${parts.join(', ')} }` : ''
}

function jsFiles(request: SnippetRequest): SnippetFile[] {
  const origin = trimOrigin(request.origin)
  const own = isOwnOrigin(origin)
  const bare = request.variant.shape === 'none'
  const mono = request.variant.style === 'mono'
  const names = [
    bare && 'badgeStyles',
    own ? 'createFavicons' : 'getIcon',
    bare && mono && 'maskCss',
  ].filter(Boolean)
  const call = own ? 'favicons.get' : 'getIcon'
  const lines = [
    `import { ${names.join(', ')} } from "favicons.page";`,
    '',
    own && `const favicons = createFavicons({ baseUrl: ${js(origin)} });`,
    `const icon = await ${call}(${targetArg(request.domain)}${clientOptions(request)});`,
    'const element = document.querySelector(".site-icon");',
    !(bare && mono) && 'element.innerHTML = icon.svg;',
    ...(bare
      ? [
          '',
          '// Your own plate: its colour, the padding and the offset to the visual centre.',
          `const badge = badgeStyles(icon.palette, { size: 40, theme: "light"${mono ? ', style: "mono"' : ''} });`,
          'Object.assign(element.style, badge.plate, { borderRadius: "10px" });',
          mono && 'const glyph = document.createElement("span");',
          mono && 'glyph.style.cssText = maskCss(icon.url);',
          mono && 'Object.assign(glyph.style, badge.icon, { backgroundColor: "currentColor" });',
          mono && 'element.replaceChildren(glyph);',
          !mono && 'Object.assign(element.firstElementChild.style, badge.icon);',
        ]
      : []),
  ]
  const code = lines.filter((line) => line !== false).join('\n')
  return [{ name: 'icon.js', language: 'jsx', code }]
}

function curlFiles(request: SnippetRequest): SnippetFile[] {
  const composed = plan(request)
  const url = composed ? bareUrl(request) : hostedUrl(request)
  const stem = fileStem(request.domain)
  const lines = [`curl -sD - -o ${stem}.svg ${url}`]
  if (composed)
    lines.unshift(
      '# composed in the browser from the bare icon; use Download for the finished file',
    )
  return [{ name: 'shell', language: 'sh', code: lines.join('\n') }]
}

export function snippetFiles(request: SnippetRequest): SnippetResult {
  const source = resolveSource(request.target, request.source)
  const pending = (): SnippetResult => ({ kind: 'pending', urls: neededUrls(request, source) })
  const done = (files: SnippetFile[] | null): SnippetResult =>
    files ? { kind: 'files', files } : pending()
  switch (request.target) {
    case 'html':
      return done(htmlFiles(request, source))
    case 'css':
      return done(cssFiles(request, source))
    case 'markdown':
      return done(markdownFiles(request))
    case 'react':
      return done(reactFiles(request))
    case 'vue':
      return done(vueFiles(request))
    case 'svelte':
      return done(svelteFiles(request))
    case 'element':
      return done(elementFiles(request))
    case 'js':
      return done(jsFiles(request))
    default:
      return done(curlFiles(request))
  }
}

export function snippetSvgUrls(request: SnippetRequest): string[] {
  const source = resolveSource(request.target, request.source)
  return neededUrls(request, source)
}

export type SnippetHint = SnippetSource | 'client' | 'mask' | 'markdownPlain' | null

const clientTargets: ReadonlySet<SnippetTarget> = new Set([
  'react',
  'vue',
  'svelte',
  'element',
  'js',
])

export function snippetHint(
  target: SnippetTarget,
  source: SnippetSource,
  cssMode: CssMode,
  variant?: StudioVariant,
): SnippetHint {
  if (clientTargets.has(target)) return 'client'
  if (target === 'markdown') return variant && isComposed(variant) ? 'markdownPlain' : 'hosted'
  if (target === 'curl') return null
  if (target === 'css' && cssMode === 'mask') return 'mask'
  return source
}
