import { CheckIcon, ChevronDownIcon, CopyIcon, LoaderCircleIcon, XIcon } from 'lucide-react'
import {
  type DragEvent as ReactDragEvent,
  Children,
  type ComponentProps,
  createContext,
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
} from 'react'

import { cn } from './cn.ts'
import { manualCopyHint } from './copy.ts'
import { useCopy } from './use-copy.ts'

export { cn } from './cn.ts'

export const focusRing = 'outline-none focus-visible:ring-3 focus-visible:ring-focus'

const spinnerSizes = { sm: 'size-3', md: 'size-4', lg: 'size-6' } as const

export type SpinnerProps = {
  size?: keyof typeof spinnerSizes
  label?: string
  hidden?: boolean
  className?: string
}

export function Spinner({
  size = 'md',
  label = 'Loading',
  hidden = false,
  className,
}: SpinnerProps) {
  return (
    <LoaderCircleIcon
      data-slot="spinner"
      role={hidden ? undefined : 'status'}
      aria-label={hidden ? undefined : label}
      aria-hidden={hidden || undefined}
      className={cn(
        'shrink-0 animate-spin text-current motion-reduce:animate-none',
        spinnerSizes[size],
        className,
      )}
    />
  )
}

const buttonVariants = {
  primary: 'border-transparent bg-accent font-semibold text-accent-fg hover:bg-accent-hover',
  secondary: 'border-border-control bg-surface font-medium text-fg hover:bg-bg-hover',
  outline: 'border-border-control bg-transparent font-normal text-fg hover:bg-bg-hover',
  ghost:
    'border-transparent bg-transparent font-medium text-fg-muted hover:bg-bg-hover hover:text-fg',
} as const

const buttonSizes = {
  xs: 'min-h-6 gap-1 rounded-sm px-1.5 py-0.5 text-2xs [&_svg]:size-3',
  sm: 'min-h-6.5 gap-1.5 rounded-sm px-2.5 py-0.5 text-xs [&_svg]:size-3.5',
  md: 'min-h-7.5 gap-1.5 rounded-control px-3 py-1 text-sm [&_svg]:size-4',
  'icon-xs': 'size-6 rounded-sm p-0 [&_svg]:size-3',
  'icon-sm': 'size-6.5 rounded-sm p-0 [&_svg]:size-3.5',
  bar: 'min-h-10 gap-2 rounded-lg px-3 py-1 text-sm lg:[@media(hover:hover)]:min-h-8 [&_svg]:size-4',
  float: 'min-h-11 gap-2 rounded-full px-5 py-2 text-sm [&_svg]:size-4',
} as const

export type ButtonProps = ComponentProps<'button'> & {
  variant?: keyof typeof buttonVariants
  size?: keyof typeof buttonSizes
  loading?: boolean
}

function labelled(children: ReactNode): ReactNode {
  return Children.toArray(children).map((child, i) =>
    typeof child === 'string' || typeof child === 'number' ? (
      <span key={i} className="min-w-0 truncate">
        {child}
      </span>
    ) : (
      child
    ),
  )
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  type = 'button',
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      data-slot="button"
      aria-busy={loading || undefined}
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex max-w-full shrink-0 items-center justify-center border whitespace-nowrap select-none',
        'transition-[background-color,border-color,color,box-shadow] duration-fast-02 ease-productive',
        'disabled:pointer-events-none disabled:opacity-50 aria-busy:pointer-events-none',
        '[&_svg]:pointer-events-none [&_svg]:shrink-0',
        focusRing,
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
      {...props}
    >
      {loading && <Spinner hidden />}
      {labelled(children)}
    </button>
  )
}

export type IconButtonProps = Omit<ButtonProps, 'size' | 'aria-label' | 'title'> & {
  size?: 'xs' | 'sm'
  label: string
}

export function IconButton({ size = 'sm', variant = 'ghost', label, ...props }: IconButtonProps) {
  return (
    <Button size={`icon-${size}`} variant={variant} aria-label={label} title={label} {...props} />
  )
}

export type CopyButtonProps = {
  text: string
  label?: string
  copiedLabel?: string
}

export function CopyButton({ text, label = 'Copy', copiedLabel = 'Copied' }: CopyButtonProps) {
  const { copied, manual, copy, reset } = useCopy()
  const field = useRef<HTMLInputElement>(null)
  const hintId = useId()

  useEffect(() => {
    if (manual === null) return
    field.current?.focus()
    field.current?.select()
  }, [manual])

  return (
    <>
      <IconButton size="xs" label={copied ? copiedLabel : label} onClick={() => void copy(text)}>
        {copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
      </IconButton>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? copiedLabel : ''}
      </span>
      {manual !== null && (
        <span className="inline-flex max-w-full min-w-0 flex-wrap items-center gap-2">
          <input
            ref={field}
            readOnly
            value={manual}
            aria-label={label}
            aria-describedby={hintId}
            dir="ltr"
            className={cn(
              'min-h-7 w-40 max-w-full rounded-sm border border-border-control bg-bg px-2 font-mono text-xs text-fg',
              focusRing,
            )}
            onBlur={reset}
            onKeyDown={(event) => {
              if (event.key === 'Escape') reset()
            }}
          />
          <span id={hintId} className="text-xs text-fg-subtle">
            {manualCopyHint(navigator.platform || navigator.userAgent)}
          </span>
        </span>
      )}
    </>
  )
}

interface Segments {
  readonly value: string
  readonly disabled: boolean
  readonly select: (value: string) => void
}

const SegmentsContext = createContext<Segments>({
  value: '',
  disabled: false,
  select: () => undefined,
})

export type SegmentedControlProps = Omit<ComponentProps<'div'>, 'value'> & {
  value: string
  onValueChange: (value: string) => void
  disabled?: boolean
}

const steps: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
}

export function SegmentedControl({
  value,
  onValueChange,
  disabled = false,
  className,
  children,
  ...props
}: SegmentedControlProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = steps[event.key]
    if (step === undefined) return
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)'),
    ]
    if (items.length === 0) return
    event.preventDefault()
    const at = items.findIndex((item) => item === document.activeElement)
    const next = items[(at + step + items.length) % items.length]
    next?.focus()
    next?.click()
  }
  return (
    <SegmentsContext.Provider value={{ value, disabled, select: onValueChange }}>
      <div
        data-slot="segmented-control"
        role="radiogroup"
        aria-disabled={disabled || undefined}
        className={cn('max-w-full items-stretch rounded-lg bg-bg-soft p-0.75', className)}
        onKeyDown={onKeyDown}
        {...props}
      >
        {children}
      </div>
    </SegmentsContext.Provider>
  )
}

export function SegmentedControlItem({
  value,
  disabled = false,
  children,
}: {
  value: string
  disabled?: boolean
  children: ReactNode
}) {
  const group = useContext(SegmentsContext)
  const checked = group.value === value
  return (
    <button
      type="button"
      role="radio"
      data-slot="segmented-control-item"
      aria-checked={checked}
      tabIndex={checked ? 0 : -1}
      disabled={disabled || group.disabled}
      onClick={() => group.select(value)}
      className={cn(
        'inline-flex min-h-6 min-w-0 items-center justify-center rounded-[7px] px-2.5 py-0.5 text-xs whitespace-nowrap select-none',
        'transition-[background-color,color,box-shadow] duration-fast-02 ease-productive',
        'disabled:pointer-events-none disabled:opacity-50',
        checked ? 'bg-raised font-semibold text-fg shadow-raised' : 'text-fg-subtle hover:text-fg',
        focusRing,
      )}
    >
      {labelled(children)}
    </button>
  )
}

export type TextFieldProps = Omit<ComponentProps<'input'>, 'onChange' | 'onInput'> & {
  id: string
  label: string
  onValueChange: (value: string) => void
}

export function TextField({ id, label, onValueChange, className, ...props }: TextFieldProps) {
  return (
    <span className={cn('flex min-w-0 flex-col gap-1', className)}>
      <label htmlFor={id} className="text-2xs text-fg-subtle">
        {label}
      </label>
      <input
        id={id}
        className={cn(
          'min-h-6.5 w-full min-w-0 rounded-sm border border-border-control bg-bg px-2 text-xs text-fg',
          focusRing,
        )}
        onInput={(event) => onValueChange(event.currentTarget.value)}
        {...props}
      />
    </span>
  )
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return (
    <span className="relative flex min-w-0 text-fg has-disabled:opacity-50">
      <select
        className={cn(
          'w-full appearance-none truncate rounded-sm border border-border-control bg-bg ps-2 pe-7 text-xs',
          focusRing,
          className,
        )}
        {...props}
      />
      <ChevronDownIcon
        aria-hidden="true"
        className="pointer-events-none absolute end-2 top-1/2 size-3.5 -translate-y-1/2 text-fg-subtle"
      />
    </span>
  )
}

export type DialogProps = {
  open: boolean
  onClose: () => void
  labelledBy: string
  describedBy: string
  closeLabel?: string
  className?: string
  children: ReactNode
}

const keepFiles = (event: ReactDragEvent) => {
  if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
}

export function Dialog({
  open,
  onClose,
  labelledBy,
  describedBy,
  closeLabel = 'Close',
  className,
  children,
}: DialogProps) {
  const node = useRef<HTMLDialogElement>(null)
  const pressed = useRef(false)
  useLayoutEffect(() => {
    const dialog = node.current
    if (!dialog) return undefined
    if (open && !dialog.open) dialog.showModal()
    return () => dialog.close()
  }, [open])
  if (!open) return null
  return (
    <dialog
      ref={node}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={cn(
        'fixed inset-0 m-auto max-h-[calc(100dvh-var(--spacing)*8)] w-[calc(100%-var(--spacing)*8)] overflow-y-auto rounded-dialog border border-border bg-surface font-sans text-base text-fg shadow-overlay outline-none backdrop:bg-overlay motion-safe:animate-[rise_150ms_ease-out]',
        className,
      )}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onPointerDown={(event) => {
        pressed.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        if (pressed.current && event.target === event.currentTarget) onClose()
      }}
      onDragOver={keepFiles}
      onDrop={keepFiles}
    >
      {children}
      <button
        type="button"
        aria-label={closeLabel}
        onClick={onClose}
        className={cn(
          'absolute end-4 top-4 inline-flex size-7.5 items-center justify-center rounded-control text-fg-subtle',
          'transition-colors duration-fast-02 ease-productive hover:bg-bg-hover hover:text-fg [&_svg]:size-4',
          focusRing,
        )}
      >
        <XIcon aria-hidden="true" />
      </button>
    </dialog>
  )
}
