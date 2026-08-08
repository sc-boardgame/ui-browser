/**
 * Pointer-driven token drag orchestration (doc 04 §5.2). Mounted once by <DragLayer/>.
 * Watches uiStore.drag (set by a token's pointer-down); while a drag is active it:
 *   - installs window pointermove/up listeners,
 *   - raycasts the y=0 ground each move and writes the live position to a ref (no
 *     setState per move — doc 02 §2),
 *   - hit-tests the drop-target registry for the nearest VALID target and exposes its id
 *     (discrete state; only changes when crossing a target boundary),
 *   - on pointer-up, commits via the target's onDrop (optimistic gameStore.moveUnitGroup)
 *     or, when nothing accepted the release, snaps back — SILENTLY for every drag kind except
 *     `'unitGroup'`, where [Iter. 6, A2] the miss is reported (an honest toast in live mode)
 *     unless the release resolves back onto the drag's own starting area (a cancel, not an
 *     error — docs .../iteration6/02-mobilize-drag.md §3.2/§3.2.1).
 *
 * The screen->ground raycast goes through the shared CameraController helper, which is the
 * same reusable path a future DOM->Canvas card drop (doc 04 §5.4) will call.
 *
 * ## [Iteration 13, M2] Pointer sessions — `beginPointerSession`
 *
 * The window `pointermove`/`pointerup` pair below is a {@link beginPointerSession} (doc
 * `.../iteration13/02-platform-foundations.md` §4), which adds `pointercancel` +
 * `lostpointercapture`. Only the BOOKKEEPING changed — the raycast, the hit test, the three-way
 * pointer-up split and every submit path above are untouched.
 *
 * **What a cancel means here, and what it must NOT do (doc 02 §4.3, hazard H3).** The abort path
 * clears `uiStore.drag`, the highlight and `groundRef`, and stops. It calls no `onDrop`, no
 * `reportUnitDropMiss` and no `handleUnitEntityClick`: a cancel is the browser taking the gesture
 * away, not the player aiming badly, so it must never toast an illegal drop and must never be read
 * as the click that opens the destroy chooser. Before M2 there was no abort path at all — a
 * cancelled gesture left `uiStore.drag` set forever, which additionally made `usePanZoom` bail on
 * every subsequent press, i.e. the map stopped responding to touch until reload. That is the single
 * highest-severity defect this iteration fixes.
 *
 * **Why the session adopts its `pointerId` instead of being given one.** This effect is driven by a
 * `uiStore.drag` WRITE, not by a pointer event — the originating `pointerdown` happened in
 * `UnitGroupTokens.tsx`/`OrderSlots.tsx`/`RouteMarkers.tsx`, and `DragState` carries no `pointerId`
 * (M2 changes no store shape). So the session opens with `ADOPT_FIRST_POINTER_ID` and latches onto
 * the first event it sees — in practice the dragging finger's first `pointermove`, which arrives
 * before any second finger can touch anything — and filters every event after that.
 */
import { useEffect, useRef, useState } from 'react'
import { useCameraControl } from '../camera/cameraControlContext'
import { useUiStore } from '../../state/uiStore'
import type { DropTarget as UiDropTarget, DropTargetId } from '../../state/uiStore'
import { nearestTarget, nearestValidTarget, type HitTestTarget } from '../dnd/hitTest'
import type { DragPayload } from '../dnd/types'
import { isClickNotDrag } from '../dnd/clickVsDrag'
// [Iteration 13, M2] The shared pointer-session helper — see this file's header and
// `scene/dnd/pointerSession.ts`'s.
import { ADOPT_FIRST_POINTER_ID, beginPointerSession } from '../dnd/pointerSession'
import { DROP_SNAP_RADIUS } from '../sceneConstants'
import type { Ground } from '../lib/ground'
import { handleUnitEntityClick, reportUnitDropMiss } from '../../live/liveGestures'

export interface DragTokenState {
  active: boolean
  /** Live ground position of the floating token (read imperatively in useFrame). */
  groundRef: React.RefObject<Ground | null>
  /** Nearest valid drop target under the token, or null. */
  highlightId: DropTargetId | null
}

function toHitTargets(registry: Record<DropTargetId, UiDropTarget>): HitTestTarget[] {
  return Object.values(registry).map((t) => ({
    id: t.id,
    anchor: { x: t.worldAnchor.x, z: t.worldAnchor.z },
    accepts: t.accepts,
  }))
}

/** [Iter. 6, A2 — docs .../iteration6/02-mobilize-drag.md §3.2] Where a `'unitGroup'` drag's
 *  starting position is, for the ONE thing that position is used for here: telling a drop back
 *  onto the unit's own area (a cancel) from a genuinely illegal drop (an error). */
export interface UnitDropOrigin {
  planetId?: string
  areaIndex?: number
}

/** [Iter. 6, Stream F — docs .../iteration6/08-destroy-targeting.md §4.1] The FIRST fork of the
 *  three-way pointer-up split, consulted only once a 'unitGroup' release has already failed to
 *  land on a valid drop target (a hit always commits — checked by the caller before either fork
 *  below is ever reached): a release within `isClickNotDrag`'s screen-pixel threshold of the
 *  drag's own press point (`DragState.pressScreen`) is a plain CLICK — the caller opens the
 *  destroy chooser instead of evaluating a miss at all. Anything further away is a genuine drag
 *  MISS, still subject to `resolveUnitDropMiss`'s own drop-in-place guard below (a drop back onto
 *  the drag's own starting area is a CANCEL, not an error).
 *
 *  Pure — screen-pixel arithmetic only, no store reads — so the highest-risk fork in this stream
 *  ("clicking a unit must never toast") is pinned directly, the same reason `resolveUnitDropMiss`
 *  itself is extracted below. `pressScreen` is `undefined` only defensively (every 'unitGroup'
 *  drag sets it at pointer-down, `UnitGroupTokens.tsx`) — that case degrades to MISS, never to a
 *  spurious click. */
export function classifyUnitDragRelease(
  pressScreen: { x: number; y: number } | undefined,
  releaseScreen: { x: number; y: number },
): 'click' | 'miss' {
  if (!pressScreen) return 'miss'
  return isClickNotDrag(releaseScreen.x - pressScreen.x, releaseScreen.y - pressScreen.y) ? 'click' : 'miss'
}

/** [Iter. 6, A2] What a `'unitGroup'` drag's failed release (no target's `accepts` matched)
 *  should report. Resolves the nearest target within `maxDist` IGNORING `accepts`
 *  (`hitTest.ts`'s `nearestTarget`) — so the player can be told where they aimed — then applies
 *  the drop-in-place exception (doc 02 §3.2.1): if that target IS the drag's own `origin`
 *  (planet AND area), the release is a cancel and this returns `null`. Also `null` when nothing
 *  is close enough to name, or the nearest miss isn't a planet-area target at all (e.g. a route
 *  snap has no `areaIndex`).
 *
 *  Pure — reads no store, touches nothing live — so the drop-in-place regression (the one this
 *  change most invites) can be pinned directly, without mounting `useDragToken` (this repo has
 *  no React Testing Library / hook-rendering harness). */
export function resolveUnitDropMiss(
  point: Ground,
  registry: Record<DropTargetId, UiDropTarget>,
  origin: UnitDropOrigin,
  maxDist: number,
): { toPlanetId: string; toAreaIndex: number } | null {
  const missId = nearestTarget(point, toHitTargets(registry), maxDist)
  const t = missId ? registry[missId] : undefined
  if (t?.planetId === undefined || t.areaIndex === undefined) return null
  if (t.planetId === origin.planetId && t.areaIndex === origin.areaIndex) return null
  return { toPlanetId: t.planetId, toAreaIndex: t.areaIndex }
}

export function useDragToken(): DragTokenState {
  const ctrl = useCameraControl()
  const drag = useUiStore((s) => s.drag)
  const groundRef = useRef<Ground | null>(null)
  const [highlightId, setHighlightId] = useState<DropTargetId | null>(null)

  useEffect(() => {
    if (!drag) {
      setHighlightId(null)
      groundRef.current = null
      return
    }
    // [Iteration 3, A5] The "origin" id is kind-dependent: a 'unitGroup'/'order' drag
    // originates at a planet (`fromPlanet`), a 'routeMarker' drag originates at a route
    // snappoint (`fromRoute` — equal to that route's own DropTargetId, see routes.ts /
    // RouteMarkers.tsx). Resolved once here so the rest of this effect stays kind-agnostic.
    const originId = drag.kind === 'routeMarker' ? (drag.fromRoute ?? null) : drag.fromPlanet
    const payload: DragPayload = {
      kind: drag.kind,
      id: drag.entityId,
      from: originId ?? undefined,
      // [Iter. 6, A1] Threaded through unmodified from `DragState` — see that field's doc
      // comment in `state/uiStore.ts`. `memberIndex` is unset outside live mode; `fromAreaIndex`
      // is set for both modes but only consumed by A2's illegal-drop branch.
      memberIndex: drag.memberIndex,
      fromAreaIndex: drag.fromAreaIndex,
    }
    // [Iter. 6, A2] The unit's OWN starting (planet, area) — used only by the drop-miss branch
    // below to tell a drop back where the unit started (a cancel) from a genuinely illegal drop
    // (an error). `fromAreaIndex` is set at pointer-down by the per-unit drag-identity work
    // (`UnitGroupTokens.tsx`); inert (both fields `undefined`) for any other drag kind, where
    // this branch never fires anyway (`payload.kind !== 'unitGroup'`).
    const dragOrigin: UnitDropOrigin = { planetId: drag.fromPlanet ?? undefined, areaIndex: drag.fromAreaIndex }
    // Start the floating token at the source anchor. Planet-area drop targets are
    // compound (`<planetId>#area<i>`), so fall back to the first area target of the source
    // planet when there's no exact match; route drop targets ARE their own id, so the
    // direct lookup below finds them without needing the fallback.
    const registry = useUiStore.getState().dropTargets
    const from = originId
    const origin =
      (from ? registry[from] : undefined) ??
      (from ? Object.values(registry).find((t) => t.id.startsWith(`${from}#`)) : undefined)
    groundRef.current = origin
      ? { x: origin.worldAnchor.x, z: origin.worldAnchor.z }
      : { x: 0, z: 0 }

    const hitAt = (clientX: number, clientY: number): DropTargetId | null => {
      const g = ctrl.groundHitFromClient(clientX, clientY)
      if (!g) return null
      groundRef.current = g
      const targets = toHitTargets(useUiStore.getState().dropTargets)
      return nearestValidTarget(g, targets, payload, DROP_SNAP_RADIUS)
    }

    const move = (ev: PointerEvent) => {
      const id = hitAt(ev.clientX, ev.clientY)
      setHighlightId((prev) => (prev === id ? prev : id))
    }
    const up = (ev: PointerEvent) => {
      const id = hitAt(ev.clientX, ev.clientY)
      if (id) {
        const dt = useUiStore.getState().dropTargets[id]
        // Commit optimistically. TODO: engineClient.sendCommand(moveUnitGroup command).
        // [Free-drop] groundRef.current was just refreshed by hitAt's own groundHitFromClient
        // call above, so it's the exact release point — forwarded as groundPos so a
        // 'unitGroup' drop can place the token at the actual drop point (see AreaMarkers.tsx).
        const g = groundRef.current
        dt?.onDrop({
          kind: payload.kind,
          id: payload.id,
          from: payload.from,
          groundPos: g ? { x: g.x, z: g.z } : undefined,
          // [Iter. 6, A1] Forwarded so `AreaMarkers.tsx`'s onDrop → `submitUnitDrop` can read
          // `memberIndex` — see the payload construction above.
          memberIndex: payload.memberIndex,
          fromAreaIndex: payload.fromAreaIndex,
        })
      } else if (payload.kind === 'unitGroup') {
        // [Iter. 6, A2 + Stream F — docs .../iteration6/02-mobilize-drag.md §3.2,
        // .../iteration6/08-destroy-targeting.md §4.1] Nothing accepted the release. THREE-way
        // split now that both streams have landed (doc 08 §4.1's diagram):
        //  - a release ≈ the press point (`classifyUnitDragRelease` — screen-pixel, matches
        //    `hud/build/placementDrag.ts`'s `isClickNotDrag`/`DRAG_THRESHOLD_PX`) is a plain
        //    CLICK: open the destroy chooser, never a toast;
        //  - anything further away is a genuine drag MISS: resolve where the player AIMED,
        //    accepts-blind, so live mode can say so instead of the token just snapping back
        //    mutely — UNLESS that's the drag's own starting area, which is a CANCEL, not an
        //    error (§3.2.1's drop-in-place trap: `nearestValidTarget`'s origin-skip can't fire
        //    for a unit drag, since a bare planet id never equals a compound `planet#areaN`
        //    target id, so `resolveUnitDropMiss` re-checks it explicitly).
        // The click fork is checked FIRST and unconditionally opens the chooser (or silently
        // no-ops, doc 08 §4.3) — it never falls through to the drop-in-place guard, which stays
        // only for a genuine drag that happens to end up back over its own origin.
        if (classifyUnitDragRelease(drag.pressScreen, { x: ev.clientX, y: ev.clientY }) === 'click') {
          handleUnitEntityClick(payload, { x: ev.clientX, y: ev.clientY })
        } else {
          const g = groundRef.current
          const miss = g ? resolveUnitDropMiss(g, useUiStore.getState().dropTargets, dragOrigin, DROP_SNAP_RADIUS) : null
          if (miss) reportUnitDropMiss(payload, miss.toPlanetId, miss.toAreaIndex)
        }
      }
      // Invalid drop -> no onDrop -> token snaps back (its on-planet chip re-appears).
      useUiStore.getState().setDrag(null)
      setHighlightId(null)
    }

    // [Iteration 13, M2 — doc 02 §4.3, hazard H3] The ABORT path. Everything the gesture put in
    // place comes back down; nothing it might have committed runs. Specifically absent, and each
    // absence is load-bearing:
    //   - no `dt.onDrop(...)`     — nothing is placed, so nothing needs undoing;
    //   - no `reportUnitDropMiss` — the browser took the gesture away; the player did not miss;
    //   - no `handleUnitEntityClick` — a cancel is not the click that opens the destroy chooser.
    // Pinned by `useDragToken.pointerSession.test.ts`.
    const cancel = () => {
      useUiStore.getState().setDrag(null)
      setHighlightId(null)
      groundRef.current = null
    }

    // No pointer event reaches this effect (it is driven by the `uiStore.drag` write a token's own
    // pointer-down made), and `DragState` carries no `pointerId` — M2 changes no store shape — so
    // the session latches onto the first event it sees. `document.body` is the nominal capture
    // target; with `ADOPT_FIRST_POINTER_ID` no capture is attempted, so it is only the fallback
    // host, and the real host is `window` exactly as before M2.
    const dispose = beginPointerSession(document.body, ADOPT_FIRST_POINTER_ID, {
      onMove: move,
      onUp: up,
      onCancel: cancel,
    })
    return dispose
  }, [drag, ctrl])

  return { active: !!drag, groundRef, highlightId }
}
