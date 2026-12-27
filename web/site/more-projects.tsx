import { ChevronLeftIcon, ChevronRightIcon, PauseIcon, PlayIcon, StarIcon } from 'lucide-react'
import {
  type CSSProperties,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import { InspectorSection } from '../src/blocks/inspector.tsx'
import { cn, IconButton } from '../src/ui/kit.tsx'
import { projectsCopy, starsCopy } from './content.ts'
import { shortCount } from './counts.ts'
import type { Project } from './projects.ts'

export const ROTATE_MS = 7000
export const SETTLE_MS = 120
export const RETRY_MS = [2000, 10_000] as const

const SCROLL_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'Home', 'End'])

const REDUCED = '(prefers-reduced-motion: reduce)'

const cardClass =
  'flex h-22 items-center gap-3 rounded-lg border border-border bg-surface/60 px-3 lg:h-13 lg:gap-2.5 lg:px-2.5'

function glowOf({ accent, glow }: Project): string {
  const [first = accent, second = first, third] = glow
  const spots = [
    ['90% 140% at 0% 0%', accent, 17],
    ['70% 130% at 100% 100%', first, 12],
    ['60% 110% at 65% 120%', second, 12],
    ...(third ? [['50% 90% at 60% -20%', third, 10] as const] : []),
  ] as const
  return spots
    .map(
      ([place, color, share]) =>
        `radial-gradient(${place}, color-mix(in oklab, ${color} ${share}%, transparent), transparent 68%)`,
    )
    .join(', ')
}

function retryAddress(icon: string, attempt: number): string {
  if (attempt === 0) return icon
  const url = new URL(icon)
  url.searchParams.set('retry', String(attempt))
  return url.href
}

function ProjectIcon({ project }: { project: Project }) {
  const [failures, setFailures] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const waiting = failures > attempt

  useEffect(() => {
    const delay = RETRY_MS[failures - 1]
    if (delay === undefined) return
    const timer = setTimeout(() => setAttempt(failures), delay)
    return () => clearTimeout(timer)
  }, [failures])

  if (project.icon === null || waiting) {
    const final = project.icon === null || failures > RETRY_MS.length
    return (
      <span
        aria-hidden="true"
        data-slot="project-plate"
        className="flex size-11 shrink-0 lg:size-8 items-center justify-center rounded-lg bg-bg-hover text-lg font-semibold text-fg-muted"
      >
        {final && [...project.title][0]}
      </span>
    )
  }
  return (
    <img
      src={retryAddress(project.icon, attempt)}
      alt=""
      width={44}
      height={44}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      draggable={false}
      onError={() => setFailures(attempt + 1)}
      className="size-11 shrink-0 lg:size-8"
    />
  )
}

function ProjectCard({ project }: { project: Project }) {
  return (
    <a
      data-slot="project-card"
      href={project.url}
      target="_blank"
      rel="noopener"
      style={{ '--project': project.accent, backgroundImage: glowOf(project) } as CSSProperties}
      className={cn(
        cardClass,
        'transition-[border-color] duration-fast-02 ease-productive outline-none',
        'hover:border-(--project)/50 focus-visible:ring-2 focus-visible:ring-(--project) focus-visible:ring-inset',
      )}
    >
      <ProjectIcon project={project} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 lg:gap-0">
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">
            {project.title}
          </span>
          {project.stars > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1 text-2xs text-fg-subtle tabular-nums">
              <StarIcon aria-hidden="true" className="size-3" />
              {shortCount(project.stars)}
              <span className="sr-only"> {starsCopy.label}</span>
            </span>
          )}
        </span>
        <span className="line-clamp-2 h-8 text-xs text-fg-muted lg:line-clamp-1 lg:h-4">
          {project.description}
        </span>
      </span>
    </a>
  )
}

function Skeleton() {
  return (
    <div aria-hidden="true" data-slot="project-skeleton" className={cardClass}>
      <span className="size-11 shrink-0 rounded-lg bg-bg-hover lg:size-8" />
      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="h-2.5 w-2/5 rounded-xs bg-bg-hover" />
        <span className="h-2.5 w-11/12 rounded-xs bg-bg-hover" />
        <span className="h-2.5 w-2/3 rounded-xs bg-bg-hover lg:hidden" />
      </span>
    </div>
  )
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(true)
  useEffect(() => {
    const query = matchMedia(REDUCED)
    const update = () => setReduced(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return reduced
}

export function MoreProjects({ projects }: { projects: readonly Project[] | undefined }) {
  const track = useRef<HTMLDivElement>(null)
  const target = useRef(0)
  const moving = useRef(false)
  const refocus = useRef(false)
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [current, setCurrent] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [hovered, setHovered] = useState(false)
  const [touched, setTouched] = useState(false)
  const [focused, setFocused] = useState(false)
  const reduced = useReducedMotion()
  const total = projects?.length ?? 0
  const rotates = total > 1 && !reduced
  const running = rotates && playing && !hovered && !touched && !focused

  const stepOf = (element: HTMLElement) => {
    const [first, second] = element.children as unknown as HTMLElement[]
    return first && second ? second.offsetLeft - first.offsetLeft : 0
  }

  const nearest = (element: HTMLElement) => {
    const step = stepOf(element)
    const index = step > 0 ? Math.round(element.scrollLeft / step) : target.current
    return Math.min(total - 1, Math.max(0, index))
  }

  const show = (index: number) => {
    const element = track.current
    if (!element) return
    target.current = (index + total) % total
    moving.current = nearest(element) !== target.current
    setCurrent(target.current)
    element.scrollTo({
      left: target.current * stepOf(element),
      behavior: reduced ? 'auto' : 'smooth',
    })
  }

  const settleSoon = () => {
    clearTimeout(settle.current)
    settle.current = setTimeout(settled, SETTLE_MS)
  }

  const settled = () => {
    const element = track.current
    if (!element) return
    const index = nearest(element)
    if (index === target.current) {
      moving.current = false
    } else if (document.visibilityState === 'hidden') {
      settleSoon()
    } else if (moving.current) {
      show(target.current)
    } else {
      refocus.current = element.contains(document.activeElement)
      target.current = index
      setCurrent(index)
      setPlaying(false)
    }
  }

  const byHand = () => {
    moving.current = false
  }

  const turn = (by: number) => {
    setPlaying(false)
    const element = track.current
    if (element) show((moving.current ? target.current : nearest(element)) + by)
  }

  useLayoutEffect(() => {
    if (!refocus.current) return
    refocus.current = false
    track.current?.children[current]?.querySelector('a')?.focus({ preventScroll: true })
  }, [current])

  useEffect(() => () => clearTimeout(settle.current), [])

  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => {
      if (document.visibilityState !== 'hidden') show(target.current + 1)
    }, ROTATE_MS)
    return () => clearInterval(timer)
  }, [running, total])

  if (projects?.length === 0) return null

  return (
    <InspectorSection
      data-slot="more-projects"
      title={projectsCopy.title}
      aria-label={projectsCopy.title}
      aria-roledescription="carousel"
      aria-busy={projects === undefined || undefined}
      className="shrink-0 border-t lg:gap-1.5 lg:py-2 lg:[@media(max-height:44rem)]:hidden"
      onPointerEnter={(event) => setHovered(event.pointerType !== 'touch')}
      onPointerLeave={() => setHovered(false)}
      onTouchStart={() => setTouched(true)}
      onTouchEnd={() => setTouched(false)}
      onTouchCancel={() => setTouched(false)}
      onFocus={(event) => setFocused(!(event.target as Element).closest('[data-slot="rotation"]'))}
      onBlur={(event) => {
        if (document.activeElement !== event.target) setFocused(false)
      }}
      action={
        total > 1 && (
          <span className="flex shrink-0 items-center gap-0.5">
            {rotates && (
              <span data-slot="rotation" className="flex">
                <IconButton
                  size="xs"
                  label={playing ? projectsCopy.pause : projectsCopy.play}
                  onClick={() => setPlaying(!playing)}
                >
                  {playing ? <PauseIcon aria-hidden="true" /> : <PlayIcon aria-hidden="true" />}
                </IconButton>
              </span>
            )}
            <IconButton size="xs" label={projectsCopy.previous} onClick={() => turn(-1)}>
              <ChevronLeftIcon aria-hidden="true" />
            </IconButton>
            <IconButton size="xs" label={projectsCopy.next} onClick={() => turn(1)}>
              <ChevronRightIcon aria-hidden="true" />
            </IconButton>
          </span>
        )
      }
    >
      {projects === undefined ? (
        <Skeleton />
      ) : (
        <div
          ref={track}
          data-slot="project-track"
          aria-live={rotates && playing ? 'off' : 'polite'}
          onScroll={settleSoon}
          onWheel={(event) => {
            if (event.deltaX !== 0 || event.shiftKey) byHand()
          }}
          onTouchStart={byHand}
          onPointerDown={byHand}
          onKeyDown={(event: KeyboardEvent) => {
            if (SCROLL_KEYS.has(event.key)) byHand()
          }}
          className="relative flex w-0 min-w-full snap-x snap-mandatory [scrollbar-width:none] gap-2 overflow-x-auto overscroll-x-contain"
        >
          {projects.map((project, i) => (
            <div
              key={project.name}
              role="group"
              aria-roledescription="slide"
              aria-label={projectsCopy.position(i + 1, total)}
              inert={i !== current}
              className="w-full shrink-0 snap-start"
            >
              <ProjectCard project={project} />
            </div>
          ))}
        </div>
      )}
    </InspectorSection>
  )
}
