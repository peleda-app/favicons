import { useId } from 'react'

import { colorsCopy } from '../content/colors.ts'
import { createCopy as copy } from '../content/create.ts'
import { shapeLabels, themeLabels } from '../content/studio.ts'
import { wcagLevel } from '../lib/contrast.ts'
import {
  changeLook,
  lookOf,
  MAX_MOVE,
  MAX_SIZE,
  MIN_SIZE,
  type Placed,
  type PlateShape,
  type Project,
  type SchemeLook,
  setOf,
} from '../lib/create.ts'
import { type Fill, inkFor, type Scheme, schemes, worstContrast } from '../lib/custom-colors.ts'
import { Button, cn, focusRing } from '../ui/kit.tsx'
import { ColorField, fillKind, PlateFields, Row } from './colors-section.tsx'
import { ChoiceRow, ContrastLine, InspectorHint, InspectorSection } from './inspector.tsx'

const READABLE = 3

const shapes: readonly PlateShape[] = ['superellipse', 'rounded', 'circle', 'square']

function Slider({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  const id = useId()
  return (
    <div className="flex min-h-7 min-w-0 items-center gap-2.5">
      <label htmlFor={id} className="w-11 shrink-0 text-xs text-fg-subtle">
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        aria-valuetext={`${value}%`}
        onInput={(event) => onChange(Number(event.currentTarget.value))}
        className={cn('min-w-0 flex-1 rounded-xs accent-fg-muted', focusRing)}
      />
      <span
        aria-hidden="true"
        className="w-11 text-end font-mono text-2xs text-fg-muted tabular-nums"
      >
        {value}%
      </span>
    </div>
  )
}

export interface CreateEditProps {
  project: Project
  placed: Placed
  scheme: Scheme
  onScheme: (scheme: Scheme) => void
  onChange: (next: (project: Project) => Project) => void
}

export function CreateEdit({ project, placed, scheme, onScheme, onChange }: CreateEditProps) {
  const { ink, plate } = lookOf(project, scheme)
  const mono = project.style === 'mono'
  const onlyMono = setOf(project.icon)?.mono === true
  const set = (next: Partial<Project>) => onChange((old) => ({ ...old, ...next }))
  const look = (next: Partial<SchemeLook>) => onChange((old) => changeLook(old, scheme, next))
  const fill = (next: Partial<Fill>) =>
    onChange((old) => changeLook(old, scheme, { plate: { ...lookOf(old, scheme).plate, ...next } }))
  const ratio = mono && project.plate ? worstContrast(ink, plate) : null
  const kind = !project.plate ? 'none' : plate.to ? 'gradient' : 'solid'
  return (
    <>
      <InspectorSection
        title={copy.theme}
        action={
          project.dark && (
            <Button size="xs" variant="ghost" onClick={() => set({ dark: null })}>
              {copy.themeReset}
            </Button>
          )
        }
      >
        <ChoiceRow
          aria-label={colorsCopy.scheme}
          options={schemes.map((value) => ({ value, label: themeLabels[value] }))}
          value={scheme}
          onValueChange={onScheme}
        />
        {!project.dark && <InspectorHint>{copy.themeSame}</InspectorHint>}
      </InspectorSection>
      <InspectorSection
        title={copy.icon}
        action={
          <Button
            size="xs"
            variant="ghost"
            disabled={!project.move && project.size === null}
            onClick={() => set({ move: null, size: null })}
          >
            {copy.center}
          </Button>
        }
      >
        {!onlyMono && (
          <ChoiceRow
            aria-label={copy.color}
            options={[
              { value: 'color', label: copy.original },
              { value: 'mono', label: copy.oneColor },
            ]}
            value={project.style}
            onValueChange={(style) => set({ style, size: null, move: null })}
          />
        )}
        {mono && (
          <Row label={copy.color}>
            <ColorField
              label={colorsCopy.iconColor}
              value={ink}
              onChange={(value) => look({ ink: value })}
            />
          </Row>
        )}
        <Slider
          label={copy.size}
          value={placed.size}
          min={MIN_SIZE}
          max={MAX_SIZE}
          onChange={(size) => set({ size })}
        />
        <Slider
          label={copy.moveX}
          value={placed.x}
          min={-MAX_MOVE}
          max={MAX_MOVE}
          onChange={(x) => set({ move: [x, placed.y] })}
        />
        <Slider
          label={copy.moveY}
          value={placed.y}
          min={-MAX_MOVE}
          max={MAX_MOVE}
          onChange={(y) => set({ move: [placed.x, y] })}
        />
      </InspectorSection>
      <InspectorSection title={copy.background}>
        <ChoiceRow
          aria-label={copy.fill}
          options={[
            { value: 'none', label: copy.none },
            { value: 'solid', label: copy.solid },
            { value: 'gradient', label: copy.gradient },
          ]}
          value={kind}
          onValueChange={(value) => {
            if (value === 'none') set({ plate: false })
            else
              onChange((old) => {
                const now = lookOf(old, scheme).plate
                const next = fillKind(now, value)
                const shown = { ...old, plate: true }
                return next ? changeLook(shown, scheme, { plate: { ...now, ...next } }) : shown
              })
          }}
        />
        {project.plate ? (
          <>
            <PlateFields
              plate={plate}
              onFill={fill}
              onReady={(next) => {
                const readable = (worstContrast(ink, next) ?? 0) >= READABLE
                look({ plate: next, ink: readable ? ink : inkFor(next) })
              }}
            />
            <ChoiceRow
              aria-label={copy.shape}
              options={shapes.map((value) => ({ value, label: shapeLabels[value] }))}
              value={project.shape}
              onValueChange={(shape) => set({ shape })}
              columns={2}
            />
          </>
        ) : (
          <InspectorHint>{copy.noPlate}</InspectorHint>
        )}
        {ratio !== null && (
          <ContrastLine label={colorsCopy.contrast} ratio={ratio} level={wcagLevel(ratio)} />
        )}
      </InspectorSection>
    </>
  )
}
