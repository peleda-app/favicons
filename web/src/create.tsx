import { DownloadIcon } from 'lucide-react'
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { ARTBOARD, CreateCanvas } from './blocks/create-canvas.tsx'
import { CreateEdit } from './blocks/create-edit.tsx'
import { CreateOff } from './blocks/create-off.tsx'
import { Library, librarySetsOf, SiteCard, UploadPanel } from './blocks/create-source.tsx'
import { defaultExport, ExportDialog, FloatingExport } from './blocks/export-dialog.tsx'
import {
  boardOf,
  type IconImage,
  noPreview,
  PreviewBoard,
  type PreviewProps,
  PreviewStrip,
} from './blocks/icon-previews.tsx'
import { IconSetSection } from './blocks/icon-set.tsx'
import { ChoiceRow, Inspector, InspectorHint, InspectorSection } from './blocks/inspector.tsx'
import { SidePanel } from './blocks/layers-panel.tsx'
import { type BarLink, BarLinks, StudioBar, StudioBrand } from './blocks/studio-bar.tsx'
import { StudioCanvas } from './blocks/studio-canvas.tsx'
import { createCopy as copy, offCopy, uploadProblems } from './content/create.ts'
import { inspectorCopy } from './content/studio.ts'
import { useCanvasView } from './data/canvas-view.ts'
import { useCatalogList } from './data/catalogs.ts'
import {
  type CreateStatus,
  prepareUpload,
  rotatingFetcher,
  sendUpload,
  uploadFetcher,
  UploadError,
  type UploadProblem,
  useCreateStatus,
  useIconSource,
  useProject,
  useSiteInAddress,
} from './data/create.ts'
import { useDownload, useWebpSupport } from './data/download.ts'
import { buildIconSet } from './data/icon-set.ts'
import type { StudioSession } from './data/mode.ts'
import { type Fetcher, svgDataUri } from './data/probe.ts'
import { createSettle, SettleContext } from './data/settled-icons.tsx'
import { rotateSvg } from './lib/compose-svg.ts'
import {
  defaultProject,
  fileSlug,
  fixedCutout,
  type IconSource,
  isSiteIcon,
  type Look,
  hasHole,
  lookFor,
  MAX_NAME,
  MAX_SIZE,
  pickIcon,
  placed,
  rotationOf,
  setOf,
  UPLOAD,
  withUpload,
} from './lib/create.ts'
import { customPalette, customSvg, type Scheme } from './lib/custom-colors.ts'
import { setRoot } from './lib/icon-set.ts'
import type { Ground } from './lib/studio-grid.ts'
import { frameTheme, pinTheme, type StudioVariant, tintOf, tintOn } from './lib/studio.ts'
import { Button, cn, focusRing, Spinner } from './ui/kit.tsx'

export interface CreateStudioProps {
  origin: string
  fetch?: Fetcher
  homeHref?: string
  links: readonly BarLink[]
  modeSwitch: ReactNode
  catalogsOffer?: ReactNode
  sponsor?: ReactNode
  onBack: () => void
  session?: StudioSession
}

type Section = 'source' | 'edit' | 'export'

function previewOf(source: IconSource | null, { palette, colors }: Look) {
  const tints = customPalette(palette, colors)
  const drawn = new Map<string, string | undefined>()
  return (variant: StudioVariant, ground: Ground): IconImage => {
    if (!source) return {}
    if (variant.shape === 'none') {
      const tint = tintOf(tints, variant)
      return {
        src: svgDataUri(source[variant.style]),
        ink: tint ? (tintOn(tint, ground) ?? 'currentColor') : undefined,
      }
    }
    const pinned = pinTheme(variant, frameTheme(variant.theme, ground))
    const key = `${pinned.style}-${pinned.shape}-${pinned.theme}`
    if (!drawn.has(key)) {
      const svg = customSvg(source[pinned.style], pinned, palette, colors)
      drawn.set(key, svg ? svgDataUri(svg) : undefined)
    }
    return { src: drawn.get(key) }
  }
}

function shortcutKey({ key, code }: KeyboardEvent): string {
  const typed = key.toLowerCase()
  return /^[a-z]$/.test(typed) ? typed : code.replace(/^Key/, '').toLowerCase()
}

function sizeText(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${Number((bytes / 1024 / 1024).toFixed(1))} MB`
    : `${Math.round(bytes / 1024)} KB`
}

export function CreateStudio(props: CreateStudioProps) {
  const { origin, fetch, homeHref, links, modeSwitch, onBack } = props
  const [status, retry, turnedOff] = useCreateStatus(origin, fetch)
  const site = useSiteInAddress(props.session)
  const { session } = props
  const { phase } = status
  const blocked = !site && (phase === 'off' || phase === 'error') ? phase : null
  useLayoutEffect(() => {
    if (!session) return undefined
    session.blocked = blocked
    return () => {
      session.blocked = null
    }
  }, [session, blocked])
  if (status.phase === 'on' || site) {
    return <Editor {...props} status={status} onRetry={retry} onTurnedOff={turnedOff} />
  }
  return (
    <div className="flex min-h-dvh flex-col bg-bg font-sans text-base text-fg">
      <StudioBar>
        <StudioBrand homeHref={homeHref} />
        {modeSwitch}
        <div className="ms-auto">
          <BarLinks links={links} />
        </div>
      </StudioBar>
      <StudioCanvas>
        {status.phase === 'off' ? (
          <CreateOff onBack={onBack} />
        ) : status.phase === 'error' ? (
          <div role="alert" className="m-auto flex flex-col items-center gap-3 text-sm text-fg">
            {copy.serverFailed}
            <Button onClick={retry}>{copy.retry}</Button>
          </div>
        ) : (
          <Spinner size="lg" label={copy.loading} className="m-auto text-fg-subtle" />
        )}
      </StudioCanvas>
    </div>
  )
}

function Editor({
  origin,
  fetch,
  homeHref,
  links,
  modeSwitch,
  catalogsOffer,
  sponsor,
  status,
  onRetry,
  onTurnedOff,
  session,
}: CreateStudioProps & {
  status: CreateStatus
  onRetry: () => void
  onTurnedOff: () => void
}) {
  const maxBytes = status.phase === 'on' ? status.maxBytes : null
  const { project, change, undo, redo, kept, saved, forget } = useProject(session)
  const { icon, upload } = project
  const icons = useIconSource(project, { origin, fetch })
  const site = isSiteIcon(icon)
  const canvas = useCanvasView({ selected: ARTBOARD, centered: true })
  const [section, setSection] = useState<Section>(site ? 'edit' : 'source')
  const [pickedTab, setTab] = useState<'sets' | 'upload' | null>(null)
  const [scheme, setScheme] = useState<Scheme>('light')
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<UploadProblem | null>(null)
  const [original, setOriginal] = useState<{ upload: object; url: string } | null>(null)
  const [exporting, setExporting] = useState(false)
  const [choice, setChoice] = useState(defaultExport)
  const webp = useWebpSupport()
  const nameId = useId()
  const settle = useMemo(() => createSettle({ fetch }), [fetch])
  const lastSent = useRef(0)

  const catalogs = useCatalogList({ origin, fetch })
  const sets = librarySetsOf(catalogs)
  const lost = sets !== null && !sets.some(({ id }) => id === setOf(icon)?.id)
  const tab = pickedTab ?? (upload || sets?.length === 0 ? 'upload' : 'sets')

  const palette = icons.source?.meta.palette ?? null
  const rotate = rotationOf(project, palette)
  const source = useMemo(
    () =>
      icons.source && {
        ...icons.source,
        color: rotateSvg(icons.source.color, rotate),
        mono: rotateSvg(icons.source.mono, rotate),
      },
    [icons.source, rotate],
  )
  const files = useMemo(
    () => rotatingFetcher(rotate, upload ? uploadFetcher(upload, fetch) : fetch),
    [upload, fetch, rotate],
  )
  const picture = useDownload({ origin, fetch: files })
  const zip = useDownload({ origin, fetch: files })
  const look = useMemo(() => lookFor(project, palette), [project, palette])
  const preview = useMemo(() => previewOf(source, look), [source, look])
  const title = project.name.trim() || defaultProject.name
  const file = fileSlug(title)
  const domain = upload ? UPLOAD : (icon ?? UPLOAD)

  useEffect(() => () => void (original && URL.revokeObjectURL(original.url)), [original])
  useEffect(
    () => () => {
      lastSent.current = -1
    },
    [],
  )

  const send = useCallback(
    async (chosen: File) => {
      if (maxBytes === null) return
      const turn = ++lastSent.current
      setTab('upload')
      setSection('source')
      setSending(true)
      setProblem(null)
      try {
        const body = await prepareUpload(chosen, maxBytes)
        const made = await sendUpload(body, chosen.name, { origin, fetch })
        if (turn !== lastSent.current) return
        change((old) => withUpload(old, made))
        setOriginal({ upload: made, url: URL.createObjectURL(chosen) })
      } catch (error) {
        if (turn !== lastSent.current) return
        const kind = error instanceof UploadError ? error.problem : 'failed'
        if (kind === 'off') onTurnedOff()
        else setProblem(kind)
      }
      setSending(false)
    },
    [change, fetch, maxBytes, onTurnedOff, origin],
  )

  const stopSending = () => {
    lastSent.current++
    setSending(false)
  }

  useEffect(() => {
    stopSending()
    setProblem(null)
  }, [icon, upload])

  const steps = useRef({ undo, redo })
  steps.current = { undo, redo }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return
      if (document.querySelector('dialog[open]')) return
      const target = event.target as HTMLInputElement | null
      if (target?.tagName === 'INPUT' && target.type !== 'range' && target.type !== 'color') return
      const key = shortcutKey(event)
      const again = (key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey)
      if (!again && key !== 'z') return
      event.preventDefault()
      if (again) steps.current.redo?.()
      else steps.current.undo?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const previews: PreviewProps = {
    preview: source ? preview : noPreview,
    variant: look.variant,
    palette: look.palette,
    colors: look.colors,
    name: title,
  }
  const on = (value: Section, shown: string) => (section === value ? shown : 'hidden')

  return (
    <SettleContext.Provider value={settle}>
      <div
        className="relative isolate flex min-h-dvh flex-col bg-bg font-sans text-base text-fg lg:h-dvh lg:overflow-hidden"
        onDragOver={(event) => {
          if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
        }}
        onDrop={(event) => {
          const dropped = event.dataTransfer?.files[0]
          if (!dropped) return
          event.preventDefault()
          void send(dropped)
        }}
      >
        <StudioBar>
          <StudioBrand homeHref={homeHref} />
          {modeSwitch}
          <div className="order-last flex min-h-8 w-full min-w-0 items-center gap-2 rounded-field border border-border-control bg-bg px-3 focus-within:border-accent focus-within:ring-3 focus-within:ring-accent-subtle md:order-none md:mx-auto md:max-w-100 md:flex-1">
            <label htmlFor={nameId} className="text-xs text-fg-subtle">
              {copy.name}
            </label>
            <input
              id={nameId}
              value={project.name}
              maxLength={MAX_NAME}
              placeholder={defaultProject.name}
              autoComplete="off"
              onInput={(event) => {
                const name = event.currentTarget.value
                change((old) => ({ ...old, name }))
              }}
              className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none"
            />
          </div>
          <BarLinks links={links} />
        </StudioBar>
        <h1 className="sr-only">{copy.title}</h1>
        <div className="flex min-h-0 flex-1 flex-col max-lg:pb-19 lg:flex-row">
          <div className={cn('lg:contents', on('source', 'contents'))}>
            <SidePanel
              aria-label={copy.panel}
              className={cn('order-3 lg:order-none lg:h-auto', maxBytes !== null && 'h-128')}
            >
              {site && <SiteCard origin={origin} icon={icon} catalogs={catalogs} />}
              {maxBytes === null ? (
                <div
                  data-slot="sets-off"
                  className="flex flex-col items-start gap-2 px-3.5 py-3 text-xs text-fg-subtle"
                >
                  {status.phase === 'loading' ? (
                    <Spinner label={copy.loading} />
                  ) : status.phase === 'error' ? (
                    <>
                      <p role="alert">{copy.serverFailed}</p>
                      <Button size="xs" onClick={onRetry}>
                        {copy.retry}
                      </Button>
                    </>
                  ) : (
                    <>
                      <p>{copy.onlySites}</p>
                      <a
                        href={offCopy.docsHref}
                        className={cn('rounded-xs text-accent hover:text-accent-hover', focusRing)}
                      >
                        {copy.turnOn}
                      </a>
                    </>
                  )}
                </div>
              ) : (
                <>
                  <div className="shrink-0 px-3.5 pt-3 pb-2.5">
                    <ChoiceRow
                      aria-label={copy.panel}
                      options={[
                        { value: 'sets', label: copy.sets },
                        { value: 'upload', label: copy.upload },
                      ]}
                      value={tab}
                      onValueChange={setTab}
                    />
                  </div>
                  {tab === 'sets' ? (
                    <Library
                      origin={origin}
                      fetch={fetch}
                      catalogs={catalogs}
                      icon={icon}
                      offer={catalogsOffer}
                      onPick={(picked) => {
                        stopSending()
                        change((old) => pickIcon(old, picked))
                      }}
                    />
                  ) : (
                    <UploadPanel
                      upload={upload}
                      saved={saved}
                      original={original?.upload === upload ? original?.url : undefined}
                      busy={sending}
                      error={
                        problem && problem !== 'off'
                          ? uploadProblems[problem](sizeText(maxBytes))
                          : undefined
                      }
                      kept={kept}
                      onFile={(chosen) => void send(chosen)}
                      onReuse={(last) => change((old) => withUpload(old, last))}
                      onRemove={() => {
                        setProblem(null)
                        forget()
                      }}
                    />
                  )}
                </>
              )}
              {sponsor && (
                <div data-slot="panel-footer" className="mt-auto shrink-0">
                  {sponsor}
                </div>
              )}
            </SidePanel>
          </div>
          <StudioCanvas>
            <CreateCanvas
              canvas={canvas}
              preview={preview}
              variant={look.variant}
              scheme={scheme}
              name={title}
              loading={icons.loading}
              problem={
                sets?.length === 0 && !upload && !site ? (
                  <span className="text-fg-subtle">{copy.empty}</span>
                ) : icons.failed && lost && !site ? (
                  <span className="text-fg-subtle">{copy.noIcon}</span>
                ) : icons.failed ? (
                  <>
                    <span role="alert">{copy.iconFailed}</span>
                    <Button size="xs" onClick={icons.retry}>
                      {copy.retry}
                    </Button>
                  </>
                ) : undefined
              }
              onUndo={undo}
              onRedo={redo}
              strip={<PreviewStrip {...previews} />}
            >
              <PreviewBoard stacked {...previews} />
            </CreateCanvas>
            <FloatingExport disabled={!source} onClick={() => setExporting(true)} />
          </StudioCanvas>
          <div className="order-1 border-t border-border bg-bg-subtle px-3.5 pt-3 lg:hidden">
            <ChoiceRow
              aria-label={copy.tabs}
              options={[
                { value: 'source', label: copy.source },
                { value: 'edit', label: copy.edit },
                { value: 'export', label: copy.export },
              ]}
              value={section}
              onValueChange={setSection}
            />
            {picture.failed && !exporting && section !== 'export' && (
              <p role="alert" className="pt-2 text-2xs text-danger">
                {copy.downloadFailed}
              </p>
            )}
          </div>
          <div className={cn('lg:contents', section === 'source' ? 'hidden' : 'contents')}>
            <Inspector className="order-2 lg:order-none">
              <div className={cn('lg:contents', on('edit', 'contents'))}>
                <CreateEdit
                  project={project}
                  placed={placed(project, palette)}
                  fixed={fixedCutout(project, palette)}
                  covered={
                    project.plate &&
                    project.style === 'color' &&
                    palette?.fill === 'bleed' &&
                    rotate % 90 === 0 &&
                    placed(project, palette).size === MAX_SIZE
                  }
                  hole={hasHole(project, palette)}
                  scheme={scheme}
                  onScheme={setScheme}
                  onChange={change}
                />
              </div>
              <div className={cn('lg:contents', on('export', 'contents'))}>
                <IconSetSection
                  preview={preview}
                  domain={domain}
                  variant={look.variant}
                  palette={look.palette}
                  colors={look.colors}
                  ready={source !== null}
                  traced={upload?.traced ?? source?.meta.vector === 'traced'}
                  busy={zip.busy}
                  error={zip.failed ? copy.downloadFailed : undefined}
                  title={title}
                  file={file}
                  initialSet={session?.set}
                  onSetChange={(set) => {
                    if (session) session.set = set
                    canvas.bring(boardOf(set))
                  }}
                  lostHint={copy.lost}
                  onDownload={(input) =>
                    void zip.downloadZip(setRoot(file, input.set), () =>
                      buildIconSet(
                        { ...input, file, own: upload !== null },
                        { origin, fetch: files, now: new Date() },
                      ),
                    )
                  }
                />
                <InspectorSection title={copy.picture}>
                  <Button
                    size="sm"
                    className="w-full"
                    disabled={!source}
                    onClick={() => setExporting(true)}
                  >
                    <DownloadIcon aria-hidden="true" />
                    {inspectorCopy.exportFiles}
                  </Button>
                  {picture.failed && !exporting && (
                    <p role="alert" className="text-2xs text-danger">
                      {copy.downloadFailed}
                    </p>
                  )}
                </InspectorSection>
              </div>
            </Inspector>
          </div>
        </div>
        {exporting && (
          <ExportDialog
            file={file}
            variant={look.variant}
            preview={preview}
            choice={choice}
            onChoice={setChoice}
            webp={webp}
            ready={source !== null}
            busy={picture.busy}
            failed={picture.failed}
            onDownload={({ formats, sizes }) =>
              void picture.download(
                {
                  domain,
                  variant: look.variant,
                  palette: look.palette,
                  colors: look.colors,
                  file,
                },
                formats,
                sizes,
              )
            }
            onClose={() => setExporting(false)}
          />
        )}
      </div>
    </SettleContext.Provider>
  )
}
