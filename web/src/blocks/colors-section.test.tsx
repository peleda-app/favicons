import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { act } from 'preact/test-utils'
import { useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import { type CustomColors, writeColors } from '../lib/custom-colors.ts'
import type { IconPalette } from '../lib/icon-meta.ts'
import type { StudioVariant } from '../lib/studio.ts'
import { installWindow } from '../test-window.ts'
import { ColorsSection } from './colors-section.tsx'

installWindow('https://icons.example/')

const palette: IconPalette = {
  fill: 'inset',
  light: { plate: '#f4f3f3', mono: '#181717', monoPlate: '#f3f2f2' },
  dark: { plate: '#ffffff', mono: '#d4d4d8', monoPlate: '#2f2d2d' },
}
const mono: StudioVariant = { style: 'mono', shape: 'rounded', theme: 'auto' }
let root: Root
let colors: CustomColors | null = null

function Editor({ variant, site }: { variant: StudioVariant; site: IconPalette | null }) {
  const [value, setValue] = useState<CustomColors | null>(null)
  colors = value
  return <ColorsSection variant={variant} palette={site} colors={value} onChange={setValue} />
}

const draw = (variant: StudioVariant, site: IconPalette | null = palette) =>
  act(async () => root.render(<Editor variant={variant} site={site} />))
const page = () => document.body.textContent ?? ''
const field = (label: string) =>
  document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)
const press = (name: string) =>
  act(async () =>
    [...document.querySelectorAll('button')]
      .find((b) => b.textContent?.trim() === name || b.getAttribute('aria-label') === name)!
      .click(),
  )
const type = (label: string, value: string) =>
  act(async () => {
    const input = field(label)!
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>'
  root = createRoot(document.getElementById('app')!)
})
afterEach(async () => {
  await act(async () => root.unmount())
})

describe('colours', () => {
  test('start with those of the site', async () => {
    await draw(mono)
    expect(field('Icon color')?.value).toBe('#181717')
    expect(field('Plate color')?.value).toBe('#f3f2f2')
    expect(colors).toBeNull()
    await press('Dark')
    expect(field('Icon color')?.value).toBe('#d4d4d8')
  })

  test('are edited for one theme and reset together', async () => {
    await draw(mono)
    await type('Icon color', '#ff0000')
    await press('Dark')
    await type('Plate color, hex', '00FF00')
    expect(writeColors(colors)).toBe('mono-light=ff0000&mono-dark=,00ff00')
    await press('Back to site colors')
    expect(colors).toBeNull()
    expect(field('Plate color')?.value).toBe('#2f2d2d')
  })

  test('half a hex code changes nothing', async () => {
    await draw(mono)
    await type('Icon color, hex', '#ff0')
    expect(colors).toBeNull()
  })

  test('a gradient can be turned, swapped and taken from the ready ones', async () => {
    await draw(mono)
    await press('Gradient')
    expect(field('To')).not.toBeNull()
    await press('#fde68a – #fb923c')
    expect(writeColors(colors)).toBe('mono-light=111111,fde68a,fb923c,135')
    await press('Swap colors')
    await type('Angle', '90')
    expect(writeColors(colors)).toBe('mono-light=111111,fb923c,fde68a,90')
    await press('Solid')
    expect(writeColors(colors)).toBe('mono-light=111111,fb923c')
  })

  test('pressing the fill that is already on changes nothing', async () => {
    await draw(mono)
    await press('Solid')
    expect(colors).toBeNull()
    await press('Gradient')
    await type('To', '#ec4899')
    await press('Gradient')
    expect(writeColors(colors)).toBe('mono-light=,f3f2f2,ec4899,135')
  })

  test('a pinned theme edits itself', async () => {
    await draw({ ...mono, theme: 'dark' })
    await type('Icon color', '#ff0000')
    expect(writeColors(colors)).toBe('mono-dark=ff0000')
  })

  test('a colour icon offers only the plate, and none under its own background', async () => {
    await draw({ ...mono, style: 'color' })
    expect(field('Icon color')).toBeNull()
    expect(field('Plate color')).not.toBeNull()
    await draw({ ...mono, style: 'color' }, { ...palette, fill: 'bleed' })
    expect(field('Plate color')).toBeNull()
    expect(page()).toContain('has its own background')
  })

  test('without a plate only the icon can be coloured', async () => {
    await draw({ ...mono, shape: 'none' })
    expect(field('Icon color')).not.toBeNull()
    expect(field('Plate color')).toBeNull()
    expect(page()).toContain('Pick a plate')
  })

  test('wait for the icon', async () => {
    await draw(mono, null)
    expect(field('Icon color')?.disabled).toBe(true)
  })
})
