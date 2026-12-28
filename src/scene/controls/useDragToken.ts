/** Pointer-driven token drag orchestration. Mounted once by <DragLayer/>. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useCameraControl } from '../camera/cameraControlContext'
import { useUiStore } from '../../state/uiStore'
import type { DropTarget as UiDropTarget, DropTargetId } from '../../state/uiStore'
import { nearestTarget, nearestValidTarget, type HitTestTarget } from '../dnd/hitTest'
import type { DragPayload } from '../dnd/types'
import { isClickNotDrag } from '../dnd/clickVsDrag'
import { ADOPT_FIRST_POINTER_ID, beginPointerSession } from '../dnd/pointerSession'
import { DROP_SNAP_RADIUS, EDGE_SCROLL_SPEED } from '../sceneConstants'
import { edgeDistances, edgeScrollVelocity, farthest, type EdgeDistances } from '../lib/edgeScroll'
import type { Ground } from '../lib/ground'
import { measureMapView } from './mapView'
import { handleUnitEntityClick, reportUnitDropMiss } from '../../live/liveGestures'
import { holdDroppedPiece, hurryBoardFx } from '../../live/fx/boardFx'
import { unitTokenId } from '../../live/fx/boardPieces'

export interface DragTokenState {
  active: boolean
  /** Live ground position of the floating token (read imperatively in useFrame). */
  groundRef: React.RefObject<Ground | null>
  /** Nearest valid drop target under the token, or null. */
  highlightId: DropTargetId | null
  /** Call once per frame: moves the board while the token is held near the edge of the map. */
  scrollAtEdge: (deltaSeconds: number) => void
}

/** A slow frame must not throw the board across the screen. */
const MAX_SCROLL_STEP_SECONDS = 0.05

function toHitTargets(registry: Record<DropTargetId, UiDropTarget>): HitTestTarget[] {
  return Object.values(registry).map((t) => ({
    id: t.id,
    anchor: { x: t.worldAnchor.x, z: t.worldAnchor.z },
    accepts: t.accepts,
  }))
}

/**
 * Where a `'unitGroup'` drag's starting position is, for the ONE thing that position is used for
 * here: telling a drop back onto the unit's own area (a cancel) from a genuinely illegal drop
 * (an error).
 */
export interface UnitDropOrigin {
  planetId?: string
  areaIndex?: number
}

/**
 * The FIRST fork of the three-way pointer-up split, consulted only once a 'unitGroup' release
 * has already failed to land on a valid drop target: a release within `isClickNotDrag`'s
 * screen-pixel threshold of the drag's own press point (`DragState.pressScreen`) is a plain
 * CLICK — the caller opens the destroy chooser instead of evaluating a miss at all.
 */
export function classifyUnitDragRelease(
  pressScreen: { x: number; y: number } | undefined,
  releaseScreen: { x: number; y: number },
): 'click' | 'miss' {
  if (!pressScreen) return 'miss'
  return isClickNotDrag(releaseScreen.x - pressScreen.x, releaseScreen.y - pressScreen.y)
    ? 'click'
    : 'miss'
}

/** What a `'unitGroup'` drag's failed release (no target's `accepts` matched) should report. */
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

/** Whether the point is still on the area the unit was picked up from, which is no move at all. */
export function isOverUnitOrigin(
  point: Ground,
  registry: Record<DropTargetId, UiDropTarget>,
  origin: UnitDropOrigin,
  maxDist: number,
): boolean {
  if (origin.planetId === undefined || origin.areaIndex === undefined) return false
  const id = nearestTarget(point, toHitTargets(registry), maxDist)
  const t = id ? registry[id] : undefined
  return t?.planetId === origin.planetId && t?.areaIndex === origin.areaIndex
}

export function useDragToken(): DragTokenState {
  const ctrl = useCameraControl()
  const drag = useUiStore((s) => s.drag)
  const groundRef = useRef<Ground | null>(null)
  const [highlightId, setHighlightId] = useState<DropTargetId | null>(null)
  const scrollRef = useRef<((deltaSeconds: number) => void) | null>(null)

  useEffect(() => {
    if (!drag) {
      setHighlightId(null)
      groundRef.current = null
      return
    }
    hurryBoardFx()
    // The "origin" id is kind-dependent: a 'unitGroup'/'order' drag originates at a planet
    // (`fromPlanet`), a 'routeMarker' drag originates at a route snappoint (`fromRoute` — equal
    // to that route's own DropTargetId, see routes.ts / RouteMarkers.tsx). Resolved once here so
    // the rest of this effect stays kind-agnostic.
    const originId = drag.kind === 'routeMarker' ? (drag.fromRoute ?? null) : drag.fromPlanet
    const payload: DragPayload = {
      kind: drag.kind,
      id: drag.entityId,
      from: originId ?? undefined,
      // Threaded through unmodified from `DragState` — see that field's doc comment in
      // `state/uiStore.ts`. `memberIndex` is unset outside live mode; `fromAreaIndex` is set for
      // both modes but only consumed by A2's illegal-drop branch.
      memberIndex: drag.memberIndex,
      fromAreaIndex: drag.fromAreaIndex,
    }
    // The unit's OWN starting (planet, area) — used only by the drop-miss branch below to tell a
    // drop back where the unit started (a cancel) from a genuinely illegal drop (an error).
    const dragOrigin: UnitDropOrigin = {
      planetId: drag.fromPlanet ?? undefined,
      areaIndex: drag.fromAreaIndex,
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
      const registry = useUiStore.getState().dropTargets
      if (
        payload.kind === 'unitGroup' &&
        isOverUnitOrigin(g, registry, dragOrigin, DROP_SNAP_RADIUS)
      )
        return null
      const targets = toHitTargets(registry)
      return nearestValidTarget(g, targets, payload, DROP_SNAP_RADIUS)
    }

    const highlightAt = (clientX: number, clientY: number) => {
      const id = hitAt(clientX, clientY)
      setHighlightId((prev) => (prev === id ? prev : id))
    }

    // Measured once: the HUD does not change while a piece is in the player's hand.
    const view = ctrl.dom ? measureMapView(ctrl.dom) : null
    let pointer: { x: number; y: number } | null = null
    let reached: EdgeDistances | null = null
    let scrolled = false
    const trackPointer = (x: number, y: number) => {
      if (!view) return
      const now = edgeDistances(x, y, view)
      reached = reached ? farthest(reached, now) : now
      pointer = { x, y }
    }
    if (drag.pressScreen) trackPointer(drag.pressScreen.x, drag.pressScreen.y)

    scrollRef.current = (deltaSeconds) => {
      if (!view || !pointer || !reached) return
      const speed = edgeScrollVelocity(
        edgeDistances(pointer.x, pointer.y, view),
        reached,
        view.canvas,
      )
      if (speed.x === 0 && speed.y === 0) return
      // Scaled by the zoom, so the board crosses the screen equally fast at every distance.
      const step =
        EDGE_SCROLL_SPEED * ctrl.distance * Math.min(deltaSeconds, MAX_SCROLL_STEP_SECONDS)
      if (!ctrl.panByScreen(speed.x * step, speed.y * step)) return
      scrolled = true
      highlightAt(pointer.x, pointer.y)
    }

    const move = (ev: PointerEvent) => {
      trackPointer(ev.clientX, ev.clientY)
      highlightAt(ev.clientX, ev.clientY)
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
        if (dt && g) {
          const unit = payload.kind === 'unitGroup' && payload.memberIndex !== undefined
          if (unit) holdDroppedPiece(unitTokenId(payload.id, payload.memberIndex!), g)
          else if (payload.kind === 'routeMarker' || payload.kind === 'base')
            holdDroppedPiece(payload.id, g)
        }
        dt?.onDrop({
          kind: payload.kind,
          id: payload.id,
          from: payload.from,
          groundPos: g ? { x: g.x, z: g.z } : undefined,
          // Forwarded so `AreaMarkers.tsx`'s onDrop → `submitUnitDrop` can read `memberIndex` —
          // see the payload construction above.
          memberIndex: payload.memberIndex,
          fromAreaIndex: payload.fromAreaIndex,
        })
      } else if (payload.kind === 'unitGroup') {
        // Nothing accepted the release.
        if (
          !scrolled &&
          classifyUnitDragRelease(drag.pressScreen, { x: ev.clientX, y: ev.clientY }) === 'click'
        ) {
          handleUnitEntityClick(payload, { x: ev.clientX, y: ev.clientY })
        } else {
          const g = groundRef.current
          const miss = g
            ? resolveUnitDropMiss(
                g,
                useUiStore.getState().dropTargets,
                dragOrigin,
                DROP_SNAP_RADIUS,
              )
            : null
          if (miss) reportUnitDropMiss(payload, miss.toPlanetId, miss.toAreaIndex)
        }
      }
      // Invalid drop -> no onDrop -> token snaps back (its on-planet chip re-appears).
      useUiStore.getState().setDrag(null)
      setHighlightId(null)
    }

    // The ABORT path. Everything the gesture put in place comes back down; nothing it might have
    // committed runs.
    //   - no `dt.onDrop(...)`     — nothing is placed, so nothing needs undoing;
    // - no `reportUnitDropMiss` — the browser took the gesture away; the player did not miss;
    // - no `handleUnitEntityClick` — a cancel is not the click that opens the destroy chooser.
    const cancel = () => {
      useUiStore.getState().setDrag(null)
      setHighlightId(null)
      groundRef.current = null
    }

    const dispose = beginPointerSession(document.body, ADOPT_FIRST_POINTER_ID, {
      onMove: move,
      onUp: up,
      onCancel: cancel,
    })
    return () => {
      scrollRef.current = null
      dispose()
    }
  }, [drag, ctrl])

  const scrollAtEdge = useCallback((deltaSeconds: number) => scrollRef.current?.(deltaSeconds), [])

  return { active: !!drag, groundRef, highlightId, scrollAtEdge }
}
