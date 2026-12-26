/**
 * Free-placement drag controller for the build modals — the DOM-space, cross-portal analog of
 * the bottom bar's `useUnitBuildDrag`/`common/dnd/useDomDrag` idiom, adapted to ONE
 * heterogeneous set of sources dropping onto ONE free-placement target.
 *
 * No server calls — this is the prototype cart only.
 * - `'toStaging'` — the original building-modal → parking-space drag.
 * - `'toMap'` — a parked unit dragged onto the board.
 *
 * The context/API itself lives in `buildDragApi.ts` (so this file exports only a component);
 * this file owns the provider + the ghost render + the window-listener lifecycle.
 */
import { useCallback, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useBuildStore } from './buildStore'
import { dropPositionInRect, freeStagingSpot } from './buildComposition'
import { getStagingDropRect } from './stagingDropTarget'
import { cancelPlacementDrag, releasePlacementDrag, trackPlacementGround } from './placementDrag'
import { ADOPT_FIRST_POINTER_ID, beginPointerSession } from '../common/dnd/pointerSession'
import { BuildDragContext } from './buildDragApi'
import type { BuildDragPayload } from './buildDragApi'

const TAP_TRAVEL_PX = 8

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

  const place = useCallback(
    (item: BuildDragPayload, at: { x: number; y: number }) =>
      addItem(
        item.kind,
        item.unitDefId,
        at.x,
        at.y,
        item.buildingDefId,
        item.moduleDefId,
        item.technologyId,
        item.technologyCardId,
      ),
    [addItem],
  )
  const addToStaging = useCallback(
    (item: BuildDragPayload) => place(item, freeStagingSpot(useBuildStore.getState().items)),
    [place],
  )

  const startDrag = useCallback(
    (payload: BuildDragPayload, clientX: number, clientY: number) => {
      payloadRef.current = payload
      setGhost(payload)
      setDragging(true)
      if (payload.target === 'toStaging') moveGhostTo(ghostRef.current, clientX, clientY)

      const onMove = (ev: PointerEvent) => {
        if (payloadRef.current?.target === 'toMap') {
          // No ghost to move — the 3D model follows this ground position instead.
          trackPlacementGround(ev.clientX, ev.clientY)
          return
        }
        moveGhostTo(ghostRef.current, ev.clientX, ev.clientY)
      }
      const onUp = (ev: PointerEvent) => {
        setDragging(false)
        setGhost(null)
        const active = payloadRef.current
        payloadRef.current = null
        if (!active) return
        if (active.target === 'toMap') {
          // Fire-and-forget from the listener's point of view; the sequence itself awaits the
          // submit and owns the pending-unit + cart rollback (placementDrag.ts §5.3).
          void releasePlacementDrag(ev.clientX, ev.clientY)
          return
        }
        const rect = getStagingDropRect()
        if (!rect) return // no parking modal mounted → snap-back
        const pos = dropPositionInRect(rect, ev.clientX, ev.clientY)
        if (!pos) {
          // A press that never went anywhere is a tap, which adds the item. Any other release
          // outside the staging puts it back.
          // A technology card is the exception: tapping it opens it to read.
          if (
            active.kind !== 'technology' &&
            Math.hypot(ev.clientX - clientX, ev.clientY - clientY) <= TAP_TRAVEL_PX
          )
            addToStaging(active)
          return
        }
        place(active, pos)
      }
      // The abort path. Note what it shares with `onUp` (the ghost teardown, which is pure
      // presentation) and what it does not: no `getStagingDropRect`, no `dropPositionInRect`, no
      // `addItem`, and — for `'toMap'` — `cancelPlacementDrag` in place of
      // `releasePlacementDrag`, which is the same preamble without the submit dispatch.
      const onCancel = () => {
        setDragging(false)
        setGhost(null)
        const active = payloadRef.current
        payloadRef.current = null
        if (active?.target === 'toMap') cancelPlacementDrag()
      }
      beginPointerSession(document.body, ADOPT_FIRST_POINTER_ID, { onMove, onUp, onCancel })
    },
    [place, addToStaging],
  )

  return (
    <BuildDragContext.Provider value={{ startDrag, addToStaging }}>
      {children}
      {dragging && ghost && ghost.target === 'toStaging' && (
        <div ref={ghostRef} className="build-drag-ghost" aria-hidden="true">
          <span className="build-drag-ghost__swatch" style={{ background: ghost.color }} />
          <span className="build-drag-ghost__label">{ghost.label}</span>
        </div>
      )}
    </BuildDragContext.Provider>
  )
}
