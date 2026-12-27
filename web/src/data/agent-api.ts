import { useEffect } from 'react'

import { uploadProblems } from '../content/create.ts'
import { DEFAULT_RASTER_SIZE, type RasterFormat } from '../lib/bundle.ts'
import { filterCatalog } from '../lib/catalog-filter.ts'
import {
  defaultProject,
  fileSlug,
  isCreateHash,
  isSiteIcon,
  lookFor,
  parseProject,
  pickIcon,
  type Project,
  projectFromSite,
  rotationOf,
  sourceOf,
  UPLOAD,
  withUpload,
  writeProject,
} from '../lib/create.ts'
import { normalizeTarget, parseDomain } from '../lib/domain.ts'
import {
  type CssMode,
  cssModes,
  iconName,
  snippetFiles,
  snippetSvgUrls,
  type SnippetTarget,
  snippetTargets,
  sourcesFor,
} from '../lib/export-snippets.ts'
import type { IconPalette } from '../lib/icon-meta.ts'
import { headHtml, type IconSet, type IconSetInput, iconSets, setRoot } from '../lib/icon-set.ts'
import { iconUrl, isStyle, plainColor, targetOf, trimOrigin } from '../lib/icon-url.ts'
import { canonicalVariant } from '../lib/studio-grid.ts'
import { fileName, isStudioShape, type StudioVariant, studioUrl } from '../lib/studio.ts'
import { fetchJson, parseCatalogItems, parseCatalogList } from './catalogs.ts'
import {
  askCreate,
  prepareUpload,
  rotatingFetcher,
  sendUpload,
  uploadFetcher,
  UploadError,
} from './create.ts'
import { rasterBytes, save, variantSvg } from './download.ts'
import { buildIconSet, type Draw, iconSetEntries } from './icon-set.ts'
import { FLUSH, type StudioSession } from './mode.ts'
import { type Fetcher, fetchIcon, sleep } from './probe.ts'
import { defaultProbeQuery, parseProbeQuery, type ProbeQuery, writeProbeQuery } from './query.ts'

export interface AgentApiOptions {
  readonly origin: string
  readonly fetch?: Fetcher
  readonly session: StudioSession
  readonly draw?: Draw
}

export interface OpenOptions {
  readonly icon?: string
  readonly style?: string
  readonly shape?: string
  readonly theme?: string
}

const expected = {
  name: 'up to 60 characters',
  style: 'color or mono; symbols of one colour are always mono',
  shape: 'superellipse, rounded, circle or square',
  plate: 'true or false',
  size: '20 to 100',
  move: '[x, y], each -40 to 40',
  rotate: '-180 to 180',
  light: '"ink,background" or "ink,from,to,angle" with six hex digits per colour',
  dark: 'like light, or null to repeat it',
} as const

type EditKey = keyof typeof expected
export type EditOptions = { readonly icon?: string } & Readonly<Partial<Record<EditKey, unknown>>>

export interface PictureOptions {
  readonly format?: string
  readonly size?: number
  readonly theme?: string
}

export interface CodeOptions {
  readonly source?: string
  readonly mode?: string
}

export interface SetOptions {
  readonly name?: string
  readonly folder?: string
  readonly data?: boolean
}

const TEXT = /\.(?:svg|json|xml|md|webmanifest)$/
const LIMIT = 40
const OFF = 'Creating icons is turned off on this server. Use https://favicons.page'
const BUSY = 'The server did not answer in time. Try again.'
const PATIENCE_MS = 30_000
const NOWHERE = 'upload/upload'

function oneOf<T extends string>(name: string, value: unknown, allowed: readonly T[]): T {
  const found = allowed.find((item) => item === value)
  if (found === undefined) throw new Error(`${name}: expected ${allowed.join(', ')}`)
  return found
}

function known(options: object, allowed: readonly string[]): void {
  const wrong = Object.keys(options).find((key) => !allowed.includes(key))
  if (wrong) throw new Error(`Unknown option ${wrong}: expected ${allowed.join(', ')}`)
}

function editText(key: EditKey, value: unknown): string {
  if (value === null || value === '') return ''
  if (key === 'plate') {
    if (value === true) return ''
    if (value === false || value === 'none') return 'none'
    throw new Error(`plate: expected ${expected.plate}`)
  }
  if (key === 'rotate' && Number(value) === 0) return ''
  const text = Array.isArray(value) ? value.join(',') : String(value)
  return key === 'light' || key === 'dark' ? text.replace(/[#\s]/g, '').toLowerCase() : text
}

const search = (hash: string) => new URLSearchParams(hash.split('?')[1])

const editHash = (project: Project) =>
  writeProject({ ...project, upload: null, icon: project.icon ?? NOWHERE })

export function applyEdit(project: Project, { icon, ...changes }: EditOptions): Project {
  known(changes, Object.keys(expected))
  const base = icon === undefined || icon === project.icon ? project : pickIcon(project, icon)
  const hash = editHash(base)
  const params = search(hash)
  const wanted = (Object.keys(changes) as EditKey[])
    .filter((key) => changes[key] !== undefined)
    .map((key) => [key, editText(key, changes[key])] as const)
  for (const [key, text] of wanted) {
    if (text) params.set(key, text)
    else params.delete(key)
  }
  const next = parseProject(`${hash.split('?')[0]}?${params}`)
  if (!next) throw new Error('icon: expected a domain or set/slug')
  const written = search(editHash(next))
  for (const [key, text] of wanted) {
    const got = key === 'style' ? next.style : written.get(key)
    if (text && got !== text) throw new Error(`${key}: expected ${expected[key]}`)
  }
  return { ...next, icon: base.icon, upload: base.upload }
}

function base64(data: Uint8Array): string {
  let text = ''
  for (let at = 0; at < data.length; at += 8192) {
    text += String.fromCharCode(...data.subarray(at, at + 8192))
  }
  return btoa(text)
}

function fileOf(content: unknown, name: string): File {
  if (content instanceof Blob) return new File([content], name, { type: content.type })
  if (typeof content !== 'string')
    throw new Error('upload: expected SVG text, a data URL or a Blob')
  const [, coded, body = ''] = /^data:[^,]*?(;base64)?,(.*)$/s.exec(content) ?? []
  if (!content.startsWith('data:')) return new File([content], name)
  try {
    return coded
      ? new File([Uint8Array.from(atob(body), (char) => char.charCodeAt(0))], name)
      : new File([decodeURIComponent(body)], name)
  } catch {
    throw new Error('upload: the data URL is broken')
  }
}

function iconOf(value: unknown): string {
  const icon = typeof value === 'string' ? normalizeTarget(value.trim()) : ''
  if (!('catalog' in targetOf(icon)) && !parseDomain(icon).ok)
    throw new Error('icon: expected a domain or catalog/slug')
  return icon
}

interface Current {
  readonly domain: string
  readonly variant: StudioVariant
  readonly palette: IconPalette | null
  readonly colors: IconSetInput['colors']
  readonly name: string
  readonly file?: string
  readonly own?: boolean
  readonly fetch?: Fetcher
}

export function createAgentApi({ origin, fetch, session, draw: paint }: AgentApiOptions) {
  const inEditor = () => isCreateHash(window.location.hash)
  const query = () => parseProbeQuery(window.location.hash)
  const editing = () => (inEditor() ? (session.editor?.history.now ?? null) : null)
  const address = () => {
    const { origin: page, pathname } = window.location
    const project = editing()
    return `${page}${pathname}${project ? writeProject(project) : writeProbeQuery(query())}`
  }
  const load = (icon: string) =>
    fetchIcon(iconUrl(origin, targetOf(icon), plainColor), { fetch }).catch((error: unknown) => {
      throw new Error(`Could not load ${icon}: ${error instanceof Error ? error.message : error}`)
    })

  const settle = async (done: () => boolean) => {
    const until = performance.now() + PATIENCE_MS
    while (!done()) {
      if (session.blocked) throw new Error(session.blocked === 'off' ? OFF : BUSY)
      if (performance.now() > until) throw new Error(BUSY)
      await sleep(10)
    }
  }

  const ready = async () => {
    if (inEditor()) await settle(() => editing() !== null && session.change !== null)
  }

  const nameOf = (domain: string) =>
    (session.named?.domain === domain && session.named.name.trim()) || iconName(domain)

  const variantOf = ({ style, shape, theme }: ProbeQuery) =>
    canonicalVariant({ style, shape, theme })

  const current = async (): Promise<Current> => {
    await ready()
    const project = editing()
    if (!project) {
      const now = query()
      const { meta } = await load(now.domain)
      return {
        domain: now.domain,
        variant: variantOf(now),
        palette: meta.palette,
        colors: null,
        name: nameOf(now.domain),
        fetch,
      }
    }
    const { icon, upload } = project
    if (!icon && !upload) throw new Error('There is no icon yet')
    const { palette } = upload ? sourceOf(upload).meta : (await load(icon ?? '')).meta
    const name = project.name.trim() || defaultProject.name
    return {
      ...lookFor(project, palette),
      domain: upload ? UPLOAD : (icon ?? UPLOAD),
      name,
      file: fileSlug(name),
      own: upload !== null,
      fetch: rotatingFetcher(
        rotationOf(project, palette),
        upload ? uploadFetcher(upload, fetch) : fetch,
      ),
    }
  }

  const state = async () => {
    await ready()
    const project = editing()
    if (project) {
      const { icon, upload, name, style, shape, plate, size, move, rotate } = project
      const written = search(editHash(project))
      return {
        mode: 'create' as const,
        address: upload ? null : address(),
        icon,
        upload: upload?.file ?? null,
        name,
        style,
        shape,
        plate,
        size,
        move,
        rotate,
        light: written.get('light'),
        dark: written.get('dark'),
      }
    }
    const now = query()
    const { meta } = await load(now.domain)
    const variant = variantOf(now)
    return {
      mode: 'site' as const,
      address: address(),
      icon: now.domain,
      ...variant,
      url: studioUrl(origin, now.domain, variant),
      generated: meta.fallbackReason ?? null,
      license: meta.license ?? null,
      palette: meta.palette,
    }
  }

  const open = async (options: OpenOptions = {}) => {
    known(options, ['icon', 'style', 'shape', 'theme'])
    const old = inEditor() ? parseProbeQuery(session.hashes.sites) : query()
    const { style = old.style, shape = old.shape, theme = old.theme } = options
    if (!isStyle(style)) throw new Error('style: expected color, mono')
    if (!isStudioShape(shape))
      throw new Error('shape: expected none, square, rounded, superellipse, circle')
    if (shape === 'none' && options.theme !== undefined && options.theme !== 'auto')
      throw new Error('theme: expected auto, because an icon without a shape has no theme')
    const domain = options.icon === undefined ? old.domain : iconOf(options.icon)
    const variant = canonicalVariant({
      style,
      shape,
      theme: oneOf('theme', theme, ['auto', 'light', 'dark']),
    })
    await load(domain)
    window.dispatchEvent(new Event(FLUSH))
    window.location.hash = writeProbeQuery({ domain, ...variant })
    await settle(() => !inEditor() && session.change === null)
    return state()
  }

  const show = async (make: (old: Project) => Project, first: Project) => {
    if (first.upload && !editing()) {
      window.location.hash = writeProject(first)
      await ready()
    }
    let next = first
    let failure: unknown
    if (inEditor() && session.change) {
      session.change((old) => {
        try {
          next = make(old)
          return next
        } catch (error) {
          failure = error
          return old
        }
      })
    } else {
      session.blocked = null
      session.seed = writeProject(first)
      window.location.hash = writeProject(first)
    }
    await settle(() => {
      const now = editing()
      return (
        failure !== undefined ||
        (session.change !== null &&
          now !== null &&
          writeProject(now) === writeProject(next) &&
          now.upload === next.upload)
      )
    })
    if (failure !== undefined) throw failure
    return state()
  }

  const edit = async (options: EditOptions = {}) => {
    const icon = options.icon === undefined ? undefined : iconOf(options.icon)
    const { icon: _, ...changes } = options
    if (icon === undefined || !session.blocked) await ready()
    const now = editing()
    const fresh = icon !== undefined && icon !== now?.icon && isSiteIcon(icon)
    if (now && !fresh) {
      const wanted = { ...changes, icon }
      const next = applyEdit(now, wanted)
      if (icon !== undefined && icon !== now.icon) await usable(icon)
      return show((old) => applyEdit(old, wanted), next)
    }
    if (icon !== undefined && !isSiteIcon(icon)) {
      const next = applyEdit(defaultProject, { ...changes, icon })
      await usable(icon)
      return show(() => next, next)
    }
    const from =
      icon === undefined || (!inEditor() && icon === query().domain)
        ? query()
        : { ...defaultProbeQuery, domain: icon }
    const { meta } = await load(from.domain)
    const project = projectFromSite({
      target: from.domain,
      variant: variantOf(from),
      palette: meta.palette,
      name: nameOf(from.domain),
    })
    const next = applyEdit(project, changes)
    return show(() => next, next)
  }

  const usable = async (icon: string) => {
    if (!isSiteIcon(icon)) await creating()
    await load(icon)
  }

  const creating = async () => {
    const status = await askCreate(origin, fetch)
    if (status.phase !== 'on') throw new Error(status.phase === 'off' ? OFF : BUSY)
    return status
  }

  const upload = async (content: unknown, name = 'logo.svg') => {
    const file = fileOf(content, name)
    const { maxBytes } = await creating()
    const made = await prepareUpload(file, maxBytes)
      .then((body) => sendUpload(body, name, { origin, fetch }))
      .catch((error: unknown) => {
        const problem = error instanceof UploadError ? error.problem : 'failed'
        throw new Error(
          problem === 'off' ? OFF : uploadProblems[problem](`${Math.round(maxBytes / 1024)} KB`),
        )
      })
    const inside = editing() !== null
    const first = withUpload(editing() ?? defaultProject, made)
    return show((old) => (inside ? withUpload(old, made) : first), first)
  }

  const code = async (target: string, options: CodeOptions = {}) => {
    known(options, ['source', 'mode'])
    const { source = 'hosted', mode = 'icon' } = options
    const wanted = oneOf(
      'target',
      target,
      snippetTargets.map(({ id }): SnippetTarget => id),
    )
    const now = await current()
    if (inEditor()) {
      if (wanted !== 'html')
        throw new Error('target: expected html. An icon of the editor is used as files: iconSet()')
      return [{ name: 'index.html', language: 'html', code: headHtml({ ...now, folder: '/' }) }]
    }
    if (options.mode !== undefined && wanted !== 'css') throw new Error('mode: only for css')
    const request = {
      ...now,
      origin,
      target: wanted,
      source: oneOf('source', source, sourcesFor(wanted)),
      cssMode: oneOf(
        'mode',
        mode,
        cssModes.map(({ id }): CssMode => id),
      ),
    }
    const urls = snippetSvgUrls(request)
    const svgs = await Promise.all(urls.map(async (url) => (await fetchIcon(url, { fetch })).svg))
    const texts = new Map(urls.map((url, i) => [url, svgs[i]]))
    const result = snippetFiles({ ...request, svg: (url) => texts.get(url) })
    return result.kind === 'files' ? [...result.files] : []
  }

  const draw = async (options: PictureOptions = {}) => {
    known(options, ['format', 'size', 'theme'])
    const { format = 'svg', size = DEFAULT_RASTER_SIZE, theme } = options
    const wanted = oneOf('format', format, ['svg', 'png', 'webp'])
    const side = Number(size)
    if (!Number.isInteger(side) || side < 16 || side > 1024)
      throw new Error('size: expected 16 to 1024')
    const pin = theme === undefined ? undefined : oneOf('theme', theme, ['light', 'dark'])
    const now = await current()
    const raster = wanted !== 'svg'
    const shown = pin ?? (raster && now.variant.theme === 'auto' ? 'light' : undefined)
    const variant = shown ? { ...now.variant, theme: shown } : now.variant
    const svg = await variantSvg({ ...now, variant }, { origin, fetch: now.fetch }, shown)
    return {
      name: fileName(now.file ?? now.domain, variant, wanted, raster ? side : undefined),
      data: raster
        ? await rasterBytes(svg, side, wanted as RasterFormat)
        : new TextEncoder().encode(svg),
      type: wanted === 'svg' ? 'image/svg+xml' : `image/${wanted}`,
      svg: raster ? undefined : svg,
    }
  }

  const picture = async (options?: PictureOptions) => {
    const { name, data, type, svg } = await draw(options)
    return svg === undefined ? { name, type, base64: base64(data) } : { name, type, text: svg }
  }

  const inputOf = async (set: string, { name, folder = '/' }: SetOptions) => {
    const { fetch: files, ...now } = await current()
    const input: IconSetInput = {
      ...now,
      set: oneOf('set', set, iconSets),
      name: name?.trim() || now.name,
      folder,
    }
    return { input, files, root: setRoot(input.file ?? input.domain, input.set) }
  }

  const iconSet = async (set: IconSet, options: SetOptions = {}) => {
    known(options, ['name', 'folder', 'data'])
    const { input, files, root } = await inputOf(set, options)
    const entries = await iconSetEntries(input, {
      origin,
      fetch: files,
      now: new Date(),
      draw: paint,
    })
    return {
      name: `${root}.zip`,
      ...(set === 'website' ? { html: headHtml(input) } : {}),
      files: entries.map(({ name: path, data }) => ({
        path: path.slice(root.length + 1),
        bytes: data.length,
        ...(TEXT.test(path)
          ? { text: new TextDecoder().decode(data) }
          : options.data
            ? { base64: base64(data) }
            : {}),
      })),
    }
  }

  const download = async (what: string, options: SetOptions & PictureOptions = {}) => {
    if (iconSets.some((set) => set === what)) {
      known(options, ['name', 'folder'])
      const { root, input, files } = await inputOf(what, options)
      const data = await buildIconSet(input, {
        origin,
        fetch: files,
        now: new Date(),
        draw: paint,
      })
      save(new Blob([data], { type: 'application/zip' }), `${root}.zip`)
      return { name: `${root}.zip` }
    }
    const format = oneOf('what', what, [...iconSets, 'svg', 'png', 'webp'])
    const { name, data, type } = await draw({ ...options, format })
    save(new Blob([data], { type }), name)
    return { name }
  }

  const find = async (set?: string, text = '') => {
    if (set === undefined) {
      return parseCatalogList(await fetchJson(`${trimOrigin(origin)}/catalogs.json`, { fetch }))
    }
    const url = `${trimOrigin(origin)}/catalogs/${encodeURIComponent(set)}.json`
    const items = parseCatalogItems(await fetchJson(url, { fetch }))
    return filterCatalog(items, text)
      .slice(0, LIMIT)
      .map(({ slug, name }) => ({ icon: `${set}/${slug}`, name }))
  }

  let last: Promise<unknown> = Promise.resolve()
  const inTurn =
    <A extends unknown[], R>(call: (...input: A) => Promise<R>) =>
    (...input: A): Promise<R> => {
      const mine = last.then(() => call(...input))
      last = mine.catch(() => {})
      return mine
    }

  return {
    version: 1,
    docs: `${trimOrigin(origin)}/llms.txt`,
    state: inTurn(state),
    search: find,
    open: inTurn(open),
    edit: inTurn(edit),
    upload: inTurn(upload),
    code: inTurn(code),
    picture: inTurn(picture),
    iconSet: inTurn(iconSet),
    download: inTurn(download),
  }
}

export type AgentApi = ReturnType<typeof createAgentApi>

declare global {
  interface Window {
    favicons?: AgentApi
  }
}

export function useAgentApi({ origin, fetch, session }: AgentApiOptions): void {
  useEffect(() => {
    window.favicons = createAgentApi({ origin, fetch, session })
    return () => {
      delete window.favicons
    }
  }, [origin, fetch, session])
}
