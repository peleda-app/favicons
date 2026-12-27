import type { ReactNode } from 'react'

import { canvasCopy } from '../content/studio.ts'
import type { CanvasViewState } from '../data/canvas-view.ts'
import { MAX_SCALE, MIN_SCALE } from '../lib/canvas-view.ts'
import { PanZoomSurface, ZoomControls } from './pan-zoom.tsx'

export function BoardCanvas({
  canvas,
  children,
}: {
  canvas: CanvasViewState
  children: ReactNode
}) {
  return (
    <>
      <PanZoomSurface
        ref={canvas.surfaceRef}
        contentRef={canvas.contentRef}
        view={canvas.view}
        ready={canvas.ready}
        onViewChange={canvas.setView}
        dampPan={canvas.dampPan}
        onSettle={canvas.settle}
        onFocusCapture={canvas.onFocusCapture}
        className="hidden min-h-0 lg:block"
      >
        {children}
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
    </>
  )
}
