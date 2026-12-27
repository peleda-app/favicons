import { bundleRoot, md } from './bundle.ts'
import { rotationFit } from './compose-svg.ts'
import { luminance } from './contrast.ts'
import {
  coversPlate,
  type CustomColors,
  customPalette,
  customPlate,
  DEFAULT_ANGLE,
  type Fill,
  GLYPH_SCALE,
  monoCutout,
  shownColors,
} from './custom-colors.ts'
import { iconName } from './export-snippets.ts'
import { type IconOffset, type IconPalette, offsetOf } from './icon-meta.ts'
import { type IcnsType, icnsSizes } from './image-files.ts'
import { canonicalVariant } from './studio-grid.ts'
import { frameTheme, pinTheme, type StudioVariant } from './studio.ts'

export const iconSets = ['website', 'mobile', 'desktop'] as const
export type IconSet = (typeof iconSets)[number]

export interface Layer {
  readonly variant: StudioVariant
  readonly ink?: string
  readonly scale: number
  readonly move?: IconOffset
  readonly hole?: string
}

export interface Picture {
  readonly layer?: Layer
  readonly ground?: Fill
  readonly groundSpan?: number
}

export type SetFile = { readonly path: string } & (
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'svg'; readonly variant: StudioVariant }
  | { readonly kind: 'png'; readonly picture: Picture; readonly size: number }
  | { readonly kind: 'ico'; readonly picture: Picture; readonly sizes: readonly number[] }
  | { readonly kind: 'icns'; readonly picture: Picture }
)

export interface IconSetInput {
  readonly set: IconSet
  readonly domain: string
  readonly variant: StudioVariant
  readonly palette: IconPalette | null
  readonly colors: CustomColors | null
  readonly name: string
  readonly folder: string
  readonly file?: string
  readonly own?: boolean
}

type Theme = 'light' | 'dark'

const MASKABLE_SCALE = 0.88
const MAC_SCALE = 824 / 1024
const ADAPTIVE_GLYPH = 0.43
const ADAPTIVE_TILE = 72 / 108
const DARK = 0.2
const BRIGHT = 0.5

const densities = [
  ['mdpi', 1],
  ['hdpi', 1.5],
  ['xhdpi', 2],
  ['xxhdpi', 3],
  ['xxxhdpi', 4],
] as const

export const desktopSizes = [16, 32, 48, 64, 128, 256, 512] as const
export const icnsTypes = Object.keys(icnsSizes) as IcnsType[]

const mainTheme = (variant: StudioVariant): Theme => frameTheme(variant.theme, 'light')

export function plateColor(
  palette: IconPalette | null,
  style: StudioVariant['style'],
  theme: Theme,
): string {
  return shownColors(null, palette, { style, shape: 'square' }, theme).plate.from
}

export function phoneVariant(variant: StudioVariant): StudioVariant {
  return { style: variant.style, shape: 'square', theme: mainTheme(variant) }
}

export function phoneDarkVariant(
  variant: StudioVariant,
  palette: IconPalette | null,
  colors: CustomColors | null,
): StudioVariant {
  const own =
    customPlate(colors, palette, variant.style, 'dark') !== undefined ||
    (luminance(plateColor(palette, variant.style, 'dark')) ?? 1) < DARK
  return { style: own ? variant.style : 'mono', shape: 'square', theme: 'dark' }
}

export function macVariant(variant: StudioVariant): StudioVariant {
  return { style: variant.style, shape: 'superellipse', theme: mainTheme(variant) }
}

export function pickedVariant(variant: StudioVariant): StudioVariant {
  return variant.shape === 'none'
    ? canonicalVariant(variant)
    : pinTheme(variant, mainTheme(variant))
}

export function lostOn(
  set: IconSet,
  variant: StudioVariant,
  palette: IconPalette | null,
): Theme | null {
  if (variant.shape !== 'none' || set === 'mobile' || !palette) return null
  if (variant.style === 'mono') return set === 'desktop' ? 'dark' : null
  if (palette.fill === 'bleed') return null
  if ((luminance(plateColor(palette, 'color', 'dark')) ?? 0) > BRIGHT) return 'dark'
  return (luminance(plateColor(palette, 'color', 'light')) ?? 1) < DARK ? 'light' : null
}

export function folderBase(value: string): string {
  const text = value.trim()
  const absolute = webAddress(text)
  const path = (absolute?.pathname ?? text.replace(/[?#].*$/s, ''))
    .split(/[/\\]+/)
    .filter((part) => part !== '' && part !== '.' && part !== '..')
    .map((part) => encodeURIComponent(safeDecode(part)))
    .join('/')
  return `${absolute?.origin ?? ''}/${path}${path && '/'}`
}

function webAddress(text: string): URL | null {
  try {
    return /^https?:\/\//i.test(text) ? new URL(text) : null
  } catch {
    return null
  }
}

function safeDecode(part: string): string {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

const FULL = 0.95

const fillsPlate = (palette: IconPalette | null, style: StudioVariant['style']): boolean =>
  coversPlate(palette, style) ||
  monoCutout(palette, style) !== undefined ||
  (palette?.scale ?? 0) * rotationFit(palette?.rotate ?? 0) >= FULL

const glyphScale = (palette: IconPalette | null) => palette?.scale ?? GLYPH_SCALE

const monoScale = (palette: IconPalette | null) => palette?.monoScale ?? glyphScale(palette)

const adaptiveGlyph = (scale: number) => (scale / GLYPH_SCALE) * ADAPTIVE_GLYPH

const bare = (style: StudioVariant['style']): StudioVariant => ({
  style,
  shape: 'none',
  theme: 'auto',
})

type Look = Pick<IconSetInput, 'variant' | 'palette' | 'colors'>

function groundOf({ palette, colors }: Look, style: StudioVariant['style'], theme: Theme): Fill {
  return (
    customPlate(colors, palette, style, theme) ?? {
      from: plateColor(palette, style, theme),
      angle: DEFAULT_ANGLE,
    }
  )
}

function glyphOf({ variant, palette, colors }: Look, scale: number): Layer {
  const { style } = variant
  return {
    variant: bare(style),
    ...(style === 'mono'
      ? { ink: customPalette(palette, colors)?.[mainTheme(variant)].mono ?? '#000000' }
      : {}),
    scale,
    move: offsetOf(palette, style),
    ...(style === 'color' && palette?.hole
      ? { hole: shownColors(colors, palette, variant, mainTheme(variant)).ink }
      : {}),
  }
}

export function headHtml({ folder, ...look }: Look & Pick<IconSetInput, 'folder'>): string {
  const { variant, palette, colors } = look
  const base = folderBase(folder)
  const light = groundOf(look, variant.style, mainTheme(variant)).from
  const dark =
    variant.theme === 'auto'
      ? groundOf(look, phoneDarkVariant(variant, palette, colors).style, 'dark').from
      : light
  const theme = (color: string, scheme?: Theme) =>
    `<meta name="theme-color" content="${color}"${scheme ? ` media="(prefers-color-scheme: ${scheme})"` : ''}>`
  return [
    `<link rel="icon" href="${base}favicon.ico" sizes="32x32">`,
    `<link rel="icon" href="${base}icon.svg" type="image/svg+xml" sizes="any">`,
    `<link rel="apple-touch-icon" href="${base}apple-touch-icon.png">`,
    `<link rel="manifest" href="${base}site.webmanifest">`,
    ...(light === dark ? [theme(light)] : [theme(light, 'light'), theme(dark, 'dark')]),
  ].join('\n')
}

const json = (value: unknown): string => JSON.stringify(value, null, 2)

export function webManifest({
  folder,
  name,
  ...look
}: Look & Pick<IconSetInput, 'folder' | 'name'>): string {
  const { variant } = look
  const base = folderBase(folder)
  const color = groundOf(look, variant.style, mainTheme(variant)).from
  const icon = (file: string, size: number, purpose?: string) => ({
    src: `${base}${file}`,
    sizes: `${size}x${size}`,
    type: 'image/png',
    ...(purpose ? { purpose } : {}),
  })
  return json({
    name: name.trim(),
    icons: [
      icon('icon-192.png', 192),
      icon('icon-512.png', 512),
      icon('icon-maskable-512.png', 512, 'maskable'),
    ],
    theme_color: color,
    background_color: color,
  })
}

export const desktopTools = ['tauri', 'electron'] as const
export type DesktopTool = (typeof desktopTools)[number]

export const desktopConfig: Readonly<Record<DesktopTool, string>> = {
  tauri: json({
    bundle: {
      icon: [
        'icons/32x32.png',
        'icons/128x128.png',
        'icons/256x256.png',
        'icons/icon.icns',
        'icons/icon.ico',
      ],
    },
  }),
  electron: json({
    build: {
      mac: { icon: 'build/icons/icon.icns' },
      win: { icon: 'build/icons/icon.ico' },
      linux: { icon: 'build/icons' },
    },
  }),
}

function websiteFiles(input: IconSetInput): SetFile[] {
  const { variant, palette } = input
  const picked: Picture = { layer: { variant: pickedVariant(variant), scale: 1 } }
  const ground = groundOf(input, variant.style, mainTheme(variant))
  const square: Layer = { variant: phoneVariant(variant), scale: 1 }
  const maskable =
    palette && !fillsPlate(palette, variant.style)
      ? glyphOf(input, glyphScale(palette) * MASKABLE_SCALE)
      : square
  return [
    { path: 'favicon.ico', kind: 'ico', picture: picked, sizes: [16, 32, 48] },
    { path: 'icon.svg', kind: 'svg', variant: canonicalVariant(variant) },
    {
      path: 'apple-touch-icon.png',
      kind: 'png',
      picture: { layer: square, ground },
      size: 180,
    },
    { path: 'icon-192.png', kind: 'png', picture: picked, size: 192 },
    { path: 'icon-512.png', kind: 'png', picture: picked, size: 512 },
    {
      path: 'icon-maskable-512.png',
      kind: 'png',
      picture: { layer: maskable, ground },
      size: 512,
    },
    { path: 'site.webmanifest', kind: 'text', text: `${webManifest(input)}\n` },
  ]
}

const adaptiveXml = (background: string) => `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="${background}" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />
</adaptive-icon>
`

const colorXml = (color: string) => `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">${color}</color>
</resources>
`

const xcodeImage = (filename: string, value?: string) => ({
  ...(value ? { appearances: [{ appearance: 'luminosity', value }] } : {}),
  filename,
  idiom: 'universal',
  platform: 'ios',
  size: '1024x1024',
})

function mobileFiles(input: IconSetInput): SetFile[] {
  const { variant, palette, colors } = input
  const theme = mainTheme(variant)
  const ground = groundOf(input, variant.style, theme)
  const main: Picture = { layer: { variant: phoneVariant(variant), scale: 1 }, ground }
  const darkVariant = phoneDarkVariant(variant, palette, colors)
  const dark: Picture = {
    layer: { variant: darkVariant, scale: 1 },
    ground: groundOf(input, darkVariant.style, 'dark'),
  }
  const single = (ink: string, scale: number): Layer => ({
    variant: bare('mono'),
    ink,
    scale,
    move: offsetOf(palette, 'mono'),
  })
  const foreground: Picture = {
    layer: monoCutout(palette, variant.style)
      ? { variant: phoneVariant(variant), scale: ADAPTIVE_TILE }
      : glyphOf(
          input,
          coversPlate(palette, variant.style) ? ADAPTIVE_TILE : adaptiveGlyph(glyphScale(palette)),
        ),
  }
  const plated = (shape: 'rounded' | 'circle'): Picture => ({
    layer: { variant: { style: variant.style, shape, theme }, scale: 1 },
  })
  const layers: (readonly [string, Picture, number])[] = [
    ['ic_launcher', plated('rounded'), 48],
    ['ic_launcher_round', plated('circle'), 48],
    ['ic_launcher_foreground', foreground, 108],
    [
      'ic_launcher_monochrome',
      { layer: single('#000000', adaptiveGlyph(monoScale(palette))) },
      108,
    ],
  ]
  if (ground.to) {
    layers.push(['ic_launcher_background', { ground, groundSpan: ADAPTIVE_TILE }, 108])
  }
  const adaptive = adaptiveXml(`@${ground.to ? 'mipmap' : 'color'}/ic_launcher_background`)
  const ios = 'ios/AppIcon.appiconset'
  const res = 'android/res'
  return [
    { path: `${ios}/light.png`, kind: 'png', picture: main, size: 1024 },
    { path: `${ios}/dark.png`, kind: 'png', picture: dark, size: 1024 },
    {
      path: `${ios}/tinted.png`,
      kind: 'png',
      picture: {
        layer: single('#ffffff', monoScale(palette)),
        ground: { from: '#000000', angle: DEFAULT_ANGLE },
      },
      size: 1024,
    },
    {
      path: `${ios}/Contents.json`,
      kind: 'text',
      text: `${json({
        images: [
          xcodeImage('light.png'),
          xcodeImage('dark.png', 'dark'),
          xcodeImage('tinted.png', 'tinted'),
        ],
        info: { author: 'xcode', version: 1 },
      })}\n`,
    },
    { path: `${res}/mipmap-anydpi-v26/ic_launcher.xml`, kind: 'text', text: adaptive },
    { path: `${res}/mipmap-anydpi-v26/ic_launcher_round.xml`, kind: 'text', text: adaptive },
    { path: `${res}/values/ic_launcher_background.xml`, kind: 'text', text: colorXml(ground.from) },
    ...densities.flatMap(([density, factor]) =>
      layers.map(([file, picture, size]): SetFile => ({
        path: `${res}/mipmap-${density}/${file}.png`,
        kind: 'png',
        picture,
        size: size * factor,
      })),
    ),
    { path: 'android/play-store.png', kind: 'png', picture: main, size: 512 },
  ]
}

function desktopFiles({ variant }: IconSetInput): SetFile[] {
  const picture: Picture = { layer: { variant: pickedVariant(variant), scale: 1 } }
  const png = (name: string, size: number): SetFile => ({
    path: `icons/${name}.png`,
    kind: 'png',
    picture,
    size,
  })
  return [
    {
      path: 'icons/icon.icns',
      kind: 'icns',
      picture: { layer: { variant: macVariant(variant), scale: MAC_SCALE } },
    },
    { path: 'icons/icon.ico', kind: 'ico', picture, sizes: [16, 24, 32, 48, 64, 128, 256] },
    ...desktopSizes.map((size) => png(`${size}x${size}`, size)),
    { path: 'icon.svg', kind: 'svg', variant: canonicalVariant(variant) },
  ]
}

const fence = (language: string, code: string) => [`\`\`\`${language}`, code, '```']

const guides: Readonly<Record<IconSet, (input: IconSetInput) => string[]>> = {
  website: (input) => [
    `Put the files where \`${folderBase(input.folder)}\` serves them, and this into the \`<head>\` of every page:`,
    '',
    ...fence('html', headHtml(input)),
    '',
    'Also keep a copy of `favicon.ico` at the root of the site: some programs ask for `/favicon.ico` without reading the page.',
  ],
  mobile: () => [
    '- **iOS:** drag `ios/AppIcon.appiconset` into `Assets.xcassets` in Xcode, in place of the old one. `dark.png` and `tinted.png` are used from iOS 18.',
    '- **Android:** copy `android/res` over `app/src/main/res`. If your project has `ic_launcher` files in `drawable` or as `.webp`, delete them. In `AndroidManifest.xml` the application needs `android:icon="@mipmap/ic_launcher"` and `android:roundIcon="@mipmap/ic_launcher_round"`.',
    '- **Google Play:** upload `android/play-store.png` as the app icon.',
  ],
  desktop: () => [
    '## Tauri',
    '',
    'Copy `icons` to `src-tauri/icons`. In `tauri.conf.json`:',
    '',
    ...fence('json', desktopConfig.tauri),
    '',
    '## Electron',
    '',
    'Copy `icons` to `build/icons`. For electron-builder, in `package.json`:',
    '',
    ...fence('json', desktopConfig.electron),
  ],
}

const titles: Readonly<Record<IconSet, string>> = {
  website: 'website icons',
  mobile: 'mobile app icons',
  desktop: 'desktop app icons',
}

export function setRoot(domain: string, set: IconSet): string {
  return `${bundleRoot(domain)}-${set}`
}

export function setFiles(input: IconSetInput): SetFile[] {
  const files = { website: websiteFiles, mobile: mobileFiles, desktop: desktopFiles }[input.set](
    input,
  )
  const readme = [
    `# ${md(input.file ? input.name : iconName(input.domain))} ${titles[input.set]}`,
    '',
    ...guides[input.set](input),
    '',
    ...(input.own ? [] : ['See `LICENSE.md` for the terms of the icon.', '']),
  ].join('\n')
  return [...files, { path: 'README.md', kind: 'text', text: readme }]
}
