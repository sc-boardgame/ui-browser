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
 * `stagingDropTarget.ts`) via the pure `dropPositionInRect`; a hit calls `addItem` with the
 * normalized position, a miss snaps back (nothing placed). No server calls — this is the prototype
 * cart only.
 *
 * [Iteration 4, item 5 — doc .../iteration4/04 §4.3, "Decided"] The provider now runs TWO
 * gestures, discriminated by `BuildDragPayload.target`, rather than a fourth drag controller being
 * added beside it (that would contradict this file's whole reason for existing):
 *  - `'toStaging'` — the original building-modal → parking-space drag. Unchanged: DOM ghost,
 *    parking-rect hit-test, `addItem`.
 *  - `'toMap'` — a parked unit dragged onto the board. NO DOM ghost is rendered (the real 3D model
 *    in `scene/map/BuildPlacementLayer.tsx` is the ghost); every move refreshes the world ground
 *    position, and the release runs `placementDrag.ts`'s sequence (scene hit-test → composed
 *    `BuildUnit` → cart rollback on rejection).
 * Both branches stay in this one `onUp`, which is also where the "released outside anything →
 * snap back" rule already lived.
 *
 * The context/API itself lives in `buildDragApi.ts` (so this file exports only a component); this
 * file owns the provider + the ghost render + the window-listener lifecycle.
 *
 * ## [Iteration 13, M2] Pointer sessions — `beginPointerSession`
 *
 * The window `pointermove`/`pointerup` pair below is a `beginPointerSession` (doc
 * `.../iteration13/02-platform-foundations.md` §4), which adds `pointercancel` +
 * `lostpointercapture`. Only the BOOKKEEPING changed — both release branches, the parking-rect hit
 * test and `addItem`'s arguments are untouched.
 *
 * **What a cancel does (doc 02 §4.3).** It un-lifts the ghost and, for a `'toMap'` gesture, calls
 * `placementDrag.ts`'s `cancelPlacementDrag` — the shared preamble of `releasePlacementDrag`
 * (`endDrag` + clear the ground ref + drop the `AreaMarkers` highlight) **without** the
 * `drag.kind` dispatch that would submit something. Nothing is submitted, nothing is consumed, and
 * the staged piece stays exactly where it was. A `'toStaging'` cancel is simpler still: it just
 * drops the ghost, so no `addItem` runs and the tile was never anywhere but its inventory row.
 *
 * The gesture starts from an API call (`startDrag(payload, clientX, clientY)` — `buildDragApi.ts`'s
 * shape, which M2 does not change), not from a pointer event, so the session opens with
 * `ADOPT_FIRST_POINTER_ID` and latches onto the first event it sees.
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
          if (active.kind !== 'technology' && Math.hypot(ev.clientX - clientX, ev.clientY - clientY) <= TAP_TRAVEL_PX) addToStaging(active)
          return
        }
        place(active, pos)
      }
      // [Iteration 13, M2 — doc 02 §4.3, hazard H3] The abort path. Note what it shares with `onUp`
      // (the ghost teardown, which is pure presentation) and what it does not: no
      // `getStagingDropRect`, no `dropPositionInRect`, no `addItem`, and — for `'toMap'` —
      // `cancelPlacementDrag` in place of `releasePlacementDrag`, which is the same preamble
      // without the submit dispatch. See this file's header.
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
