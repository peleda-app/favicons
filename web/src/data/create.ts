import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

import { rotateSvg } from '../lib/compose-svg.ts'
import { type History, record, redo, startHistory, undo } from '../lib/create-history.ts'
import {
  defaultProject,
  FIRST_ICON,
  type IconSource,
  isCreateHash,
  isSiteIcon,
  parseProject,
  parseUpload,
  pickIcon,
  type Project,
  restoreProject,
  restoreUpload,
  sourceOf,
  storeProject,
  UPLOAD,
  type UploadedIcon,
  writeProject,
} from '../lib/create.ts'
import { iconUrl, plainColor, targetOf, trimOrigin } from '../lib/icon-url.ts'
import { FLUSH, type StudioSession } from './mode.ts'
import { type Fetcher, fetchIcon } from './probe.ts'

export const PROJECT_KEY = 'favicons:create'
export const UPLOAD_KEY = 'favicons:create-upload'
export const SAVE_DELAY_MS = 250

export type CreateStatus =
  | { readonly phase: 'loading' }
  | { readonly phase: 'off' }
  | { readonly phase: 'on'; readonly maxBytes: number }
  | { readonly phase: 'error' }

const browserFetch: Fetcher = (input, init) => globalThis.fetch(input, init)

export async function askCreate(
  origin: string,
  fetch: Fetcher = browserFetch,
  signal?: AbortSignal,
): Promise<CreateStatus> {
  const response = await fetch(`${trimOrigin(origin)}/create`, { signal, cache: 'no-store' })
  if (response.status === 429 || response.status >= 500) return { phase: 'error' }
  if (!response.ok) return { phase: 'off' }
  let about: unknown
  try {
    about = await response.json()
  } catch {
    return { phase: 'off' }
  }
  const { enabled, max_bytes: maxBytes } = (about ?? {}) as Record<string, unknown>
  return enabled === true && typeof maxBytes === 'number'
    ? { phase: 'on', maxBytes }
    : { phase: 'off' }
}

export function useCreateStatus(
  origin: string,
  fetch?: Fetcher,
): readonly [CreateStatus, retry: () => void, turnedOff: () => void] {
  const [status, setStatus] = useState<CreateStatus>({ phase: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const fetchRef = useRef(fetch)
  fetchRef.current = fetch
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setStatus({ phase: 'loading' })
    askCreate(origin, fetchRef.current, signal)
      .catch((): CreateStatus => ({ phase: 'error' }))
      .then((next) => {
        if (!signal.aborted) setStatus(next)
        return next
      })
    return () => controller.abort()
  }, [origin, attempt])
  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const turnedOff = useCallback(() => setStatus({ phase: 'off' }), [])
  return [status, retry, turnedOff]
}

export type UploadProblem = 'off' | 'unreadable' | 'large' | 'busy' | 'failed'

export class UploadError extends Error {
  readonly problem: UploadProblem
  constructor(problem: UploadProblem) {
    super(problem)
    this.name = 'UploadError'
    this.problem = problem
  }
}

const MAX_SVG = 256 * 1024
const MAX_FILE = 64 * 1024 * 1024
const MAX_SIDE = 1024

export type FileKind = 'svg' | 'ico' | 'jpeg' | 'raster' | 'other'

export function fileKind(head: Uint8Array): FileKind {
  const starts = (...bytes: number[]) => bytes.every((byte, i) => head[i] === byte)
  const text = new TextDecoder('latin1').decode(head)
  if (/<svg[\s>]/i.test(text)) return 'svg'
  if (starts(0, 0, 1, 0)) return 'ico'
  if (starts(0xff, 0xd8, 0xff)) return 'jpeg'
  if (starts(0x89, 0x50, 0x4e, 0x47) || (text.startsWith('RIFF') && text.slice(8, 12) === 'WEBP'))
    return 'raster'
  return 'other'
}

export interface Decoded {
  readonly width: number
  readonly height: number
  readonly png: (side: number) => Promise<Blob>
}

export type Decode = (file: Blob, kind: FileKind) => Promise<Decoded>

async function pictureOf(file: Blob, kind: FileKind) {
  if (kind !== 'svg') {
    const bitmap = await createImageBitmap(file)
    return { image: bitmap, width: bitmap.width, height: bitmap.height }
  }
  const url = URL.createObjectURL(new Blob([file], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const { naturalWidth: w, naturalHeight: h } = image
    const grow = w && h ? MAX_SIDE / Math.max(w, h) : 0
    return { image, width: grow ? w * grow : MAX_SIDE, height: grow ? h * grow : MAX_SIDE }
  } finally {
    URL.revokeObjectURL(url)
  }
}

const decodeInBrowser: Decode = async (file, kind) => {
  const { image, width, height } = await pictureOf(file, kind)
  return {
    width,
    height,
    png: async (side) => {
      const scale = Math.min(1, side / Math.max(width, height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      const context = canvas.getContext('2d')
      if (!context) throw new Error('No canvas')
      context.imageSmoothingQuality = 'high'
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw new Error('No raster')
      return blob
    },
  }
}

const hasText = async (svg: Blob) => /<(?:\w+:)?text[\s>]/i.test(await svg.text())

export async function prepareUpload(
  file: Blob,
  maxBytes: number,
  decode: Decode = decodeInBrowser,
): Promise<Blob> {
  if (file.size > MAX_FILE) throw new UploadError('large')
  const kind = fileKind(new Uint8Array(await file.slice(0, 4096).arrayBuffer()))
  const fits = file.size <= maxBytes
  if (kind === 'svg' && file.size <= Math.min(MAX_SVG, maxBytes) && !(await hasText(file)))
    return file
  if (kind === 'ico' && fits) return file
  let picture: Decoded
  try {
    picture = await decode(file, kind)
  } catch {
    if (kind === 'raster' && fits) return file
    throw new UploadError('unreadable')
  }
  if (kind === 'raster' && fits && Math.max(picture.width, picture.height) <= MAX_SIDE) return file
  for (let side = MAX_SIDE; side >= 128; side /= 2) {
    const png = await picture.png(side)
    if (png.size <= maxBytes) return png
  }
  throw new UploadError('large')
}

const problems: Readonly<Record<number, UploadProblem>> = {
  404: 'off',
  405: 'off',
  413: 'large',
  422: 'unreadable',
  429: 'busy',
  503: 'busy',
}

export async function sendUpload(
  body: Blob,
  name: string,
  { origin, fetch = browserFetch }: { origin: string; fetch?: Fetcher },
): Promise<UploadedIcon> {
  let response: Response
  try {
    response = await fetch(`${trimOrigin(origin)}/create`, {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/octet-stream' },
    })
  } catch {
    throw new UploadError('failed')
  }
  if (!response.ok) throw new UploadError(problems[response.status] ?? 'failed')
  const made = parseUpload(await response.json().catch(() => null), name)
  if (!made) throw new UploadError('failed')
  return made
}

export function uploadFetcher(upload: UploadedIcon, fetch: Fetcher = browserFetch): Fetcher {
  return async (input, init) => {
    const path = new URL(input).pathname
    const svg = { [`/color/${UPLOAD}`]: upload.color, [`/mono/${UPLOAD}`]: upload.mono }[path]
    return svg === undefined ? fetch(input, init) : new Response(svg, { headers: upload.headers })
  }
}

export function rotatingFetcher(rotate: number, fetch: Fetcher = browserFetch): Fetcher {
  if (rotate === 0) return fetch
  return async (input, init) => {
    const response = await fetch(input, init)
    if (!response.ok || !/^\/(?:color|mono)\//.test(new URL(input).pathname)) return response
    const svg = rotateSvg(await response.text(), rotate)
    return new Response(svg, { headers: response.headers })
  }
}

export function openInEditor(session: StudioSession, project: Project): void {
  const seed = writeProject(project)
  const resumed = session.seed === seed && session.editor?.history.now.icon === project.icon
  session.seed = seed
  if (!resumed) session.hashes.create = seed
}

function opensSite(session?: StudioSession): boolean {
  const { hash } = window.location
  const memory = session?.editor?.history
  const seed = parseProject(session?.seed ?? '')?.icon
  const allowed = ({ icon }: Project) => isSiteIcon(icon) || (icon !== null && icon === seed)
  const known = memory ? [...memory.past, memory.now, ...memory.next] : []
  if (memory && hash === writeProject(memory.now)) return known.some(allowed)
  const linked = parseProject(hash)
  if (linked) return allowed(linked) || known.some(({ icon }) => icon === linked.icon)
  const saved = restoreUpload(readStored(UPLOAD_KEY))
  return isSiteIcon(restoreProject(readStored(PROJECT_KEY), saved)?.icon ?? null)
}

export function useSiteInAddress(session?: StudioSession): boolean {
  const [site, setSite] = useState(() => opensSite(session))
  useEffect(() => {
    const read = () => setSite(opensSite(session))
    window.addEventListener('hashchange', read)
    window.addEventListener('popstate', read)
    return () => {
      window.removeEventListener('hashchange', read)
      window.removeEventListener('popstate', read)
    }
  }, [session])
  return site
}

export interface SourceState {
  readonly source: IconSource | null
  readonly loading: boolean
  readonly failed: boolean
}

export function useIconSource(
  { icon, upload }: Pick<Project, 'icon' | 'upload'>,
  { origin, fetch }: { origin: string; fetch?: Fetcher },
): SourceState & { readonly retry: () => void } {
  const [state, setState] = useState<{ icon: string; source: IconSource | null } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const fetchRef = useRef(fetch)
  fetchRef.current = fetch
  const uploaded = useRef<{ upload: UploadedIcon; source: IconSource } | null>(null)
  if (upload && uploaded.current?.upload !== upload) {
    uploaded.current = { upload, source: sourceOf(upload) }
  }

  useEffect(() => {
    if (!icon) return undefined
    const controller = new AbortController()
    const options = { fetch: fetchRef.current, signal: controller.signal }
    const load = (style: 'color' | 'mono') =>
      fetchIcon(iconUrl(origin, targetOf(icon), { ...plainColor, style }), options)
    setState((old) => (old?.icon === icon && old.source ? old : null))
    Promise.all([load('color'), load('mono')])
      .then(([color, mono]) => ({ color: color.svg, mono: mono.svg, meta: color.meta }))
      .catch(() => null)
      .then((source) => {
        if (!controller.signal.aborted) setState({ icon, source })
        return source
      })
    return () => controller.abort()
  }, [icon, origin, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  if (upload) {
    return { source: uploaded.current?.source ?? null, loading: false, failed: false, retry }
  }
  const mine = state?.icon === icon ? state : null
  return { source: mine?.source ?? null, loading: !mine, failed: mine?.source === null, retry }
}

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function store(key: string, value: string | null): boolean {
  try {
    if (value === null) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

function storeUpload(upload: UploadedIcon): boolean {
  store(UPLOAD_KEY, null)
  return store(UPLOAD_KEY, JSON.stringify(upload))
}

export interface EditorMemory {
  readonly history: History<Project>
  readonly saved: UploadedIcon | null
  readonly kept: boolean
}

function opened(
  hash: string,
  { now, past }: History<Project>,
  saved: UploadedIcon | null,
): Project | null {
  if (hash === writeProject(now)) return null
  const next =
    parseProject(hash) ?? past.findLast(({ upload }) => upload !== null && upload === saved)
  return next && writeProject(next) !== writeProject(now) ? next : null
}

function firstMemory(session?: StudioSession): EditorMemory {
  const { hash } = window.location
  const before = session?.editor
  if (before) {
    const next = opened(hash, before.history, before.saved)
    return next ? { ...before, history: record(before.history, next, 0, null) } : before
  }
  const saved = restoreUpload(readStored(UPLOAD_KEY))
  const linked = parseProject(hash)
  const draft = restoreProject(readStored(PROJECT_KEY), saved)
  const history = startHistory(draft ?? linked ?? defaultProject)
  const other = draft && linked && (draft.upload || writeProject(draft) !== writeProject(linked))
  return { history: other ? record(history, linked, 0, null) : history, saved, kept: true }
}

function changedParts(old: Project, next: Project): readonly (keyof Project)[] {
  return (Object.keys(next) as (keyof Project)[]).filter(
    (key) =>
      old[key] !== next[key] &&
      (key === 'upload' || JSON.stringify(old[key]) !== JSON.stringify(next[key])),
  )
}

export interface ProjectState {
  readonly project: Project
  readonly change: (next: (project: Project) => Project) => void
  readonly undo: (() => void) | null
  readonly redo: (() => void) | null
  readonly kept: boolean
  readonly saved: UploadedIcon | null
  readonly forget: () => void
}

export function useProject(session?: StudioSession): ProjectState {
  const [first] = useState(() => firstMemory(session))
  const [saved, setSaved] = useState(first.saved)
  const [history, setHistory] = useState(first.history)
  const [kept, setKept] = useState(first.kept)
  const project = history.now
  const latest = useRef(history)
  latest.current = history
  const latestSaved = useRef(saved)
  latestSaved.current = saved
  const touched = useRef(false)

  useLayoutEffect(() => {
    if (!session) return
    session.editor = { history, saved, kept }
    session.hashes.create = writeProject(history.now)
  }, [session, history, saved, kept])

  const change = useCallback((next: (project: Project) => Project) => {
    touched.current = true
    setHistory((old) => {
      const made = next(old.now)
      const parts = changedParts(old.now, made)
      if (parts.length === 0) return old
      const alone = parts.includes('icon') || parts.includes('upload')
      return record(old, made, performance.now(), alone ? null : parts.join())
    })
  }, [])
  useLayoutEffect(() => {
    if (!session) return undefined
    session.change = change
    return () => {
      session.change = null
    }
  }, [session, change])
  const step = useCallback((move: typeof undo) => {
    touched.current = true
    setHistory(move)
  }, [])

  useEffect(() => {
    const read = () => {
      const { hash } = window.location
      const next = isCreateHash(hash) && opened(hash, latest.current, latestSaved.current)
      if (next) setHistory((old) => record(old, next, performance.now(), null))
    }
    const save = () => {
      if (touched.current) store(PROJECT_KEY, storeProject(latest.current.now))
    }
    window.addEventListener('hashchange', read)
    window.addEventListener('popstate', read)
    const hide = () => window.dispatchEvent(new Event(FLUSH))
    window.addEventListener('pagehide', hide)
    return () => {
      window.removeEventListener('hashchange', read)
      window.removeEventListener('popstate', read)
      window.removeEventListener('pagehide', hide)
      save()
    }
  }, [])

  const { upload } = project
  useEffect(() => {
    if (!upload || upload === saved) return
    setKept(storeUpload(upload))
    setSaved(upload)
  }, [upload, saved])

  const forget = useCallback(() => {
    store(UPLOAD_KEY, null)
    setSaved(null)
    change((old) => (old.upload ? pickIcon(old, FIRST_ICON) : old))
  }, [change])

  useEffect(() => {
    const write = () => {
      if (touched.current) store(PROJECT_KEY, storeProject(project))
      const { pathname, search, hash } = window.location
      const next = writeProject(project)
      if (isCreateHash(hash) && hash !== next)
        window.history.replaceState(window.history.state, '', `${pathname}${search}${next}`)
    }
    const timer = setTimeout(write, SAVE_DELAY_MS)
    window.addEventListener(FLUSH, write)
    return () => {
      clearTimeout(timer)
      window.removeEventListener(FLUSH, write)
    }
  }, [project])

  return {
    project,
    change,
    undo: history.past.length > 0 ? () => step(undo) : null,
    redo: history.next.length > 0 ? () => step(redo) : null,
    kept,
    saved,
    forget,
  }
}
