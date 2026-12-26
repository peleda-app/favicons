import type { IconPalette } from './icon-meta.ts'
import {
  iconShapes,
  type IconShape,
  type IconStyle,
  type IconVariant,
  iconUrl,
  type PlateTheme,
  targetOf,
} from './icon-url.ts'

export const studioShapes = iconShapes
export type StudioShape = IconShape

export interface StudioVariant {
  readonly style: IconStyle
  readonly shape: StudioShape
  readonly theme: PlateTheme
}

export function isStudioShape(value: unknown): value is StudioShape {
  return typeof value === 'string' && (studioShapes as readonly string[]).includes(value)
}

export function apiVariant(variant: StudioVariant): IconVariant {
  return variant.shape === 'none' ? { ...variant, theme: 'auto' } : variant
}

export function studioUrl(origin: string, domain: string, variant: StudioVariant): string {
  return iconUrl(origin, targetOf(domain), apiVariant(variant))
}

export function pinTheme(variant: StudioVariant, theme: 'light' | 'dark'): StudioVariant {
  return { ...variant, theme }
}

export function frameTheme(selected: PlateTheme, frame: 'light' | 'dark'): 'light' | 'dark' {
  return selected === 'auto' ? frame : selected
}

export function hasRaster(variant: StudioVariant): boolean {
  return variant.shape === 'none' || variant.theme !== 'auto'
}

export function fileName(
  domain: string,
  variant: StudioVariant,
  extension: 'svg' | 'png' | 'webp',
  size?: number,
): string {
  const parts = [domain.replace(/[^a-z0-9.-]+/gi, '-').replace(/\.{2,}/g, '.'), variant.style]
  if (variant.shape !== 'none') parts.push(variant.shape)
  if (variant.theme !== 'auto' && (variant.shape !== 'none' || variant.style === 'mono')) {
    parts.push(variant.theme)
  }
  if (size !== undefined) parts.push(String(size))
  return `${parts.join('-')}.${extension}`
}

export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  return items
    .map((item, index) => ({ item, key: random() + index * Number.EPSILON }))
    .toSorted((a, b) => a.key - b.key)
    .map((entry) => entry.item)
}

export function marqueeRows<T>(items: readonly T[], rows: number, perRow: number): T[][] {
  return Array.from({ length: rows }, (_, row) => items.slice(row * perRow, (row + 1) * perRow))
}

export interface Tint {
  readonly light?: string
  readonly dark?: string
}

export function isComposed(variant: StudioVariant): boolean {
  return variant.shape === 'none' && variant.style === 'mono'
}

export function tintOf(
  palette: IconPalette | null | undefined,
  variant: StudioVariant,
): Tint | null {
  if (!isComposed(variant)) return null
  if (variant.theme !== 'auto') return { light: palette?.[variant.theme].mono }
  return { light: palette?.light.mono, dark: palette?.dark.mono }
}

export function tintOn(tint: Tint, scheme: 'light' | 'dark'): string | undefined {
  return scheme === 'dark' && tint.dark ? tint.dark : tint.light
}
