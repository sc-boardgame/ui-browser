/**
 * Pointer-driven token drag orchestration (doc 04 §5.2). Mounted once by <DragLayer/>.
 * Watches uiStore.drag (set by a token's pointer-down); while a drag is active it:
 *   - installs window pointermove/up listeners,
 *   - raycasts the y=0 ground each move and writes the live position to a ref (no
 *     setState per move — doc 02 §2),
 *   - hit-tests the drop-target registry for the nearest VALID target and exposes its id
 *     (discrete state; only changes when crossing a target boundary),
 *   - on pointer-up, commits via the target's onDrop (optimistic gameStore.moveUnitGroup)
 *     or snaps back when there's no valid target.
 *
 * The screen->ground raycast goes through the shared CameraController helper, which is the
 * same reusable path a future DOM->Canvas card drop (doc 04 §5.4) will call.
 */
import { useEffect, useRef, useState } from 'react'
import { useCameraControl } from '../camera/cameraControlContext'
import { useUiStore } from '../../state/uiStore'
import type { DropTarget as UiDropTarget, DropTargetId } from '../../state/uiStore'
import { nearestValidTarget, type HitTestTarget } from '../dnd/hitTest'
import type { DragPayload } from '../dnd/types'
import { DROP_SNAP_RADIUS } from '../sceneConstants'
import type { Ground } from '../lib/ground'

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
      }
      // Invalid drop -> no onDrop -> token snaps back (its on-planet chip re-appears).
      useUiStore.getState().setDrag(null)
      setHighlightId(null)
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  }, [drag, ctrl])

  return { active: !!drag, groundRef, highlightId }
}
