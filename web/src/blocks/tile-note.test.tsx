import { describe, expect, test } from 'bun:test'

import { renderToString } from 'preact-render-to-string'

import squint from '../squint.svg' with { type: 'text' }
import { TileNote } from './tile-note.tsx'

const note = (scale: number) =>
  renderToString(<TileNote egg={{ text: 'Hello', face: ':3' }} surface="dark" scale={scale} />)

describe('TileNote', () => {
  test('draws its picture only from 200%', () => {
    expect(note(1)).not.toContain('<img')
    expect(note(2)).toContain('src="data:image/svg+xml,')
  })

  test('is hidden from screen readers until it can be read', () => {
    expect(note(9)).toContain('aria-hidden="true" class="pointer-events-none')
    expect(note(10)).not.toContain('aria-hidden="true" class="pointer-events-none')
  })
})

test('the picture is small and has nothing active in it', () => {
  expect(squint.length).toBeLessThan(6 * 1024)
  expect(squint).toStartWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 144 80">')
  expect(squint).not.toMatch(/<(script|style|image|use|a|foreignObject)\b|\bon\w+=|href|url\(/)
})
