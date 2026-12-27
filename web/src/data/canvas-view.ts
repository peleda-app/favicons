import { type FocusEvent, useCallback, useEffect, useRef, useState } from 'react'

import {
  bringView,
  type CanvasView,
  elasticPanBy,
  fitFrame,
  fitView,
  focusView,
  identityView,
  interpolateView,
  type Padding,
  type Point,
  type Rect,
  revealView,
  settleView,
  type Size,
  zoomStep,
} from '../lib/canvas-view.ts'

export interface UseCanvasViewOptions {
  readonly selected: string
  readonly frame?: string
}

export interface CanvasViewState {
  readonly view: CanvasView
  readonly ready: boolean
  readonly surfaceRef: (node: HTMLDivElement | null) => void
  readonly contentRef: (node: HTMLDivElement | null) => void
  readonly setView: (next: CanvasView) => void
  readonly dampPan: (base: CanvasView, dx: number, dy: number) => CanvasView
  readonly settle: (anchor?: Point) => void
  readonly zoomIn: () => void
  readonly zoomOut: () => void
  readonly fit: () => void
  readonly show: (selector: string) => void
  readonly bring: (selector: string) => void
  readonly onFocusCapture: (event: FocusEvent<HTMLElement>) => void
}

function offsetRect(node: HTMLElement, root: HTMLElement): Rect {
  let x = 0
  let y = 0
  let current: Element | null = node
  while (current instanceof HTMLElement && current !== root) {
    x += current.offsetLeft
    y += current.offsetTop
    current = current.offsetParent
  }
  return { x, y, width: node.offsetWidth, height: node.offsetHeight }
}

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const PAN_MS = 400
const FIT_PADDING: Padding = { top: 64, right: 32, bottom: 48, left: 32 }

export function useCanvasView({ selected, frame: framed }: UseCanvasViewOptions): CanvasViewState {
  const [view, setViewState] = useState<CanvasView>(identityView)
  const [ready, setReady] = useState(false)
  const [surface, setSurface] = useState<HTMLDivElement | null>(null)
  const [content, setContent] = useState<HTMLDivElement | null>(null)
  const current = useRef<CanvasView>(identityView)
  const target = useRef<CanvasView | null>(null)
  const frame = useRef(0)
  const touched = useRef(false)
  const selectedRef = useRef(selected)

  const apply = useCallback((next: CanvasView) => {
    current.current = next
    setViewState(next)
  }, [])

  const stop = useCallback(() => {
    if (frame.current) cancelAnimationFrame(frame.current)
    frame.current = 0
    target.current = null
  }, [])

  const animateTo = useCallback(
    (next: CanvasView) => {
      stop()
      if (reducedMotion()) {
        apply(next)
        return
      }
      const from = current.current
      const start = performance.now()
      target.current = next
      const tick = (now: number) => {
        const t = (now - start) / PAN_MS
        apply(interpolateView(from, next, t))
        if (t < 1) frame.current = requestAnimationFrame(tick)
        else {
          frame.current = 0
          target.current = null
        }
      }
      frame.current = requestAnimationFrame(tick)
    },
    [apply, stop],
  )

  const viewport = useCallback(
    (): Size => ({ width: surface?.clientWidth ?? 0, height: surface?.clientHeight ?? 0 }),
    [surface],
  )

  const fitted = useCallback((): CanvasView | null => {
    if (!surface || !content) return null
    const node = framed && content.querySelector(framed)
    if (node instanceof HTMLElement) {
      return fitFrame(offsetRect(node, content), content.offsetHeight, viewport(), FIT_PADDING)
    }
    return fitView(
      { width: content.offsetWidth, height: content.offsetHeight },
      viewport(),
      FIT_PADDING,
    )
  }, [surface, content, viewport, framed])

  const reveal = useCallback(
    (node: Element | null, base: CanvasView): CanvasView | null => {
      const size = viewport()
      if (!content || !(node instanceof HTMLElement) || !size.width || !size.height) return null
      return revealView(base, offsetRect(node, content), size)
    },
    [content, viewport],
  )

  const tileNode = useCallback(
    (key: string) => content?.querySelector(`[data-tile="${CSS.escape(key)}"]`) ?? null,
    [content],
  )

  const tileRects = useCallback((): Rect[] => {
    if (!content) return []
    const rects: Rect[] = []
    for (const node of content.querySelectorAll('[data-tile]')) {
      if (node instanceof HTMLElement) rects.push(offsetRect(node, content))
    }
    return rects
  }, [content])

  useEffect(() => {
    if (!surface || !content) return undefined
    const adjust = () => {
      if (surface.clientWidth === 0 || surface.clientHeight === 0) return
      if (touched.current) {
        const bounded = settleView(current.current, tileRects(), viewport())
        if (bounded) apply(bounded)
        return
      }
      const base = fitted()
      if (!base) return
      stop()
      apply(reveal(tileNode(selectedRef.current), base) ?? base)
      setReady(true)
    }
    adjust()
    const observer = new ResizeObserver(adjust)
    observer.observe(surface)
    observer.observe(content)
    return () => observer.disconnect()
  }, [surface, content, fitted, reveal, tileNode, tileRects, viewport, apply, stop])

  useEffect(() => {
    if (selectedRef.current === selected) return
    selectedRef.current = selected
    const next = reveal(tileNode(selected), target.current ?? current.current)
    if (next) animateTo(next)
  }, [selected, reveal, tileNode, animateTo])

  useEffect(() => stop, [stop])

  const setView = useCallback(
    (next: CanvasView) => {
      stop()
      touched.current = true
      apply(next)
    },
    [apply, stop],
  )

  const dampPan = useCallback(
    (base: CanvasView, dx: number, dy: number): CanvasView =>
      elasticPanBy(base, dx, dy, tileRects(), viewport()),
    [tileRects, viewport],
  )

  const settle = useCallback(
    (anchor?: Point) => {
      const next = settleView(current.current, tileRects(), viewport(), anchor)
      if (next) animateTo(next)
    },
    [tileRects, viewport, animateTo],
  )

  const zoom = useCallback(
    (direction: 1 | -1) => {
      const base = target.current ?? current.current
      touched.current = true
      const stepped = zoomStep(base, direction, viewport())
      animateTo(settleView(stepped, tileRects(), viewport()) ?? stepped)
    },
    [animateTo, tileRects, viewport],
  )

  const zoomIn = useCallback(() => zoom(1), [zoom])
  const zoomOut = useCallback(() => zoom(-1), [zoom])

  const fit = useCallback(() => {
    const base = fitted()
    if (!base) return
    touched.current = false
    animateTo(settleView(base, tileRects(), viewport()) ?? base)
  }, [fitted, tileRects, viewport, animateTo])

  const show = useCallback(
    (selector: string) => {
      const node = content?.querySelector(selector)
      if (!content || !(node instanceof HTMLElement)) return
      touched.current = true
      const scale = Math.max(1, (target.current ?? current.current).scale)
      animateTo(focusView(offsetRect(node, content), viewport(), scale))
    },
    [content, viewport, animateTo],
  )

  const bring = useCallback(
    (selector: string) => {
      const node = content?.querySelector(selector)
      if (!content || !(node instanceof HTMLElement)) return
      const base = target.current ?? current.current
      const next = bringView(base, offsetRect(node, content), viewport(), FIT_PADDING)
      if (!next) return
      touched.current = true
      animateTo(next)
    },
    [content, viewport, animateTo],
  )

  const onFocusCapture = useCallback(
    (event: FocusEvent<HTMLElement>) => {
      event.currentTarget.scrollTo(0, 0)
      if (!event.target.matches(':focus-visible')) return
      const next = reveal(event.target.closest('[data-tile]'), target.current ?? current.current)
      if (next) {
        touched.current = true
        animateTo(next)
      }
    },
    [reveal, animateTo],
  )

  return {
    view,
    ready,
    surfaceRef: setSurface,
    contentRef: setContent,
    setView,
    dampPan,
    settle,
    zoomIn,
    zoomOut,
    fit,
    show,
    bring,
    onFocusCapture,
  }
}
