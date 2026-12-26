import { MaximizeIcon, MinusIcon, PlusIcon } from 'lucide-react'
import {
  type ComponentProps,
  type MouseEvent,
  type PointerEvent,
  type Ref,
  useCallback,
  useEffect,
  useRef,
} from 'react'

import {
  type CanvasView,
  elasticPinchView,
  elasticZoomAt,
  panBy,
  type Point,
  viewTransform,
  wheelPan,
  wheelZoomFactor,
  zoomPercent,
} from '../lib/canvas-view.ts'
import { cn, IconButton } from '../ui/kit.tsx'

const DRAG_THRESHOLD = 4
const WHEEL_SETTLE_MS = 140

function numberField(event: Event, key: 'scale' | 'clientX' | 'clientY'): number | null {
  const value: unknown = Reflect.get(event, key)
  return typeof value === 'number' ? value : null
}

function pointOf(event: PointerEvent<HTMLDivElement>): Point {
  const box = event.currentTarget.getBoundingClientRect()
  return { x: event.clientX - box.left, y: event.clientY - box.top }
}

export type PanZoomSurfaceProps = Omit<ComponentProps<'div'>, 'ref'> & {
  view: CanvasView
  onViewChange: (next: CanvasView) => void
  dampPan?: (view: CanvasView, dx: number, dy: number) => CanvasView
  onSettle?: (anchor?: Point) => void
  ready?: boolean
  ref?: Ref<HTMLDivElement>
  contentRef?: Ref<HTMLDivElement>
}

export function PanZoomSurface({
  view,
  onViewChange,
  dampPan = panBy,
  onSettle,
  ready = true,
  ref,
  contentRef,
  children,
  className,
  onClickCapture,
  ...props
}: PanZoomSurfaceProps) {
  const node = useRef<HTMLDivElement | null>(null)
  const latest = useRef(view)
  const emitRef = useRef(onViewChange)
  const panRef = useRef(dampPan)
  const settleRef = useRef(onSettle)
  const pointers = useRef(new Map<number, Point>())
  const origin = useRef<Point | null>(null)
  const lastAnchor = useRef<Point | null>(null)
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dragged = useRef(false)

  useEffect(() => {
    latest.current = view
  }, [view])

  useEffect(() => {
    emitRef.current = onViewChange
  }, [onViewChange])

  useEffect(() => {
    panRef.current = dampPan
  }, [dampPan])

  useEffect(() => {
    settleRef.current = onSettle
  }, [onSettle])

  const cancelWheelSettle = useCallback(() => {
    if (wheelTimer.current !== null) {
      clearTimeout(wheelTimer.current)
      wheelTimer.current = null
    }
  }, [])

  const scheduleWheelSettle = useCallback(
    (anchor?: Point) => {
      cancelWheelSettle()
      wheelTimer.current = setTimeout(() => {
        wheelTimer.current = null
        settleRef.current?.(anchor)
      }, WHEEL_SETTLE_MS)
    },
    [cancelWheelSettle],
  )

  const emit = useCallback((next: CanvasView) => {
    latest.current = next
    emitRef.current(next)
  }, [])

  const setNode = useCallback(
    (element: HTMLDivElement | null) => {
      node.current = element
      if (typeof ref === 'function') ref(element)
      else if (ref) ref.current = element
    },
    [ref],
  )

  useEffect(() => {
    const element = node.current
    if (!element) return undefined
    const local = (x: number, y: number): Point => {
      const box = element.getBoundingClientRect()
      return { x: x - box.left, y: y - box.top }
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      if (event.ctrlKey || event.metaKey) {
        const at = local(event.clientX, event.clientY)
        emit(elasticZoomAt(latest.current, wheelZoomFactor(event), at))
        scheduleWheelSettle(at)
        return
      }
      const box = element.getBoundingClientRect()
      const delta = wheelPan(event, { width: box.width, height: box.height })
      emit(panRef.current(latest.current, delta.x, delta.y))
      scheduleWheelSettle()
    }
    let gesture: { view: CanvasView; at: Point } | null = null
    const onGestureStart = (event: Event) => {
      event.preventDefault()
      cancelWheelSettle()
      const x = numberField(event, 'clientX')
      const y = numberField(event, 'clientY')
      const box = element.getBoundingClientRect()
      gesture = {
        view: latest.current,
        at: x !== null && y !== null ? local(x, y) : { x: box.width / 2, y: box.height / 2 },
      }
    }
    const onGestureChange = (event: Event) => {
      event.preventDefault()
      const scale = numberField(event, 'scale')
      if (gesture && scale !== null) emit(elasticZoomAt(gesture.view, scale, gesture.at))
    }
    const onGestureEnd = (event: Event) => {
      event.preventDefault()
      const at = gesture?.at
      gesture = null
      settleRef.current?.(at)
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    element.addEventListener('gesturestart', onGestureStart)
    element.addEventListener('gesturechange', onGestureChange)
    element.addEventListener('gestureend', onGestureEnd)
    return () => {
      cancelWheelSettle()
      element.removeEventListener('wheel', onWheel)
      element.removeEventListener('gesturestart', onGestureStart)
      element.removeEventListener('gesturechange', onGestureChange)
      element.removeEventListener('gestureend', onGestureEnd)
    }
  }, [emit, cancelWheelSettle, scheduleWheelSettle])

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    cancelWheelSettle()
    const point = pointOf(event)
    if (pointers.current.size === 0) {
      origin.current = point
      lastAnchor.current = null
      dragged.current = false
    }
    pointers.current.set(event.pointerId, point)
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const previous = pointers.current.get(event.pointerId)
    if (!previous) return
    const point = pointOf(event)
    const before = [...pointers.current.values()]
    pointers.current.set(event.pointerId, point)
    const after = [...pointers.current.values()]
    const [a0, b0] = before
    const [a1, b1] = after
    if (a0 && b0 && a1 && b1) {
      dragged.current = true
      lastAnchor.current = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 }
      emit(elasticPinchView(latest.current, [a0, b0], [a1, b1]))
      return
    }
    const start = origin.current ?? previous
    if (!dragged.current && Math.hypot(point.x - start.x, point.y - start.y) < DRAG_THRESHOLD) {
      return
    }
    if (!dragged.current) {
      dragged.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    emit(panRef.current(latest.current, point.x - previous.x, point.y - previous.y))
  }

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    if (pointers.current.size === 0 && dragged.current) {
      const at = lastAnchor.current ?? undefined
      lastAnchor.current = null
      settleRef.current?.(at)
    }
  }

  const suppressClick = (event: MouseEvent<HTMLDivElement>) => {
    if (dragged.current && event.detail > 0) {
      event.preventDefault()
      event.stopPropagation()
    }
    dragged.current = false
    onClickCapture?.(event)
  }

  return (
    <div
      ref={setNode}
      data-slot="pan-zoom-surface"
      data-ready={ready || undefined}
      className={cn(
        'relative size-full cursor-grab touch-pan-y overflow-hidden select-none active:cursor-grabbing lg:touch-none',
        className,
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClickCapture={suppressClick}
      onScroll={(event) => event.currentTarget.scrollTo(0, 0)}
      {...props}
    >
      <div
        ref={contentRef}
        data-slot="pan-zoom-content"
        className={cn(
          'absolute w-max transition-opacity duration-moderate-01 ease-productive',
          !ready && 'opacity-0',
        )}
        style={{ left: 0, top: 0, transformOrigin: '0 0', transform: viewTransform(view) }}
      >
        {children}
      </div>
    </div>
  )
}

export type ZoomControlsProps = Omit<ComponentProps<'div'>, 'children'> & {
  scale: number
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
  zoomInLabel?: string
  zoomOutLabel?: string
  fitLabel?: string
  canZoomIn?: boolean
  canZoomOut?: boolean
}

export function ZoomControls({
  scale,
  onZoomIn,
  onZoomOut,
  onFit,
  zoomInLabel = 'Zoom in',
  zoomOutLabel = 'Zoom out',
  fitLabel = 'Fit to screen',
  canZoomIn = true,
  canZoomOut = true,
  className,
  ...props
}: ZoomControlsProps) {
  return (
    <div
      data-slot="zoom-controls"
      className={cn(
        'absolute end-4 bottom-4 items-center gap-0.5 rounded-lg border border-border bg-bg-subtle p-1 shadow-overlay',
        className,
      )}
      {...props}
    >
      <IconButton size="sm" label={zoomOutLabel} onClick={onZoomOut} disabled={!canZoomOut}>
        <MinusIcon aria-hidden="true" />
      </IconButton>
      <span dir="ltr" className="min-w-12 text-center text-xs text-fg-subtle tabular-nums">
        {zoomPercent(scale)}
      </span>
      <IconButton size="sm" label={zoomInLabel} onClick={onZoomIn} disabled={!canZoomIn}>
        <PlusIcon aria-hidden="true" />
      </IconButton>
      <IconButton size="sm" label={fitLabel} onClick={onFit}>
        <MaximizeIcon aria-hidden="true" />
      </IconButton>
    </div>
  )
}
