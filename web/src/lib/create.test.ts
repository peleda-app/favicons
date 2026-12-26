import { describe, expect, test } from 'bun:test'

import {
  autoSize,
  changeLook,
  defaultProject,
  fileSlug,
  isCreateHash,
  lookFor,
  parseProject,
  parseUpload,
  pickIcon,
  placed,
  type Project,
  restoreProject,
  restoreUpload,
  sourceOf,
  storeProject,
  type UploadedIcon,
  withUpload,
  writeProject,
} from './create.ts'
import { customSvg } from './custom-colors.ts'
import type { IconPalette } from './icon-meta.ts'
import { setFiles } from './icon-set.ts'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M0 0h8v8z"/></svg>'

const upload: UploadedIcon = {
  color: SVG,
  mono: SVG,
  headers: { 'x-icon-light-plate': '#ffffff', 'x-icon-dark-plate': '#111111' },
  traced: true,
  file: 'logo.png',
}

const site: IconPalette = {
  light: { plate: '#ffffff', mono: '#111111' },
  dark: { plate: '#111111', mono: '#ffffff' },
  offset: { x: 5, y: -10 },
  monoOffset: { x: 5, y: -10 },
}

const full: Project = {
  ...defaultProject,
  name: 'Orbit & Co #1',
  icon: 'fluent-emoji/rocket',
  style: 'color',
  shape: 'circle',
  size: 72,
  move: [-3, 4.5],
  light: { ink: '#112233', plate: { from: '#ffffff', angle: 135 } },
  dark: { ink: '#ffffff', plate: { from: '#000000', to: '#333333', angle: 90 } },
}

describe('the address', () => {
  test('keeps a whole project', () => {
    expect(parseProject(writeProject(full))).toEqual(full)
    expect(parseProject(writeProject({ ...full, plate: false }))?.plate).toBe(false)
    expect(parseProject(writeProject(defaultProject))).toEqual(defaultProject)
  })

  test('is told apart from the address of a site', () => {
    for (const hash of ['#/create', '#/create/', '#/create?x', '#/create/lucide/cat'])
      expect(isCreateHash(hash)).toBe(true)
    for (const hash of ['', '#/color/create', '#/created/x', '#create'])
      expect(isCreateHash(hash)).toBe(false)
  })

  test('takes only known sets and safe values', () => {
    for (const bad of [
      '#/create',
      '#/create/nope/cat',
      '#/create/phosphor/../../x',
      '#/create/phosphor/A',
      '#/color/github.com',
    ])
      expect(parseProject(bad)).toBeNull()
    const odd = parseProject(
      '#/create/phosphor/cat-fill?size=900&move=-99,x&shape=none&style=color&light=zz&name=',
    )
    expect(odd).toEqual({ ...defaultProject, icon: 'phosphor/cat-fill', size: 100 })
    expect(parseProject(`#/create/lucide/cat?name=${'x'.repeat(500)}`)?.name).toHaveLength(60)
  })
})

describe('the saved project', () => {
  test('keeps its upload apart', () => {
    const project = withUpload(full, upload)
    expect(restoreProject(storeProject(project), upload)).toEqual(project)
    expect(restoreProject(storeProject(full), upload)).toEqual(full)
    expect(storeProject(project)).not.toContain('<svg')
    expect(restoreUpload(JSON.stringify(upload))).toEqual(upload)
  })

  test('is ignored when it is broken', () => {
    for (const text of [null, '', '{', '[]', '{"version":9}', '{"version":1,"hash":"#/create"}'])
      expect(restoreProject(text, null)).toBeNull()
    for (const bad of [null, '{', '{}', JSON.stringify({ ...upload, color: '<img src=x>' })])
      expect(restoreUpload(bad)).toBeNull()
  })

  test('keeps the rest when the upload is gone', () => {
    const left = restoreProject(storeProject(withUpload(full, upload)), null)
    expect(left).toMatchObject({ name: full.name, light: full.light, upload: null })
    expect(left?.icon).toBe(defaultProject.icon)
  })
})

test('an answer of the server is checked and keeps only palette headers', () => {
  const answer = {
    color: SVG,
    mono: SVG,
    vector: 'traced',
    headers: { 'x-icon-accent': '#ff0000', 'set-cookie': 'a', 'x-icon-bad': 'a\nb', 'x-icon-n': 1 },
  }
  expect(parseUpload(answer, 'a.png')).toEqual({
    color: SVG,
    mono: SVG,
    headers: { 'x-icon-accent': '#ff0000' },
    traced: true,
    file: 'a.png',
  })
  for (const bad of [null, {}, { ...answer, mono: 1 }, { ...answer, color: 'x' }])
    expect(parseUpload(bad, 'a.png')).toBeNull()
  expect(sourceOf(upload).meta.palette?.light.plate).toBe('#ffffff')
})

test('a new icon keeps the colors and starts in its own place', () => {
  const next = pickIcon(full, 'lucide/cat')
  expect(next).toMatchObject({ style: 'mono', size: null, move: null, light: full.light })
  expect(pickIcon(full, 'fluent-emoji/cat')).toMatchObject({ style: 'color', size: 72 })
  expect(pickIcon(next, 'noto/cat').style).toBe('color')
})

test('an address may have capital colors and any name', () => {
  expect(parseProject('#/create/lucide/leaf?light=14532D,FEF3C7')?.light).toEqual({
    ink: '#14532d',
    plate: { from: '#fef3c7', angle: 135 },
  })
  const cut = parseProject(`#/create/lucide/cat?name=${'x'.repeat(59)}${encodeURIComponent('🚀')}`)
  expect(cut?.name).toBe('x'.repeat(59))
  expect(writeProject({ ...full, name: 'a\ud83d' })).toContain('name=a&')
})

test('dark follows light until it is changed', () => {
  const light = changeLook(defaultProject, 'light', { ink: '#000000' })
  expect(light.dark).toBeNull()
  const dark = changeLook(light, 'dark', { ink: '#ff0000' })
  expect(dark.light.ink).toBe('#000000')
  expect(dark.dark).toEqual({ ...light.light, ink: '#ff0000' })
})

describe('the look', () => {
  test('starts at the visual centre and full size when the icon has its own background', () => {
    expect(placed(defaultProject, site)).toEqual({ size: 64, x: 3.2, y: -6.4 })
    expect(placed({ ...full, size: null, move: null }, { ...site, fill: 'bleed' }).size).toBe(100)
    expect(autoSize({ ...site, fill: 'bleed' }, 'mono')).toBe(64)
  })

  test('moves and scales the drawn icon in percent of the plate', () => {
    const project = { ...full, size: 50, move: [10, -20] as const }
    const { variant, palette, colors } = lookFor(project, site)
    const svg = customSvg(SVG, variant, palette, colors) ?? ''
    expect(svg).toContain('translate(44.8 6.4) scale(0.5)')
    expect(svg).toContain('clip-path="url(#s-')
    expect(svg).toContain('prefers-color-scheme:dark')
  })

  test('paints the background even when the icon covers it', () => {
    const { variant, palette, colors } = lookFor(
      { ...full, dark: null, size: 60 },
      { ...site, fill: 'bleed' },
    )
    expect(variant).toEqual({ style: 'color', shape: 'circle', theme: 'light' })
    expect(customSvg(SVG, variant, palette, colors)).toContain('fill="#ffffff"')
  })
})

test('one-color layers keep the usual size when the icon fills the plate', () => {
  const look = lookFor({ ...full, size: 100, move: null }, { ...site, fill: 'bleed' })
  expect(look.palette).toMatchObject({ scale: 1, monoScale: 0.64, monoOffset: site.monoOffset })
  expect(lookFor({ ...full, size: 40 }, site).palette.monoScale).toBe(0.4)
  const moved = lookFor({ ...full, size: 100, move: [8, 0] }, site).palette
  expect(moved.monoOffset?.x).toBeCloseTo(12.5)
  const files = setFiles({ ...look, set: 'mobile', domain: 'x', name: 'x', folder: '/' })
  const scaleOf = (path: string) => {
    const file = files.find((entry) => entry.path.endsWith(path))
    return file && 'picture' in file ? file.picture.layer?.scale : undefined
  }
  expect(scaleOf('tinted.png')).toBe(0.64)
  expect(scaleOf('xxxhdpi/ic_launcher_monochrome.png')).toBe(0.43)
})

test('a file name is plain', () => {
  expect(fileSlug('Orbit & Co. #1')).toBe('orbit-co-1')
  expect(fileSlug('../../etc')).toBe('etc')
  expect(fileSlug('Орбита')).toBe('my-icon')
  expect(fileSlug('Café')).toBe('cafe')
  expect(fileSlug('Crème Brûlée')).toBe('creme-brulee')
})

test('the links llms.txt gives to assistants open as written', async () => {
  const text = await Bun.file(`${import.meta.dir}/../../../site/llms.txt`).text()
  const links = [...text.matchAll(/`{{origin}}\/(#\/create\/[^`{]+)`/g)].map(([, hash]) => hash!)
  expect(links).toHaveLength(3)
  for (const hash of links) {
    const project = parseProject(hash)!
    const params = (address: string) => [...new URLSearchParams(address.split('?')[1])]
    expect(params(writeProject(project))).toEqual(expect.arrayContaining(params(hash)))
  }
})
