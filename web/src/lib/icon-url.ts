export const DEFAULT_ORIGIN = 'https://favicons.page'

export const iconStyles = ['color', 'mono'] as const
export const iconShapes = ['none', 'square', 'rounded', 'superellipse', 'circle'] as const
export const plateThemes = ['auto', 'light', 'dark'] as const

export type IconStyle = (typeof iconStyles)[number]
export type IconShape = (typeof iconShapes)[number]
export type PlateTheme = (typeof plateThemes)[number]

export interface IconVariant {
  readonly style: IconStyle
  readonly shape: IconShape
  readonly theme: PlateTheme
}

export type IconTarget =
  | { readonly domain: string }
  | { readonly catalog: string; readonly slug: string }

export const plainColor: IconVariant = { style: 'color', shape: 'none', theme: 'auto' }

export const listPlate: IconVariant = { style: 'color', shape: 'superellipse', theme: 'auto' }
export const stackPlate: IconVariant = { ...listPlate, shape: 'circle' }

export function trimOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, '')
}

export function plateSuffix(shape: IconShape, theme: PlateTheme): string {
  if (shape === 'none') return ''
  return theme === 'auto' ? `/${shape}` : `/${shape}/${theme}`
}

export function targetPath(target: IconTarget): string {
  if ('domain' in target) return encodeURIComponent(target.domain)
  return `${encodeURIComponent(target.catalog)}/${encodeURIComponent(target.slug)}`
}

export function iconPath(target: IconTarget, variant: IconVariant = plainColor): string {
  return `/${variant.style}/${targetPath(target)}${plateSuffix(variant.shape, variant.theme)}`
}

export function iconUrl(
  origin: string,
  target: IconTarget,
  variant: IconVariant = plainColor,
): string {
  return `${trimOrigin(origin)}${iconPath(target, variant)}`
}

export function variantKey(variant: IconVariant): string {
  return `${variant.style}${plateSuffix(variant.shape, variant.theme)}`
}

export function variantLabel(variant: IconVariant): string {
  if (variant.shape === 'none') return `${variant.style} · transparent`
  const theme = variant.theme === 'auto' ? 'system theme' : variant.theme
  return `${variant.style} · ${variant.shape} · ${theme}`
}

export function allVariants(): IconVariant[] {
  return iconStyles.flatMap((style) =>
    iconShapes.flatMap((shape): IconVariant[] =>
      shape === 'none'
        ? [{ style, shape, theme: 'auto' }]
        : plateThemes.map((theme) => ({ style, shape, theme })),
    ),
  )
}

export function catalogVariants(): IconVariant[] {
  return iconStyles.flatMap((style) => [
    { style, shape: 'none' as const, theme: 'auto' as const },
    ...(['square', 'rounded', 'superellipse', 'circle'] as const).flatMap((shape) =>
      (['light', 'dark'] as const).map((theme) => ({ style, shape, theme })),
    ),
  ])
}

export function isStyle(value: unknown): value is IconStyle {
  return typeof value === 'string' && (iconStyles as readonly string[]).includes(value)
}

export function isShape(value: unknown): value is IconShape {
  return typeof value === 'string' && (iconShapes as readonly string[]).includes(value)
}

export function isPlateTheme(value: unknown): value is PlateTheme {
  return typeof value === 'string' && (plateThemes as readonly string[]).includes(value)
}

export function targetOf(value: string): IconTarget {
  const match = /^([a-z0-9-]+)\/([^/]+)$/.exec(value)
  return match?.[1] && match[2] ? { catalog: match[1], slug: match[2] } : { domain: value }
}
