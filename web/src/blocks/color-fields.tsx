import { ArrowLeftRightIcon } from 'lucide-react'
import { useEffect, useState } from 'react'

import { colorsCopy as copy } from '../content/colors.ts'
import {
  ANGLE_STEP,
  type Fill,
  fillCss,
  hexColor,
  readyGradients,
  secondColor,
} from '../lib/custom-colors.ts'
import { cn, focusRing, IconButton } from '../ui/kit.tsx'
import { Row } from './inspector.tsx'

export function ColorField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  return (
    <span className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-sm border border-border-control bg-bg ps-1 pe-2">
      <input
        type="color"
        value={value}
        aria-label={label}
        onInput={(event) => onChange(event.currentTarget.value)}
        className={cn(
          'size-5 shrink-0 cursor-pointer appearance-none overflow-hidden rounded-xs border border-border-strong [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0',
          focusRing,
        )}
      />
      <input
        value={draft}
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

export interface PlateFieldsProps {
  plate: Fill
  onFill: (next: Partial<Fill>) => void
  onReady: (fill: Fill) => void
}

export function fillKind(plate: Fill, value: string): Partial<Fill> | null {
  if ((value === 'gradient') === Boolean(plate.to)) return null
  return { to: value === 'gradient' ? secondColor(plate.from) : undefined }
}

export function PlateFields({ plate, onFill, onReady }: PlateFieldsProps) {
  return (
    <>
      <Row>
        <ColorField
          label={plate.to ? copy.from : copy.plateColor}
          value={plate.from}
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
            <ColorField label={copy.to} value={plate.to} onChange={(to) => onFill({ to })} />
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
