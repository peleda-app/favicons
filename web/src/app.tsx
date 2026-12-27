import { ShieldCheckIcon, ZapIcon } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'

import { CatalogLayersLive } from './blocks/catalog-layers-live.tsx'
import { type IconImage, IconSetSection } from './blocks/icon-set.tsx'
import {
  ChoiceRow,
  ContrastLine,
  DetailsPart,
  DownloadActions,
  ExportPanel,
  Inspector,
  InspectorDetails,
  InspectorHint,
  InspectorSection,
  PaletteList,
  ResponseDetails,
  Row,
} from './blocks/inspector.tsx'
import {
  LayerGroup,
  LayerList,
  LayerRow,
  PanelHeading,
  PanelScroll,
  PanelSection,
  SidePanel,
} from './blocks/layers-panel.tsx'
import { PanZoomSurface, ZoomControls } from './blocks/pan-zoom.tsx'
import { SponsorLink } from './blocks/sponsor-link.tsx'
import { type BarLink, BarLinks, QueryField, StudioBar, StudioBrand } from './blocks/studio-bar.tsx'
import { CanvasHeading, IconPreview, StudioCanvas } from './blocks/studio-canvas.tsx'
import { StudioIcon } from './blocks/studio-icon.tsx'
import { TileNote } from './blocks/tile-note.tsx'
import {
  SchemeSwap,
  TileActions,
  type TileSurface,
  DetailCard,
  VariantBoard,
  VariantGroup,
  VariantTile,
} from './blocks/variant-grid.tsx'
import { MarqueeArt, MarqueeRow, WelcomeDialog } from './blocks/welcome-dialog.tsx'
import { createCopy, type Mode, modes } from './content/create.ts'
import { iconSetCopy } from './content/icon-set.ts'
import { layerGroups, marqueeDomains } from './content/layers.ts'
import {
  barLinks,
  canvasCopy,
  canvasHeading,
  inspectorCopy,
  layersCopy,
  queryCopy,
  shapeLabels,
  sponsorCopy,
  sponsorLink,
  styleLabels,
  themeLabels,
  welcomeCopy,
  welcomeSlides,
} from './content/studio.ts'
import { CreateStudio } from './create.tsx'
import { useAgentApi } from './data/agent-api.ts'
import { useCanvasView } from './data/canvas-view.ts'
import { useCatalogList } from './data/catalogs.ts'
import { openInEditor } from './data/create.ts'
import { useDownload, useWebpSupport } from './data/download.ts'
import { buildIconSet } from './data/icon-set.ts'
import { useMarquee } from './data/marquee.ts'
import { type StudioSession, useMode } from './data/mode.ts'
import { useOnboarding } from './data/onboarding.ts'
import { type Fetcher, useProbe } from './data/probe.ts'
import { useProbeQuery } from './data/query.ts'
import { createSettle, SettleContext } from './data/settled-icons.tsx'
import { useSvgTexts } from './data/svg-texts.ts'
import { useZoomEggs } from './data/zoom-eggs.ts'
import { DEFAULT_RASTER_SIZE, RASTER_SIZES, type RasterSize } from './lib/bundle.ts'
import { MAX_SCALE, MIN_SCALE } from './lib/canvas-view.ts'
import { contrastRatio, wcagLevel } from './lib/contrast.ts'
import { projectFromSite } from './lib/create.ts'
import { displayName, normalizeTarget, parseDomain } from './lib/domain.ts'
import {
  type CssMode,
  cssModes,
  hostedUrl,
  ownPlateMove,
  resolveSource,
  type SnippetSource,
  snippetFiles,
  snippetHint,
  snippetSources,
  snippetSvgUrls,
  type SnippetTarget,
  snippetTargets,
  sourcesFor,
} from './lib/export-snippets.ts'
import { formatMs, responseRows } from './lib/icon-meta.ts'
import { setRoot } from './lib/icon-set.ts'
import { iconStyles, iconUrl, listPlate, plateThemes, targetOf } from './lib/icon-url.ts'
import {
  canonicalVariant,
  type Ground,
  previewUrl,
  selectionPatch,
  tileKey,
  tileSurface,
  variantGroups,
} from './lib/studio-grid.ts'
import {
  apiVariant,
  hasRaster,
  isComposed,
  type StudioVariant,
  studioShapes,
  tintOf,
  tintOn,
} from './lib/studio.ts'
import { cn, SegmentedControl, SegmentedControlItem } from './ui/kit.tsx'

const groups = variantGroups()

function themeColumn(theme: StudioVariant['theme'], shape: StudioVariant['shape']): string {
  return shape === 'none' ? canvasCopy.anyTheme : themeLabels[theme]
}

function tileTitle(tile: StudioVariant): string {
  return tile.shape === 'none'
    ? styleLabels[tile.style]
    : `${styleLabels[tile.style]} · ${themeLabels[tile.theme]}`
}

function tileLabel(tile: StudioVariant): string {
  return `${styleLabels[tile.style]} · ${shapeLabels[tile.shape]} · ${themeColumn(tile.theme, tile.shape)}`
}

function validateTarget(value: string): string | null {
  const trimmed = value.trim()
  if ('catalog' in targetOf(trimmed)) return null
  return parseDomain(trimmed).ok ? null : queryCopy.invalid
}

function nameOf(target: string): string {
  const t = targetOf(target)
  return 'catalog' in t ? t.slug : displayName(t.domain)
}

export interface StudioProps {
  origin: string
  fetch?: Fetcher
  homeHref?: string
  links?: readonly BarLink[]
  marquee?: readonly string[]
  footer?: ReactNode
  inspectorFooter?: ReactNode
  catalogsOffer?: ReactNode
}

const defaultLinks = barLinks('favicons-self-hosted')

const defaultFooter = (
  <SponsorLink
    href={sponsorLink('favicons-self-hosted')}
    fact={sponsorCopy.fact}
    action={sponsorCopy.action}
  />
)

function ModeSwitch({
  mode,
  onChange,
  session,
}: {
  mode: Mode
  onChange: (mode: Mode) => void
  session: StudioSession
}) {
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (session.switched && document.activeElement === document.body)
      bar.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
  }, [session])
  return (
    <div ref={bar} className="flex shrink-0">
      <SegmentedControl
        data-slot="mode-switch"
        aria-label={createCopy.mode}
        value={mode}
        onValueChange={(next) => onChange(next === 'create' ? 'create' : 'sites')}
        className="flex shrink-0"
      >
        {modes.map(({ value, label }) => (
          <SegmentedControlItem key={value} value={value}>
            {label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  )
}

export function Studio(props: StudioProps) {
  const [mode, setMode, session] = useMode()
  useAgentApi({ origin: props.origin, fetch: props.fetch, session })
  const modeSwitch = <ModeSwitch mode={mode} onChange={setMode} session={session} />
  if (mode === 'sites') {
    return (
      <SiteStudio
        {...props}
        modeSwitch={modeSwitch}
        session={session}
        onEdit={() => {
          setMode('create')
          window.scrollTo(0, 0)
        }}
      />
    )
  }
  const { origin, fetch, homeHref, links = defaultLinks, catalogsOffer } = props
  return (
    <CreateStudio
      origin={origin}
      fetch={fetch}
      homeHref={homeHref}
      links={links}
      catalogsOffer={catalogsOffer}
      modeSwitch={modeSwitch}
      session={session}
      onBack={() => setMode('sites')}
    />
  )
}

const plainTargets: ReadonlySet<SnippetTarget> = new Set(['markdown', 'js', 'curl'])

function SiteStudio({
  origin,
  fetch,
  homeHref,
  links = defaultLinks,
  marquee = marqueeDomains,
  footer = defaultFooter,
  inspectorFooter,
  catalogsOffer,
  modeSwitch,
  session,
  onEdit,
}: StudioProps & { modeSwitch: ReactNode; session: StudioSession; onEdit: () => void }) {
  const host = new URL(origin).host
  const [query, update] = useProbeQuery({ session })
  const variant = canonicalVariant({ style: query.style, shape: query.shape, theme: query.theme })
  const probe = useProbe({ origin, domain: query.domain, variant: apiVariant(variant), fetch })
  const catalogs = useCatalogList({ origin, fetch })
  const offer = catalogs.status === 'ready' && catalogs.data.length === 0 && catalogsOffer
  const settle = useMemo(() => createSettle({ fetch }), [fetch])
  const [target, setTarget] = useState<SnippetTarget>('html')
  const [wantedSource, setSource] = useState<SnippetSource>('hosted')
  const [cssMode, setCssMode] = useState<CssMode>('icon')
  const [rasterSize, setRasterSize] = useState<RasterSize>(DEFAULT_RASTER_SIZE)
  const webp = useWebpSupport()
  const downloader = useDownload({ origin, fetch })
  const setDownloader = useDownload({ origin, fetch })
  const onboarding = useOnboarding(welcomeSlides.length)
  const rows = useMarquee({
    domains: marquee,
    enabled: onboarding.step === 0,
  })

  const ready = probe.phase === 'ready' ? probe : null
  const palette = ready?.color.meta.palette ?? null
  const shown = ready?.variant ?? ready?.color ?? null
  const busy = probe.phase === 'loading' || probe.phase === 'queued'
  const settled = probe.phase === 'error' || ready?.domain === query.domain
  const selectedKey = tileKey(variant)
  const eggs = useZoomEggs()
  const canvas = useCanvasView({ selected: selectedKey })

  const preview = (tile: StudioVariant, ground: Ground): IconImage => {
    if (!settled) return {}
    const tint = tintOf(palette, tile)
    return {
      src: previewUrl(origin, query.domain, tile, ground),
      ink: tint ? (tintOn(tint, ground) ?? 'currentColor') : undefined,
    }
  }
  const previewIcon = (tile: StudioVariant, ground: Ground) => (
    <StudioIcon {...preview(tile, ground)} busy={!settled} loadingLabel={inspectorCopy.loading} />
  )

  const name = nameOf(query.domain)
  const tilePreview = (tile: StudioVariant) => {
    const surface = tileSurface(tile)
    if (surface !== 'checker') return previewIcon(tile, surface)
    return <SchemeSwap light={previewIcon(tile, 'light')} dark={previewIcon(tile, 'dark')} />
  }
  const tileCaption = (tile: StudioVariant) => {
    const surface = tileSurface(tile)
    if (surface === 'checker') return undefined
    return <span style={{ color: palette?.[surface].text }}>{name}</span>
  }

  const currentTheme = variant.theme === 'dark' ? 'dark' : 'light'
  const scheme = palette?.[currentTheme]
  const textRatio = scheme?.text && scheme.plate ? contrastRatio(scheme.text, scheme.plate) : null
  const monoRatio =
    scheme?.mono && scheme.monoPlate ? contrastRatio(scheme.mono, scheme.monoPlate) : null
  const meta = shown?.meta
  const serverTime = meta?.serverMs === undefined ? undefined : formatMs(meta.serverMs)
  const roundTrip = shown ? formatMs(shown.ms) : undefined
  const paletteDetails = (
    <>
      <PaletteList
        copyLabel={inspectorCopy.copy}
        copiedLabel={inspectorCopy.copied}
        entries={[
          { color: palette?.light.plate, label: 'light plate' },
          { color: palette?.dark.plate, label: 'dark plate' },
          { color: palette?.accent, label: 'accent' },
          { color: palette?.light.text, label: 'light text' },
          { color: palette?.dark.text, label: 'dark text' },
        ]}
      />
      <div className="flex flex-col gap-1.5 not-empty:border-t not-empty:border-border not-empty:pt-2">
        {textRatio !== null && (
          <ContrastLine
            label={inspectorCopy.textOnPlate}
            ratio={textRatio}
            level={wcagLevel(textRatio)}
          />
        )}
        {monoRatio !== null && (
          <ContrastLine
            label={inspectorCopy.monoOnPlate}
            ratio={monoRatio}
            level={wcagLevel(monoRatio)}
          />
        )}
      </div>
    </>
  )
  const responseDetails = (
    <ResponseDetails
      status={shown?.status}
      busy={busy}
      busyLabel={probe.phase === 'queued' ? inspectorCopy.queued : inspectorCopy.loading}
      rows={[
        serverTime
          ? { label: 'server', value: serverTime }
          : { label: 'round trip', value: roundTrip },
        ...responseRows(meta, palette),
      ]}
    />
  )
  const snippetRequest = {
    origin,
    domain: query.domain,
    variant,
    palette,
    target,
    source: resolveSource(target, wantedSource),
    cssMode,
  }
  const svgTexts = useSvgTexts(snippetSvgUrls(snippetRequest), fetch)
  const snippet = snippetFiles({ ...snippetRequest, svg: (url) => svgTexts.get(url) })
  const allowedSources = sourcesFor(target)
  const hint = snippetHint(target, snippetRequest.source, cssMode, variant)
  const plateMove = ownPlateMove(snippetRequest)
  const rasters = webp ? (['png', 'webp'] as const) : (['png'] as const)
  const slide = onboarding.step === null ? undefined : welcomeSlides[onboarding.step]
  const bareShape = variant.shape === 'none'
  const canRaster = hasRaster(variant)
  const rasterHint = !canRaster
    ? inspectorCopy.rasterAutoHint
    : bareShape && variant.style === 'mono'
      ? inspectorCopy.rasterMonoHint
      : undefined

  return (
    <SettleContext.Provider value={settle}>
      <div className="relative isolate flex min-h-dvh flex-col bg-bg font-sans text-base text-fg lg:h-dvh lg:overflow-hidden">
        <StudioBar>
          <StudioBrand homeHref={homeHref} />
          {modeSwitch}
          <QueryField
            prefix={`GET ${origin}/${variant.style}/`}
            value={query.domain}
            label={queryCopy.label}
            fetchLabel={queryCopy.fetch}
            busy={busy}
            validate={validateTarget}
            onSubmitValue={(value) => update({ domain: normalizeTarget(value) })}
          />
          <BarLinks links={links} />
        </StudioBar>
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <SidePanel
            aria-label={layersCopy.panel}
            className="order-3 h-112 border-t lg:order-none lg:h-auto lg:border-t-0"
          >
            <PanelSection className={offer ? 'flex-1' : 'shrink-0 basis-1/3'}>
              <PanelHeading>{layersCopy.layers}</PanelHeading>
              <LayerList className="min-h-0 flex-1 overflow-y-auto pb-2">
                {layerGroups.map((group) => (
                  <LayerGroup key={group.id} title={group.name}>
                    {group.domains.map((domain) => (
                      <LayerRow
                        key={domain}
                        name={domain}
                        iconSrc={iconUrl(origin, { domain }, listPlate)}
                        selected={domain === query.domain}
                        onClick={() => update({ domain })}
                      />
                    ))}
                  </LayerGroup>
                ))}
              </LayerList>
            </PanelSection>
            {offer ? (
              <>
                {offer}
                <div data-slot="panel-footer" className="shrink-0">
                  {footer}
                </div>
              </>
            ) : (
              <PanelSection className="flex-1">
                <PanelHeading>{layersCopy.catalogs}</PanelHeading>
                <PanelScroll footer={footer}>
                  <LayerList className="shrink-0 grow pb-2">
                    <CatalogLayersLive
                      list={catalogs}
                      origin={origin}
                      fetch={fetch}
                      selected={query.domain}
                      onSelect={(path) => update({ domain: path })}
                      copy={{
                        catalogs: layersCopy.catalogs,
                        filter: layersCopy.filter,
                        empty: layersCopy.catalogsEmpty,
                        failed: layersCopy.catalogsFailed,
                        loading: inspectorCopy.loading,
                      }}
                    />
                  </LayerList>
                </PanelScroll>
              </PanelSection>
            )}
          </SidePanel>
          <StudioCanvas>
            <CanvasHeading lead={canvasHeading.lead} text={canvasHeading.text} />
            <IconPreview
              className="lg:hidden"
              title={tileLabel(variant)}
              surface={tileSurface(variant)}
              caption={tileCaption(variant)}
            >
              {tilePreview(variant)}
            </IconPreview>
            <PanZoomSurface
              ref={canvas.surfaceRef}
              contentRef={canvas.contentRef}
              view={canvas.view}
              ready={canvas.ready}
              onViewChange={canvas.setView}
              dampPan={canvas.dampPan}
              onSettle={canvas.settle}
              onFocusCapture={canvas.onFocusCapture}
              className="hidden lg:block"
            >
              <VariantBoard role="group" aria-label={`${canvasCopy.board}: ${name}`}>
                {groups.map((group) => (
                  <VariantGroup
                    key={group.shape}
                    title={shapeLabels[group.shape]}
                    columns={group.themes.length}
                  >
                    {group.rows.flatMap((row) =>
                      row.tiles.map((tile) => {
                        const key = tileKey(tile)
                        return (
                          <VariantTile
                            key={key}
                            data-tile={key}
                            aria-label={tileLabel(tile)}
                            title={tileTitle(tile)}
                            surface={tileSurface(tile)}
                            caption={tileCaption(tile)}
                            note={
                              eggs[key] && (
                                <TileNote
                                  egg={eggs[key]}
                                  surface={tileSurface(tile)}
                                  scale={canvas.view.scale}
                                />
                              )
                            }
                            selected={key === selectedKey}
                            onClick={() => update(selectionPatch(tile))}
                            actions={
                              <TileActions
                                svgLabel={`${canvasCopy.downloadSvg}: ${tileLabel(tile)}`}
                                pngLabel={`${canvasCopy.downloadPng} (${rasterSize} px): ${tileLabel(tile)}`}
                                webpLabel={`${canvasCopy.downloadWebp} (${rasterSize} px): ${tileLabel(tile)}`}
                                raster={hasRaster(tile)}
                                webp={webp}
                                busy={downloader.busy}
                                onDownload={(format) =>
                                  void downloader.download(
                                    { domain: query.domain, variant: tile, palette },
                                    format,
                                    rasterSize,
                                  )
                                }
                              />
                            }
                          >
                            {tilePreview(tile)}
                          </VariantTile>
                        )
                      }),
                    )}
                  </VariantGroup>
                ))}
                <VariantGroup data-slot="details-group" title={inspectorCopy.details} columns={1}>
                  <DetailCard title={inspectorCopy.palette} data-tile="details-palette">
                    {paletteDetails}
                  </DetailCard>
                  <DetailCard title={inspectorCopy.response} data-tile="details-response">
                    {responseDetails}
                  </DetailCard>
                </VariantGroup>
              </VariantBoard>
            </PanZoomSurface>
            <ZoomControls
              className="hidden lg:flex"
              scale={canvas.view.scale}
              onZoomIn={canvas.zoomIn}
              onZoomOut={canvas.zoomOut}
              onFit={canvas.fit}
              zoomInLabel={canvasCopy.zoomIn}
              zoomOutLabel={canvasCopy.zoomOut}
              fitLabel={canvasCopy.fit}
              canZoomIn={canvas.view.scale < MAX_SCALE}
              canZoomOut={canvas.view.scale > MIN_SCALE}
            />
          </StudioCanvas>
          <Inspector
            aria-label={layersCopy.inspector}
            className={cn(
              'order-2 border-t lg:order-none lg:border-t-0',
              inspectorFooter ? 'lg:scroll-pb-42' : null,
            )}
          >
            <InspectorSection title={inspectorCopy.look}>
              <ChoiceRow
                aria-label={inspectorCopy.shape}
                options={studioShapes.map((value) => ({ value, label: shapeLabels[value] }))}
                value={variant.shape}
                onValueChange={(shape) => update({ shape })}
                columns={2}
                className="*:first:col-span-2"
              />
              <Row label={inspectorCopy.style}>
                <ChoiceRow
                  aria-label={inspectorCopy.style}
                  options={iconStyles.map((value) => ({ value, label: styleLabels[value] }))}
                  value={variant.style}
                  onValueChange={(style) => update({ style })}
                />
              </Row>
              <Row label={inspectorCopy.theme}>
                <ChoiceRow
                  aria-label={inspectorCopy.theme}
                  options={plateThemes.map((value) => ({ value, label: themeLabels[value] }))}
                  value={query.theme}
                  disabled={bareShape}
                  onValueChange={(theme) => update({ theme })}
                />
              </Row>
              {bareShape && <InspectorHint>{inspectorCopy.themeBare}</InspectorHint>}
              {probe.phase === 'queued' && (
                <InspectorHint role="status">{inspectorCopy.queued}</InspectorHint>
              )}
              {probe.phase === 'error' && (
                <p role="alert" className="text-xs text-danger">
                  {inspectorCopy.failed}
                </p>
              )}
            </InspectorSection>
            <IconSetSection
              preview={preview}
              domain={query.domain}
              variant={variant}
              palette={palette}
              colors={null}
              ready={ready?.domain === query.domain}
              traced={ready?.color.meta.vector === 'traced'}
              busy={setDownloader.busy}
              error={setDownloader.failed ? iconSetCopy.failed : undefined}
              initialSet={session.set}
              onSetChange={(set) => (session.set = set)}
              initialName={session.named}
              onNameChange={(named) => (session.named = named)}
              onEdit={(name) => {
                openInEditor(
                  session,
                  projectFromSite({ target: query.domain, variant, palette, name }),
                )
                onEdit()
              }}
              onDownload={(input) =>
                void setDownloader.downloadZip(setRoot(input.domain, input.set), () =>
                  buildIconSet(input, { origin, fetch, now: new Date() }),
                )
              }
            />
            <InspectorSection title={inspectorCopy.export}>
              <ExportPanel
                link={hostedUrl(snippetRequest)}
                linkLabel={inspectorCopy.copyLink}
                linkNote={
                  isComposed(variant)
                    ? plainTargets.has(target)
                      ? inspectorCopy.linkPlain
                      : inspectorCopy.linkPlainColored
                    : undefined
                }
                targets={snippetTargets}
                target={target}
                onTargetChange={setTarget}
                sources={snippetSources.filter(({ id }) => allowedSources.includes(id))}
                source={snippetRequest.source}
                onSourceChange={setSource}
                modes={target === 'css' ? cssModes : undefined}
                mode={cssMode}
                onModeChange={setCssMode}
                hint={
                  bareShape && plateMove && hint !== 'markdownPlain'
                    ? inspectorCopy.ownPlateHint(plateMove)
                    : hint === 'client'
                      ? inspectorCopy.clientHint
                      : hint === 'mask'
                        ? inspectorCopy.maskHint
                        : hint === 'markdownPlain'
                          ? inspectorCopy.markdownPlainHint
                          : hint
                            ? inspectorCopy.sourceHints[hint](host)
                            : undefined
                }
                files={snippet.kind === 'files' ? snippet.files : null}
                pendingLabel={inspectorCopy.embedding}
                error={
                  snippet.kind === 'pending' && svgTexts.failed ? inspectorCopy.failed : undefined
                }
                copyLabel={inspectorCopy.copy}
                copiedLabel={inspectorCopy.copied}
                targetLabel={inspectorCopy.target}
                sourceLabel={inspectorCopy.source}
                modeLabel={inspectorCopy.cssMode}
              />
            </InspectorSection>
            <InspectorSection title={inspectorCopy.downloads}>
              <DownloadActions
                svgLabel={inspectorCopy.download}
                pngLabel={inspectorCopy.downloadPng}
                webpLabel={inspectorCopy.downloadWebp}
                sizeLabel={inspectorCopy.rasterSize}
                sizes={RASTER_SIZES}
                size={rasterSize}
                onSizeChange={(next) => {
                  const match = RASTER_SIZES.find((s) => s === next)
                  if (match) setRasterSize(match)
                }}
                rasterDisabled={!canRaster}
                rasterHint={rasterHint}
                zipLabel={inspectorCopy.downloadAll}
                zipHint={inspectorCopy.downloadAllHint}
                webp={webp}
                busy={downloader.busy}
                error={downloader.failed ? inspectorCopy.failed : undefined}
                onDownload={(format) =>
                  void downloader.download(
                    { domain: query.domain, variant, palette },
                    format,
                    rasterSize,
                  )
                }
                onDownloadAll={() =>
                  void downloader.downloadAll({ domain: query.domain, palette }, rasters)
                }
              />
            </InspectorSection>
            <InspectorDetails
              title={inspectorCopy.details}
              status={[shown?.status, serverTime ? `server ${serverTime}` : roundTrip]
                .filter(Boolean)
                .join(' · ')}
              onShow={() => canvas.show('[data-slot="details-group"]')}
              className={inspectorFooter ? 'border-b-0' : undefined}
            >
              <DetailsPart title={inspectorCopy.palette}>{paletteDetails}</DetailsPart>
              <DetailsPart title={inspectorCopy.response}>{responseDetails}</DetailsPart>
            </InspectorDetails>
            {inspectorFooter}
          </Inspector>
        </div>
        {slide && onboarding.step !== null && (
          <WelcomeDialog
            open
            step={onboarding.step}
            steps={welcomeSlides.length}
            kicker={slide.kicker}
            title={slide.title}
            text={slide.text}
            stats={slide.stats}
            cta={slide.cta}
            skipLabel={welcomeCopy.skip}
            stepLabel={welcomeCopy.step}
            onNext={onboarding.next}
            onSkip={onboarding.skip}
            art={
              onboarding.step === 0 ? (
                <MarqueeArt>
                  {rows.map((row, i) => (
                    <MarqueeRow
                      key={i}
                      direction={i % 2 === 0 ? 'start' : 'end'}
                      duration={38 + i * 7}
                      icons={row.map((domain) => ({
                        key: domain,
                        src: iconUrl(
                          origin,
                          { domain },
                          { style: 'color', shape: 'superellipse', theme: 'dark' },
                        ),
                      }))}
                    />
                  ))}
                </MarqueeArt>
              ) : (
                <span className="inline-flex size-22 items-center justify-center rounded-3xl bg-bg-soft text-accent shadow-overlay [&_svg]:size-10">
                  {onboarding.step === 1 ? (
                    <ShieldCheckIcon aria-hidden="true" />
                  ) : (
                    <ZapIcon aria-hidden="true" />
                  )}
                </span>
              )
            }
          />
        )}
      </div>
    </SettleContext.Provider>
  )
}
