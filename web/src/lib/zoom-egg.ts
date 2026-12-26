import { MAX_SCALE } from './canvas-view.ts'
import { shuffled } from './studio.ts'

export interface ZoomEgg {
  readonly text: string
  readonly face?: string
}

export const zoomEggLines: readonly ZoomEgg[] = [
  { text: 'What are you trying to see in here?', face: 'O_o' },
  { text: 'It’s an SVG. There are no pixels to count.', face: '(¬_¬)' },
  { text: 'Still crisp, right? You’re welcome.', face: '^_^' },
  { text: 'Enhance! Enhance! …nope, still a vector.' },
  { text: 'Looking for secret pixels? None left.', face: '¯\\_(ツ)_/¯' },
  { text: 'Careful, you’re going to poke the Bezier curve.', face: '>_<' },
  { text: 'Are we inspecting atoms now?', face: '(⊙_⊙)' },
  { text: 'Zooming closer won’t reveal the API key. There isn’t one.' },
  { text: 'Yes, the corners really are that smooth.', face: '(•_•)' },
  { text: 'At 4500% the icon starts inspecting you back.', face: 'o_O' },
  { text: 'Zero raster artifacts detected. Carry on.' },
  { text: 'You found the sub-pixel lounge. Pull up a chair.', face: ':3' },
  { text: 'Closer… closer… okay, too close!', face: '(>_<)' },
  { text: 'Every path sanitized, not a single <script> hiding here.' },
  { text: 'Just pure math and cubic curves all the way down.' },
  { text: 'If you squint hard enough, you can see the viewBox.', face: '(ಠ_ಠ)' },
  { text: 'Checking the kerning on a logo? Respect.', face: '(☞ﾟヮﾟ)☞' },
  { text: 'Plot twist: it stays sharp at 4500% too.' },
  { text: 'Hi from the vector dimension!', face: '\\(^o^)/' },
  { text: 'No hidden easter eggs down here. Move along.', face: '(-_-;)' },
  { text: 'That’s a very bold level of zoom you’ve got there.' },
  { text: 'Fun fact: this icon is lighter than this sentence.' },
  { text: 'A square has four corners. We checked all of them.', face: '(⌐■_■)' },
  { text: 'You may touch the vectors. Gently.', face: '(・ω・)' },
  { text: 'The nearest pixel is several miles from here.' },
  { text: 'Lost? The fit button is in the bottom right corner.', face: '(・_・;)' },
]

export const ZOOM_EGG_IMAGE_SCALE = 2
export const ZOOM_EGG_CLEAR_SCALE = 4
export const ZOOM_EGG_READABLE_SCALE = 10
export const ZOOM_EGG_FLOOR = 0.0015

export function zoomEggScale(canvasScale: number): number {
  if (!Number.isFinite(canvasScale) || canvasScale <= 0) return ZOOM_EGG_FLOOR
  const t = Math.min(1, Math.max(0, (canvasScale - 1) / (MAX_SCALE - 1)))
  const effective = ZOOM_EGG_FLOOR + (1 - ZOOM_EGG_FLOOR) * t ** 2
  return effective / canvasScale
}

export interface ZoomEggAppearance {
  readonly scale: number
  readonly opacity: number
  readonly blur: number
}

export function zoomEggAppearance(canvasScale: number): ZoomEggAppearance {
  const safe = Number.isFinite(canvasScale) ? canvasScale : 1
  const clear = Math.min(1, Math.max(0, (safe - 1) / (ZOOM_EGG_CLEAR_SCALE - 1)))
  return {
    scale: zoomEggScale(safe),
    opacity: 0.1 + 0.9 * clear,
    blur: 4 * (1 - clear),
  }
}

export function assignZoomEggs(
  keys: readonly string[],
  random?: () => number,
): Record<string, ZoomEgg> {
  const lines = random ? shuffled(zoomEggLines, random) : zoomEggLines
  return Object.fromEntries(keys.map((key, i) => [key, lines[i % lines.length]!]))
}
