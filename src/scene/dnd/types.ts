/**
 * Drop-target abstraction (doc 04 §5.3). Deliberately source-agnostic so a FUTURE
 * DOM->Canvas card drop (§5.4) can feed the SAME `onDrop` path — the drag controller
 * only ever sees `DropTarget`s, never who created the payload.
 *
 * NOTE on the two `DropTarget` shapes: `uiStore.ts` (frozen) defines a three-independent
 * `DropTarget` whose `worldAnchor` is a plain `{x,y,z}`. This file is the Scene-side
 * richer view where `worldAnchor` is a `THREE.Vector3`. Registration adapts between them
 * (see `dnd/registry.ts`).
 */
import type * as THREE from 'three'

/** [Iteration 3, A5] 'routeMarker' — the draggable placeholder route marker (see
 *  RouteMarkerToken.tsx's header comment for the full shared contract Stream B reuses). */
export type DragKind = 'unitGroup' | 'order' | 'card' | 'routeMarker'

export type DropTargetId = string

export interface DragPayload {
  kind: DragKind
  id: string
  from?: DropTargetId
}

export interface DropTarget {
  id: DropTargetId
  kind: 'planet' | 'slot'
  worldAnchor: THREE.Vector3
  /** Prototype: true for any compatible kind. */
  accepts(payload: DragPayload): boolean
  /** Commit the drop: mutate gameStore (+ future: dispatch a command). */
  onDrop(payload: DragPayload): void
}
