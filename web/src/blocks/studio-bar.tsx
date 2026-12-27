import { CornerDownLeftIcon } from 'lucide-react'
import {
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from 'react'

import { cn, focusRing } from '../ui/kit.tsx'

export function StudioBar({ className, ...props }: ComponentProps<'header'>) {
  return (
    <header
      data-slot="studio-bar"
      className={cn(
        'flex min-h-12 shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-bg-subtle px-3 py-2',
        className,
      )}
      {...props}
    />
  )
}

function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <rect width="64" height="64" rx="16" fill="#141416" />
      <path
        d="M8 52V24a8 8 0 0 1 8-8h20a8 8 0 0 1 7.2 4.5L48 30a4 4 0 0 0 3.6 2.2H56V52Z"
        fill="#fbf0df"
      />
      <rect x="15" y="22" width="14" height="14" rx="4" fill="#e8613c" />
      <rect x="33" y="27" width="10" height="4" rx="2" fill="#141416" opacity=".25" />
    </svg>
  )
}

export function StudioBrand({
  homeHref,
  compact = false,
  className,
  ...props
}: ComponentProps<'div'> & { homeHref?: string; compact?: boolean }) {
  const look =
    'inline-flex max-w-full min-w-0 items-center gap-2.5 rounded-md text-md font-bold tracking-tight'
  const content = (
    <>
      <Mark className="size-8 shrink-0" />
      <span className={cn('min-w-0 truncate', compact && 'max-sm:sr-only')}>favicons.page</span>
    </>
  )
  return (
    <div
      data-slot="studio-brand"
      className={cn('flex min-w-0 shrink-0 items-center', !compact && 'lg:w-56', className)}
      {...props}
    >
      {homeHref ? (
        <a href={homeHref} className={cn(look, focusRing)}>
          {content}
        </a>
      ) : (
        <span className={look}>{content}</span>
      )}
    </div>
  )
}

export type QueryFieldProps = Omit<ComponentProps<'form'>, 'onSubmit' | 'children'> & {
  prefix: string
  value: string
  onSubmitValue: (value: string) => void
  validate?: (value: string) => string | null
  label?: string
  fetchLabel?: string
  busy?: boolean
}

export function QueryField({
  prefix,
  value,
  onSubmitValue,
  validate,
  label = 'Domain',
  fetchLabel = 'Fetch',
  busy = false,
  className,
  ...props
}: QueryFieldProps) {
  const [draft, setDraft] = useState(value)
  const [error, setError] = useState<string | null>(null)
  const id = useId()
  useEffect(() => setDraft(value), [value])
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const problem = validate?.(draft) ?? null
    setError(problem)
    if (!problem) onSubmitValue(draft.trim())
  }
  return (
    <form
      data-slot="query-field"
      role="search"
      onSubmit={submit}
      className={cn(
        'order-last flex w-full min-w-0 flex-col gap-1 md:order-none md:mx-auto md:max-w-160 md:flex-1',
        className,
      )}
      {...props}
    >
      <div
        dir="ltr"
        className={cn(
          'flex min-h-8 min-w-0 items-center rounded-field border border-border-control bg-bg py-0.5 ps-3 pe-1 font-mono text-sm',
          'focus-within:border-accent focus-within:ring-3 focus-within:ring-accent-subtle',
          error && 'border-danger',
        )}
      >
        <span className="hidden min-w-0 truncate text-fg-subtle sm:block">{prefix}</span>
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <input
          id={id}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          inputMode="url"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="min-w-32 flex-1 bg-transparent text-fg outline-none"
        />
        <button
          type="submit"
          aria-busy={busy || undefined}
          className={cn(
            'ms-2 inline-flex min-h-6 shrink-0 items-center gap-1.5 rounded-sm bg-accent px-2.5 font-sans text-xs font-semibold text-accent-fg hover:bg-accent-hover',
            focusRing,
          )}
        >
          {fetchLabel}
          <CornerDownLeftIcon aria-hidden="true" className="size-3" />
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </form>
  )
}

export interface BarLink {
  readonly href: string
  readonly label: string
  readonly aside?: ReactNode
  readonly current?: boolean
}

export type BarLinksProps = Omit<ComponentProps<'nav'>, 'children'> & {
  links: readonly BarLink[]
}

export function BarLinks({
  links,
  className,
  'aria-label': label = 'Main',
  ...props
}: BarLinksProps) {
  return (
    <nav
      data-slot="bar-links"
      aria-label={label}
      className={cn('ms-auto flex flex-wrap items-center gap-1 text-sm md:ms-0', className)}
      {...props}
    >
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          aria-current={link.current || undefined}
          className={cn(
            'inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-sm px-2.5 py-1.5 text-fg-muted transition-colors duration-fast-02 ease-productive hover:bg-bg-hover hover:text-fg aria-[current]:text-fg',
            focusRing,
          )}
        >
          <span className="min-w-0 truncate">{link.label}</span>
          {link.aside}
        </a>
      ))}
    </nav>
  )
}
