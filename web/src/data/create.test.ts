import { describe, expect, test } from 'bun:test'

import type { UploadedIcon } from '../lib/create.ts'
import {
  askCreate,
  type Decode,
  fileKind,
  prepareUpload,
  rotatingFetcher,
  sendUpload,
  uploadFetcher,
  type UploadProblem,
} from './create.ts'

const ORIGIN = 'https://icons.example'
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"/>'
const answer = (response: Response) => async () => response

test('the mode is off on servers that do not have it or have it off', async () => {
  const ask = (response: Response) => askCreate(ORIGIN, answer(response))
  expect(await ask(Response.json({ enabled: true, max_bytes: 10 }))).toEqual({
    phase: 'on',
    maxBytes: 10,
  })
  expect((await ask(Response.json({ enabled: false, max_bytes: 10 }))).phase).toBe('off')
  expect((await ask(new Response('', { status: 404 }))).phase).toBe('off')
  expect((await ask(new Response('<html>'))).phase).toBe('off')
  expect((await ask(Response.json(null))).phase).toBe('off')
  expect((await ask(new Response('', { status: 503 }))).phase).toBe('error')
  expect((await ask(new Response('', { status: 429 }))).phase).toBe('error')
})

const bytes = (head: number[] | string, size = 100) => {
  const data = new Uint8Array(size)
  data.set(typeof head === 'string' ? new TextEncoder().encode(head) : head)
  return new Blob([data])
}
const PNG = [0x89, 0x50, 0x4e, 0x47]
const JPEG = [0xff, 0xd8, 0xff]
const decoded =
  (width: number, height: number, weight = 1): Decode =>
  async () => ({
    width,
    height,
    png: async (side) => new Blob([new Uint8Array(side * weight)], { type: 'image/png' }),
  })
const broken: Decode = async () => {
  throw new Error('no')
}
const problem = (promise: Promise<unknown>): Promise<UploadProblem> =>
  promise.then(
    () => 'failed',
    (error) => error.problem,
  )

test('files are told apart by their content', async () => {
  const kind = async (head: number[] | string) =>
    fileKind(new Uint8Array(await bytes(head).arrayBuffer()))
  expect(await kind('<?xml version="1.0"?><svg viewBox="0 0 1 1">')).toBe('svg')
  expect(await kind(PNG)).toBe('raster')
  expect(await kind('RIFF1234WEBP')).toBe('raster')
  expect(await kind(JPEG)).toBe('jpeg')
  expect(await kind([0, 0, 1, 0])).toBe('ico')
  expect(await kind('GIF89a')).toBe('other')
})

describe('before the upload', () => {
  test('small known files go as they are', async () => {
    for (const file of [bytes('<svg >'), bytes(PNG), bytes([0, 0, 1, 0])])
      expect(await prepareUpload(file, 1000, decoded(64, 64))).toBe(file)
    const png = bytes(PNG)
    expect(await prepareUpload(png, 1000, broken)).toBe(png)
  })

  test('big, turned and unknown pictures are redrawn', async () => {
    for (const file of [bytes(PNG, 5000), bytes(JPEG), bytes('GIF89a')])
      expect((await prepareUpload(file, 2000, decoded(64, 64))).type).toBe('image/png')
    expect((await prepareUpload(bytes(PNG), 2000, decoded(4000, 64))).type).toBe('image/png')
  })

  test('an SVG with live text is redrawn, so its letters stay', async () => {
    const svg = bytes('<svg viewBox="0 0 9 9"><text x="1">A</text></svg>')
    expect((await prepareUpload(svg, 2000, decoded(64, 64))).type).toBe('image/png')
  })

  test('the picture gets smaller until it fits', async () => {
    expect((await prepareUpload(bytes(JPEG), 600, decoded(4000, 4000))).size).toBe(512)
    expect(await problem(prepareUpload(bytes(JPEG), 100, decoded(4000, 4000)))).toBe('large')
  })

  test('a file that is not a picture is refused here', async () => {
    expect(await problem(prepareUpload(bytes('hello'), 1000, broken))).toBe('unreadable')
  })
})

describe('the upload', () => {
  const send = (response: Response) =>
    sendUpload(new Blob(['x']), 'logo.svg', { origin: ORIGIN, fetch: answer(response) })

  test('sends the file itself and never its name', async () => {
    let sent: [string, RequestInit | undefined] | undefined
    const made = await sendUpload(new Blob(['x']), 'secret.svg', {
      origin: `${ORIGIN}/`,
      fetch: async (url, init) => {
        sent = [url, init]
        return Response.json({ color: SVG, mono: SVG, vector: 'original', headers: {} })
      },
    })
    expect(made).toMatchObject({ file: 'secret.svg', traced: false })
    expect(sent?.[0]).toBe(`${ORIGIN}/create`)
    expect(sent?.[1]?.method).toBe('POST')
    expect(JSON.stringify(sent)).not.toContain('secret')
  })

  test('says what went wrong', async () => {
    for (const [status, expected] of [
      [404, 'off'],
      [413, 'large'],
      [422, 'unreadable'],
      [429, 'busy'],
      [503, 'busy'],
      [500, 'failed'],
    ] as const)
      expect(await problem(send(new Response('', { status })))).toBe(expected)
    expect(await problem(send(new Response('hello')))).toBe('failed')
    const offline = sendUpload(new Blob(), 'a', { origin: ORIGIN, fetch: () => Promise.reject() })
    expect(await problem(offline)).toBe('failed')
  })
})

test('an uploaded icon is served from memory, the rest from the server', async () => {
  const upload: UploadedIcon = {
    color: SVG,
    mono: '<svg id="m"/>',
    headers: { 'x-icon-accent': '#ff0000' },
    traced: false,
    file: 'a.svg',
  }
  const asked: string[] = []
  const fetch = uploadFetcher(upload, async (url) => {
    asked.push(url)
    return new Response('')
  })
  const color = await fetch(`${ORIGIN}/color/upload`)
  expect(await color.text()).toBe(SVG)
  expect(color.headers.get('x-icon-accent')).toBe('#ff0000')
  expect(await (await fetch(`${ORIGIN}/mono/upload`)).text()).toBe('<svg id="m"/>')
  await fetch(`${ORIGIN}/catalogs.json`)
  expect(asked).toEqual([`${ORIGIN}/catalogs.json`])
})

test('a turned icon is served turned, with its headers, and nothing else is touched', async () => {
  const seen = async () => new Response(SVG, { headers: { 'x-icon-license': 'MIT' } })
  const fetch = rotatingFetcher(30, seen)
  const icon = await fetch(`${ORIGIN}/mono/github.com`)
  expect(await icon.text()).toContain('rotate(30)')
  expect(icon.headers.get('x-icon-license')).toBe('MIT')
  expect(await (await fetch(`${ORIGIN}/catalogs.json`)).text()).toBe(SVG)
  expect(rotatingFetcher(0, seen)).toBe(seen)
})
