import { iconStyles, iconUrl, type PlateTheme, plateThemes, targetOf } from './icon-url.ts'
import { frameTheme, pinTheme, type StudioShape, studioUrl, type StudioVariant } from './studio.ts'

export type Ground = 'light' | 'dark'

export interface VariantRow {
  readonly style: StudioVariant['style']
  readonly tiles: readonly StudioVariant[]
}

export interface VariantGroup {
  readonly shape: StudioShape
  readonly themes: readonly PlateTheme[]
  readonly rows: readonly VariantRow[]
}

export const canvasShapes: readonly StudioShape[] = [
  'superellipse',
  'circle',
  'none',
  'rounded',
  'square',
]

export function shapeThemes(shape: StudioShape): readonly PlateTheme[] {
  return shape === 'none' ? ['auto'] : plateThemes
}

export function variantGroups(): VariantGroup[] {
  return canvasShapes.map((shape) => {
    const themes = shapeThemes(shape)
    return {
      shape,
      themes,
      rows: iconStyles.map((style) => ({
        style,
        tiles: themes.map((theme) => ({ style, shape, theme })),
      })),
    }
  })
}

export function gridVariants(): StudioVariant[] {
  return variantGroups().flatMap((group) => group.rows.flatMap((row) => row.tiles))
}

export function canonicalVariant(variant: StudioVariant): StudioVariant {
  return variant.shape === 'none' ? { ...variant, theme: 'auto' } : variant
}

export function tileKey(variant: StudioVariant): string {
  const v = canonicalVariant(variant)
  return `${v.style}-${v.shape}-${v.theme}`
}

export function selectionPatch(tile: StudioVariant): Partial<StudioVariant> {
  return tile.shape === 'none'
    ? { style: tile.style, shape: tile.shape }
    : { style: tile.style, shape: tile.shape, theme: tile.theme }
}

export function tileGrounds(variant: StudioVariant): readonly Ground[] {
  const v = canonicalVariant(variant)
  return v.theme === 'auto' ? ['light', 'dark'] : [v.theme]
}

export function tileSurface(variant: StudioVariant): Ground | 'checker' {
  const v = canonicalVariant(variant)
  return v.theme === 'auto' ? 'checker' : v.theme
}

export function previewUrl(
  origin: string,
  domain: string,
  variant: StudioVariant,
  ground: Ground,
): string {
  if (variant.shape === 'none') {
    return iconUrl(origin, targetOf(domain), { style: variant.style, shape: 'none', theme: 'auto' })
  }
  return studioUrl(origin, domain, pinTheme(variant, frameTheme(variant.theme, ground)))
}

export function previewUrls(origin: string, domain: string): string[] {
  const urls = gridVariants().flatMap((variant) =>
    tileGrounds(variant).map((ground) => previewUrl(origin, domain, variant, ground)),
  )
  return [...new Set(urls)]
}
