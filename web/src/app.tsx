import { PencilIcon, ShieldCheckIcon, ZapIcon } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'

import { BoardCanvas } from './blocks/board-canvas.tsx'
import { CatalogLayersLive } from './blocks/catalog-layers-live.tsx'
import { defaultExport, type ExportTab, Thumb } from './blocks/export-dialog.tsx'
import {
  type IconImage,
  noPreview,
  PreviewBoard,
  type PreviewProps,
  PreviewStrip,
} from './blocks/icon-previews.tsx'
import { SetButtons, useIconSet } from './blocks/icon-set.tsx'
import {
  ChoiceRow,
  ContrastLine,
  DetailsPart,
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
import { type BarNotice, SelectionBar } from './blocks/selection-bar.tsx'
import { defaultCode, SiteExport } from './blocks/site-export.tsx'
import { SponsorLink } from './blocks/sponsor-link.tsx'
import { type BarLink, BarLinks, QueryField, StudioBar, StudioBrand } from './blocks/studio-bar.tsx'
import { CanvasHeading, IconPreview, StudioCanvas } from './blocks/studio-canvas.tsx'
import { StudioIcon } from './blocks/studio-icon.tsx'
import { TileNote } from './blocks/tile-note.tsx'
import {
  SchemeSwap,
  TileExport,
  type TileSurface,
  DetailCard,
  VariantBoard,
  VariantGroup,
  VariantTile,
} from './blocks/variant-grid.tsx'
import { MarqueeArt, MarqueeRow, WelcomeDialog } from './blocks/welcome-dialog.tsx'
import { createCopy, type Mode, modes } from './content/create.ts'
import { iconSetCopy, setCopy } from './content/icon-set.ts'
import { layerGroups, marqueeDomains } from './content/layers.ts'
import {
  barLinks,
  canvasCopy,
  canvasHeading,
  exportCopy,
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
import { nameFor, type StudioSession, useMode } from './data/mode.ts'
import { useOnboarding } from './data/onboarding.ts'
import { type Fetcher, useProbe } from './data/probe.ts'
import { useProbeQuery } from './data/query.ts'
import { createSettle, SettleContext } from './data/settled-icons.tsx'
import { useZoomEggs } from './data/zoom-eggs.ts'
import { contrastRatio, wcagLevel } from './lib/contrast.ts'
import { projectFromSite } from './lib/create.ts'
import { displayName, normalizeTarget, parseDomain } from './lib/domain.ts'
import { hostedUrl } from './lib/export-snippets.ts'
import { formatMs, responseRows } from './lib/icon-meta.ts'
import { type IconSet, setRoot } from './lib/icon-set.ts'
import { iconStyles, iconUrl, listPlate, plateThemes, targetOf } from './lib/icon-url.ts'
import {
  canonicalVariant,
  gridVariants,
  type Ground,
  previewUrl,
  selectionPatch,
  tileKey,
  tileSurface,
  variantGroups,
} from './lib/studio-grid.ts'
import {
  apiVariant,
  isComposed,
  type StudioVariant,
  studioShapes,
  tintOf,
  tintOn,
} from './lib/studio.ts'
import { Button, cn, SegmentedControl, SegmentedControlItem } from './ui/kit.tsx'

const groups = variantGroups()
const exportTiles = gridVariants()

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
  sponsor?: ReactNode
  footer?: ReactNode
  panelEnd?: ReactNode
  boardEnd?: ReactNode
  catalogsOffer?: ReactNode
}

const defaultLinks = barLinks('favicons-self-hosted')

const defaultSponsor = (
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
  const {
    origin,
    fetch,
    homeHref,
    links = defaultLinks,
    catalogsOffer,
    sponsor = defaultSponsor,
  } = props
  return (
    <CreateStudio
      origin={origin}
      fetch={fetch}
      homeHref={homeHref}
      links={links}
      catalogsOffer={catalogsOffer}
      sponsor={sponsor}
      modeSwitch={modeSwitch}
      session={session}
      onBack={() => setMode('sites')}
    />
  )
}

const BAR_INSET = 56

function SiteStudio({
  origin,
  fetch,
  homeHref,
  links = defaultLinks,
  marquee = marqueeDomains,
  sponsor = defaultSponsor,
  footer = sponsor,
  panelEnd,
  boardEnd,
  catalogsOffer,
  modeSwitch,
  session,
  onEdit,
}: StudioProps & { modeSwitch: ReactNode; session: StudioSession; onEdit: () => void }) {
  const [query, update] = useProbeQuery({ session })
  const variant = canonicalVariant({ style: query.style, shape: query.shape, theme: query.theme })
  const probe = useProbe({ origin, domain: query.domain, variant: apiVariant(variant), fetch })
  const catalogs = useCatalogList({ origin, fetch })
  const offer = catalogs.status === 'ready' && catalogs.data.length === 0 && catalogsOffer
  const settle = useMemo(() => createSettle({ fetch }), [fetch])
  const [codeChoice, setCodeChoice] = useState(defaultCode)
  const [named, setNamed] = useState(session.named)
  const [exporting, setExporting] = useState<{
    readonly variant: StudioVariant
    readonly tab: ExportTab
  } | null>(null)
  const [choice, setChoice] = useState(defaultExport)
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
  const current = ready?.domain === query.domain
  const shown = ready?.variant ?? ready?.color ?? null
  const busy = probe.phase === 'loading' || probe.phase === 'queued'
  const settled = probe.phase === 'error' || ready?.domain === query.domain
  const selectedKey = tileKey(variant)
  const eggs = useZoomEggs()
  const canvas = useCanvasView({ selected: selectedKey, inset: BAR_INSET })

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

  const previews: PreviewProps = {
    preview: current ? preview : noPreview,
    variant,
    palette,
    colors: null,
    name: nameFor(named, query.domain),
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
  const iconSet = useIconSet({
    preview,
    domain: query.domain,
    variant,
    palette,
    colors: null,
    ready: current,
    traced: ready?.color.meta.vector === 'traced',
    busy: setDownloader.busy,
    error: setDownloader.failed ? iconSetCopy.failed : undefined,
    initialName: session.named,
    onNameChange: (named) => setNamed((session.named = named)),
    onDownload: (input) =>
      void setDownloader.downloadZip(setRoot(input.domain, input.set), () =>
        buildIconSet(input, { origin, fetch, now: new Date() }),
      ),
  })
  const openSet = (set: IconSet) => {
    session.set = set
    iconSet.open(set)
  }
  const edit = () => {
    openInEditor(
      session,
      projectFromSite({ target: query.domain, variant, palette, name: iconSet.name }),
    )
    onEdit()
  }
  const noticeOf = (): BarNotice | undefined => {
    if (probe.phase === 'error') return { text: inspectorCopy.failed, error: true }
    if (downloader.failed && !exporting)
      return { text: exportCopy.failed, error: true, onDismiss: downloader.dismiss }
    if (setDownloader.failed && !iconSet.shown)
      return { text: iconSetCopy.failed, error: true, onDismiss: setDownloader.dismiss }
    return probe.phase === 'queued' ? { text: inspectorCopy.queued } : undefined
  }
  const slide = onboarding.step === null ? undefined : welcomeSlides[onboarding.step]
  const bareShape = variant.shape === 'none'

  const variantGroup = (group: (typeof groups)[number]) => (
    <VariantGroup key={group.shape} title={shapeLabels[group.shape]} columns={group.themes.length}>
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
                  <TileNote egg={eggs[key]} surface={tileSurface(tile)} scale={canvas.view.scale} />
                )
              }
              selected={key === selectedKey}
              onClick={() => update(selectionPatch(tile))}
              actions={
                <TileExport
                  label={`${canvasCopy.export}: ${tileLabel(tile)}`}
                  onClick={() => setExporting({ variant: tile, tab: 'files' })}
                />
              }
            >
              {tilePreview(tile)}
            </VariantTile>
          )
        }),
      )}
    </VariantGroup>
  )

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
        <div className="flex min-h-0 flex-1 flex-col max-lg:pb-19 max-lg:has-[[data-slot=bar-notice]]:pb-32 lg:flex-row">
          <SidePanel
            aria-label={layersCopy.panel}
            className={cn(
              'order-3 border-t lg:order-none lg:h-auto lg:border-t-0',
              panelEnd ? 'h-150' : 'h-112',
            )}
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
            {panelEnd && <div className="shrink-0 lg:hidden">{panelEnd}</div>}
          </SidePanel>
          <StudioCanvas>
            <CanvasHeading lead={canvasHeading.lead} text={canvasHeading.text} />
            <div className="h-24 shrink-0 lg:hidden" />
            <PreviewStrip {...previews} />
            <IconPreview
              className="lg:hidden"
              title={tileLabel(variant)}
              surface={tileSurface(variant)}
              caption={tileCaption(variant)}
            >
              {tilePreview(variant)}
            </IconPreview>
            <BoardCanvas canvas={canvas}>
              <VariantBoard role="group" aria-label={`${canvasCopy.board}: ${name}`}>
                <PreviewBoard
                  {...previews}
                  actionsOf={(sets) => (
                    <SetButtons
                      sets={sets}
                      labelOf={(set) => iconSetCopy.button(setCopy[set].label)}
                      size="xs"
                      variant="ghost"
                      disabled={!current}
                      onOpen={openSet}
                    />
                  )}
                />
                <div data-slot="board-end">{boardEnd}</div>
                {groups.slice(0, 2).map(variantGroup)}
                <VariantGroup data-slot="details-group" title={inspectorCopy.details} columns={1}>
                  <DetailCard title={inspectorCopy.palette} data-tile="details-palette">
                    {paletteDetails}
                  </DetailCard>
                  <DetailCard title={inspectorCopy.response} data-tile="details-response">
                    {responseDetails}
                  </DetailCard>
                </VariantGroup>
                {groups.slice(2).map(variantGroup)}
              </VariantBoard>
            </BoardCanvas>
            <SelectionBar
              picture={
                <Thumb tile={variant} preview={current ? preview : noPreview} className="size-7" />
              }
              label={tileLabel(variant)}
              link={hostedUrl({ origin, domain: query.domain, variant })}
              linkNote={isComposed(variant) ? inspectorCopy.linkPlain : undefined}
              ready={current}
              notice={noticeOf()}
              onCode={() => setExporting({ variant, tab: 'code' })}
              onEdit={edit}
              onExport={() => setExporting({ variant, tab: 'files' })}
            />
          </StudioCanvas>
          <Inspector aria-label={layersCopy.inspector} className="order-2 border-t lg:hidden">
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
            </InspectorSection>
            <InspectorSection data-slot="icon-set" title={iconSetCopy.title}>
              <div className="grid grid-cols-3 gap-2 max-[22rem]:[&_svg]:hidden">
                <SetButtons
                  labelOf={(set) => setCopy[set].label}
                  size="md"
                  disabled={!current}
                  onOpen={openSet}
                />
              </div>
              <Button className="w-full" disabled={!current} onClick={edit}>
                <PencilIcon aria-hidden="true" />
                {iconSetCopy.edit}
              </Button>
            </InspectorSection>
            <InspectorDetails
              title={inspectorCopy.details}
              status={[shown?.status, serverTime ? `server ${serverTime}` : roundTrip]
                .filter(Boolean)
                .join(' · ')}
            >
              <DetailsPart title={inspectorCopy.palette}>{paletteDetails}</DetailsPart>
              <DetailsPart title={inspectorCopy.response}>{responseDetails}</DetailsPart>
            </InspectorDetails>
          </Inspector>
        </div>
        {exporting && (
          <SiteExport
            origin={origin}
            fetch={fetch}
            domain={query.domain}
            palette={current ? palette : null}
            variant={exporting.variant}
            onVariant={(tile) => setExporting({ ...exporting, variant: tile })}
            tab={exporting.tab}
            onTab={(tab) => setExporting({ ...exporting, tab })}
            codeChoice={codeChoice}
            onCodeChoice={setCodeChoice}
            ready={current}
            tiles={exportTiles}
            labelOf={tileLabel}
            preview={preview}
            choice={choice}
            onChoice={setChoice}
            webp={webp}
            busy={downloader.busy}
            failed={downloader.failed}
            onDownload={({ variant: tile, formats, sizes }) =>
              void (tile
                ? downloader.download(
                    { domain: query.domain, variant: tile, palette: current ? palette : null },
                    formats,
                    sizes,
                  )
                : downloader.downloadAll(
                    { domain: query.domain, palette: current ? palette : null },
                    formats,
                    sizes,
                  ))
            }
            onClose={() => setExporting(null)}
          />
        )}
        {iconSet.dialog}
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
