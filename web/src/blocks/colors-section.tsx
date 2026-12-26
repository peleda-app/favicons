import { ArrowLeftRightIcon } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'

import { colorsCopy as copy } from '../content/colors.ts'
import { themeLabels } from '../content/studio.ts'
import { wcagLevel } from '../lib/contrast.ts'
import {
  ANGLE_STEP,
  changeColors,
  coversPlate,
  type CustomColors,
  type Fill,
  fillCss,
  hexColor,
  inkFor,
  readyGradients,
  resetColors,
  type Scheme,
  type SchemeColors,
  schemes,
  secondColor,
  shownColors,
  worstContrast,
} from '../lib/custom-colors.ts'
import type { IconPalette } from '../lib/icon-meta.ts'
import type { StudioVariant } from '../lib/studio.ts'
import { Button, cn, focusRing, IconButton } from '../ui/kit.tsx'
import { ChoiceRow, ContrastLine, InspectorHint, InspectorSection } from './inspector.tsx'

export function ColorField({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string
  value: string
  disabled?: boolean
  onChange: (value: string) => void
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <span className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-sm border border-border-control bg-bg ps-1 pe-2 has-disabled:opacity-50">
      <input
        type="color"
        value={value}
        disabled={disabled}
        aria-label={label}
        onInput={(event) => onChange(event.currentTarget.value)}
        className={cn(
          'size-5 shrink-0 cursor-pointer appearance-none overflow-hidden rounded-xs border border-border-strong [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0',
          focusRing,
        )}
      />
      <input
        value={draft}
        disabled={disabled}
        maxLength={7}
        spellCheck={false}
        dir="ltr"
        aria-label={`${label}, ${copy.hex}`}
        onInput={(event) => {
          const next = event.currentTarget.value
          setDraft(next)
          if (/^#?[0-9a-f]{6}$/i.test(next.trim())) onChange(hexColor(next) ?? value)
        }}
        onBlur={() => {
          const color = hexColor(draft)
          if (color && color !== value) onChange(color)
          setDraft(color ?? value)
        }}
        className={cn('w-full min-w-0 rounded-xs font-mono text-2xs text-fg', focusRing)}
      />
    </span>
  )
}

export function Row({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-7 min-w-0 items-center gap-2.5">
      <span aria-hidden="true" className="w-11 shrink-0 text-xs text-fg-subtle">
        {label}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-1">{children}</span>
    </div>
  )
}

export interface PlateFieldsProps {
  plate: Fill
  disabled?: boolean
  onFill: (next: Partial<Fill>) => void
  onReady: (fill: Fill) => void
}

export function fillKind(plate: Fill, value: string): Partial<Fill> | null {
  if ((value === 'gradient') === Boolean(plate.to)) return null
  return { to: value === 'gradient' ? secondColor(plate.from) : undefined }
}

export function PlateFields({ plate, disabled = false, onFill, onReady }: PlateFieldsProps) {
  return (
    <>
      <Row>
        <ColorField
          label={plate.to ? copy.from : copy.plateColor}
          value={plate.from}
          disabled={disabled}
          onChange={(from) => onFill({ from })}
        />
        {plate.to && (
          <>
            <IconButton
              size="xs"
              label={copy.swap}
              onClick={() => onFill({ from: plate.to, to: plate.from })}
            >
              <ArrowLeftRightIcon aria-hidden="true" />
            </IconButton>
            <ColorField
              label={copy.to}
              value={plate.to}
              disabled={disabled}
              onChange={(to) => onFill({ to })}
            />
          </>
        )}
      </Row>
      {plate.to && (
        <>
          <Row label={copy.angle}>
            <input
              type="range"
              min={0}
              max={360 - ANGLE_STEP}
              step={ANGLE_STEP}
              value={plate.angle}
              aria-label={copy.angle}
              aria-valuetext={`${plate.angle}°`}
              onInput={(event) => onFill({ angle: Number(event.currentTarget.value) })}
              className={cn('min-w-0 flex-1 rounded-xs accent-fg-muted', focusRing)}
            />
            <span
              aria-hidden="true"
              className="w-9 text-end font-mono text-2xs text-fg-muted tabular-nums"
            >
              {plate.angle}°
            </span>
          </Row>
          <div role="group" aria-label={copy.ready} className="grid grid-cols-8 gap-1.5">
            {readyGradients.map(([from, to]) => {
              const next = { from, to, angle: plate.angle }
              return (
                <button
                  key={from}
                  type="button"
                  aria-label={`${from} – ${to}`}
                  onClick={() => onReady(next)}
                  style={{ background: fillCss(next) }}
                  className={cn('aspect-square rounded-md border border-border-strong', focusRing)}
                />
              )
            })}
          </div>
        </>
      )}
    </>
  )
}

export interface ColorsSectionProps {
  variant: StudioVariant
  palette: IconPalette | null
  colors: CustomColors | null
  onChange: (colors: CustomColors | null) => void
}

export function ColorsSection({ variant, palette, colors, onChange }: ColorsSectionProps) {
  const [picked, setPicked] = useState<Scheme>('light')
  const pinned = variant.shape === 'none' || variant.theme === 'auto' ? null : variant.theme
  const scheme = pinned ?? picked
  const mono = variant.style === 'mono'
  const covered = coversPlate(palette, variant.style)
  const plated = variant.shape !== 'none' && !covered
  const { ink, plate } = shownColors(colors, palette, variant, scheme)
  const disabled = palette === null
  const ratio = mono && plated && !disabled ? worstContrast(ink, plate) : null

  const change = (next: SchemeColors) => onChange(changeColors(colors, variant.style, scheme, next))
  const fill = (next: Partial<Fill>) => change({ plate: { ...plate, ...next } })

  return (
    <InspectorSection
      data-slot="colors"
      title={copy.title}
      action={
        <Button
          size="xs"
          variant="ghost"
          disabled={!colors?.[variant.style]}
          onClick={() => onChange(resetColors(colors, variant.style))}
        >
          {copy.reset}
        </Button>
      }
    >
      {(mono || plated) && !pinned && (
        <ChoiceRow
          aria-label={copy.scheme}
          options={schemes.map((value) => ({ value, label: themeLabels[value] }))}
          value={scheme}
          onValueChange={setPicked}
        />
      )}
      {mono && (
        <Row label={copy.icon}>
          <ColorField
            label={copy.iconColor}
            value={ink}
            disabled={disabled}
            onChange={(value) => change({ ink: value })}
          />
        </Row>
      )}
      {plated && (
        <>
          <Row label={copy.plate}>
            <ChoiceRow
              aria-label={copy.plateFill}
              options={[
                { value: 'solid', label: copy.solid },
                { value: 'gradient', label: copy.gradient },
              ]}
              value={plate.to ? 'gradient' : 'solid'}
              disabled={disabled}
              onValueChange={(value) => {
                const next = fillKind(plate, value)
                if (next) fill(next)
              }}
            />
          </Row>
          <PlateFields
            plate={plate}
            disabled={disabled}
            onFill={fill}
            onReady={(next) => change({ plate: next, ...(mono ? { ink: inkFor(next) } : {}) })}
          />
        </>
      )}
      {ratio !== null && (
        <ContrastLine label={copy.contrast} ratio={ratio} level={wcagLevel(ratio)} />
      )}
      {covered && variant.shape !== 'none' ? (
        <InspectorHint>{copy.ownPlate}</InspectorHint>
      ) : (
        !mono && <InspectorHint>{copy.colorIcon}</InspectorHint>
      )}
      {mono && !plated && <InspectorHint>{copy.noPlate}</InspectorHint>}
      {(mono || plated) && <InspectorHint>{copy.scope}</InspectorHint>}
    </InspectorSection>
  )
}
