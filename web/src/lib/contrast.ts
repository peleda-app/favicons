export type Rgb = readonly [number, number, number]

export function parseHex(value: string | null | undefined): Rgb | null {
  if (!value) return null
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim())
  if (!match?.[1]) return null
  const hex = match[1].length === 3 ? Array.from(match[1], (c) => c + c).join('') : match[1]
  const at = (i: number) => Number.parseInt(hex.slice(i, i + 2), 16)
  return [at(0), at(2), at(4)]
}

export function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b]
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
}

function channel(v: number): number {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

export function luminanceOf([r, g, b]: Rgb): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

export function luminance(color: string): number | null {
  const rgb = parseHex(color)
  return rgb && luminanceOf(rgb)
}

export function contrastRatio(a: string, b: string): number | null {
  const la = luminance(a)
  const lb = luminance(b)
  if (la === null || lb === null) return null
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

export const LIGHT_INK = '#ffffff'
export const DARK_INK = '#111111'

export function onColor(background: string): string {
  const white = contrastRatio(background, LIGHT_INK) ?? 0
  const black = contrastRatio(background, DARK_INK) ?? 0
  return white >= black ? LIGHT_INK : DARK_INK
}

export type WcagLevel = 'AAA' | 'AA' | 'AA large' | 'fail'

export function wcagLevel(ratio: number): WcagLevel {
  if (ratio >= 7) return 'AAA'
  if (ratio >= 4.5) return 'AA'
  if (ratio >= 3) return 'AA large'
  return 'fail'
}

export function formatRatio(ratio: number): string {
  return `${(Math.floor(ratio * 100) / 100).toFixed(2)}:1`
}

export function hslHex(hue: number, saturation: number, lightness: number): string {
  const h = ((hue % 360) + 360) % 360
  const a = saturation * Math.min(lightness, 1 - lightness)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return (lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255
  }
  return toHex([f(0), f(8), f(4)])
}

export function readableHue(hue: number, target: number, against: string): string {
  for (let step = 50; step < 100; step++) {
    const color = hslHex(hue, 0.8, step / 100)
    if ((contrastRatio(color, against) ?? 0) >= target) return color
  }
  return LIGHT_INK
}

export interface SharedTint {
  readonly mono: string
  readonly monoPlate: string
  readonly text: string
  readonly wash: string
}

export const MONO_GROUND = '#1c1c1e'

export function sharedTint(hue: number): SharedTint {
  const monoPlate = hslHex(hue, 0.4, 0.19)
  return {
    mono: readableHue(hue, 3, monoPlate),
    monoPlate,
    text: readableHue(hue, 4.5, MONO_GROUND),
    wash: hslHex(hue, 0.6, 0.5),
  }
}
