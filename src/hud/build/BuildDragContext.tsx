/**
 * Free-placement drag controller for the build modals — the DOM-space, cross-portal analog of the
 * bottom bar's `useUnitBuildDrag`/`common/dnd/useDomDrag` idiom, adapted to ONE heterogeneous set
 * of sources dropping onto ONE free-placement target.
 *
 * Why a shared controller (context) rather than a per-source hook like `useDomDrag`: the drag
 * sources are heterogeneous and live in DIFFERENT trees — the worker/transport tiles are plain DOM
 * in the building modal, but the unit models are R3F meshes INSIDE a `<Canvas>` (you can't render a
 * DOM ghost as a sibling of a mesh). So a single provider owns the one floating DOM ghost and the
 * one set of window listeners, and every source — DOM tile or R3F mesh `onPointerDown` — just calls
 * `startDrag(payload, clientX, clientY)`. The continuous pointer position is written imperatively to
 * the ghost's `style.transform` (never per-move React state), upholding the repo's
 * continuous-values-in-refs rule; only the discrete `dragging` boolean is React state.
 *
 * On release the controller hit-tests the pointer against the parking drop area (registered in
 * `parkingDropTarget.ts`) via the pure `dropPositionInRect`; a hit calls `addItem` with the
 * normalized position, a miss snaps back (nothing placed). No server calls — this is the prototype
 * cart only.
 *
 * The context/API itself lives in `buildDragApi.ts` (so this file exports only a component); this
 * file owns the provider + the ghost render + the window-listener lifecycle.
 */
import { useCallback, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useBuildStore } from './buildStore'
import { dropPositionInRect } from './buildComposition'
import { getParkingDropRect } from './parkingDropTarget'
import { BuildDragContext } from './buildDragApi'
import type { BuildDragPayload } from './buildDragApi'

function moveGhostTo(el: HTMLDivElement | null, clientX: number, clientY: number): void {
  if (!el) return
  el.style.transform = `translate(${clientX}px, ${clientY}px) translate(-50%, -50%)`
}

export function BuildDragProvider({ children }: { children: ReactNode }) {
  const addItem = useBuildStore((s) => s.addItem)
  const ghostRef = useRef<HTMLDivElement | null>(null)
  const [dragging, setDragging] = useState(false)
  // The active payload is held in a ref (read inside the pointerup handler without re-binding
  // listeners) AND mirrored to state only for the discrete ghost label/color render.
  const payloadRef = useRef<BuildDragPayload | null>(null)
  const [ghost, setGhost] = useState<BuildDragPayload | null>(null)

  const startDrag = useCallback(
    (payload: BuildDragPayload, clientX: number, clientY: number) => {
      payloadRef.current = payload
      setGhost(payload)
      setDragging(true)
      moveGhostTo(ghostRef.current, clientX, clientY)

      const onMove = (ev: PointerEvent) => moveGhostTo(ghostRef.current, ev.clientX, ev.clientY)
      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        setDragging(false)
        setGhost(null)
        const active = payloadRef.current
        payloadRef.current = null
        if (!active) return
        const rect = getParkingDropRect()
        if (!rect) return // no parking modal mounted → snap-back
        const pos = dropPositionInRect(rect, ev.clientX, ev.clientY)
        if (!pos) return // released outside the parking area → snap-back
        addItem(active.kind, active.unitDefId, pos.x, pos.y)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    },
    [addItem],
  )

  return (
    <BuildDragContext.Provider value={{ startDrag }}>
      {children}
      {dragging && ghost && (
        <div ref={ghostRef} className="build-drag-ghost" aria-hidden="true">
          <span className="build-drag-ghost__swatch" style={{ background: ghost.color }} />
          <span className="build-drag-ghost__label">{ghost.label}</span>
        </div>
      )}
    </BuildDragContext.Provider>
  )
}
